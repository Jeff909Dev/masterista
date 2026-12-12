#include "../src/analysis/Assistant.h"
#include "../src/analysis/Profiles.h"
#include "../src/plugin/Demo.h"
#include "SoundLab.h"
#include "Test.h"

#include <set>

using namespace mst;

namespace
{
    Section demoSection (double rate, double seconds)
    {
        Demo demo;
        demo.prepare (rate);
        Section s;
        s.sampleRate = rate;
        const auto n = (size_t) (seconds * rate);
        s.left.resize (n);
        s.right.resize (n);
        for (size_t i = 0; i < n; i += 512)
        {
            const int k = (int) std::min<size_t> (512, n - i);
            demo.render (s.left.data() + i, s.right.data() + i, k, true);
        }
        return s;
    }
}

TEST ("profiles: every family gives five presets, each target normalised at 250 Hz-4 kHz")
{
    const auto& lib = library();
    CHECK (lib.families.size() == 10);
    CHECK (lib.presets.size() == 50);
    std::set<std::string> ids;
    for (const auto& p : lib.presets)
    {
        ids.insert (p.id);
        NEAR (referenceLevel (p.tone), 0.0, 1e-9);
        // Club and hip-hop goals carry more low end than the mids; every goal rolls off the air.
        CHECK (p.tone[(size_t) 10] > p.tone[(size_t) 17] - 2);   // 100 Hz vs 1 kHz
        CHECK (p.tone[(size_t) 29] < p.tone[(size_t) 17]);       // 16 kHz under 1 kHz
        CHECK (p.loudness >= -14 && p.loudness <= -5);
    }
    CHECK (ids.size() == lib.presets.size());
    CHECK (lib.find ("house/balanced") != nullptr);
}

TEST ("spectrum: pink noise reads flat on the third-octave scale")
{
    const auto s = test::pink (0.3, 8, 48000, 11);
    const auto a = analyseSpectrum (s.left.data(), s.right.data(), s.size(), 48000);
    CHECK (a.valid);
    const auto tone = normalised (a.total);
    for (int t = 0; t < kThirds; ++t)
        if (const double f = thirdCentre (t); f >= 50 && f <= 12000)
            NEAR (tone[(size_t) t], 0.0, 1.5);
    // Independent channels: side and mid carry the same power.
    NEAR (a.side[17] - a.mid[17], 0.0, 1.0);
}

TEST ("assistant: the fitted EQ undoes a known tilt within half a dB")
{
    ThirdCurve target {}, measured {};
    for (int t = 0; t < kThirds; ++t)
    {
        const double f = thirdCentre (t);
        target[(size_t) t] = 0;
        // A mix 5 dB heavy around 250 Hz and 4 dB dull above 8 kHz.
        measured[(size_t) t] = 7 * std::exp (-2.77 * std::pow (std::log2 (f / 250) / 1.2, 2)) - 6 * (f > 8000 ? 1 : f > 4000 ? std::log2 (f / 4000) : 0);
    }
    measured = normalised (measured);
    target = normalised (target);
    const auto bands = fitEq (measured, target, 48000);
    double err = 0, count = 0, before = 0;
    for (int t = 0; t < kThirds; ++t)
    {
        const double f = thirdCentre (t);
        if (f < 60 || f > 12000)
            continue;
        double eq = 0;
        for (size_t b = 0; b < (size_t) kEqBands; ++b)
            if (kBandTypes[b] != BandType::lowCut)
                eq += bandResponseDb (kBandTypes[b], bands[b].freq, bands[b].gain, bands[b].q, f, 48000);
        // The assistant moves 60 % of the way outside the goal's range, at most +3 / -4 dB.
        const double e = target[(size_t) t] - measured[(size_t) t], dead = Library::tolerance (t);
        const double want = std::clamp (0.6 * (e > 0 ? std::max (0.0, e - dead) : std::min (0.0, e + dead)), -4.0, 3.0);
        err += (eq - want) * (eq - want);
        before += want * want;
        ++count;
    }
    CHECK (std::sqrt (err / count) < 0.6);
    CHECK (std::sqrt (before / count) > 0.4);
}

TEST ("assistant: analyse, suggest and solve the demo loop to exactly -7 LUFS short-term")
{
    const auto section = demoSection (48000, 12);
    const auto a = analyseSection (section);
    CHECK (a.spectrum.valid);
    CHECK (a.maxShortTerm < -10 && a.maxShortTerm > -30);
    CHECK (a.psr > 6);
    const auto* goal = library().find ("house/balanced");
    CHECK (goal != nullptr);
    const auto s = suggest (a, *goal, ChainSettings {}, Locks {});
    CHECK (s.sideDb[0] == kSideMonoDb);
    CHECK (s.glueAmount > 0 && s.glueAmount < 1);
    const auto solved = solveGain (section, s, -7);
    CHECK (solved.reached);
    NEAR (solved.achieved, -7, 0.1);
    auto settled = s;
    settled.gainDb = solved.gainDb;
    NEAR (masterLoudness (section, settled), -7, 0.1);
}

TEST ("assistant: locked modules keep their settings")
{
    const auto section = demoSection (44100, 6);
    const auto a = analyseSection (section);
    ChainSettings current;
    current.punch = 0.77;
    current.sideDb = { 1, 2, 3, 4 };
    Locks locks;
    locks.punch = locks.stereo = true;
    const auto s = suggest (a, *library().find ("pop/balanced"), current, locks);
    CHECK (s.punch == 0.77);
    CHECK (s.sideDb == current.sideDb);
}

TEST ("assistant: ten smart presets, at most three of one family")
{
    const auto a = analyseSection (demoSection (48000, 8));
    const auto smart = rankPresets (a, library(), 10);
    CHECK (smart.size() == 10);
    std::map<std::string, int> perFamily;
    for (const auto& id : smart)
        ++perFamily[library().find (id)->family];
    for (const auto& [f, n] : perFamily)
        CHECK (n <= 3);
}

TEST ("assistant: without an analysis a goal leaves the width alone and only folds the lows to mono")
{
    const SectionAnalysis none;
    const auto s = suggest (none, *library().find ("house/balanced"), ChainSettings {}, Locks {});
    CHECK (s.sideDb[0] == kSideMonoDb);
    CHECK (s.sideDb[1] == 0 && s.sideDb[2] == 0 && s.sideDb[3] == 0);
    for (size_t b = 1; b < (size_t) kEqBands; ++b)
        CHECK (s.bands[b].gain == 0);
}

TEST ("sound: the fixed loudness beat retains its PSR with less peak reduction")
{
    auto input = lab::beat (1);
    const Section section { input.left, input.right, lab::rate };
    auto s = lab::isolated();
    s.gainDb = solveGain (section, s, -13).gainDb;
    const auto out = lab::process (std::move (input), s);
    const auto m = measure (out.audio.left.data(), out.audio.right.data(), out.audio.size(), lab::rate);
    NEAR (m.maxShortTerm, -13, 0.06);
    NEAR (m.truePeak - m.maxShortTerm, 11.95, 0.12);
    CHECK (out.meters.limitGrDb < 6.6);
}

TEST ("sound: the second EQ fit corrects a persistent broad excess")
{
    auto input = test::pink (0.25, 6, 48000, 71);
    Section section { std::move (input.left), std::move (input.right), 48000 };
    const auto a = analyseSection (section);
    Preset goal = *library().find ("house/balanced");
    goal.tone = a.tone;
    for (int t = 0; t < kThirds; ++t)
    {
        const double octaves = std::log2 (thirdCentre (t) / 2500);
        goal.tone[(size_t) t] -= 5 * std::exp (-2.77 * octaves * octaves / 2.25);
    }
    goal.tone = normalised (goal.tone);
    auto s = lab::isolated();
    s.eqOn = true;
    s.bands = fitEq (a.tone, goal.tone, section.sampleRate);
    const auto result = tailor (section, a, goal, s, -18, true);
    const auto tone = masterTone (section, result.settings);
    double excess = 0;
    for (size_t t = 19; t <= 23; ++t) // five thirds centred at 2.5 kHz
        excess += (tone[t] - goal.tone[t]) / 5;
    CHECK (std::abs (excess) < 1.52);
}

TEST ("sound: the second EQ fit fills a broad midrange dip and takes out upper bass")
{
    auto input = test::pink (0.25, 6, 48000, 127);
    const Section section { std::move (input.left), std::move (input.right), 48000 };
    const auto a = analyseSection (section);
    Preset goal = *library().find ("house/balanced");
    goal.tone = a.tone;
    for (int t = 0; t < kThirds; ++t)
    {
        const double f = thirdCentre (t);
        goal.tone[(size_t) t] += 5 * std::exp (-2.77 * std::pow (std::log2 (f / 500), 2))
                              - 5 * std::exp (-2.77 * std::pow (std::log2 (f / 160), 2));
    }
    goal.tone = normalised (goal.tone);
    auto s = lab::isolated();
    s.eqOn = true;
    s.bands = fitEq (a.tone, goal.tone, section.sampleRate);
    const auto result = tailor (section, a, goal, s, -18, true);
    const auto tone = masterTone (section, result.settings);
    double bass = 0, dip = 0;
    for (size_t t = 8; t <= 10; ++t) // 126–200 Hz and 398–631 Hz
    {
        bass += (tone[t] - goal.tone[t]) / 3;
        dip += (goal.tone[t + 5] - tone[t + 5]) / 3;
    }
    CHECK (std::abs (bass) < 1.9);
    CHECK (std::abs (dip) < 2.2);
    for (const auto& band : result.settings.bands)
        CHECK (band.gain >= -4 && band.gain <= 3);
}

TEST ("assistant: PUNCH allows for contrast lost at the target, only with an analysed mix and an unlocked LIMIT")
{
    SectionAnalysis a;
    a.psr = 14;
    Preset goal = *library().find ("house/balanced");
    const auto punch = [&] (Locks locks) { return suggest (a, goal, ChainSettings {}, locks).punch; };
    NEAR (punch ({}), 0.05, 0.001);
    a.spectrum.valid = true;
    NEAR (punch ({}), 0.25, 0.001); // 7.5 dB to lose, capped at 20 extra points
    Locks locked;
    locked.limit = true;
    NEAR (punch (locked), 0.05, 0.001);
    goal.loudness = -12;
    NEAR (punch ({}), 0.05, 0.001);
    goal.loudness = -7;
    a.psr = 9;
    NEAR (punch ({}), 0.30, 0.001); // a dense input loses only 2.5 dB
}

TEST ("assistant: only a bright, loud fit arms the presence bell and EQ lock preserves it")
{
    auto input = test::pink (0.25, 4, 48000, 234);
    const Section section { std::move (input.left), std::move (input.right), 48000 };
    const auto a = analyseSection (section);
    auto goal = *library().find ("house/balanced");
    auto s = lab::isolated();
    s.eqOn = true;
    s.drive = goal.drive;
    s.ceilingDb = goal.ceiling;
    for (auto& b : s.bands)
        b.on = false;
    goal.tone = a.tone;
    NEAR (tailor (section, a, goal, s, -7, true).settings.presenceRatio, 0, 1e-9);
    for (size_t t = 22; t <= 24; ++t)
        goal.tone[t] -= 6;
    const auto bright = tailor (section, a, goal, s, -8, true);
    CHECK (bright.settings.presenceRatio > 0.1 && bright.settings.presenceRatio < 0.6);
    CHECK (bright.solution.reached);
    NEAR (masterLoudness (section, bright.settings), -8, 0.1);
    NEAR (tailor (section, a, goal, s, -10, true).settings.presenceRatio, 0, 1e-9);
    Locks keep;
    keep.eq = true;
    NEAR (suggest (a, goal, bright.settings, keep).presenceRatio, bright.settings.presenceRatio, 1e-9);
    NEAR (suggest (a, goal, bright.settings, {}).presenceRatio, 0, 1e-9);
}
