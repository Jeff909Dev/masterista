#include "../src/analysis/Assistant.h"
#include "../src/analysis/Profiles.h"
#include "../src/analysis/Warmth.h"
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

TEST ("assistant: club width and PUNCH respond to an upper bass surplus with limited headroom")
{
    SectionAnalysis a;
    a.spectrum.valid = true;
    a.psr = 13;
    a.side = { -30, -12, 1, 0 };
    auto goal = *library().find ("house/balanced");
    CHECK (goal.usesClubCurve && ! library().find ("streaming/balanced")->usesClubCurve);
    a.tone = goal.tone;
    const auto fit = [&] (Locks locks = {}) { return suggest (a, goal, ChainSettings {}, locks); };
    NEAR (fit().sideDb[2], -4.5, 0.001);
    NEAR (fit().sideDb[3], -3, 0.001);
    NEAR (fit().punch, 0.28, 0.001);
    for (size_t t = 7; t <= 10; ++t)
        a.tone[t] += 5;
    NEAR (fit().punch, 0.43, 0.001);
    Locks keep;
    keep.eq = true;
    NEAR (fit (keep).punch, 0.28, 0.001);
    keep.eq = false;
    keep.limit = true;
    NEAR (fit (keep).punch, 0.10, 0.001);
    a.psr = 9;
    NEAR (fit().punch, 0.30, 0.001);
    a.psr = 13;
    goal.usesClubCurve = false;
    NEAR (fit().punch, 0.28, 0.001);
    NEAR (fit().sideDb[2], -3, 0.001);
    goal.usesClubCurve = true;
    for (size_t t = 4; t <= 6; ++t)
        a.tone[t] += 5;
    NEAR (fit().punch, 0.28, 0.001);
}

TEST ("assistant: club fit separates a 2 kHz hole from excess presence and air")
{
    auto input = test::pink (0.25, 4, 48000, 577);
    const Section section { std::move (input.left), std::move (input.right), 48000 };
    const auto a = analyseSection (section);
    auto goal = *library().find ("house/balanced");
    auto s = lab::isolated (0.5);
    s.drive = 0.45;
    s.ceilingDb = goal.ceiling;
    s.gainDb = solveGain (section, s, -7).gainDb;
    goal.tone = masterTone (section, s);
    goal.tone[20] += 10;
    goal.tone[21] += 5;
    for (size_t t = 22; t < kThirds; ++t)
        goal.tone[t] -= t >= 28 ? 5 : 2;
    goal.tone = normalised (goal.tone);
    const auto club = tailor (section, a, goal, s, -7, true);
    goal.usesClubCurve = false;
    const auto control = tailor (section, a, goal, s, -7, true);
    CHECK (club.solution.reached && control.solution.reached);
    NEAR (10 * std::log10 (club.settings.presenceRatio / control.settings.presenceRatio), -1, 0.01);
    NEAR (club.settings.bands.back().freq, 8000, 1);
    NEAR (club.settings.bands.back().gain, -4, 0.01);
    const auto before = masterTone (section, control.settings);
    const auto after = masterTone (section, club.settings);
    CHECK (after[20] - before[20] > 0.5);
    CHECK (after[21] - before[21] > 0.8);
    CHECK (after[24] - before[24] < -0.8);
    CHECK (after[28] - before[28] < -1);
    const auto locked = tailor (section, a, goal, club.settings, -8, false);
    NEAR (locked.settings.presenceRatio, club.settings.presenceRatio, 1e-9);
    NEAR (locked.settings.bands[2].freq, 2200, 1);
}

TEST ("assistant: club fit preserves the shoulders of a 158 Hz cut and focuses a broad presence cut")
{
    auto input = test::pink (0.25, 4, 48000, 301);
    const Section section { std::move (input.left), std::move (input.right), 48000 };
    const auto a = analyseSection (section);
    auto goal = *library().find ("tech-house/dynamic-open");
    auto s = lab::isolated (0.5);
    s.drive = 0.45;
    s.ceilingDb = goal.ceiling;
    s.punchOn = true;
    s.punch = 0.4;
    goal.tone = a.tone;
    for (size_t t = 0; t <= 10; ++t)
        goal.tone[t] -= t == 9 ? 9 : t >= 7 ? 5 : 2;
    for (size_t t = 20; t <= 27; ++t)
        goal.tone[t] -= t == 23 ? 6 : 3;
    goal.tone = normalised (goal.tone);
    for (double target : { -8., -6. })
    {
        const auto fit = tailor (section, a, goal, s, target, true);
        CHECK (fit.solution.reached);
        const auto& bass = fit.settings.bands[3];
        const auto& presence = fit.settings.bands[4];
        NEAR (bass.freq, 158, 1);
        NEAR (bass.q, target == -8 ? 3 : 2, 0.01);
        NEAR (bass.gain, -3.3, 0.1);
        NEAR (presence.freq, 4300, 1);
        NEAR (presence.q, 1.35, 0.01);
        CHECK (presence.gain < -2.5);
        NEAR (fit.settings.presenceRatio, 0.44, 0.01);
    }
}

TEST ("assistant: club low mids follow a dip without lifting its balanced upper neighbour")
{
    auto input = test::pink (0.25, 4, 48000, 540);
    const Section section { std::move (input.left), std::move (input.right), 48000 };
    const auto a = analyseSection (section);
    auto s = lab::isolated (0.5);
    s.drive = 0.45;
    s.ceilingDb = -0.5;
    s.gainDb = solveGain (section, s, -8).gainDb;
    const auto flat = masterTone (section, s);
    for (bool broad : { true, false })
    {
        auto goal = *library().find ("house/balanced");
        goal.tone = flat;
        goal.tone[13] += 4;
        goal.tone[broad ? 14 : 17] += 6;
        goal.tone[broad ? 15 : 16] += 4;
        goal.tone = normalised (goal.tone);
        const auto fit = tailor (section, a, goal, s, -8, true);
        goal.usesClubCurve = false;
        const auto control = tailor (section, a, goal, s, -8, true);
        CHECK (fit.solution.reached && control.solution.reached);
        if (broad)
        {
            NEAR (fit.settings.bands[2].freq, 501, 1);
            NEAR (fit.settings.bands[2].gain - control.settings.bands[2].gain, 0.3, 0.01);
        }
        else
        {
            NEAR (control.settings.bands[3].freq, 1000, 1);
            NEAR (fit.settings.bands[3].freq, 794, 1);
            NEAR (fit.settings.bands[3].gain, control.settings.bands[3].gain, 0.01);
        }
    }
}

TEST ("verdict: measured output is the real chain with the rounded gain, including the settling pass")
{
    const auto section = demoSection (44100, 4);
    const auto a = analyseSection (section);
    const auto& goal = *library().find ("house/balanced");
    std::set<FitStage> stages;
    const auto result = tailor (section, a, goal, suggest (a, goal, {}, {}), -7, true,
                                [&] (FitStage stage, int) { stages.insert (stage); });
    CHECK (stages.size() == 3);
    const auto direct = tailor (section, a, goal, result.settings, -7, false, {}, true);
    CHECK (direct.measured.tone == result.measured.tone);
    CHECK (direct.measured.truePeak == result.measured.truePeak);
    CHECK (direct.measured.maxShortTerm == result.measured.maxShortTerm);
    NEAR (result.measured.psr, result.measured.truePeak - result.solution.achieved, 1e-10);
}

TEST ("verdict: cap, sparse mix, lock and edits have different evidence")
{
    Preset goal;
    SectionAnalysis mix;
    MasterMeasurement m;
    ChainSettings s;
    s.bands[1] = { true, 80, 3, 0.7 };
    CHECK (! assessMaster (m, mix, goal, s, {}).worst);
    const auto flat = m;
    for (size_t t = 3; t <= 5; ++t)
        m.tone[t] = mix.tone[t] = -10;
    const auto v = assessMaster (m, mix, goal, s, {});
    CHECK (v.master.toneMatch > 0 && v.master.toneMatch < 100);
    CHECK (v.worst && v.worst->cause == "limit" && v.worst->band == 2 && v.worst->excessDb < 0);
    s.bands[1].gain = 1;
    CHECK (assessMaster (m, mix, goal, s, {}).worst->cause == "sparse");
    m.eqLocked = true;
    CHECK (assessMaster (m, mix, goal, s, {}).worst->cause == "locked");
    CHECK (assessMaster (m, mix, goal, s, flat).worst->cause == "edit");
    CHECK (assessMaster (m, mix, goal, s, m).worst->cause == "locked");
}

TEST ("a missed AUTO goal offers the first quieter stop that the capture can actually reach")
{
    auto section = demoSection (24000, 4);
    for (auto* channel : { &section.left, &section.right })
        for (auto& sample : *channel)
            sample *= 0.1f;
    const auto a = analyseSection (section);
    const auto& goal = *library().find ("house/balanced");
    auto s = suggest (a, goal, {}, {});
    s.gainDb = 30;
    s.drive = 0;
    // Calibrate the quiet source so the highest gain falls short of a club goal.
    const auto scale = (float) fromDb (-8.4 - masterLoudness (section, s));
    for (auto* channel : { &section.left, &section.right })
        for (auto& sample : *channel)
            sample *= scale;
    const auto mix = analyseSection (section);
    const auto result = tailor (section, mix, goal, s, -6, false);
    CHECK (! result.solution.reached);
    const auto fallback = result.measured.reachableTarget;
    CHECK (fallback && *fallback < -6);
    if (fallback)
    {
        const auto verified = tailor (section, mix, goal, s, *fallback, false);
        CHECK (verified.solution.reached);
        CHECK (verified.measured.truePeak <= verified.measured.ceiling + 0.1);
        CHECK (! verified.measured.reachableTarget);
    }
    NEAR (result.measured.maxShortTerm, masterLoudness (section, result.settings), 1e-8);
}

TEST ("a locked LIMIT in bypass still fits the other stages and leaves its stored gain alone")
{
    const auto section = demoSection (24000, 4);
    const auto mix = analyseSection (section);
    const auto& goal = *library().find ("house/balanced");
    auto settings = suggest (mix, goal, {}, {});
    settings.limitOn = false;
    settings.gainDb = 17.9;
    int passes = 0;
    const auto fit = tailor (section, mix, goal, settings, -7, true, [&] (FitStage, int pass) { passes += pass > 0; });
    CHECK (passes == 2);
    CHECK (fit.solution.gainDb == settings.gainDb);
    CHECK (! fit.measured.reachableTarget);
    auto dry = fit.settings;
    dry.gainDb = 0;
    dry.drive = 0;
    NEAR (fit.measured.maxShortTerm, masterLoudness (section, dry), 1e-8);
}

TEST ("WARMTH: each bell arms only outside the club's middle half, sized by the gap it measured")
{
    // A master with a loud edge and loud hits, its body short at 398 and 501 Hz (Mix A's House – Balanced).
    const auto a = fitWarmth ({ .edgeRms = -34.92, .edgeHits = -23.21, .body = -1.547, .third398 = -1.856, .third501 = -1.840 });
    CHECK (a[0] == (Bell { 4600, -2.6, 1.15 }));
    CHECK (a[1] == (Bell { 430, 2.1, 1.35 }));
    // Hits loud enough to cap the cut; 501 Hz already full, so the lift centres lower (Mix B's).
    const auto b = fitWarmth ({ .edgeRms = -35.12, .edgeHits = -22.89, .body = -0.912, .third398 = -2.46, .third501 = 0.539 });
    CHECK (b[0] == (Bell { 4600, -2.7, 1.15 }));
    CHECK (b[1] == (Bell { 350, 1.5, 1.35 }));
    // Loud hits on a quiet edge, or a loud edge without loud hits: no cut.
    CHECK (fitWarmth ({ .edgeRms = -36, .edgeHits = -23 })[0].gain == 0);
    CHECK (fitWarmth ({ .edgeRms = -34, .edgeHits = -25.5 })[0].gain == 0);
    // A short body with a full 398 Hz third, or a body inside the middle half: no lift.
    CHECK (fitWarmth ({ .body = -0.6, .third398 = -1.0, .third501 = -2 })[1] == kFlatWarmth[1]);
    CHECK (fitWarmth ({ .body = -0.3, .third398 = -2.0, .third501 = -2 })[1] == kFlatWarmth[1]);
    // The lift stops at 2.25 dB, which reads 2.2 at a tenth (ties to even).
    NEAR (fitWarmth ({ .body = -3, .third398 = -3, .third501 = -3 })[1].gain, 2.2, 1e-12);
    CHECK (fitWarmth ({}) == kFlatWarmth);
}

TEST ("WARMTH: the reading is the same at any level and hears the edge's hits apart from its average")
{
    constexpr double rate = 44100;
    const auto x = test::pink (0.2, 12, rate, 77);
    const auto read = [] (const test::Stereo& s) { return readWarmth (s.left.data(), s.right.data(), s.size(), rate); };
    const auto plain = read (x);
    auto twice = x;
    for (auto* channel : { &twice.left, &twice.right })
        for (auto& v : *channel)
            v *= 2;
    const auto louder = read (twice);
    NEAR (louder.edgeRms, plain.edgeRms, 1e-6);
    NEAR (louder.edgeHits, plain.edgeHits, 1e-6);
    NEAR (louder.body, plain.body, 1e-9);
    NEAR (plain.body, 0, 0.3);   // pink noise is flat on the goals' scale
    // A 10 ms burst at 4.5 kHz every half second: the hits rise far more than the average.
    auto bursts = x;
    for (int i = 0; i < bursts.size(); ++i)
        if (i % (int) (rate / 2) < (int) (rate / 100))
        {
            const auto burst = (float) (0.3 * std::sin (2 * std::numbers::pi * 4500 * i / rate));
            bursts.left[(size_t) i] += burst;
            bursts.right[(size_t) i] += burst;
        }
    const auto bright = read (bursts);
    CHECK (bright.edgeHits - plain.edgeHits > bright.edgeRms - plain.edgeRms + 3);
}

TEST ("assistant: WARMTH's bells come from the master without them, then the gain is solved with them")
{
    constexpr double rate = 44100;
    auto x = test::pink (0.2, 12, rate, 91);
    for (int i = 0; i < x.size(); ++i)
        if (i % (int) (rate / 2) < (int) (rate / 100))
        {
            const auto burst = (float) (0.4 * std::sin (2 * std::numbers::pi * 4500 * i / rate));
            x.left[(size_t) i] += burst;
            x.right[(size_t) i] += burst;
        }
    const Section section { std::move (x.left), std::move (x.right), rate };
    const auto mix = analyseSection (section);
    auto goal = *library().find ("house/balanced");
    goal.tone = mix.tone;   // nothing for the EQ to do: only WARMTH acts
    auto s = suggest (mix, goal, {}, {});
    CHECK (s.warmthBells == kFlatWarmth && s.warmth == 0);
    const auto plain = tailor (section, mix, goal, s, -9, true);
    s.warmth = 0.6;
    const auto warm = tailor (section, mix, goal, s, -9, true);
    CHECK (plain.settings.warmthBells == warm.settings.warmthBells);
    CHECK (warm.settings.warmthBells[0].gain <= -1.1);
    CHECK (warm.solution.reached);
    CHECK (std::abs (warm.settings.gainDb - plain.settings.gainDb) >= 0.01);
    NEAR (masterLoudness (section, warm.settings), -9, 0.1);
    // A goal applied again keeps the amount and refits the bells; EQ's lock keeps the bells too.
    const auto again = suggest (mix, goal, warm.settings, {});
    NEAR (again.warmth, 0.6, 1e-12);
    CHECK (again.warmthBells == kFlatWarmth);
    CHECK (tailor (section, mix, goal, again, -9, true).settings.warmthBells == warm.settings.warmthBells);
    Locks keep;
    keep.eq = true;
    CHECK (suggest (mix, goal, warm.settings, keep).warmthBells == warm.settings.warmthBells);
}
