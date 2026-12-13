#pragma once

// The host parameters, mirrored by hand from shared/contract.ts PARAMS, in the host's order.
// tests/ProcessorTests.cpp checks this table against the TypeScript one (via ui/src/params.json,
// written by the UI's tests), so the two never drift.

#include "../dsp/MasterChain.h"

#include <juce_audio_processors/juce_audio_processors.h>

#include <string>
#include <vector>

namespace mst
{

enum class ParamKind { boolean, number, choice };

struct ParamSpec
{
    std::string id, name;
    ParamKind kind;
    double min, max, def, step;
    double centre = 0;                   // a skewed range's middle; 0 = linear
    std::vector<std::string> choices;
};

const std::vector<ParamSpec>& paramSpecs();
const ParamSpec* findParam (const std::string& id);
juce::AudioProcessorValueTreeState::ParameterLayout createLayout();

/** The APVTS's raw values for the audio thread, by meaning. */
struct ParamAtomics
{
    std::atomic<float>* bypass = nullptr;
    std::atomic<float>* eqOn = nullptr;
    std::atomic<float>* eqMix = nullptr;
    std::array<std::array<std::atomic<float>*, 4>, kEqBands> eq {};   // on, freq, gain, q
    std::atomic<float>* punchOn = nullptr;
    std::atomic<float>* punch = nullptr;
    std::atomic<float>* glueOn = nullptr;
    std::atomic<float>* glueMode = nullptr;
    std::atomic<float>* glueAmount = nullptr;
    std::atomic<float>* glueScHp = nullptr;
    std::atomic<float>* stereoOn = nullptr;
    std::array<std::atomic<float>*, kStereoBands> side {};
    std::atomic<float>* limitOn = nullptr;
    std::atomic<float>* gain = nullptr;
    std::atomic<float>* drive = nullptr;
    std::atomic<float>* ceiling = nullptr;
    std::atomic<float>* truePeak = nullptr;
    std::atomic<float>* target = nullptr;
    std::atomic<float>* warmth = nullptr;

    void bind (juce::AudioProcessorValueTreeState& apvts);
    /** Any thread: the chain's settings now; the glue's reference comes separately. */
    ChainSettings read (double glueRef) const noexcept;
};

/** The parameter values a ChainSettings stands for, by id (gain and target excluded). */
std::vector<std::pair<std::string, double>> paramValues (const ChainSettings& s, bool eq, bool punch, bool glue, bool stereo, bool limit);

} // namespace mst
