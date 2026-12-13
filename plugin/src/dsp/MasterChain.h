#pragma once

// The mastering chain, in this order: EQ (WARMTH's two bells, then the bands) → PUNCH → GLUE → STEREO →
// GAIN → DRIVE → LIMIT.
// One instance plays in the plug-in; the assistant runs others offline on a captured section to
// find the gain that reaches the loudness goal. prepare() allocates, process() never does.

#include "Filters.h"
#include "Loudness.h"
#include "PunchMeter.h"

#include <juce_dsp/juce_dsp.h>

#include <array>
#include <atomic>
#include <memory>
#include <vector>

namespace mst
{

inline constexpr int kEqBands = 7;
/** The band types, fixed: a low cut, a low shelf, four bells and a high shelf. */
inline constexpr std::array<BandType, kEqBands> kBandTypes {
    BandType::lowCut, BandType::lowShelf, BandType::bell, BandType::bell, BandType::bell, BandType::bell, BandType::highShelf
};

inline constexpr int kStereoBands = 4;
/** The stereo bands' edges: LOW 20-150 Hz, LOW MID 150-600 Hz, HIGH MID 600 Hz-3 kHz, HIGH 3-20 kHz. */
inline constexpr std::array<double, kStereoBands - 1> kStereoSplits { 150, 600, 3000 };
/** At or below this a stereo band is mono: its side is removed entirely. */
inline constexpr double kSideMonoDb = -12, kSideMaxDb = 8;

// Shared by the assistant's power estimate and the two band-pass detectors.
inline constexpr double kPresenceHz = 4200, kPresenceQ = 1.5, kAnchorHz = 1000, kAnchorQ = 0.7;

enum class GlueMode { light, dynamic, tight };

struct EqBand
{
    bool on = true;
    double freq = 1000, gain = 0, q = 0.7;
};

/** One of WARMTH's bells, as the assistant fits it: its gain at full WARMTH. */
struct Bell
{
    double freq = 1000, gain = 0, q = 1;
    bool operator== (const Bell&) const = default;
};
inline constexpr int kWarmthBells = 2;
using WarmthBells = std::array<Bell, kWarmthBells>;
/** Before a fit, and for a song that needs neither: the edge cut at 4.6 kHz and the body lift at 430 Hz, flat. */
inline constexpr WarmthBells kFlatWarmth { Bell { 4600, 0, 1.15 }, Bell { 430, 0, 1.35 } };

/** What the chain plays, as plain values. The processor fills it from the parameters each block. */
struct ChainSettings
{
    bool eqOn = true;
    double eqMix = 1;                     // 0..1.5: scales every bell and shelf
    std::array<EqBand, kEqBands> bands {};
    double warmth = 0;                    // 0..1, WARMTH: scales warmthBells' gain
    WarmthBells warmthBells = kFlatWarmth; // the assistant's fit, ahead of the bands

    bool punchOn = true;
    double punch = 0;                     // -1 (softer) .. +1 (more punch)

    bool glueOn = true;
    GlueMode glueMode = GlueMode::light;
    double glueAmount = 0;                // 0..1
    bool glueScHp = true;                 // the detector hears nothing under 250 Hz
    double glueRef = -8;                  // the section's loud level at the glue's input, dB

    bool stereoOn = true;
    std::array<double, kStereoBands> sideDb {};   // kSideMonoDb .. kSideMaxDb

    bool limitOn = true;
    double gainDb = 0;                    // into the limiter: what reaches the loudness goal
    double drive = 0;                     // 0..1, saturation before the limiter
    double ceilingDb = -1;
    bool truePeak = true;

    // Internal EQ fit. Zero leaves the dynamic bell off, including on older sessions.
    double presenceRatio = 0;
};

/** The chain's meters for one block. */
struct ChainMeters
{
    float glueGrDb = 0, limitGrDb = 0, punchDb = 0;
    float presenceDb = 0;
    PunchMeter* punchMeter = nullptr;  // only the live chain captures hits
};

class MasterChain
{
public:
    MasterChain();
    ~MasterChain();

    void prepare (double sampleRate, int maxBlock);
    void reset();
    /** Initialise the offline chain before its first sample. During playback
        process() ramps to the supplied settings, including on preset changes. */
    void snapTo (const ChainSettings& s);
    /** Constant: lookahead + true-peak interpolation + oversampling. */
    int latency() const noexcept { return latencySamples; }

    /** In place. `meters` gets this call's deepest reductions. */
    void process (float* left, float* right, int n, const ChainSettings& s, ChainMeters& meters) noexcept;

    // Solver only. Record the input to LIMIT once, including the warm-up, then replay
    // it at each candidate gain. Keep doubles until the original float conversion.
    using PreGain = std::array<double, 2>;
    void processOffline (float* left, float* right, int n, const ChainSettings& s, PreGain* cache, bool replay);

private:
    struct Impl;
    std::unique_ptr<Impl> impl;
    int latencySamples = 0;
};

/** The static curve of the glue: gain change in dB for a detector level, and its mode's timing. */
struct GlueShape
{
    double ratio, attackMs, releaseMs, kneeDb;
};
GlueShape glueShape (GlueMode mode) noexcept;
double glueThreshold (double ref, double amount) noexcept;
double glueGainDb (double levelDb, double thresholdDb, const GlueShape& shape) noexcept;

} // namespace mst
