#pragma once

// The Standalone's input: a four-bar house loop synthesised in code (no third-party audio), mixed
// like an unmastered mix (peaks around -6 dBFS, a little dull, a little wide in the lows), so the
// Standalone can show every part of the plug-in without a DAW.

#include <vector>

namespace mst
{

class Demo
{
public:
    static constexpr double kBpm = 124;
    /** Renders the loop at this rate (allocates: call from prepareToPlay). */
    void prepare (double sampleRate);
    /** Plays the loop from its start while `playing`; silence otherwise. */
    void render (float* left, float* right, int n, bool playing) noexcept;

private:
    std::vector<float> left, right;
    size_t pos = 0;
};

} // namespace mst
