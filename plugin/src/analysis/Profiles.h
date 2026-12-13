#pragma once

// The presets are goals, not settings (shared/profiles.json): a target tonal balance, a stereo image
// per band, how punchy and how glued, how much drive and how loud. The assistant turns a goal into
// settings for the song it analysed. shared/profiles.json is the only copy; it is compiled in.

#include "../dsp/MasterChain.h"
#include "Spectrum.h"

#include <string>
#include <vector>

namespace mst
{

/** LOUDNESS_TARGETS: the loudest 3 s of the master, in LUFS short-term. */
inline constexpr std::array<double, 7> kLoudnessTargets { -14, -12, -10, -9, -8, -7, -6 };
int nearestLoudness (double lufs) noexcept;

struct Family
{
    std::string id, name;
    ThirdCurve tone {};                  // normalised dB per third
    std::array<double, kStereoBands> stereo {};   // side/mid dB per stereo band
    double plr = 9;                      // true peak over max short-term, dB
    double loudness = -8, goal = -8, ceiling = -1;   // loudness: what the genre's masters reach; goal: what Masterista aims at
};

struct Preset
{
    std::string id, family, name;        // name: "Warm and Deep"; shown as "House – Warm and Deep"
    ThirdCurve tone {};                  // the family's curve with the character's shape
    std::array<double, kStereoBands> stereo {};
    double plr = 9;
    double punch = 0;                    // -1..1
    GlueMode glueMode = GlueMode::light;
    double glueGr = 1.5;                 // dB of gain reduction on the loud section
    double drive = 0.2;                  // 0..1
    double loudness = -8, goal = -8, ceiling = -1;   // as in Family; the character's offset moves both
    bool monoLow = true;
    bool usesClubCurve = false;
};

struct Library
{
    std::vector<Family> families;
    std::vector<Preset> presets;
    const Preset* find (const std::string& id) const;
    /** Tolerance of the tonal target per third, dB either side: wider at the extremes. */
    static double tolerance (int third) noexcept;
};

/** The library compiled into the binary. */
const Library& library();
/** Parses a profiles.json; throws std::runtime_error on a malformed file. */
Library parseLibrary (const std::string& json);

} // namespace mst
