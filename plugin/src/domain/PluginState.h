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
/** How far the music may stray from the captured section's loudest 3 s before AUTO listens again (LU). */
inline constexpr double kRelistenLu = 1;

/** The section ANALYZE hears. The audio thread keeps the last kAnalysisSeconds of the incoming song
    in a ring, skipping silence; once armed, the section is what arrives until it holds kAnalysisSeconds. */
class Capture
{
public:
    enum State { idle = 0, armed = 1, full = 2 };

    /** Before playback (prepareToPlay): sized for kAnalysisSeconds at this rate. */
    void prepare (double sampleRate);
    /** The section starts with up to `prerollSeconds` of the song already heard. */
    void arm (double prerollSeconds = 0) noexcept;
    void disarm() noexcept       { state.store (idle); }
    /** Audio thread. */
    void push (const float* left, const float* right, int n) noexcept;

    State current() const noexcept      { const int s = state.load(); return s == starting ? armed : (State) s; }
    double secondsHeard() const noexcept { return current() == idle ? 0 : count.load() / rate; }
    /** Blocks the audio thread has offered since arm(), heard or silent. */
    std::uint64_t offered() const noexcept { return blocks.load(); }
    /** Message thread, once full. */
    Section take() const;

private:
    static constexpr int starting = 3;   // armed; the audio thread has yet to take the preroll
    std::vector<float> left, right;
    double rate = 44100;
    int capacity = 0, heldSamples = 0;   // heldSamples: audio thread only
    std::atomic<int> state { idle }, count { 0 }, head { 0 }, preroll { 0 };
    std::atomic<std::uint64_t> blocks { 0 };
};

/** WARMTH's bells as the assistant fitted them, for the audio thread: one atomic per number, as the
    parameters are. */
class SharedBells
{
public:
    SharedBells() noexcept { store (kFlatWarmth); }
    void store (const WarmthBells& bells) noexcept
    {
        for (size_t b = 0; b < bells.size(); ++b)
            for (const auto [i, v] : { std::pair { 0, bells[b].freq }, std::pair { 1, bells[b].gain }, std::pair { 2, bells[b].q } })
                values[3 * b + (size_t) i].store (v, std::memory_order_relaxed);
    }
    WarmthBells load() const noexcept
    {
        WarmthBells bells;
        for (size_t b = 0; b < bells.size(); ++b)
            bells[b] = { values[3 * b].load (std::memory_order_relaxed), values[3 * b + 1].load (std::memory_order_relaxed),
                         values[3 * b + 2].load (std::memory_order_relaxed) };
        return bells;
    }

private:
    std::array<std::atomic<double>, 3 * kWarmthBells> values;
};

struct FitChange
{
    std::string id;
    double before = 0, after = 0, hz = 0;
};

struct LastFit
{
    std::string action;
    std::vector<FitChange> changes;
    std::optional<double> gainDb;
    std::vector<std::pair<std::string, double>> context;
};

struct SlotInfo
{
    bool hasSettings = false, differs = false;
    std::string presetId;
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
    bool presetModified = false, presenceArmed = false, gainManual = false;
    WarmthBells warmthBells = kFlatWarmth;
    std::vector<std::string> smart;
    int phase = 0;                // 0 idle, 1 listening, 2 solving, 3 ready
    double progress = 0;
    std::string waiting;
    std::optional<ResultView> result;
    std::optional<Verdict> verdict;
    std::string stage;
    std::string relisten;        // why it listens without ANALYZE: "louder", "restore", or empty
    double remainingSeconds = 0;
    std::optional<LastFit> lastFit;
    ThirdCurve targetTone {};
    std::array<double, kStereoBands> targetSide {};
    Locks locks;
    std::array<SlotInfo, 2> slots;
    bool slotB = false, compare = false, matching = false;
    double compareGainDb = 0, glueRef = -12, latencyMs = 0, sampleRate = 44100;
    bool standalone = false, playing = false;
    bool canUndo = false, canRedo = false;
    std::string undoLabel, redoLabel;
    std::string referenceName;   // empty: no reference loaded
    std::string noticeCode;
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
    SharedBells warmthBells;
    ChainSettings current() const noexcept
    {
        auto s = params.read (glueRef.load (std::memory_order_relaxed));
        s.presenceRatio = presenceRatio.load (std::memory_order_relaxed);
        s.warmthBells = warmthBells.load();
        return s;
    }
    std::atomic<bool> compare { false };
    /** How much louder the master is than the mix, from the analysis; NaN without one. */
    std::atomic<double> louderDb { std::numeric_limits<double>::quiet_NaN() };
    std::atomic<bool> internalPlaying { false };
    /** Set when an analysis lands: the processor starts its loudness readings over. */
    std::atomic<bool> resetMeters { false };
    /** Peak hold follows the settings that produced the output, independently of integrated LUFS. */
    std::atomic<std::uint64_t> outputEpoch { 0 };

    // Written by the processor.
    /** The input's short-term loudness now, NaN while the host renders offline. */
    std::atomic<double> heardLufs { std::numeric_limits<double>::quiet_NaN() };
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
    void loadPreset (const Preset& preset, const std::string& action = {});
    using Values = std::vector<std::pair<std::string, double>>;
    Values values() const;
    void recordFit (const Values& before, const std::string& action, bool gainSolved);
    void invalidateSolve();
    void cancelJobs();
    void startAnalysis();
    const Preset* findPreset (const std::string& id) const;
    /** Before a change the page asked for: the settings as they are, for UNDO. */
    void remember (std::string label, bool copy = false);
    struct Snapshot
    {
        juce::ValueTree params;
        std::string presetId;
        bool modified = false, gainManual = false;
        double glueRef = -12, presenceRatio = 0;
        WarmthBells warmthBells = kFlatWarmth;
        std::optional<LastFit> fit;
        std::optional<GainSolution> solution;
        std::optional<Verdict> verdict;
        std::uint64_t captureId = 0;
        bool fitting = false, matching = false, measuring = false;
    };
    Snapshot snapshot();
    /** `follow`: an AUTO gain solved on an older capture is solved again on this one (A/B). */
    void restoreSnapshot (const Snapshot& snapshot, bool follow = false);
    // A fit may refine EQ. A measurement checks restored settings without moving the gain.
    enum class SolveMode { match, fit, measure };
    void startSolve (SolveMode mode = SolveMode::match);
    // AUTO trusts its gain only for music as loud as the section it was solved on. Louder music, or a
    // reopened session (its audio is not saved), makes the capture listen again on its own.
    enum class Relisten { none, louder, restore };
    void relistenFor (Relisten reason);
    void followHeard();
    /** What the assistant measured on the section and no control shows (GLUE's reference) follows a new capture. */
    void followSection();
    void bump() noexcept { changes.fetch_add (1, std::memory_order_relaxed); }

    struct AnalysisJob
    {
        SectionAnalysis analysis;
        std::vector<std::string> smart;
    };
    struct SolveJob
    {
        GainSolution solution;
        Verdict verdict;
        std::optional<std::array<EqBand, kEqBands>> bands;
        std::uint64_t generation = 0;
        double presenceRatio = 0;
        WarmthBells warmthBells = kFlatWarmth;
    };

    struct Step
    {
        Snapshot saved;
        bool targetB, copy;
        std::string label;
    };
    void travel (std::vector<Step>& from, std::vector<Step>& to);
    SlotInfo otherSlot (const Values& active) const;
    std::vector<Step> past, future;   // message thread: UNDO and REDO
    enum class ReferenceError { none, unreadable, tooShort, unsupported };
    struct ReferenceJob
    {
        std::optional<Preset> goal;
        ReferenceError error = ReferenceError::none;
    };
    static ReferenceJob readReference (const juce::File& file);
    std::future<ReferenceJob> referenceJob;
    std::optional<Preset> reference;             // under `lock`: save() reads it
    ReferenceError referenceError = ReferenceError::none;
    std::shared_ptr<const Section> section;
    std::optional<SectionAnalysis> analysis;
    std::optional<GainSolution> solved;
    std::optional<Verdict> verdict;
    std::optional<MasterMeasurement> fitMeasurement() const;
    std::vector<std::string> smart;
    std::future<AnalysisJob> analysisJob;
    std::future<SolveJob> solveJob;
    std::uint64_t solveGeneration = 0, captureId = 0;
    double solveDueMs = -1;
    SolveMode dueMode = SolveMode::match;
    // A worker owns its own progress, so a superseded solve cannot advance its successor.
    struct FitWork
    {
        explicit FitWork (bool refine) : refineEq (refine), stage (refine ? FitStage::eq : FitStage::loudness) {}
        const bool refineEq;
        std::atomic<FitStage> stage;
        std::atomic<int> passes { 0 };
        std::atomic<double> elapsedMs { 0 };
    };
    std::shared_ptr<FitWork> work;
    Relisten relisten = Relisten::none;
    // trustedLufs: the loudest short-term the gain is known to suit. loudest: the most heard while
    // listening again. loweredDb: how far GAIN sits under the solve for the section, meanwhile.
    double trustedLufs = -std::numeric_limits<double>::infinity();
    double loudest = -std::numeric_limits<double>::infinity(), loweredDb = 0;
    bool lastPlaying = false;
    std::atomic<bool> hostEdit { false };
    std::optional<SolveMode> solveMode;
    int phase = 0;
    double armedAtMs = 0;
    std::uint64_t lastOffered = 0;
    double lastOfferedMs = 0, lastHeardMs = 0, lastHeard = 0;

    mutable std::mutex lock;   // what save() reads from another thread: the fields below
    std::string presetId = kDefaultPreset;
    std::atomic<bool> presetModified { false }, gainManual { false };
    Locks locks;
    bool slotB = false;
    std::array<Snapshot, 2> slots;
    std::optional<LastFit> lastFit;
    std::set<std::string> gestures;
    std::atomic<bool> applying { false };
    std::atomic<std::uint64_t> changes { 0 };
};

} // namespace mst
