#include "Demo.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <numbers>

namespace mst
{

namespace
{
    struct Noise
    {
        std::uint32_t s = 0x12345678u;
        float next() noexcept
        {
            s ^= s << 13;
            s ^= s >> 17;
            s ^= s << 5;
            return (float) ((double) s / 4294967295.0 * 2.0 - 1.0);
        }
    };

    double midiHz (double note) { return 440.0 * std::pow (2.0, (note - 69) / 12); }
}

void Demo::prepare (double sampleRate)
{
    const double beat = 60.0 / kBpm;
    const int beats = 16;
    const auto n = (size_t) std::lround (beats * beat * sampleRate);
    left.assign (n, 0.0f);
    right.assign (n, 0.0f);
    pos = 0;
    const double twoPi = 2 * std::numbers::pi;
    Noise noise;

    const auto at = [&] (double beatPos) { return (size_t) std::lround (beatPos * beat * sampleRate); };
    const auto add = [&] (size_t i, float l, float r)
    {
        if (i < n)
        {
            left[i] += l;
            right[i] += r;
        }
    };

    for (int b = 0; b < beats; ++b)
    {
        // Kick: a pitch-swept sine with a click.
        const size_t start = at (b);
        double phase = 0;
        for (size_t i = 0; i < (size_t) (0.35 * sampleRate); ++i)
        {
            const double t = (double) i / sampleRate;
            const double f = 48 + 110 * std::exp (-t * 38);
            phase += twoPi * f / sampleRate;
            const double env = std::exp (-t * 9) * (t < 0.002 ? t / 0.002 : 1.0);
            const float v = (float) (0.55 * std::sin (phase) * env);
            add (start + i, v, v);
        }
        // Clap on 2 and 4: three noise bursts and a tail.
        if (b % 2 == 1)
            for (size_t i = 0; i < (size_t) (0.18 * sampleRate); ++i)
            {
                const double t = (double) i / sampleRate;
                const double env = (t < 0.03 ? std::exp (-std::fmod (t, 0.01) * 300) : 0.0) + std::exp (-t * 22) * 0.6;
                const float v = (float) (noise.next() * 0.16 * env);
                add (start + i, v * 0.9f, v);
            }
        // Open hats on the off-beats, a little to the right.
        float lp = 0;
        for (size_t i = 0; i < (size_t) (0.12 * sampleRate); ++i)
        {
            const double t = (double) i / sampleRate;
            const float x = noise.next();
            lp += 0.6f * (x - lp);
            const float v = (x - lp) * (float) (0.07 * std::exp (-t * 30));
            add (at (b + 0.5) + i, v * 0.7f, v);
        }
    }

    // Bass: an off-beat saw through a soft low-pass, A minor.
    const int bassNotes[] = { 45, 45, 48, 43 };
    for (int b = 0; b < beats; ++b)
    {
        const double f = midiHz (bassNotes[(b / 4) % 4]);
        const size_t start = at (b + 0.5);
        double ph = 0, lpv = 0;
        for (size_t i = 0; i < (size_t) (0.42 * beat * sampleRate); ++i)
        {
            const double t = (double) i / sampleRate;
            ph += f / sampleRate;
            const double saw = 2 * (ph - std::floor (ph)) - 1;
            lpv += 0.08 * (saw - lpv);
            const double env = std::min (1.0, t / 0.004) * std::exp (-t * 4);
            const float v = (float) (0.32 * lpv * env);
            add (start + i, v, v * 0.92f);
        }
    }

    // Chord stabs: detuned saws, wide, dull (an unmastered top end).
    const int chords[4][3] = { { 57, 60, 64 }, { 57, 60, 64 }, { 60, 64, 67 }, { 55, 59, 62 } };
    for (int bar = 0; bar < 4; ++bar)
        for (const double offbeat : { 1.75, 3.5 })
        {
            const size_t start = at (bar * 4 + offbeat);
            for (int voice = 0; voice < 3; ++voice)
            {
                const double f = midiHz (chords[bar][voice]);
                double p1 = 0, p2 = 0.3, lpL = 0, lpR = 0;
                for (size_t i = 0; i < (size_t) (0.3 * sampleRate); ++i)
                {
                    const double t = (double) i / sampleRate;
                    p1 += f * 1.004 / sampleRate;
                    p2 += f * 0.996 / sampleRate;
                    const double s1 = 2 * (p1 - std::floor (p1)) - 1, s2 = 2 * (p2 - std::floor (p2)) - 1;
                    lpL += 0.12 * (s1 - lpL);
                    lpR += 0.12 * (s2 - lpR);
                    const double env = std::min (1.0, t / 0.005) * std::exp (-t * 9);
                    add (start + i, (float) (0.07 * lpL * env), (float) (0.07 * lpR * env));
                }
            }
        }

    // A mix that peaks around -6 dBFS.
    float peak = 0;
    for (size_t i = 0; i < n; ++i)
        peak = std::max ({ peak, std::abs (left[i]), std::abs (right[i]) });
    const float scale = peak > 0 ? 0.5f / peak : 1.0f;
    for (size_t i = 0; i < n; ++i)
    {
        left[i] *= scale;
        right[i] *= scale;
    }
}

void Demo::render (float* l, float* r, int n, bool playing) noexcept
{
    if (! playing || left.empty())
    {
        std::fill_n (l, n, 0.0f);
        std::fill_n (r, n, 0.0f);
        pos = 0;
        return;
    }
    for (int i = 0; i < n; ++i)
    {
        l[i] = left[pos];
        r[i] = right[pos];
        pos = (pos + 1) % left.size();
    }
}

} // namespace mst
