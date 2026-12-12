#pragma once

// Everything the plug-in keeps: the host parameters (APVTS), the preset, the analysis and its
// captured section, the locks, the A/B slots and the level-matched bypass. The page's commands land
// here (apply) and the state it draws is built from here (view). The audio thread reads atomics only:
// the parameters, the assistant's detector settings, compare, and the capture it fills.

#include "../analysis/Assistant.h"
#include "../analysis/Reference.h"
#include "Command.h"
#include "Params.h"

#include <juce_audio_processors/juce_audio_processors.h>

#include <atomic>
#include <future>
#include <mutex>
#include <optional>
#include <set>

namespace mst
{

inline constexpr double kAnalysisSeconds = 12;
inline constexpr const char* kDefaultPreset = "house/balanced";

/** The section ANALYZE hears: the audio thread copies the incoming song into it while armed,
    skipping silence, until it holds kAnalysisSeconds. */
class Capture
{
public:
    enum State { idle = 0, armed = 1, full = 2 };

    /** Before playback (prepareToPlay): sized for kAnalysisSeconds at this rate. */
    void prepare (double sampleRate);
    void arm() noexcept;
    void disarm() noexcept       { state.store (idle); }
    /** Audio thread. */
    void push (const float* left, const float* right, int n) noexcept;

    State current() const noexcept      { return (State) state.load(); }
    double secondsHeard() const noexcept { return count.load() / rate; }
    /** Blocks the audio thread has offered since arm(), heard or silent. */
    std::uint64_t offered() const noexcept { return blocks.load(); }
    /** Message thread, once full. */
    Section take() const;

private:
    std::vector<float> left, right;
    double rate = 44100;
    int capacity = 0;
    std::atomic<int> state { idle }, count { 0 };
    std::atomic<std::uint64_t> blocks { 0 };
};

struct ResultView
{
    SectionAnalysis input;
    double masterMaxShortTerm = -70;
    bool reached = false;
    double louderDb = 0;
};

/** EngineState (shared/contract.ts), as the bridge serialises it. */
struct View
{
    std::vector<std::pair<std::string, double>> params;
    std::string presetId;
    bool presetModified = false;
    std::vector<std::string> smart;
    int phase = 0;                // 0 idle, 1 listening, 2 solving, 3 ready
    double progress = 0;
    std::string waiting;
    std::optional<ResultView> result;
    ThirdCurve targetTone {};
    std::array<double, kStereoBands> targetSide {};
    Locks locks;
    bool slotB = false, compare = false, matching = false;
    double compareGainDb = 0, glueRef = -12, latencyMs = 0, sampleRate = 44100;
    bool standalone = false, playing = false;
    bool canUndo = false, canRedo = false;
    std::string referenceName;   // empty: no reference loaded
    std::string notice;          // a problem the page should say, empty when none
};

class PluginState final : private juce::Timer,
                          private juce::AudioProcessorValueTreeState::Listener
{
public:
    PluginState (juce::AudioProcessor& processor, bool standalone);
    ~PluginState() override;

    juce::AudioProcessorValueTreeState apvts;
    ParamAtomics params;
    Capture capture;
    const bool standalone;

    // Read by the audio thread.
    std::atomic<double> glueRef { -12 };
    std::atomic<double> presenceRatio { 0 };
    ChainSettings current() const noexcept
    {
        auto s = params.read (glueRef.load (std::memory_order_relaxed));
        s.presenceRatio = presenceRatio.load (std::memory_order_relaxed);
        return s;
    }
    std::atomic<bool> compare { false };
    /** How much louder the master is than the mix, from the analysis; NaN without one. */
    std::atomic<double> louderDb { std::numeric_limits<double>::quiet_NaN() };
    std::atomic<bool> internalPlaying { false };
    /** Set when an analysis lands: the processor starts its loudness readings over. */
    std::atomic<bool> resetMeters { false };

    // Written by the processor.
    std::atomic<double> sampleRate { 44100 };
    std::atomic<int> latencySamples { 0 };
    std::atomic<bool> playing { false };
    std::atomic<double> compareGainDb { 0 };

    /** Message thread. The reason a command was rejected, or nothing. */
    std::optional<std::string> apply (const Command& command);
    /** Message thread. */
    View view() const;
    /** Rises with every change the page should see. */
    std::uint64_t serial() const noexcept { return changes.load (std::memory_order_relaxed); }

    /** Any thread. */
    juce::MemoryBlock save();
    /** Message thread. False when the data is not this plug-in's state. */
    bool restore (const void* data, int size);

    /** Message thread: what the timer does, for the tests that have no message loop. */
    void tick();
    /** Message thread: waits for any job in flight (the tests). */
    void finishJobs();

private:
    void timerCallback() override { tick(); }
    void parameterChanged (const juce::String& id, float) override;

    void setParam (const std::string& id, double value);
    void writeSettings (const ChainSettings& s, const Locks& keep);
    void loadPreset (const Preset& preset);
    void startAnalysis();
    const Preset* findPreset (const std::string& id) const;
    /** Before a change the page asked for: the settings as they are, for UNDO. */
    void remember();
    juce::ValueTree snapshot() const;
    void restoreSnapshot (const juce::ValueTree& snapshot);
    /** `refine`: also fit the EQ again for what the rest of the chain does (a goal being applied). */
    void startSolve (bool refine = false);
    void bump() noexcept { changes.fetch_add (1, std::memory_order_relaxed); }

    struct AnalysisJob
    {
        SectionAnalysis analysis;
        std::vector<std::string> smart;
    };
    struct SolveJob
    {
        GainSolution solution;
        std::optional<std::array<EqBand, kEqBands>> bands;
        std::uint64_t generation = 0;
        double presenceRatio = 0;
    };

    std::vector<juce::ValueTree> past, future;   // message thread: UNDO and REDO
    std::future<std::optional<Preset>> referenceJob;
    std::optional<Preset> reference;             // under `lock`: save() reads it
    std::string notice;
    std::shared_ptr<const Section> section;
    std::optional<SectionAnalysis> analysis;
    std::optional<GainSolution> solved;
    std::vector<std::string> smart;
    std::future<AnalysisJob> analysisJob;
    std::future<SolveJob> solveJob;
    std::atomic<bool> cancel { false };
    std::uint64_t solveGeneration = 0;
    double solveDueMs = -1;
    bool resolvePending = false, refinePending = false;
    int phase = 0;
    double armedAtMs = 0;
    std::uint64_t lastOffered = 0;
    double lastOfferedMs = 0, lastHeardMs = 0, lastHeard = 0;

    mutable std::mutex lock;   // what save() reads from another thread: the fields below
    std::string presetId = kDefaultPreset;
    std::atomic<bool> presetModified { false };
    Locks locks;
    bool slotB = false;
    std::array<juce::ValueTree, 2> slots;
    std::set<std::string> gestures;
    std::atomic<bool> applying { false };
    std::atomic<std::uint64_t> changes { 0 };
};

} // namespace mst
