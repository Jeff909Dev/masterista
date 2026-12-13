#include "../src/dsp/Filters.h"
#include "../src/dsp/Loudness.h"
#include "../src/dsp/MasterChain.h"
#include "Signals.h"
#include "SoundLab.h"
#include "Test.h"

using namespace mst;

namespace
{
    double integratedOf (const test::Stereo& s, double rate)
    {
        return measure (s.left.data(), s.right.data(), s.size(), rate).integrated;
    }

    ChainSettings neutral()
    {
        ChainSettings s;
        const std::array<double, kEqBands> freqs { 20, 100, 250, 800, 2500, 5000, 10000 };
        for (size_t b = 0; b < (size_t) kEqBands; ++b)
            s.bands[b] = { b != 0, freqs[b], 0, 0.7 };
        s.punch = 0;
        s.glueAmount = 0;
        s.stereoOn = false;
        s.sideDb = { 0, 0, 0, 0 };
        s.gainDb = 0;
        s.drive = 0;
        s.ceilingDb = -0.1;
        return s;
    }

    test::Stereo run (MasterChain& chain, test::Stereo in, const ChainSettings& s, int block)
    {
        ChainMeters m;
        for (int i = 0; i < in.size(); i += block)
        {
            const int k = std::min (block, in.size() - i);
            chain.process (in.left.data() + i, in.right.data() + i, k, s, m);
        }
        return in;
    }
}

TEST ("K-weighting at 48 kHz matches BS.1770")
{
    const auto k = kWeighting (48000);
    NEAR (k[0].b0, 1.53512485958697, 1e-12);
    NEAR (k[0].b1, -2.69169618940638, 1e-12);
    NEAR (k[0].b2, 1.19839281085285, 1e-12);
    NEAR (k[0].a1, -1.69065929318241, 1e-12);
    NEAR (k[0].a2, 0.73248077421585, 1e-12);
    NEAR (k[1].a1, -1.99004745483398, 1e-12);
    NEAR (k[1].a2, 0.99007225036621, 1e-12);
}

TEST ("loudness: EBU Tech 3341 case 1, a -23 dBFS 1 kHz sine reads -23 LUFS")
{
    for (const double rate : { 44100.0, 48000.0, 96000.0 })
    {
        const auto s = test::sine (1000, std::pow (10.0, -23 / 20.0), 20, rate);
        NEAR (integratedOf (s, rate), -23.0, 0.1);
    }
}

TEST ("loudness: a 0 dBFS 997 Hz sine in one channel reads -3.01 LUFS")
{
    auto s = test::sine (997, 1.0, 10, 48000);
    std::fill (s.right.begin(), s.right.end(), 0.0f);
    NEAR (integratedOf (s, 48000), -3.01, 0.05);
}

TEST ("loudness: gating ignores silence (Tech 3341 case 5 shape)")
{
    // 20 s at -26, 20 s of silence, 20 s at -20: the silence never counts, the quieter part is gated
    // relative to the louder. Expected value from the EBU suite's case 3/4 family.
    test::Stereo s;
    const auto a = test::sine (1000, std::pow (10.0, -36 / 20.0), 10, 48000);
    const auto b = test::sine (1000, std::pow (10.0, -23 / 20.0), 60, 48000);
    const auto c = test::sine (1000, std::pow (10.0, -36 / 20.0), 10, 48000);
    for (const auto* part : { &a, &b, &c })
    {
        s.left.insert (s.left.end(), part->left.begin(), part->left.end());
        s.right.insert (s.right.end(), part->right.begin(), part->right.end());
    }
    NEAR (integratedOf (s, 48000), -23.0, 0.1);
}

TEST ("true peak: a sine at a quarter of the rate, sampled 45 degrees off its peaks, reads 0 dBTP")
{
    const auto s = test::sine (12000, 1.0, 1, 48000, std::numbers::pi / 4);
    float samplePeak = 0;
    for (auto v : s.left)
        samplePeak = std::max (samplePeak, std::abs (v));
    NEAR (toDb (samplePeak), -3.01, 0.05);
    const auto loud = measure (s.left.data(), s.right.data(), s.size(), 48000);
    NEAR (loud.truePeak, 0.0, 0.25);
}

TEST ("EQ: the SVF bands answer exactly as the response the UI draws")
{
    constexpr double rate = 48000;
    const std::array<std::tuple<BandType, double, double, double>, 5> bands { {
        { BandType::bell, 1000, 6, 1.0 }, { BandType::lowShelf, 120, -4, 0.7 }, { BandType::highShelf, 8000, 3, 0.7 },
        { BandType::lowCut, 40, 0, 0.7 }, { BandType::bell, 3000, -5, 2.5 },
    } };
    for (const auto& [type, f0, gain, q] : bands)
        for (const double f : { 50.0, 200.0, 1000.0, 3000.0, 9000.0 })
        {
            Svf svf;
            svf.set (type, f0, gain, q, rate);
            // RMS against RMS: a sampled sine's peaks miss its crest by up to 0.17 dB at these rates.
            double out = 0, in = 0;
            const int n = (int) rate;
            for (int i = 0; i < n; ++i)
            {
                const double x = std::sin (2 * std::numbers::pi * f * i / rate);
                const double y = svf.process (x);
                if (i > n / 2)
                {
                    out += y * y;
                    in += x * x;
                }
            }
            NEAR (10 * std::log10 (out / in), bandResponseDb (type, f0, gain, q, f, rate), 0.02);
        }
}

TEST ("chain: latency is constant and an impulse comes out exactly that late")
{
    MasterChain chain;
    chain.prepare (48000, 512);
    const int latency = chain.latency();
    CHECK (latency > 0 && latency < 200);
    test::Stereo in;
    in.left.assign (4096, 0.0f);
    in.right.assign (4096, 0.0f);
    in.left[100] = in.right[100] = 0.5f;
    auto s = neutral();
    s.eqOn = false;
    chain.snapTo (s);
    const auto out = run (chain, in, s, 512);
    int at = 0;
    for (int i = 0; i < out.size(); ++i)
        if (std::abs (out.left[(size_t) i]) > std::abs (out.left[(size_t) at]))
            at = i;
    CHECK (at == 100 + latency);
}

TEST ("chain: neutral settings leave a mix as it was, only delayed")
{
    MasterChain chain;
    chain.prepare (48000, 512);
    auto s = neutral();
    chain.snapTo (s);
    const auto in = test::pink (0.25, 4, 48000);
    const auto out = run (chain, in, s, 512);
    const int latency = chain.latency();
    double err = 0, sig = 0;
    for (int i = 48000; i < in.size() - latency; ++i)
    {
        const double d = out.left[(size_t) (i + latency)] - in.left[(size_t) i];
        err += d * d;
        sig += (double) in.left[(size_t) i] * in.left[(size_t) i];
    }
    // The 20 Hz low cut and the oversampler's filters are all that may differ.
    CHECK (10 * std::log10 (err / sig) < -30);
}

TEST ("chain: rapid LIMIT reversals null against aligned unity and continuously limited paths")
{
    const auto input = test::pink (0.32, 1, lab::rate, 37);
    auto s = neutral();
    s.ceilingDb = -0.5;
    const auto dry = lab::process (input, s);
    CHECK (dry.meters.limitGrDb == 0);
    s.gainDb = 24.6;
    s.drive = 0.35;
    const auto wet = lab::process (input, s);
    CHECK (wet.meters.limitGrDb > 1);
    for (int block : { 32, 512, 2048 })
    {
        MasterChain chain;
        chain.prepare (lab::rate, block);
        s.limitOn = false;
        chain.snapTo (s);
        auto x = input;
        ChainMeters meters;
        Smoothed mix;
        mix.prepare (lab::rate, 20);
        double error = 0;
        for (int i = 0; i < x.size(); i += block)
        {
            const int n = std::min (block, x.size() - i);
            s.limitOn = (i / block) % 2 != 0;
            chain.process (x.left.data() + i, x.right.data() + i, n, s, meters);
            mix.target = s.limitOn ? 1 : 0;
            for (int j = i; j < i + n; ++j)
            {
                const double m = mix.next();
                const auto k = (size_t) j;
                const double l = m * wet.audio.left[k] + (1 - m) * dry.audio.left[k];
                const double r = m * wet.audio.right[k] + (1 - m) * dry.audio.right[k];
                error = std::max ({ error, std::abs (x.left[k] - l), std::abs (x.right[k] - r) });
            }
        }
        CHECK (error < 1e-7);
    }
}

TEST ("chain: the limiter holds the true-peak ceiling with 18 dB of gain")
{
    MasterChain chain;
    chain.prepare (44100, 512);
    auto s = neutral();
    s.gainDb = 18;
    s.ceilingDb = -1;
    chain.snapTo (s);
    auto in = test::pink (0.3, 6, 44100, 7);
    const auto kick = test::sine (55, 0.6, 6, 44100);
    for (int i = 0; i < in.size(); ++i)
        if ((i / 11025) % 2 == 0)
        {
            in.left[(size_t) i] += kick.left[(size_t) i];
            in.right[(size_t) i] += kick.right[(size_t) i];
        }
    const auto out = run (chain, in, s, 512);
    float samplePeak = 0;
    for (int i = 0; i < out.size(); ++i)
        samplePeak = std::max ({ samplePeak, std::abs (out.left[(size_t) i]), std::abs (out.right[(size_t) i]) });
    CHECK (toDb (samplePeak) <= -1.0 + 1e-3);
    const auto loud = measure (out.left.data(), out.right.data(), out.size(), 44100);
    CHECK (loud.truePeak <= -1.0 + 0.3);
}

TEST ("chain: the same input gives the same output whatever the host's block size")
{
    auto s = neutral();
    s.bands[3].gain = 4;
    s.punch = 0.5;
    s.stereoOn = true;
    s.glueAmount = 0.6;
    s.glueRef = -18;
    s.sideDb = { -12, -2, 2, 3 };
    s.gainDb = 10;
    s.drive = 0.4;
    const auto in = test::pink (0.2, 3, 48000, 3);
    MasterChain a, b;
    a.prepare (48000, 4096);
    b.prepare (48000, 4096);
    a.snapTo (s);
    b.snapTo (s);
    const auto x = run (a, in, s, 64);
    const auto y = run (b, in, s, 517);
    double worst = 0;
    for (int i = 0; i < in.size(); ++i)
        worst = std::max (worst, (double) std::abs (x.left[(size_t) i] - y.left[(size_t) i]));
    CHECK (worst < 1e-5);
}

TEST ("chain: MONO on the LOW band removes the side under 150 Hz")
{
    MasterChain chain;
    chain.prepare (48000, 512);
    auto s = neutral();
    s.stereoOn = true;
    s.sideDb = { kSideMonoDb, 0, 0, 0 };
    chain.snapTo (s);
    // 60 Hz in the left channel only: all of it is side and mid in equal parts.
    auto in = test::sine (60, 0.5, 3, 48000);
    std::fill (in.right.begin(), in.right.end(), 0.0f);
    const auto out = run (chain, in, s, 512);
    double side = 0, mid = 0;
    for (int i = 96000; i < out.size(); ++i)
    {
        const double m = 0.5 * (out.left[(size_t) i] + out.right[(size_t) i]), sd = 0.5 * (out.left[(size_t) i] - out.right[(size_t) i]);
        mid += m * m;
        side += sd * sd;
    }
    CHECK (10 * std::log10 (side / mid) < -20);
}

TEST ("chain: STEREO at unity keeps the image (every band and the mid share one phase)")
{
    MasterChain chain;
    chain.prepare (48000, 512);
    auto s = neutral();
    s.stereoOn = true;
    chain.snapTo (s);
    auto in = test::pink (0.25, 3, 48000, 5);
    // Mostly mid with a little side: a real mix's image.
    for (int i = 0; i < in.size(); ++i)
        in.right[(size_t) i] = 0.8f * in.left[(size_t) i] + 0.2f * in.right[(size_t) i];
    const auto out = run (chain, in, s, 512);
    const auto sideOverMid = [] (const test::Stereo& x, int from)
    {
        double m = 0, sd = 0;
        for (int i = from; i < x.size(); ++i)
        {
            const double a = 0.5 * (x.left[(size_t) i] + x.right[(size_t) i]), b = 0.5 * (x.left[(size_t) i] - x.right[(size_t) i]);
            m += a * a;
            sd += b * b;
        }
        return 10 * std::log10 (sd / m);
    };
    NEAR (sideOverMid (out, 48000), sideOverMid (in, 48000), 0.2);
}

TEST ("sound: limiting sustained bass adds little ripple at 3, 6 and 9 dB of reduction")
{
    constexpr std::array<double, 3> drivenThd { -34.5, -27.5, -19.1 };
    constexpr std::array<double, 3> drivenImd { -26.0, -18.9, -9.5 };
    for (size_t i = 0; i < drivenThd.size(); ++i)
    {
        const double gr = 3.0 * (double) (i + 1);
        for (double drive : { 0., 0.35 })
        {
            const auto v = lab::distortion (gr, drive);
            NEAR (v.grBass, gr, 0.10);
            NEAR (v.grMid, gr, 0.10);
            NEAR (v.grImd, gr, 0.10);
            CHECK (v.bass < (drive == 0 ? -110 : drivenThd[i]));
            CHECK (v.mid < (drive == 0 ? -110 : drivenThd[i]));
            CHECK (v.imd < (drive == 0 ? -85 : drivenImd[i]));
        }
    }
}

TEST ("sound: DRIVE suppresses folded treble at both project rates")
{
    constexpr std::array<int, 3> freq { 5903, 10007, 14503 };
    constexpr std::array<double, 3> limit { -90, -80, -52 };
    for (int hz : { 44100, 48000 })
        for (size_t i = 0; i < freq.size(); ++i)
        {
            const auto v = lab::alias (hz, freq[i]);
            CHECK (v.db < limit[i]);
            CHECK (v.gr < 0.01);
        }
}

TEST ("sound: linked bass recovers between house kicks")
{
    constexpr std::array<double, 3> maxSwing { 2.58, 4.95, 7.65 };
    constexpr std::array<double, 3> minAt100 { -0.75, -1.55, -2.52 };
    for (size_t i = 0; i < maxSwing.size(); ++i)
    {
        const double gr = 3.0 * (double) (i + 1);
        const auto beat = lab::beatMetrics (gr);
        NEAR (beat.gr, gr, 0.1);
        CHECK (beat.swing < maxSwing[i]);
        CHECK (beat.at100 > minAt100[i]);
    }
}

TEST ("sound: PUNCH leaves steady bass clean and GLUE preserves its attack and recovery")
{
    const auto punch = lab::dynamics (true);
    CHECK (punch.bass < -105);
    CHECK (punch.onset > 4.5 && punch.onset < 6.5);
    CHECK (std::abs (punch.middle) < 0.15 && std::abs (punch.tail) < 0.15);
    const auto glue = lab::dynamics (false);
    CHECK (glue.bass < -50);
    NEAR (glue.onset, -2.1, 0.3);
    NEAR (glue.middle, -11.55, 0.3);
    NEAR (glue.tail, -10.0, 0.3);
    NEAR (glue.settled, -0.57, 0.15);
}

TEST ("sound: reconstructed treble bursts respect the selected ceiling")
{
    for (int hz : { 44100, 48000, 96000 })
    {
        const double error = lab::ceilingMargin (hz);
        CHECK (error <= 0.0 && error > -0.35);
    }
}

TEST ("sound: host delay and actual impulse alignment retain the original sample count")
{
    for (int hz : { 8000, 16000, 22050, 32000, 44100, 48000, 88200, 96000, 192000 })
        for (bool enabled : { false, true })
        {
            auto s = lab::isolated();
            s.limitOn = enabled;
            s.drive = 0.6;
            auto in = test::Stereo { std::vector<float> (2048), std::vector<float> (2048) };
            in.left[100] = in.right[100] = 0.1f;
            const auto out = lab::process (std::move (in), s, hz);
            CHECK (out.latency == 55 + (int) std::lround (0.0015 * hz));
            const auto& left = out.audio.left;
            CHECK (std::max_element (left.begin(), left.end()) - left.begin() == 100 + out.latency);
        }
}

TEST ("sound: sub crests down to 25 Hz stay linked across zero crossings")
{
    const auto s = lab::isolated();
    const double amplitude = lab::inputPeak (6, 0, s.ceilingDb);
    for (int hz : { 44100, 48000, 96000 })
        for (int f : { 25, 30, 35, 50 })
        {
            const auto out = lab::process (test::sine (f, amplitude, 2, hz), s, hz);
            NEAR (out.meters.limitGrDb, 6, 0.05);
            CHECK (lab::residualDb (out, hz, f) < -110);
            if (hz == lab::rate)
                CHECK (lab::onsetHarmonics (out, f) < (f == 50 ? -30.3 : -26.5));
        }
}

TEST ("sound: linked sub level recovers within 0.65 dB by 100 ms after a hard kick")
{
    const auto beat = lab::beatMetrics (9);
    NEAR (beat.gr, 9.0, 0.05);
    CHECK (beat.at100 > -0.65 && beat.at100 <= 0);
    CHECK (lab::beatMetrics (6).at100 > -0.30);
}

TEST ("sound: the presence bell leaves quiet tones alone and ignores bass cycles")
{
    auto s = lab::isolated (0.58);
    for (double bass : { 0., 0.28, 0.45 })
    {
        const auto quiet = lab::presenceMetrics (s, bass, 0.1);
        const auto middle = lab::presenceMetrics (s, bass, 0.2);
        const auto loud = lab::presenceMetrics (s, bass, 0.28);
        NEAR (quiet.gain, 0, 0.01);
        NEAR (middle.gain, -0.49, 0.03);
        NEAR (loud.gain, -1.5, 0.01);
        for (auto v : { quiet, middle, loud })
        {
            CHECK (v.sidebands < -100);
            CHECK (v.gr < 0.01);
        }
    }
    s.eqMix = 0.5;
    NEAR (lab::presenceMetrics (s, 0.28, 0.28).gain, -0.75, 0.01);
    s.eqMix = 0;
    NEAR (lab::presenceMetrics (s, 0.28, 0.28).gain, 0, 0.01);
    s.eqMix = 1;
    s.eqOn = false;
    NEAR (lab::presenceMetrics (s, 0.28, 0.28).gain, 0, 0.01);
    s.eqOn = true;
    s.limitOn = false;
    NEAR (lab::presenceMetrics (s, 0.28, 0.28).gain, 0, 0.01);
}

TEST ("sound: the presence detector compares both channels to the midrange and stays before the ceiling")
{
    const auto s = lab::isolated (0.58);
    auto signal = test::sine (4200, 0.4, 3, lab::rate);
    signal.right = test::sine (1000, 0.75, 3, lab::rate).right;
    const auto out = lab::process (std::move (signal), s);
    // The carrier on its own would ask for the full cut. The other channel
    // supplies enough midrange to put the pair below the target ratio.
    NEAR (lab::powerDb (lab::binPower (out.audio.left.data() + 2 * lab::rate, lab::rate, 4200) / 0.08), 0, 0.01);
    for (int hz : { 44100, 48000, 96000 })
        CHECK (lab::ceilingMargin (hz, 0.58) < -0.15);
    CHECK (lab::distortion (9, 0, 0.58).imd < -95);
    CHECK (lab::alias (44100, 5903, 0.58).db < -95);
}

TEST ("sound: the presence bell keeps timing and recovery across host block boundaries")
{
    const auto s = lab::isolated (0.58);
    auto x = test::sine (4200, 0.35, 2, lab::rate);
    for (int i = lab::rate; i < x.size(); ++i)
        x.right[(size_t) i] = x.left[(size_t) i] *= 0.2f;
    MasterChain a, b;
    a.prepare (lab::rate, 1024);
    b.prepare (lab::rate, 1024);
    a.snapTo (s);
    b.snapTo (s);
    CHECK (a.latency() == 127);
    const auto first = run (a, x, s, 64);
    const auto second = run (b, x, s, 517);
    double worst = 0;
    for (int i = 0; i < x.size(); ++i)
        worst = std::max (worst, (double) std::abs (first.left[(size_t) i] - second.left[(size_t) i]));
    CHECK (worst < 1e-5);
    const auto gain = [&] (int ms)
    {
        const int start = ms * lab::rate / 1000, n = lab::rate / 50;
        return lab::powerDb (lab::meanSquare (first.left.data() + start + a.latency(), n)
                             / lab::meanSquare (x.left.data() + start, n));
    };
    NEAR (gain (900), -1.5, 0.01);
    NEAR (gain (1450), 0, 0.01);
}

TEST ("WARMTH: at 0 the chain plays bit for bit as with flat bells, whatever the fit")
{
    auto s = neutral();
    s.punch = 0.3;
    s.glueOn = true;
    s.glueAmount = 0.4;
    s.stereoOn = true;
    s.sideDb = { -12, 0, -2, 1 };
    s.bands[3].gain = 1.5;
    s.gainDb = 9;
    s.drive = 0.25;
    s.ceilingDb = -0.5;
    auto fitted = s;
    fitted.warmthBells = { Bell { 4600, -2.6, 1.15 }, Bell { 430, 2.1, 1.35 } };
    const auto in = test::pink (0.3, 2, 48000, 11);
    MasterChain a, b;
    a.prepare (48000, 512);
    b.prepare (48000, 512);
    const auto flat = run (a, in, s, 512), zero = run (b, in, fitted, 512);
    CHECK (flat.left == zero.left && flat.right == zero.right);
}

TEST ("WARMTH: its bells play the knob's share of their gain, inside the EQ and apart from AMOUNT")
{
    auto s = lab::isolated();
    s.eqOn = true;
    for (auto& band : s.bands)
        band.on = false;
    s.warmthBells = { Bell { 4600, -2.6, 1.15 }, Bell { 430, 2.1, 1.35 } };
    const auto gainAt = [&] (double hz, double warmth, bool eqOn = true, double mix = 1)
    {
        auto t = s;
        t.warmth = warmth;
        t.eqOn = eqOn;
        t.eqMix = mix;
        const auto in = test::sine (hz, 0.1, 1.5, lab::rate);
        const auto out = lab::process (in, t).audio;
        const int from = lab::rate / 2, n = lab::rate;
        return lab::powerDb (lab::meanSquare (out.left.data() + from, n) / lab::meanSquare (in.left.data() + from, n));
    };
    const auto expected = [&] (double hz, double warmth)
    {
        double db = 0;
        for (const auto& bell : s.warmthBells)
            db += bandResponseDb (BandType::bell, bell.freq, bell.gain * warmth, bell.q, hz, lab::rate);
        return db;
    };
    for (const double hz : { 430.0, 1000.0, 4600.0 })
        for (const double warmth : { 0.6, 1.0 })
            NEAR (gainAt (hz, warmth), expected (hz, warmth), 0.01);
    NEAR (expected (4600, 1), -2.6, 0.05);
    NEAR (expected (430, 0.6), 1.26, 0.05);
    NEAR (gainAt (4600, 1, true, 0.5), expected (4600, 1), 0.01);   // AMOUNT scales the bands only
    NEAR (gainAt (4600, 1, false), 0, 0.01);                       // EQ off takes WARMTH with it
}
