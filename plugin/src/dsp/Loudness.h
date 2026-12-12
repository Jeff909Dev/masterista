#pragma once

// ITU-R BS.1770-4 loudness: K-weighting, momentary (400 ms), short-term (3 s) and gated integrated
// loudness, plus a 4x oversampled true-peak meter. Allocation happens in prepare() only, so the
// audio thread can run add() and every reading.

#include <array>
#include <atomic>
#include <cstdint>
#include <memory>
#include <cmath>
#include <limits>
#include <vector>

namespace mst
{

inline constexpr double kSilenceLufs = -70.0;

inline double toDb (double gain) noexcept { return gain > 1e-12 ? 20.0 * std::log10 (gain) : -240.0; }
inline double fromDb (double db) noexcept { return std::pow (10.0, db / 20.0); }

/** A transposed direct form II biquad in double precision, for the meters. */
struct Biquad
{
    double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
    double z1 = 0, z2 = 0;

    double process (double x) noexcept
    {
        const double y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        return y;
    }
    void reset() noexcept { z1 = z2 = 0; }
};

/** The two K-weighting stages for `sampleRate`, from the analog prototypes of BS.1770 (as
    libebur128 derives them), so the meter is exact at any rate, not only at 48 kHz. */
std::array<Biquad, 2> kWeighting (double sampleRate);

/** BS.1770-4 Annex 2 true-peak: 4x polyphase interpolation, 12 taps a phase. The peak it returns
    lags the input by kDelay samples. */
class TruePeak
{
public:
    static constexpr int kTaps = 12;
    static constexpr int kDelay = kTaps / 2;

    void reset() noexcept;
    /** The largest absolute value among the sample kDelay back and the three points between it and
        the next, interpolated. */
    float push (float x) noexcept;

private:
    std::array<float, kTaps * 2> history {};
    int pos = 0;
};

/** A stereo BS.1770 meter. add() runs on the audio thread; the readings are atomics any thread can
    load. Integrated loudness is gated over everything added since the last reset, through a histogram
    of 0.05 LU bins, so it costs the same after an hour as after a second. */
class LoudnessMeter
{
public:
    void prepare (double sampleRate);
    void reset() noexcept;
    void add (const float* left, const float* right, int n) noexcept;

    double momentary() const noexcept  { return momentaryLufs.load (std::memory_order_relaxed); }
    double shortTerm() const noexcept  { return shortTermLufs.load (std::memory_order_relaxed); }
    double integrated() const noexcept { return integratedLufs.load (std::memory_order_relaxed); }
    /** The highest true peak since reset, in dBTP. */
    double truePeak() const noexcept   { return truePeakDb.load (std::memory_order_relaxed); }
    /** The highest true peak since the last takeRecentPeak, in dBTP, and starts over. */
    double takeRecentPeak() noexcept   { return recentPeakDb.exchange (-240.0, std::memory_order_relaxed); }
    /** The loudest short-term value since reset. */
    double maxShortTerm() const noexcept { return maxShortTermLufs.load (std::memory_order_relaxed); }

private:
    void endOfStep() noexcept;
    double integratedNow() const noexcept;

    static constexpr int kBins = 1600;          // -70 .. +10 LUFS in 0.05 LU
    static constexpr double kBinLow = -70.0, kBinWidth = 0.05;

    std::array<std::array<Biquad, 2>, 2> filters {};
    std::array<TruePeak, 2> peaks {};
    int stepLength = 4800;    // 100 ms
    int inStep = 0;
    double stepSum = 0;
    std::array<double, 30> steps {};   // the last 3 s of 100 ms mean squares
    int stepCount = 0, stepPos = 0;
    std::array<std::uint32_t, kBins> histogram {};
    std::array<double, kBins> binEnergy {};
    std::uint64_t blocks = 0;

    std::atomic<double> momentaryLufs { -std::numeric_limits<double>::infinity() };
    std::atomic<double> shortTermLufs { -std::numeric_limits<double>::infinity() };
    std::atomic<double> integratedLufs { -std::numeric_limits<double>::infinity() };
    std::atomic<double> maxShortTermLufs { -std::numeric_limits<double>::infinity() };
    std::atomic<double> truePeakDb { -240.0 }, recentPeakDb { -240.0 };
};

/** Integrated loudness and true peak of a whole stereo buffer at once (the assistant's solver). */
struct BufferLoudness
{
    double integrated = -std::numeric_limits<double>::infinity();
    double truePeak = -240.0;
    double maxShortTerm = -std::numeric_limits<double>::infinity();
};
BufferLoudness measure (const float* left, const float* right, int n, double sampleRate);

} // namespace mst
