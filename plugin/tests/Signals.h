#pragma once

// Test signals, synthesised: no third-party audio anywhere.

#include <cmath>
#include <cstdint>
#include <numbers>
#include <vector>

namespace test
{
struct Stereo
{
    std::vector<float> left, right;
    int size() const { return (int) left.size(); }
};

inline Stereo sine (double freq, double amplitude, double seconds, double rate, double phase = 0)
{
    Stereo s;
    const auto n = (size_t) (seconds * rate);
    s.left.resize (n);
    s.right.resize (n);
    for (size_t i = 0; i < n; ++i)
        s.left[i] = s.right[i] = (float) (amplitude * std::sin (2 * std::numbers::pi * freq * (double) i / rate + phase));
    return s;
}

/** Pink noise (Paul Kellet's filter), independent in each channel. */
inline Stereo pink (double amplitude, double seconds, double rate, std::uint32_t seed = 1)
{
    Stereo s;
    const auto n = (size_t) (seconds * rate);
    s.left.resize (n);
    s.right.resize (n);
    for (int c = 0; c < 2; ++c)
    {
        std::uint32_t x = seed * 2654435761u + (std::uint32_t) c * 97u + 1u;
        double b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        auto& out = c == 0 ? s.left : s.right;
        for (size_t i = 0; i < n; ++i)
        {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            const double w = (double) x / 4294967295.0 * 2 - 1;
            b0 = 0.99886 * b0 + w * 0.0555179;
            b1 = 0.99332 * b1 + w * 0.0750759;
            b2 = 0.96900 * b2 + w * 0.1538520;
            b3 = 0.86650 * b3 + w * 0.3104856;
            b4 = 0.55000 * b4 + w * 0.5329522;
            b5 = -0.7616 * b5 - w * 0.0168980;
            out[i] = (float) (amplitude * 0.11 * (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362));
            b6 = w * 0.115926;
        }
    }
    return s;
}
} // namespace test
