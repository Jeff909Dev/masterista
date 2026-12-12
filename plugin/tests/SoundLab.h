#pragma once

// Deterministic, in-memory probes of the production stereo chain. All spectral projections
// cover one settled second with integer-Hz tones, so their bins are mutually orthogonal.
#include "../src/dsp/MasterChain.h"
#include "Signals.h"

#include <chrono>
#include <numeric>

namespace lab
{
using namespace mst;
constexpr int rate = 48000;
constexpr double tau = 2 * std::numbers::pi;

inline ChainSettings isolated (double presenceRatio = 0)
{
    ChainSettings s;
    s.punchOn = s.glueOn = s.stereoOn = false;
    s.eqOn = presenceRatio > 0;
    s.presenceRatio = presenceRatio;
    if (s.eqOn)
        for (auto& band : s.bands)
            band.on = false;
    s.ceilingDb = -1;
    return s;
}

struct Result
{
    test::Stereo audio;
    ChainMeters meters;
    int latency = 0;
};

inline Result process (test::Stereo signal, const ChainSettings& s, int hz = rate)
{
    MasterChain chain;
    chain.prepare (hz, 512);
    chain.snapTo (s);
    Result result { std::move (signal), {}, chain.latency() };
    auto& x = result.audio;
    for (int i = 0; i < x.size(); i += 512)
        chain.process (x.left.data() + i, x.right.data() + i, std::min (512, x.size() - i), s, result.meters);
    return result;
}

inline double powerDb (double power) { return 10 * std::log10 (std::max (power, 1e-20)); }

inline double meanSquare (const float* x, int n)
{
    double sum = 0;
    for (int i = 0; i < n; ++i)
        sum += (double) x[i] * x[i];
    return sum / n;
}

struct Component { double cosine, sine; };

inline Component project (const float* x, int hz, int frequency)
{
    double re = 0, im = 0;
    for (int i = 0; i < hz; ++i)
    {
        const double phase = tau * frequency * i / hz;
        re += x[i] * std::cos (phase);
        im += x[i] * std::sin (phase);
    }
    return { 2 * re / hz, 2 * im / hz };
}

inline double binPower (const float* x, int hz, int frequency)
{
    const auto c = project (x, hz, frequency);
    return 0.5 * (c.cosine * c.cosine + c.sine * c.sine);
}

// Subtract the fitted waveform in the time domain to resolve float-roundoff residuals.
inline double residualDb (const Result& out, int hz, int f, bool excludeHarmonics = false)
{
    const auto* x = out.audio.left.data() + out.audio.size() - hz;
    const int count = excludeHarmonics ? (hz / 2 - 1) / f : 1;
    std::vector<double> residual (x, x + hz);
    for (int h = 1; h <= count; ++h)
    {
        const auto c = project (x, hz, h * f);
        for (int i = 0; i < hz; ++i)
        {
            const double phase = tau * h * f * i / hz;
            residual[(size_t) i] -= c.cosine * std::cos (phase) + c.sine * std::sin (phase);
        }
    }
    const double rest = std::inner_product (residual.begin(), residual.end(), residual.begin(), 0.0);
    return powerDb (rest / (hz * binPower (x, hz, f)));
}

// First 200 ms of a bass note, before the slow envelope has settled. The note
// must span a whole number of cycles. Project bin numbers on this shorter window.
inline double onsetHarmonics (const Result& out, int frequency)
{
    const float* start = out.audio.left.data() + out.latency;
    constexpr int n = rate / 5;
    const int bin = frequency / 5;
    double harmonics = 0;
    for (int h = 2; h <= 5; ++h)
        harmonics += binPower (start, n, h * bin);
    return powerDb (harmonics / binPower (start, n, bin));
}

inline double smpteDb (const Result& out)
{
    const auto* x = out.audio.left.data() + out.audio.size() - rate;
    double sidebands = 0;
    for (int k = 1; k <= 4; ++k)
        sidebands += binPower (x, rate, 7000 - 60 * k) + binPower (x, rate, 7000 + 60 * k);
    return powerDb (sidebands / binPower (x, rate, 7000));
}

// Set the common signal peak for actual 3/6/9 dB of limiting even with DRIVE engaged.
// Inverting tanh here controls the test level; the GR meter independently checks the result.
inline double inputPeak (double gr, double drive, double ceiling)
{
    const double peak = fromDb (ceiling - 0.05 + gr);
    const double h = 1.25 * drive;
    return drive == 0 ? peak : std::atanh (peak * h) / h;
}

struct Distortion { double bass, mid, imd, grBass, grMid, grImd; };

inline Distortion distortion (double gr, double drive, double ratio = 0)
{
    auto s = isolated (ratio);
    s.ceilingDb = -3;
    s.drive = drive;
    const double amplitude = inputPeak (gr, drive, s.ceilingDb);
    const auto bass = process (test::sine (50, amplitude, 2, rate), s);
    const auto mid = process (test::sine (997, amplitude, 2, rate), s);
    auto two = test::sine (60, 0.8 * amplitude, 2, rate, std::numbers::pi / 2);
    for (int i = 0; i < two.size(); ++i)
        two.right[(size_t) i] = two.left[(size_t) i] += (float) (0.2 * amplitude * std::cos (tau * 7000 * i / rate));
    // Fade-in avoids an onset overshoot in the meter.
    for (int i = 0; i < rate / 10; ++i)
        two.right[(size_t) i] = two.left[(size_t) i] *= (float) i / (rate / 10);
    const auto smpte = process (std::move (two), s);
    return { residualDb (bass, rate, 50), residualDb (mid, rate, 997), smpteDb (smpte),
             bass.meters.limitGrDb, mid.meters.limitGrDb, smpte.meters.limitGrDb };
}

struct Alias { double db, gr; };

inline Alias alias (int hz, int frequency, double ratio = 0)
{
    auto s = isolated (ratio);
    s.drive = 1;
    s.ceilingDb = 0;
    auto tone = test::sine (frequency, 1.95, 2, hz);
    for (int i = 0; i < hz / 10; ++i)
        tone.right[(size_t) i] = tone.left[(size_t) i] *= (float) i / (float) (hz / 10);
    const auto out = process (std::move (tone), s, hz);
    return { residualDb (out, hz, frequency, true), out.meters.limitGrDb };
}

inline test::Stereo beat (double peak)
{
    // 120 BPM. Separate the steady 50 Hz bass in R so linked gain can be read through the kick.
    auto x = test::sine (50, peak * 0.22, 4, rate);
    for (int i = 0; i < x.size(); ++i)
    {
        const double t = (double) (i % (rate / 2)) / rate;
        const double phase = tau * (55 * t + 5.0 * (1 - std::exp (-t / 0.025)));
        x.left[(size_t) i] = (float) (peak * std::exp (-t / 0.052) * std::sin (phase));
    }
    return x;
}

struct BeatMetrics { double swing, at100, gr, psr, st; };

inline BeatMetrics beatMetrics (double gr, double ratio = 0)
{
    auto s = isolated (ratio);
    // The swept kick reaches 98% of its envelope on its first crest.
    const double peak = fromDb (s.ceilingDb - 0.05 + gr) / 0.981;
    const auto out = process (beat (peak), s);
    const int cycle = 3 * rate + out.latency;
    const double bassPower = std::pow (0.22 * peak, 2) / 2;
    const auto gainAt = [&] (int ms)
    {
        return powerDb (meanSquare (out.audio.right.data() + cycle + ms * rate / 1000, rate / 50) / bassPower);
    };
    double least = 0, most = -100;
    for (int ms = 0; ms <= 480; ms += 5)
    {
        const double gain = gainAt (ms);
        least = std::min (least, gain);
        most = std::max (most, gain);
    }
    const auto m = measure (out.audio.left.data(), out.audio.right.data(), out.audio.size(), rate);
    return { most - least, gainAt (100), out.meters.limitGrDb, m.truePeak - m.maxShortTerm, m.maxShortTerm };
}

struct Dynamics { double bass, onset, middle, tail, settled; };

inline Dynamics dynamics (bool punch)
{
    auto s = isolated();
    s.limitOn = false;
    s.punchOn = punch;
    s.punch = 0.65;
    s.glueOn = ! punch;
    s.glueMode = GlueMode::tight;
    s.glueScHp = false;
    s.glueAmount = 0.7;
    s.glueRef = -15;
    auto x = test::sine (50, 0.7, 2, rate);
    const double bass = residualDb (process (x, s), rate, 50);
    // 1 kHz bed steps up by 20 dB for 200 ms. Report gain relative to the settled bed.
    x = test::sine (1000, 0.07, 2, rate);
    for (int i = rate; i < rate + rate / 5; ++i)
        x.right[(size_t) i] = x.left[(size_t) i] *= 10;
    const auto out = process (x, s);
    const auto gainAt = [&] (int ms)
    {
        const int at = rate + ms * rate / 1000, n = rate / 200;
        return powerDb (meanSquare (out.audio.left.data() + at + out.latency, n) / meanSquare (x.left.data() + at, n));
    };
    const double before = gainAt (-50);
    return { bass, gainAt (1) - before, gainAt (100) - before, gainAt (220) - before, gainAt (450) - before };
}

// Independent 16-phase, 97-tap Blackman-windowed sinc. Measure both sustained ISP and
// burst edges. The production meter and its detector use a much shorter interpolator.
inline double ceilingMargin (int hz, double ratio = 0)
{
    auto s = isolated (ratio);
    s.gainDb = 12;
    auto x = test::sine (1000, 0.9, 0.36, hz);
    constexpr std::array<double, 3> fractions { 0.25, 0.375, 0.45 };
    for (int i = 0; i < x.size(); ++i)
    {
        const int segment = 3 * i / x.size();
        const double t = (double) i / hz;
        const double phase = tau * fractions[(size_t) segment] * i + std::numbers::pi / 8;
        x.left[(size_t) i] = std::fmod (t, 0.050) < 0.025 ? 0 : (float) (0.9 * std::sin (phase));
        x.right[(size_t) i] = std::fmod (t, 0.047) < 0.021 ? 0 : (float) (0.85 * std::cos (phase + 0.19));
    }
    const auto out = process (std::move (x), s, hz);
    constexpr int half = 48;
    double peak = 0;
    for (int phase = 0; phase < 16; ++phase)
    {
        std::array<double, 2 * half + 1> taps {};
        for (int j = -half; j <= half; ++j)
        {
            const double t = j - phase / 16.0;
            const double w = std::numbers::pi * t / half;
            const double sinc = t == 0 ? 1 : std::sin (std::numbers::pi * t) / (std::numbers::pi * t);
            taps[(size_t) (j + half)] = std::abs (t) >= half ? 0 : sinc * (0.42 + 0.5 * std::cos (w) + 0.08 * std::cos (2 * w));
        }
        for (int i = half; i < out.audio.size() - half; ++i)
        {
            for (const auto* channel : { &out.audio.left, &out.audio.right })
            {
                const double y = std::inner_product (taps.begin(), taps.end(), channel->data() + i - half, 0.0);
                peak = std::max (peak, std::abs (y));
            }
        }
    }
    return toDb (peak) - s.ceilingDb;
}

struct PresenceMetrics { double gain, sidebands, gr; };

// Hold the carrier under the limiter. A level gate that follows individual
// bass cycles paints sidebands on it even when the limiter does no work.
inline PresenceMetrics presenceMetrics (const ChainSettings& s, double bass, double carrier)
{
    auto x = test::sine (50, bass, 3, rate);
    for (int i = 0; i < x.size(); ++i)
        x.right[(size_t) i] = x.left[(size_t) i] += (float) (carrier * std::sin (tau * 4200 * i / rate));
    const auto out = process (std::move (x), s);
    const auto* signal = out.audio.left.data() + 2 * rate;
    const double fundamental = binPower (signal, rate, 4200);
    double other = 0;
    for (int k = 1; k <= 5; ++k)
        other += binPower (signal, rate, 4200 - k * 50) + binPower (signal, rate, 4200 + k * 50);
    return { powerDb (2 * fundamental / (carrier * carrier)), powerDb (other / fundamental), out.meters.limitGrDb };
}

inline double realtimeFactor()
{
    auto s = isolated();
    s.eqOn = s.glueOn = s.punchOn = s.stereoOn = true;
    s.presenceRatio = 0.58;
    const std::array<double, kEqBands> freqs { 25, 100, 300, 800, 2300, 5200, 10500 };
    for (size_t i = 0; i < freqs.size(); ++i)
        s.bands[i] = { true, freqs[i], i % 2 ? 1.5 : -1.5, 0.8 };
    s.punch = 0.3;
    s.glueAmount = 0.55;
    s.glueRef = -16;
    s.sideDb = { -12, -2, 1, 2 };
    s.drive = 0.4;
    s.gainDb = 10;
    const auto input = test::pink (0.8, 8, rate);
    std::array<double, 5> seconds {};
    for (auto& elapsed : seconds)
    {
        auto x = input;
        MasterChain chain;
        chain.prepare (rate, 512);
        chain.snapTo (s);
        ChainMeters meters;
        const auto start = std::chrono::steady_clock::now();
        for (int i = 0; i < x.size(); i += 512)
            chain.process (x.left.data() + i, x.right.data() + i, std::min (512, x.size() - i), s, meters);
        elapsed = std::chrono::duration<double> (std::chrono::steady_clock::now() - start).count();
    }
    std::sort (seconds.begin(), seconds.end());
    return 8 / seconds[2];
}
} // namespace lab
