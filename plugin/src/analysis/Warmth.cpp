#include "Warmth.h"

#include "../dsp/Loudness.h"
#include "Spectrum.h"

#include <algorithm>
#include <cmath>
#include <complex>
#include <numbers>
#include <vector>

namespace mst
{

namespace
{
    // The club masters' quartiles and medians, over each one's loudest 12 s at -14 LUFS.
    constexpr double kEdgeRmsQ3 = -35.63, kEdgeHitsQ3 = -25.18, kEdgeHitsMedian = -26.50;
    constexpr double kBodyQ1 = -0.43, kBodyMedian = 0.74, kThird398Q1 = -1.17, kThird501Q1 = -0.87;
    // The cut takes 80 % of the hits' excess over the median, the lift 90 % of the body's shortfall.
    constexpr double kMaxCutDb = 2.7, kMaxLiftDb = 2.25;

    /** To 0.1 dB with ties to even (2.25 gives 2.2), as the comparison that set the rules rounded. */
    double tenth (double db) { return std::nearbyint (db * 10) / 10; }

    int thirdAt (double hz) { return (int) std::lround (17 + 10 * std::log10 (hz / 1000)); }

    /** A 4th-order Butterworth band-pass (eight poles) as four biquads: the analog prototype through the
        prewarped bilinear transform, as the comparison filtered its hits. */
    std::array<Biquad, 4> bandPass (double lo, double hi, double rate)
    {
        using C = std::complex<double>;
        const double fs2 = 2 * rate;
        const double w1 = fs2 * std::tan (std::numbers::pi * lo / rate), w2 = fs2 * std::tan (std::numbers::pi * hi / rate);
        const double bw = w2 - w1, w0 = std::sqrt (w1 * w2);
        std::vector<C> upper;   // the analog poles above the real axis; the others are their conjugates
        C product = 1;
        for (const int m : { -3, -1, 1, 3 })
        {
            const C p = -std::exp (C (0, std::numbers::pi * m / 8)) * (bw / 2);
            const C root = std::sqrt (p * p - w0 * w0);
            for (const C pole : { p + root, p - root })
            {
                product *= fs2 - pole;
                if (pole.imag() > 0)
                    upper.push_back (pole);
            }
        }
        // The four zeros at s = 0 land on z = 1 and the four at infinity on z = -1: one of each per biquad.
        double gain = std::pow (bw * fs2, 4) / product.real();
        std::array<Biquad, 4> sections {};
        for (size_t i = 0; i < sections.size() && i < upper.size(); ++i)
        {
            const C z = (fs2 + upper[i]) / (fs2 - upper[i]);
            sections[i] = { gain, 0, -gain, -2 * z.real(), std::norm (z) };
            gain = 1;
        }
        return sections;
    }
}

WarmthReading readWarmth (const float* left, const float* right, int n, double rate)
{
    WarmthReading r;
    const auto spectrum = analyseSpectrum (left, right, n, rate);
    if (! spectrum.valid || rate < 16000)
        return r;

    // One constant gain to -14 LUFS, from the K-weighted power of the whole section, ungated.
    auto kl = kWeighting (rate), kr = kWeighting (rate);
    double energy = 0;
    for (int i = 0; i < n; ++i)
    {
        const double l = kl[1].process (kl[0].process (left[i])), x = kr[1].process (kr[0].process (right[i]));
        energy += l * l + x * x;
    }
    const double match = -14 - (10 * std::log10 (std::max (1e-30, energy / n)) - 0.691);

    r.edgeRms = bandPower (left, right, n, rate, 4000, 5000) + match;

    // The edge's hits: the band's power in 10 ms blocks, both channels.
    auto bl = bandPass (3900, 5400, rate), br = bl;
    const int block = (int) (rate / 100);
    std::vector<double> hits;
    hits.reserve ((size_t) (n / block));
    for (int start = 0; start + block <= n; start += block)
    {
        double sum = 0;
        for (int i = start; i < start + block; ++i)
        {
            double l = left[i], x = right[i];
            for (auto& s : bl)
                l = s.process (l);
            for (auto& s : br)
                x = s.process (x);
            sum += l * l + x * x;
        }
        hits.push_back (10 * std::log10 (std::max (1e-30, sum / (2.0 * block))));
    }
    std::sort (hits.begin(), hits.end());
    const double at = 0.99 * (double) (hits.size() - 1);
    const auto below = (size_t) at;
    const double above = below + 1 < hits.size() ? hits[below + 1] : hits[below];
    r.edgeHits = hits[below] + (at - (double) below) * (above - hits[below]) + match;

    const auto tone = normalised (spectrum.total);
    r.third398 = tone[(size_t) thirdAt (398)];
    r.third501 = tone[(size_t) thirdAt (501)];
    r.body = (tone[(size_t) thirdAt (316)] + r.third398 + r.third501) / 3;
    return r;
}

WarmthBells fitWarmth (const WarmthReading& r)
{
    auto bells = kFlatWarmth;
    if (r.edgeRms > kEdgeRmsQ3 && r.edgeHits > kEdgeHitsQ3)
        bells[0].gain = tenth (-std::min (kMaxCutDb, 0.8 * (r.edgeHits - kEdgeHitsMedian)));
    if (r.body < kBodyQ1 && r.third398 < kThird398Q1)
    {
        bells[1].gain = tenth (std::min (kMaxLiftDb, 0.9 * (kBodyMedian - r.body)));
        // Under the quartile at 501 Hz too, the shortfall reaches higher: centre the lift there.
        bells[1].freq = r.third501 < kThird501Q1 ? 430 : 350;
    }
    return bells;
}

} // namespace mst
