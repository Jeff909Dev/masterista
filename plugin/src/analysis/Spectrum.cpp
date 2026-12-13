#include "Spectrum.h"

#include "../dsp/MasterChain.h"

#include <cmath>
#include <numbers>

namespace mst
{

double thirdCentre (int index) noexcept { return 1000.0 * std::pow (10.0, (index - 17) / 10.0); }

double displayFreq (int index) noexcept { return 20.0 * std::pow (2.0, index / 6.0); }

namespace
{
    std::vector<float> hann (int size)
    {
        std::vector<float> w ((size_t) size);
        for (int i = 0; i < size; ++i)
            w[(size_t) i] = (float) (0.5 - 0.5 * std::cos (2 * std::numbers::pi * i / size));
        return w;
    }

    double windowPower (const std::vector<float>& w)
    {
        double sum = 0;
        for (auto v : w)
            sum += (double) v * v;
        return sum;
    }

    double db (double power) { return 10 * std::log10 (power + 1e-30); }

    /** Welch's power spectrum of a section's mid and side: Hann windows, half overlap, an FFT size that
        resolves 3 Hz or better. Summed as they come; band() scales a band's sum to a power. */
    struct Welch
    {
        std::vector<double> powM, powS;
        double binHz = 0, scale = 1;   // frames * the window's power gain

        explicit Welch (const float* left, const float* right, int n, double sampleRate)
        {
            int order = 12;
            while (sampleRate / (1 << order) > 3.0 && order < 16)
                ++order;
            const int size = 1 << order;
            if (n < size)
                return;

            juce::dsp::FFT fft (order);
            const auto w = hann (size);
            const double norm = windowPower (w) * size / 2;   // a full-scale sine reads about 0 dB
            std::vector<float> bufM ((size_t) size * 2), bufS ((size_t) size * 2);
            powM.assign ((size_t) size / 2 + 1, 0);
            powS.assign ((size_t) size / 2 + 1, 0);
            int frames = 0;
            for (int start = 0; start + size <= n; start += size / 2, ++frames)
            {
                for (int i = 0; i < size; ++i)
                {
                    const float l = left[start + i], r = right[start + i];
                    bufM[(size_t) i] = 0.5f * (l + r) * w[(size_t) i];
                    bufS[(size_t) i] = 0.5f * (l - r) * w[(size_t) i];
                }
                std::fill (bufM.begin() + size, bufM.end(), 0.0f);
                std::fill (bufS.begin() + size, bufS.end(), 0.0f);
                fft.performFrequencyOnlyForwardTransform (bufM.data(), true);
                fft.performFrequencyOnlyForwardTransform (bufS.data(), true);
                for (size_t k = 0; k < powM.size(); ++k)
                {
                    powM[k] += (double) bufM[k] * bufM[k];
                    powS[k] += (double) bufS[k] * bufS[k];
                }
            }
            binHz = sampleRate / size;
            scale = frames * norm;
        }

        bool valid() const noexcept { return ! powM.empty(); }

        /** The mid and side power from lo to hi Hz. */
        std::pair<double, double> band (double lo, double hi) const
        {
            double m = 0, s = 0;
            // Each bin spreads over [k - 0.5, k + 0.5) * binHz; it counts by how much of that lies in the band.
            const int k0 = std::max (1, (int) std::floor (lo / binHz)), k1 = std::min ((int) powM.size() - 1, (int) std::ceil (hi / binHz));
            for (int k = k0; k <= k1; ++k)
            {
                const double a = std::max (lo, (k - 0.5) * binHz), b = std::min (hi, (k + 0.5) * binHz);
                if (b <= a)
                    continue;
                const double share = (b - a) / binHz;
                m += powM[(size_t) k] * share;
                s += powS[(size_t) k] * share;
            }
            m /= scale;
            s /= scale;
            return { m, s };
        }
    };
}

SpectralAnalysis analyseSpectrum (const float* left, const float* right, int n, double sampleRate)
{
    SpectralAnalysis result;
    const Welch welch (left, right, n, sampleRate);
    if (! welch.valid())
        return result;
    for (int t = 0; t < kThirds; ++t)
    {
        const double fc = thirdCentre (t);
        const auto [m, s] = welch.band (fc * std::pow (10.0, -0.05), fc * std::pow (10.0, 0.05));
        // L² + R² = 2 (M² + S²).
        result.mid[(size_t) t] = db (m);
        result.side[(size_t) t] = db (s);
        result.total[(size_t) t] = db (2 * (m + s));
    }
    result.valid = true;
    return result;
}

double bandPower (const float* left, const float* right, int n, double sampleRate, double lo, double hi)
{
    const Welch welch (left, right, n, sampleRate);
    if (! welch.valid())
        return -300;
    const auto [m, s] = welch.band (lo, hi);
    return db (m + s);
}

double referenceLevel (const ThirdCurve& curve) noexcept
{
    double sum = 0;
    int count = 0;
    for (int t = 0; t < kThirds; ++t)
        if (const double f = thirdCentre (t); f >= 240 && f <= 4100)
        {
            sum += curve[(size_t) t];
            ++count;
        }
    return sum / count;
}

ThirdCurve normalised (const ThirdCurve& curve) noexcept
{
    const double ref = referenceLevel (curve);
    ThirdCurve out;
    for (size_t t = 0; t < out.size(); ++t)
        out[t] = curve[t] - ref;
    return out;
}

void LiveSpectrum::prepare (double sampleRate)
{
    rate = sampleRate;
    window = hann (kSize);
    work.assign ((size_t) kSize * 2, 0.0f);
    const double binHz = rate / kSize;
    for (int i = 0; i <= kDisplayBins; ++i)
    {
        // The edges sit halfway (in octaves) between display frequencies.
        const double edge = 20.0 * std::pow (2.0, (i - 0.5) / 6.0);
        edges[(size_t) i] = std::clamp ((int) std::lround (edge / binHz), 1, kSize / 2);
    }
}

void LiveSpectrum::powerSpectrum (const float* samples)
{
    for (int i = 0; i < kSize; ++i)
        work[(size_t) i] = samples[i] * window[(size_t) i];
    std::fill (work.begin() + kSize, work.end(), 0.0f);
    fft.performFrequencyOnlyForwardTransform (work.data(), true);
}

void LiveSpectrum::compute (const float* samples, DisplayCurve& out)
{
    powerSpectrum (samples);
    const double norm = windowPower (window) * kSize / 2;
    for (int i = 0; i < kDisplayBins; ++i)
    {
        const int a = edges[(size_t) i], b = std::max (edges[(size_t) i + 1], a + 1);
        double sum = 0;
        for (int k = a; k < b && k <= kSize / 2; ++k)
            sum += (double) work[(size_t) k] * work[(size_t) k];
        // Power density on the third-octave scale: the band's power times a third over its width in octaves.
        const double octaves = std::log2 ((double) b / a);
        out[(size_t) i] = (float) db (sum / norm / (3.0 * octaves));
    }
}

void LiveSpectrum::sideRatio (const float* mid, const float* side, std::array<float, 4>& out)
{
    std::array<double, 4> m {}, s {};
    const double binHz = rate / kSize;
    const auto bandOf = [] (double f) { return f < kStereoSplits[0] ? 0 : f < kStereoSplits[1] ? 1 : f < kStereoSplits[2] ? 2 : 3; };
    powerSpectrum (mid);
    for (int k = 1; k <= kSize / 2; ++k)
        if (const double f = k * binHz; f >= 20 && f <= 20000)
            m[(size_t) bandOf (f)] += (double) work[(size_t) k] * work[(size_t) k];
    powerSpectrum (side);
    for (int k = 1; k <= kSize / 2; ++k)
        if (const double f = k * binHz; f >= 20 && f <= 20000)
            s[(size_t) bandOf (f)] += (double) work[(size_t) k] * work[(size_t) k];
    for (size_t b = 0; b < 4; ++b)
        out[b] = (float) std::clamp (db (s[b]) - db (m[b]), -60.0, 20.0);
}

} // namespace mst
