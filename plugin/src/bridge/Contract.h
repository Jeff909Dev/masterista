#pragma once

// The C++ mirror of shared/contract.ts at the WebView boundary: every juce::var that crosses it is
// parsed or built here and nowhere else.

#include "../domain/PluginState.h"

#include <juce_core/juce_core.h>

#include <variant>

namespace mst::bridge
{

inline constexpr const char* kNativeCommand = "mst_command";
inline constexpr const char* kEventState = "mst_state";
inline constexpr const char* kEventMeters = "mst_meters";
inline constexpr const char* kEventSpectrum = "mst_spectrum";
inline constexpr const char* kEventHover = "mst_hover";

/** A Command, or the reason it was rejected. */
std::variant<Command, std::string> parseCommand (const juce::var& value);

/** EngineState. */
juce::var toVar (const View& view);

struct LoudnessReading
{
    double momentary, shortTerm, integrated, truePeak, maxShortTerm;
};

struct MetersView
{
    LoudnessReading input, output;
    std::optional<PunchHit> punchHit;
    double presenceDb = 0;
    double glueGr = 0, limitGr = 0, punch = 0, correlation = 1;
    std::array<double, 4> side {};
    std::array<double, 2> inputPeaks {}, outputPeaks {};
};
/** Meters. */
juce::var toVar (const MetersView& m);

/** SpectrumFrame. */
juce::var spectrumVar (const DisplayCurve& output, const DisplayCurve& outputAvg, const DisplayCurve& inputAvg, const float* scope, int scopeValues);

juce::var ok();
juce::var failure (const std::string& error);

} // namespace mst::bridge
