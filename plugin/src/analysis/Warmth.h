#pragma once

// WARMTH: what the assistant reads on its own master of the captured section, and the two bells that
// reading asks for. The thresholds are quartiles of 129 club masters measured the same way: the loud
// 4-5 kHz edge of a master is softened and its 300-600 Hz body lifted only where it falls outside the
// club's middle half (docs/research.md § Warmth). Every level is read after one constant gain brings the
// section's ungated K-weighted loudness to -14 LUFS, as the club masters were.

#include "../dsp/MasterChain.h"

namespace mst
{

struct WarmthReading
{
    double edgeRms = -300;     // 4-5 kHz, the mean power of L and R (Welch, exact band edges), dBFS
    double edgeHits = -300;    // 3.9-5.4 kHz band-pass, the 99th percentile of its 10 ms powers, dBFS
    double body = 0;           // the thirds at 316, 398 and 501 Hz, mean, normalised as the goals are, dB
    double third398 = 0, third501 = 0;
};

/** The reading of `n` stereo samples of a master at `sampleRate`. */
WarmthReading readWarmth (const float* left, const float* right, int n, double sampleRate);

/** The bells at full WARMTH for that reading: the edge cut at 4.6 kHz when both its level and its hits sit
    above the club's upper quartile, the body lift at 430 or 350 Hz when the body sits under its lower one.
    Each flat otherwise. */
WarmthBells fitWarmth (const WarmthReading& reading);

} // namespace mst
