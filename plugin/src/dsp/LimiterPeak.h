#pragma once

#include "Loudness.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <numbers>

namespace mst
{
// A sidechain interpolator. At each sample, reconstruct three quarter-sample points.
// A parabolic estimate between adjacent points closes most of the remaining phase gap.
class LimiterPeak
{
public:
    static constexpr int radius = 24;
    using Kernel = std::array<std::array<float, 4>, 2 * radius>;

    static Kernel makeKernel()
    {
        Kernel taps {};
        for (int p = 1; p < 4; ++p)
        {
            double sum = 0;
            for (int j = 0; j < 2 * radius; ++j)
            {
                const double t = j - (radius - 1 + p / 4.0);
                const double w = std::numbers::pi * t / radius;
                const double c = std::sin (std::numbers::pi * t) / (std::numbers::pi * t)
                               * (0.42 + 0.5 * std::cos (w) + 0.08 * std::cos (2 * w));
                taps[(size_t) j][(size_t) p] = (float) c;
                sum += c;
            }
            for (auto& tap : taps)
                tap[(size_t) p] /= (float) sum;
        }
        return taps;
    }

    void reset() { ring.fill (0); pos = 0; older = previous = 0; meter.reset(); }

    float push (float x, const Kernel& taps) noexcept
    {
        constexpr int length = 2 * radius;
        ring[(size_t) pos] = ring[(size_t) (pos + length)] = x;
        pos = (pos + 1) % length;
        const auto* samples = ring.data() + pos;
        std::array<float, 4> y {};
        for (int j = 0; j < length; ++j)
            for (size_t p = 1; p < 4; ++p)
                y[p] += samples[j] * taps[(size_t) j][p];
        y[0] = samples[radius - 1];
        float peak = std::abs (y[0]);
        for (float next : y)
        {
            if ((previous > older && previous >= next) || (previous < older && previous <= next))
            {
                const float curvature = 2 * previous - older - next;
                const float slope = next - older;
                if (std::abs (curvature) > 1e-12f)
                    peak = std::max (peak, std::abs (previous + 0.125f * slope * (slope / curvature)));
            }
            older = previous;
            previous = next;
        }
        // Short and long interpolation filters can disagree on a broadband edge. Protect
        // the meter used by the host-facing readout as well as the long reconstruction.
        // A small curvature allowance covers ringing beyond the finite kernel on abrupt
        // treble bursts. It vanishes on a linear ramp and is negligible at bass frequencies.
        const float slope = samples[radius] - samples[radius - 1];
        const float leftCurve = slope - (samples[radius - 1] - samples[radius - 2]);
        const float rightCurve = (samples[radius + 1] - samples[radius]) - slope;
        const float guard = 0.020f * std::max (std::abs (leftCurve), std::abs (rightCurve));
        return std::max (peak + guard, meter.push (samples[radius - 1 + TruePeak::kDelay]));
    }

private:
    std::array<float, 4 * radius> ring {};
    TruePeak meter;
    int pos = 0;
    float older = 0, previous = 0;
};
} // namespace mst
