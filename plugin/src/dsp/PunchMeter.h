#pragma once

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <optional>

namespace mst
{

struct PunchHit
{
    static constexpr size_t bins = 150;
    std::array<float, bins> inputDb {}, outputDb {};
    std::uint32_t sequence = 0;
};

/** One producer and one reader. Both own a private frame and exchange it with the middle
    frame at publication or pickup. A slow reader can miss hits, never race a sample write. */
class PunchMeter
{
public:
    void prepare (double sampleRate) noexcept
    {
        rate = sampleRate;
        phase = 0;
        peakIn = peakOut = held = 0;
        index = PunchHit::bins;
        frames[writer].sequence = 0;
        publish();
    }

    /** Linked peaks at the input and output of PUNCH, before GLUE. */
    void push (float input, float output) noexcept
    {
        peakIn = std::max (peakIn, input);
        peakOut = std::max (peakOut, output);
        // Accumulate in Hz so fractional samples per ms (44.1 kHz) never drift.
        phase += 1000;
        if (phase < rate)
            return;
        phase -= rate;
        // A rise of about 3 dB over the recent peak, above -30 dBFS. The 80 ms decay
        // keeps individual cycles of a sustained bass note from retriggering the trace.
        if (index == PunchHit::bins && peakIn > 0.03162f && peakIn > held * 1.413f)
            index = 0;
        held = std::max (peakIn, held * 0.98758f);
        if (index < PunchHit::bins)
        {
            auto& hit = frames[writer];
            hit.inputDb[index] = db (peakIn);
            hit.outputDb[index] = db (peakOut);
            if (++index == PunchHit::bins)
            {
                hit.sequence = ++sequence;
                publish();
            }
        }
        peakIn = peakOut = 0;
    }

    /** Message thread. Hold the last completed hit through silence and partial captures. */
    std::optional<PunchHit> latest() noexcept
    {
        if ((middle.load (std::memory_order_acquire) & ready) != 0)
            reader = middle.exchange (reader, std::memory_order_acq_rel) & ~ready;
        if (frames[reader].sequence == 0)
            return std::nullopt;
        return frames[reader];
    }

private:
    static float db (float x) noexcept { return 20.0f * std::log10 (std::max (x, 1.0e-6f)); }
    void publish() noexcept { writer = middle.exchange (writer | ready, std::memory_order_acq_rel) & ~ready; }

    static_assert (std::atomic<unsigned>::is_always_lock_free);
    static constexpr unsigned ready = 4;
    std::array<PunchHit, 3> frames {};
    std::atomic<unsigned> middle { 2 };
    unsigned writer = 0, reader = 1;
    std::uint32_t sequence = 0;
    double phase = 0, rate = 48000;
    float peakIn = 0, peakOut = 0, held = 0;
    size_t index = PunchHit::bins;
};

} // namespace mst
