#pragma once

// The assistant: what ANALYZE does once it has heard the loudest part of the song. It measures the
// captured section, turns a goal (a Preset) into settings for that song, and finds the gain that makes
// the master exactly as loud as the goal by running the real chain offline over the section.
// Pure functions of their inputs: the plug-in runs them on a worker thread, the tests run them directly.

#include "../dsp/MasterChain.h"
#include "Profiles.h"
#include "Spectrum.h"

#include <memory>
#include <string>
#include <vector>

namespace mst
{

/** A captured stretch of the song, as it reached the plug-in. */
struct Section
{
    std::vector<float> left, right;
    double sampleRate = 44100;
    int size() const noexcept { return (int) left.size(); }
    double seconds() const noexcept { return (double) left.size() / sampleRate; }
};

struct SectionAnalysis
{
    SpectralAnalysis spectrum;
    ThirdCurve tone {};                            // total power per third, normalised
    std::array<double, kStereoBands> side {};      // side minus mid, dB, per stereo band
    double maxShortTerm = -70, integrated = -70, truePeak = -70;
    double psr = 12;                               // truePeak - maxShortTerm
    double correlation = 1;
    double glueRef = -12;                          // the glue detector's loud level on this section
    double seconds = 0, sampleRate = 48000;
};

SectionAnalysis analyseSection (const Section& section);

/** Which modules keep their settings when a preset is applied (the lock icons). */
struct Locks
{
    bool eq = false, punch = false, glue = false, stereo = false, limit = false;
};

/** The EQ the goal asks for: the target minus the section's balance, with a deadband inside the
    target's tolerance, at 60 %, clamped to +4 / -6 dB, fitted with the shelves and four bells. */
std::array<EqBand, kEqBands> fitEq (const ThirdCurve& measured, const ThirdCurve& target, double sampleRate);

/** The settings `goal` asks for on this section. The modules in `locks` keep `current`'s; the gain
    stays `current`'s until solveGain finds the new one. */
ChainSettings suggest (const SectionAnalysis& a, const Preset& goal, const ChainSettings& current, const Locks& locks);

/** The loudest short-term loudness of `section` through the chain with `settings`. */
double masterLoudness (const Section& section, const ChainSettings& settings);

struct GainSolution
{
    double gainDb = 0, achieved = -70;
    bool reached = false;
};
/** The limiter's input gain that makes the master's loudest 3 s read `targetLufs`, to 0.1 LU. */
GainSolution solveGain (const Section& section, ChainSettings settings, double targetLufs);

/** The balance of `section` through the chain with `settings`, dB per third, normalised. */
ThirdCurve masterTone (const Section& section, const ChainSettings& settings);

struct Tailored
{
    ChainSettings settings;
    GainSolution solution;
};
/** `suggested` (from suggest) made exact for this section: the gain solved for `target` and, with
    `refineEq`, the EQ fitted again for the balance the rest of the chain leaves, then the gain again. */
Tailored tailor (const Section& section, const SectionAnalysis& a, const Preset& goal, ChainSettings suggested, double target, bool refineEq);

/** The presets that ask least of this song, most fitting first, at most three of one family. */
std::vector<std::string> rankPresets (const SectionAnalysis& a, const Library& lib, int count);

} // namespace mst
