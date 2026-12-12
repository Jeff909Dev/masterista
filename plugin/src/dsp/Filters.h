#pragma once

// Filters of the chain. The EQ uses Andrew Simper's trapezoidal SVF (Cytomic, "SvfLinearTrapOptimised2"):
// stable while its frequency and gain move, and its response equals the RBJ cookbook biquad of the
// same type, frequency, gain and Q, which is how the UI and the assistant compute the curve
// (shared/eq.ts, EqResponse below).

#include <algorithm>
#include <array>
#include <cmath>
#include <numbers>

namespace mst
{

enum class BandType { lowCut, lowShelf, bell, highShelf, highCut, allPass };

/** One channel of a trapezoidal SVF with its output mix. */
struct Svf
{
    double a1 = 0, a2 = 0, a3 = 0;   // the integrators' coefficients
    double m0 = 1, m1 = 0, m2 = 0;   // out = m0 * input + m1 * band + m2 * low
    double ic1 = 0, ic2 = 0;

    void setFlat() noexcept { m0 = 1; m1 = m2 = 0; }

    void set (BandType type, double freq, double gainDb, double q, double sampleRate) noexcept
    {
        const double w = std::numbers::pi * std::clamp (freq, 10.0, sampleRate * 0.49) / sampleRate;
        const double A = std::pow (10.0, gainDb / 40.0);
        double g = std::tan (w), k = 1.0 / q;
        switch (type)
        {
            case BandType::bell:      k = 1.0 / (q * A); m0 = 1; m1 = k * (A * A - 1); m2 = 0; break;
            case BandType::lowShelf:  g /= std::sqrt (A); m0 = 1; m1 = k * (A - 1); m2 = A * A - 1; break;
            case BandType::highShelf: g *= std::sqrt (A); m0 = A * A; m1 = k * (1 - A) * A; m2 = 1 - A * A; break;
            case BandType::lowCut:    m0 = 1; m1 = -k; m2 = -1; break;
            case BandType::highCut:   m0 = 0; m1 = 0; m2 = 1; break;
            case BandType::allPass:   m0 = 1; m1 = -2 * k; m2 = 0; break;
        }
        a1 = 1.0 / (1.0 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
    }

    double process (double v0) noexcept
    {
        const double v3 = v0 - ic2;
        const double v1 = a1 * ic1 + a2 * v3;
        const double v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1;
        ic2 = 2 * v2 - ic2;
        return m0 * v0 + m1 * v1 + m2 * v2;
    }

    void reset() noexcept { ic1 = ic2 = 0; }
};

/** The magnitude response of a band, |H| in dB at `freq`: the SVF's own analog prototype through the
    same prewarped bilinear transform, so it is exactly what Svf plays (and what ui/src/domain/eq.ts draws). */
inline double bandResponseDb (BandType type, double f0, double gainDb, double q, double freq, double sampleRate) noexcept
{
    const double A = std::pow (10.0, gainDb / 40.0);
    double g = std::tan (std::numbers::pi * std::clamp (f0, 10.0, sampleRate * 0.49) / sampleRate), k = 1.0 / q;
    double m0 = 1, m1 = 0, m2 = 0;
    switch (type)
    {
        case BandType::bell:      k = 1.0 / (q * A); m1 = k * (A * A - 1); break;
        case BandType::lowShelf:  g /= std::sqrt (A); m1 = k * (A - 1); m2 = A * A - 1; break;
        case BandType::highShelf: g *= std::sqrt (A); m0 = A * A; m1 = k * (1 - A) * A; m2 = 1 - A * A; break;
        case BandType::lowCut:    m1 = -k; m2 = -1; break;
        case BandType::highCut:   m0 = 0; m2 = 1; break;
        case BandType::allPass:   m1 = -2 * k; break;
    }
    // s = j w with w the warped frequency over the band's own g: band = s / D, low = 1 / D, D = s^2 + k s + 1.
    const double w = std::tan (std::numbers::pi * std::min (freq, sampleRate * 0.4999) / sampleRate) / g;
    const double dr = 1 - w * w, di = k * w;              // D
    const double den = dr * dr + di * di;
    // band = j w / D, low = 1 / D (complex division by D).
    const double bandR = (w * di) / den, bandI = (w * dr) / den;
    const double lowR = dr / den, lowI = -di / den;
    const double hr = m0 + m1 * bandR + m2 * lowR, hi = m1 * bandI + m2 * lowI;
    return 10 * std::log10 (hr * hr + hi * hi + 1e-30);
}

/** A one-pole smoother toward a target, per sample. */
struct Smoothed
{
    double value = 0, target = 0, coeff = 0;

    void prepare (double sampleRate, double ms) noexcept { coeff = std::exp (-1.0 / (sampleRate * ms * 0.001)); }
    void snap (double v) noexcept { value = target = v; }
    double next() noexcept
    {
        value = target + (value - target) * coeff;
        if (std::abs (value - target) < 1e-9)
            value = target;
        return value;
    }
};

/** A Linkwitz-Riley 24 dB/oct crossover: two Butterworth low-passes and two high-passes. Low plus
    high is the 2nd-order all-pass of the same frequency (AllPass2), never a notch. */
struct Crossover
{
    Svf lp1, lp2, hp1, hp2;
    void set (double freq, double sampleRate) noexcept
    {
        for (auto* f : { &lp1, &lp2 })
            f->set (BandType::highCut, freq, 0, std::numbers::sqrt2 / 2, sampleRate);
        for (auto* f : { &hp1, &hp2 })
            f->set (BandType::lowCut, freq, 0, std::numbers::sqrt2 / 2, sampleRate);
    }
    void split (double x, double& low, double& high) noexcept
    {
        low = lp2.process (lp1.process (x));
        high = hp2.process (hp1.process (x));
    }
    void reset() noexcept { lp1.reset(); lp2.reset(); hp1.reset(); hp2.reset(); }
};

/** The phase of a Crossover without its split, to keep every band and the mid in step. */
struct AllPass2
{
    Svf svf;
    void set (double freq, double sampleRate) noexcept { svf.set (BandType::allPass, freq, 0, std::numbers::sqrt2 / 2, sampleRate); }
    double process (double x) noexcept { return svf.process (x); }
    void reset() noexcept { svf.reset(); }
};

} // namespace mst
