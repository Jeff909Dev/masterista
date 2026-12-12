#include "Loudness.h"

#include <algorithm>
#include <numbers>

namespace mst
{

std::array<Biquad, 2> kWeighting (double sampleRate)
{
    std::array<Biquad, 2> k;
    {
        // Stage 1: the high shelf modelling the head (about +4 dB above 1.5 kHz).
        const double f0 = 1681.974450955533, gainDb = 3.999843853973347, q = 0.7071752369554196;
        const double K = std::tan (std::numbers::pi * f0 / sampleRate);
        const double vh = std::pow (10.0, gainDb / 20.0);
        const double vb = std::pow (vh, 0.4996667741545416);
        const double a0 = 1.0 + K / q + K * K;
        k[0].b0 = (vh + vb * K / q + K * K) / a0;
        k[0].b1 = 2.0 * (K * K - vh) / a0;
        k[0].b2 = (vh - vb * K / q + K * K) / a0;
        k[0].a1 = 2.0 * (K * K - 1.0) / a0;
        k[0].a2 = (1.0 - K / q + K * K) / a0;
    }
    {
        // Stage 2: the RLB high-pass.
        const double f0 = 38.13547087602444, q = 0.5003270373238773;
        const double K = std::tan (std::numbers::pi * f0 / sampleRate);
        const double a0 = 1.0 + K / q + K * K;
        k[1].b0 = 1.0;
        k[1].b1 = -2.0;
        k[1].b2 = 1.0;
        k[1].a1 = 2.0 * (K * K - 1.0) / a0;
        k[1].a2 = (1.0 - K / q + K * K) / a0;
    }
    return k;
}

namespace
{
    /** 4 phases of a Kaiser-windowed sinc, 12 taps each, each phase normalised to unity DC gain. */
    struct PeakTaps
    {
        std::array<std::array<float, TruePeak::kTaps>, 4> phase {};

        PeakTaps()
        {
            const auto i0 = [] (double x)
            {
                double sum = 1, term = 1;
                for (int k = 1; k < 30; ++k)
                {
                    term *= (x / (2 * k)) * (x / (2 * k));
                    sum += term;
                }
                return sum;
            };
            constexpr double cutoff = 0.92, beta = 7.0;
            constexpr double half = TruePeak::kTaps / 2.0;
            for (int p = 0; p < 4; ++p)
            {
                double sum = 0;
                for (int j = 0; j < TruePeak::kTaps; ++j)
                {
                    // Tap j reads the sample j back; the point wanted is kDelay back plus p quarters.
                    const double t = (half - j) - p / 4.0 - 0.5 + 0.5;
                    const double x = cutoff * t;
                    const double sinc = std::abs (x) < 1e-9 ? 1.0 : std::sin (std::numbers::pi * x) / (std::numbers::pi * x);
                    const double r = t / (half + 0.5);
                    const double window = std::abs (r) >= 1 ? 0 : i0 (beta * std::sqrt (1 - r * r)) / i0 (beta);
                    phase[(size_t) p][(size_t) j] = (float) (sinc * window);
                    sum += sinc * window;
                }
                for (auto& c : phase[(size_t) p])
                    c = (float) (c / sum);
            }
        }
    };

    const PeakTaps& peakTaps()
    {
        static const PeakTaps taps;
        return taps;
    }
}

void TruePeak::reset() noexcept
{
    (void) peakTaps(); // Prepare the shared FIR table before the first audio callback.
    history.fill (0);
    pos = 0;
}

float TruePeak::push (float x) noexcept
{
    // A doubled ring, so the last kTaps samples are always contiguous.
    history[(size_t) pos] = x;
    history[(size_t) (pos + kTaps)] = x;
    pos = (pos + 1) % kTaps;
    const float* h = history.data() + pos;   // oldest first: h[kTaps - 1] is x
    const auto& taps = peakTaps();
    float peak = std::abs (h[kTaps - 1 - kDelay]);
    for (int p = 1; p < 4; ++p)
    {
        const auto& c = taps.phase[(size_t) p];
        float y = 0;
        for (int j = 0; j < kTaps; ++j)
            y += h[kTaps - 1 - j] * c[(size_t) j];
        peak = std::max (peak, std::abs (y));
    }
    return peak;
}

void LoudnessMeter::prepare (double sampleRate)
{
    const auto k = kWeighting (sampleRate);
    for (auto& channel : filters)
        channel = k;
    stepLength = std::max (1, (int) std::lround (sampleRate * 0.1));
    reset();
}

void LoudnessMeter::reset() noexcept
{
    for (auto& channel : filters)
        for (auto& f : channel)
            f.reset();
    for (auto& p : peaks)
        p.reset();
    inStep = 0;
    stepSum = 0;
    steps.fill (0);
    stepCount = stepPos = 0;
    histogram.fill (0);
    binEnergy.fill (0);
    blocks = 0;
    const double minusInf = -std::numeric_limits<double>::infinity();
    momentaryLufs = shortTermLufs = integratedLufs = maxShortTermLufs = minusInf;
    truePeakDb = -240.0;
    recentPeakDb = -240.0;
}

void LoudnessMeter::add (const float* left, const float* right, int n) noexcept
{
    float peak = 0;
    for (int i = 0; i < n; ++i)
    {
        const double l = filters[0][1].process (filters[0][0].process (left[i]));
        const double r = filters[1][1].process (filters[1][0].process (right[i]));
        stepSum += l * l + r * r;
        peak = std::max ({ peak, peaks[0].push (left[i]), peaks[1].push (right[i]) });
        if (++inStep == stepLength)
            endOfStep();
    }
    const double db = toDb (peak);
    if (db > truePeakDb.load (std::memory_order_relaxed))
        truePeakDb.store (db, std::memory_order_relaxed);
    if (db > recentPeakDb.load (std::memory_order_relaxed))
        recentPeakDb.store (db, std::memory_order_relaxed);
}

namespace
{
    double lufsOf (double meanSquare) { return meanSquare > 1e-20 ? -0.691 + 10.0 * std::log10 (meanSquare) : -std::numeric_limits<double>::infinity(); }
}

void LoudnessMeter::endOfStep() noexcept
{
    steps[(size_t) stepPos] = stepSum / stepLength;
    stepPos = (stepPos + 1) % (int) steps.size();
    stepCount = std::min (stepCount + 1, (int) steps.size());
    inStep = 0;
    stepSum = 0;

    const auto meanOfLast = [this] (int count)
    {
        double sum = 0;
        for (int i = 1; i <= count; ++i)
            sum += steps[(size_t) ((stepPos - i + (int) steps.size()) % (int) steps.size())];
        return sum / count;
    };

    if (stepCount >= 4)
    {
        const double block = meanOfLast (4);
        momentaryLufs.store (lufsOf (block), std::memory_order_relaxed);
        const double loudness = lufsOf (block);
        if (loudness > kSilenceLufs)
        {
            const int bin = std::clamp ((int) ((loudness - kBinLow) / kBinWidth), 0, kBins - 1);
            ++histogram[(size_t) bin];
            binEnergy[(size_t) bin] += block;
            ++blocks;
            integratedLufs.store (integratedNow(), std::memory_order_relaxed);
        }
    }
    if (stepCount >= (int) steps.size())
    {
        const double st = lufsOf (meanOfLast ((int) steps.size()));
        shortTermLufs.store (st, std::memory_order_relaxed);
        if (st > maxShortTermLufs.load (std::memory_order_relaxed))
            maxShortTermLufs.store (st, std::memory_order_relaxed);
    }
}

double LoudnessMeter::integratedNow() const noexcept
{
    double energy = 0;
    std::uint64_t count = 0;
    for (size_t b = 0; b < histogram.size(); ++b)
    {
        energy += binEnergy[b];
        count += histogram[b];
    }
    if (count == 0)
        return -std::numeric_limits<double>::infinity();
    const double gate = lufsOf (energy / (double) count) - 10.0;
    const int first = std::clamp ((int) std::ceil ((gate - kBinLow) / kBinWidth), 0, kBins);
    energy = 0;
    count = 0;
    for (size_t b = (size_t) first; b < histogram.size(); ++b)
    {
        energy += binEnergy[b];
        count += histogram[b];
    }
    return count == 0 ? -std::numeric_limits<double>::infinity() : lufsOf (energy / (double) count);
}

BufferLoudness measure (const float* left, const float* right, int n, double sampleRate)
{
    // The same meter, run over the buffer. A few blocks at a time keeps it allocation-free.
    auto meter = std::make_unique<LoudnessMeter>();
    meter->prepare (sampleRate);
    constexpr int chunk = 4096;
    for (int i = 0; i < n; i += chunk)
        meter->add (left + i, right + i, std::min (chunk, n - i));
    return { meter->integrated(), meter->truePeak(), meter->maxShortTerm() };
}

} // namespace mst
