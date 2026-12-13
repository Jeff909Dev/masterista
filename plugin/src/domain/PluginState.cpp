#include "PluginState.h"

#include <cmath>

namespace mst
{

namespace
{
    constexpr const char* kStateType = "Masterista";
    constexpr int kStateVersion = 1;
    constexpr double kResolveDelayMs = 350;
    constexpr double kSilentBlockDb = -50;
    // A capture that listens again opens with the 3 s that set it off, so its loudest 3 s are at least
    // that loud: each new section is louder than the last, and the listening cannot repeat for one part.
    constexpr double kPrerollSeconds = 3;

    double nowMs() { return juce::Time::getMillisecondCounterHiRes(); }

    /** A raw APVTS value as written: 0.7200000286 reads 0.72. */
    double plain (const std::atomic<float>* value) { return std::round ((double) value->load() * 1e5) / 1e5; }

    std::string editLabel (const std::string& id)
    {
        if (id.starts_with ("eq.") && id.find ('.', 3) != std::string::npos)
        {
            const auto field = id.substr (id.rfind ('.') + 1);
            return "EQ band " + id.substr (3, 1) + " " + (field == "freq" ? "frequency" : field == "q" ? "Q" : field);
        }
        const auto* spec = findParam (id);
        return spec ? spec->name : id;
    }

    std::string goalLabel (const Preset& preset, bool reapply)
    {
        std::string name = preset.name;
        for (const auto& family : library().families)
            if (family.id == preset.family)
                name = family.name + " \xe2\x80\x93 " + name;
        return (reapply ? "Reapply: " : "Goal: ") + name;
    }

    juce::ValueTree fitTree (const LastFit& fit)
    {
        juce::ValueTree tree ("FIT", { { "action", juce::String (fit.action) } });
        if (fit.gainDb)
            tree.setProperty ("gainDb", *fit.gainDb, nullptr);
        for (const auto& [id, value] : fit.context)
            tree.appendChild (juce::ValueTree ("CONTEXT", { { "id", juce::String (id) }, { "value", value } }), nullptr);
        for (const auto& c : fit.changes)
            tree.appendChild (juce::ValueTree ("CHANGE", { { "id", juce::String (c.id) }, { "before", c.before },
                                                           { "after", c.after }, { "hz", c.hz } }), nullptr);
        return tree;
    }

    std::optional<LastFit> readFit (const juce::ValueTree& tree)
    {
        if (! tree.isValid())
            return std::nullopt;
        LastFit fit;
        fit.action = tree["action"].toString().toStdString();
        if (fit.action != "analysis" && fit.action != "goal" && fit.action != "reapply" && fit.action != "reference")
            return std::nullopt;
        if (tree.hasProperty ("gainDb") && std::isfinite ((double) tree["gainDb"]))
            fit.gainDb = (double) tree["gainDb"];
        for (const auto& row : tree)
        {
            const auto id = row["id"].toString().toStdString();
            if (row.hasType ("CONTEXT") && findParam (id) && std::isfinite ((double) row["value"]))
                fit.context.emplace_back (id, (double) row["value"]);
            if (! row.hasType ("CHANGE"))
                continue;
            FitChange c { id, row["before"], row["after"], row["hz"] };
            if (findParam (c.id) && c.id != "bypass" && std::isfinite (c.before) && std::isfinite (c.after) && std::isfinite (c.hz))
                fit.changes.push_back (c);
        }
        return fit;
    }

    /** WARMTH's bells in a session: freq, gain and Q of each, in order. */
    juce::String bellsText (const WarmthBells& bells)
    {
        juce::StringArray numbers;
        for (const auto& b : bells)
            for (const double v : { b.freq, b.gain, b.q })
                numbers.add (juce::String (v));
        return numbers.joinIntoString (" ");
    }

    /** Flat when the session has none (it predates WARMTH) or they are not bells this version plays. */
    WarmthBells bellsFrom (const juce::String& text)
    {
        const auto numbers = juce::StringArray::fromTokens (text, " ", "");
        if (numbers.size() != 3 * kWarmthBells)
            return kFlatWarmth;
        WarmthBells bells;
        for (size_t b = 0; b < bells.size(); ++b)
        {
            const int i = 3 * (int) b;
            bells[b] = { numbers[i].getDoubleValue(), numbers[i + 1].getDoubleValue(), numbers[i + 2].getDoubleValue() };
            if (! (bells[b].freq >= 20 && bells[b].freq <= 20000 && std::abs (bells[b].gain) <= 12 && bells[b].q >= 0.1 && bells[b].q <= 10))
                return kFlatWarmth;
        }
        return bells;
    }

    juce::var analysisToVar (const SectionAnalysis& a)
    {
        auto* o = new juce::DynamicObject();
        juce::Array<juce::var> tone, side;
        for (auto v : a.tone)
            tone.add (v);
        for (auto v : a.side)
            side.add (v);
        o->setProperty ("tone", tone);
        o->setProperty ("side", side);
        o->setProperty ("maxShortTerm", a.maxShortTerm);
        o->setProperty ("integrated", a.integrated);
        o->setProperty ("truePeak", a.truePeak);
        o->setProperty ("psr", a.psr);
        o->setProperty ("correlation", a.correlation);
        o->setProperty ("glueRef", a.glueRef);
        o->setProperty ("seconds", a.seconds);
        o->setProperty ("sampleRate", a.sampleRate);
        return juce::var (o);
    }

    std::optional<SectionAnalysis> analysisFromVar (const juce::var& v)
    {
        const auto* tone = v["tone"].getArray();
        const auto* side = v["side"].getArray();
        if (tone == nullptr || side == nullptr || tone->size() != kThirds || side->size() != kStereoBands)
            return std::nullopt;
        SectionAnalysis a;
        for (int t = 0; t < kThirds; ++t)
            a.tone[(size_t) t] = (*tone)[t];
        for (int b = 0; b < kStereoBands; ++b)
            a.side[(size_t) b] = (*side)[b];
        a.maxShortTerm = v["maxShortTerm"];
        a.integrated = v["integrated"];
        a.truePeak = v["truePeak"];
        a.psr = v["psr"];
        a.correlation = v["correlation"];
        a.glueRef = v["glueRef"];
        a.seconds = v["seconds"];
        a.sampleRate = v["sampleRate"];
        a.spectrum.valid = true;
        return a;
    }
}

// ==============================================================================

void Capture::prepare (double sampleRate)
{
    rate = sampleRate;
    capacity = (int) std::ceil (kAnalysisSeconds * sampleRate);
    left.assign ((size_t) capacity, 0.0f);
    right.assign ((size_t) capacity, 0.0f);
    head = 0;
    heldSamples = 0;
    if (state.load() != idle)
        arm();
}

void Capture::arm (double prerollSeconds) noexcept
{
    preroll.store ((int) std::lround (prerollSeconds * rate));
    count.store (0);
    blocks.store (0);
    state.store (starting, std::memory_order_release);
}

void Capture::push (const float* l, const float* r, int n) noexcept
{
    int s = state.load (std::memory_order_acquire);
    if (s == full || capacity == 0 || n <= 0)
        return;
    if (s != idle)
        blocks.fetch_add (1, std::memory_order_relaxed);
    double sum = 0;
    for (int i = 0; i < n; ++i)
        sum += (double) l[i] * l[i] + (double) r[i] * r[i];
    if (10 * std::log10 (sum / (2.0 * n) + 1e-20) < kSilentBlockDb)
        return;   // the song is not playing here: wait for it
    // A disarm or a new arm() from the message thread wins over these transitions.
    if (s == starting && state.compare_exchange_strong (s, armed))
    {
        count.store (std::min (preroll.load (std::memory_order_relaxed), heldSamples), std::memory_order_relaxed);
        s = armed;
    }
    const int k = s == armed ? std::min (n, capacity - count.load (std::memory_order_relaxed)) : std::min (n, capacity);
    const int at = head.load (std::memory_order_relaxed);
    const int first = std::min (k, capacity - at);
    std::copy_n (l, first, left.data() + at);
    std::copy_n (r, first, right.data() + at);
    std::copy_n (l + first, k - first, left.data());
    std::copy_n (r + first, k - first, right.data());
    head.store ((at + k) % capacity, std::memory_order_relaxed);
    heldSamples = std::min (capacity, heldSamples + k);
    if (s != armed)
        return;
    const int heard = count.load (std::memory_order_relaxed) + k;
    count.store (heard, std::memory_order_release);
    if (heard >= capacity)
        state.compare_exchange_strong (s, full, std::memory_order_release);
}

Section Capture::take() const
{
    Section s;
    const int n = count.load (std::memory_order_acquire);
    const int start = (head.load (std::memory_order_relaxed) - n + capacity) % std::max (1, capacity);
    const int first = std::min (n, capacity - start);
    for (auto [from, to] : { std::pair { &left, &s.left }, std::pair { &right, &s.right } })
    {
        to->assign (from->begin() + start, from->begin() + start + first);
        to->insert (to->end(), from->begin(), from->begin() + (n - first));
    }
    s.sampleRate = rate;
    return s;
}

// ==============================================================================

const Preset* PluginState::findPreset (const std::string& id) const
{
    if (id == kReferenceId)
    {
        const std::scoped_lock guard (lock);
        return reference ? &*reference : nullptr;
    }
    return library().find (id);
}

PluginState::Snapshot PluginState::snapshot()
{
    auto tree = apvts.copyState();
    const std::scoped_lock guard (lock);
    return { tree, presetId, presetModified.load(), gainManual.load(), glueRef.load(), presenceRatio.load(), warmthBells.load(), lastFit, solved, verdict,
             captureId, solveMode == SolveMode::fit, solveMode == SolveMode::match || (solveDueMs > 0 && dueMode == SolveMode::match),
             solveMode == SolveMode::measure || (solveDueMs > 0 && dueMode == SolveMode::measure) };
}

void PluginState::restoreSnapshot (const Snapshot& saved, bool follow)
{
    invalidateSolve();
    applying = true;
    apvts.replaceState (saved.params.createCopy());
    applying = false;
    glueRef = saved.glueRef;
    presenceRatio = saved.presenceRatio;
    warmthBells.store (saved.warmthBells);
    {
        const std::scoped_lock guard (lock);
        presetId = saved.presetId;
        lastFit = saved.fit;
        solved = saved.captureId == captureId ? saved.solution : std::nullopt;
        verdict = saved.captureId == captureId ? saved.verdict : std::nullopt;
        louderDb = solved && analysis ? solved->achieved - analysis->maxShortTerm : std::numeric_limits<double>::quiet_NaN();
    }
    presetModified = saved.modified;
    gainManual = saved.gainManual;
    ++outputEpoch;
    const bool stale = follow && saved.captureId != captureId;
    if (stale)
        followSection();
    if (saved.fitting)
        startSolve (SolveMode::fit);
    else if (saved.matching || stale)
        startSolve();
    else if (analysis && (saved.measuring || ! solved || std::abs (solved->gainDb - plain (params.gain)) > 1e-4))
        startSolve (SolveMode::measure);
    bump();
}

PluginState::Values PluginState::values() const
{
    Values result;
    for (const auto& spec : paramSpecs())
        result.emplace_back (spec.id, plain (apvts.getRawParameterValue (spec.id)));
    return result;
}

// Diff only the two synchronous writes. Edits and automation between them are not assistant moves.
// A refined band replaces the first estimate, retaining its original starting value.
void PluginState::recordFit (const Values& before, const std::string& action, bool gainSolved)
{
    const auto after = values();
    const std::scoped_lock guard (lock);
    if (! gainSolved)
    {
        lastFit = LastFit { action, {}, {}, {} };
        // A frequency-only move still needs the original gain, as does a GLUE mode change
        // with an unchanged amount. Later manual moves must never rewrite those pairs.
        for (const auto& [id, value] : before)
            if ((id.starts_with ("eq.") && id.ends_with (".gain")) || id == "glue.mode" || id == "glue.amount")
                lastFit->context.emplace_back (id, value);
    }
    auto& rows = lastFit->changes;
    for (size_t i = 0; i < after.size(); ++i)
    {
        const auto& [id, value] = after[i];
        if (value == before[i].second || id == "bypass")
            continue;
        auto found = std::find_if (rows.begin(), rows.end(), [&] (const auto& row) { return row.id == id; });
        if (found == rows.end())
            rows.push_back ({ id, before[i].second, value });
        else if (found->before == value)
            rows.erase (found);
        else
            found->after = value;
    }
    for (auto& row : rows)
        if (row.id.starts_with ("eq.") && row.id.find ('.', 3) != std::string::npos)
            row.hz = plain (apvts.getRawParameterValue (row.id.substr (0, row.id.rfind ('.')) + ".freq"));
    if (gainSolved)
        lastFit->gainDb = plain (params.gain);
}

void PluginState::invalidateSolve()
{
    ++solveGeneration;
    solveDueMs = -1;
    solveMode.reset();
    work.reset();
    hostEdit = false;
}

void PluginState::cancelJobs()
{
    invalidateSolve();
    capture.disarm();
    // Discard the old workers without ticking a capture or applying a late reference.
    referenceJob = {};
    analysisJob = {};
    solveJob = {};
}

SlotInfo PluginState::otherSlot (const Values& active) const
{
    const auto& other = slots[slotB ? 0 : 1];
    if (! other.params.isValid())
        return {};
    bool differs = other.gainManual != gainManual.load() || other.presetId != presetId || other.glueRef != glueRef.load() || other.presenceRatio != presenceRatio.load()
                   || other.warmthBells != warmthBells.load();
    for (const auto& [id, value] : active)
    {
        if (differs)
            break;
        const auto child = other.params.getChildWithProperty ("id", juce::String (id));
        differs = ! child.isValid() || std::round ((double) child["value"] * 1e5) / 1e5 != value;
    }
    return { true, differs, other.presetId };
}

void PluginState::remember (std::string label, bool copy)
{
    past.push_back ({ copy ? slots[slotB ? 0 : 1] : snapshot(), copy ? ! slotB : slotB, copy, std::move (label) });
    if (past.size() > 64)
        past.erase (past.begin());
    future.clear();
}

// Only the affected slot travels. A copy can be undone after selecting its destination.
// Undoing the first copy into an empty slot returns to the source if necessary.
void PluginState::travel (std::vector<Step>& from, std::vector<Step>& to)
{
    if (from.empty())
        return;
    auto step = std::move (from.back());
    from.pop_back();
    auto& target = slots[step.targetB ? 1 : 0];
    const bool active = slotB == step.targetB;
    to.push_back ({ active ? snapshot() : target, step.targetB, step.copy, std::move (step.label) });
    if (! active && step.copy)
        target = step.saved;
    else if (! step.saved.params.isValid())
    {
        target = {};
        slotB = ! slotB;
        restoreSnapshot (slots[slotB ? 1 : 0]);
    }
    else
    {
        if (! active)
        {
            slots[slotB ? 1 : 0] = snapshot();
            slotB = step.targetB;
        }
        restoreSnapshot (step.saved);
    }
    bump();
}

PluginState::PluginState (juce::AudioProcessor& processor, bool isStandalone)
    : apvts (processor, nullptr, kStateType, createLayout()), standalone (isStandalone)
{
    params.bind (apvts);
    for (const auto& spec : paramSpecs())
        apvts.addParameterListener (spec.id, this);
    // A fresh instance starts on the default goal, untailored: flat EQ, the goal's glue, width and limiter.
    if (const auto* p = library().find (kDefaultPreset))
        loadPreset (*p);
    startTimerHz (20);
}

PluginState::~PluginState()
{
    stopTimer();
    cancelJobs();
    for (const auto& spec : paramSpecs())
        apvts.removeParameterListener (spec.id, this);
}

void PluginState::parameterChanged (const juce::String& id, float)
{
    ++outputEpoch;
    bump();
    if (applying || id == "bypass")
        return;
    if (id == "limit.gain")
        gainManual = true;
    // A move the assistant did not make (the page's or the host's): the preset is now modified.
    // Any thread: the host's automation calls this from the audio thread, so atomics only.
    presetModified = true;
    hostEdit = true;
}

void PluginState::setParam (const std::string& id, double value)
{
    auto* param = apvts.getParameter (id);
    if (param == nullptr)
        return;
    const bool inGesture = gestures.count (id) != 0;
    if (! inGesture)
        param->beginChangeGesture();
    param->setValueNotifyingHost (param->convertTo0to1 ((float) value));
    if (! inGesture)
        param->endChangeGesture();
}

void PluginState::writeSettings (const ChainSettings& s, const Locks& keep)
{
    applying = true;
    for (const auto& [id, value] : paramValues (s, ! keep.eq, ! keep.punch, ! keep.glue, ! keep.stereo, ! keep.limit))
        setParam (id, value);
    if (! keep.glue)
        glueRef = s.glueRef;
    if (! keep.eq)
    {
        presenceRatio = s.presenceRatio;
        warmthBells.store (s.warmthBells);
    }
    applying = false;
}

void PluginState::loadPreset (const Preset& preset, const std::string& action)
{
    invalidateSolve();
    const auto before = values();
    Locks keep;
    {
        const std::scoped_lock guard (lock);
        keep = locks;
        presetId = preset.id;
    }
    const SectionAnalysis untailored;
    const auto s = suggest (analysis ? *analysis : untailored, preset, current(), keep);
    writeSettings (s, keep);
    if (! keep.limit)
    {
        applying = true;
        setParam ("limit.target", nearestLoudness (preset.goal));
        applying = false;
    }
    presetModified = false;
    gainManual = false;
    ++outputEpoch;
    verdict.reset();
    if (! action.empty())
        recordFit (before, action, false);
    startSolve (SolveMode::fit);
    bump();
}

void PluginState::startAnalysis()
{
    // A previous edit may still be settling. Let it finish against its own section
    // while listening so CANCEL can return to measured settings without a UI stall.
    if (phase == 2)
        return;
    capture.arm();
    relisten = Relisten::none;
    phase = 1;
    armedAtMs = lastOfferedMs = lastHeardMs = nowMs();
    lastOffered = 0;
    lastHeard = 0;
    bump();
}

std::optional<MasterMeasurement> PluginState::fitMeasurement() const
{
    if (! verdict)
        return {};
    return verdict->fit ? verdict->fit : verdict->master;
}

void PluginState::relistenFor (Relisten reason)
{
    invalidateSolve();
    relisten = reason;
    loudest = -std::numeric_limits<double>::infinity();
    if (reason == Relisten::louder)
        capture.arm (kPrerollSeconds);
    phase = 1;
    armedAtMs = lastOfferedMs = lastHeardMs = nowMs();
    lastOffered = 0;
    lastHeard = 0;
    bump();
}

// Lowering GAIN by what the music exceeds the section stops the limiter crushing it within the
// meter's 3 s. The new capture then solves it exactly.
void PluginState::followHeard()
{
    const double heard = heardLufs.load();
    if (! analysis || ! std::isfinite (heard))
        return;
    const bool automatic = ! gainManual.load() && current().limitOn;
    if (phase == 3 && automatic && playing.load() && heard > trustedLufs + kRelistenLu)
    {
        remember ("Louder part");
        relistenFor (Relisten::louder);
    }
    if (relisten == Relisten::none)
        return;
    loudest = std::max (loudest, heard);
    // A reopened session waits for music as loud as its analysis, so an intro is not what it solves.
    if (relisten == Relisten::restore && capture.current() == Capture::idle && playing.load()
        && heard >= analysis->maxShortTerm - kRelistenLu)
        capture.arm (kPrerollSeconds);
    const double excess = loudest - analysis->maxShortTerm;
    if (automatic && excess > loweredDb + 0.1)
    {
        applying = true;
        setParam ("limit.gain", plain (params.gain) - (excess - loweredDb));
        applying = false;
        louderDb = louderDb.load() - (excess - loweredDb);
        loweredDb = excess;
    }
}

void PluginState::followSection()
{
    const std::scoped_lock guard (lock);
    if (analysis && ! locks.glue)
        glueRef = analysis->glueRef;
    ++outputEpoch;
}

void PluginState::startSolve (SolveMode mode)
{
    if (! analysis)
        return;
    // The dry branch is unity. There is no gain to solve while LIMIT is off.
    // Re-check ownership here as well as when a delayed or queued job lands.
    if (gainManual.load() || (mode == SolveMode::match && ! current().limitOn))
        mode = SolveMode::measure;
    // Without the analysed audio (a reopened session), or while it listens again, the next capture
    // solves instead. A measurement has nothing to change meanwhile.
    if (! section || relisten != Relisten::none)
    {
        if (relisten == Relisten::none && phase != 1 && mode != SolveMode::measure && current().limitOn)
            relistenFor (Relisten::restore);
        return;
    }
    // Only the latest request can land. An older worker finishing starts the queued request.
    solveMode = mode;
    const auto generation = ++solveGeneration;
    if (solveJob.valid())
        return;
    const auto settings = current();
    const double target = kLoudnessTargets[(size_t) std::clamp ((int) std::lround (params.target->load()), 0, (int) kLoudnessTargets.size() - 1)];
    std::string id;
    bool eqLocked = false;
    {
        const std::scoped_lock guard (lock);
        id = presetId;
        eqLocked = locks.eq;
    }
    // A copy: the job outlives a reference that a new one may replace meanwhile.
    const auto* preset = findPreset (id);
    const auto goal = preset ? *preset : library().presets.front();
    const bool refineEq = mode == SolveMode::fit && ! eqLocked;
    work = std::make_shared<FitWork> (refineEq);
    solveJob = std::async (std::launch::async, [sec = section, settings, target, generation, mode, refineEq, eqLocked,
                                               goal, a = *analysis, fit = fitMeasurement(), progress = work, start = nowMs()]
    {
        const auto report = [&] (FitStage stage, int pass)
        {
            progress->elapsedMs = nowMs() - start;
            if (pass > 0)
                ++progress->passes;
            progress->stage = stage;
        };
        auto t = tailor (*sec, a, goal, settings, target, refineEq, report, mode == SolveMode::measure);
        t.measured.eqLocked = fit ? fit->eqLocked : eqLocked;
        auto measured = assessMaster (t.measured, a, goal, t.settings, fit);
        SolveJob job { t.solution, std::move (measured), {}, generation, t.settings.presenceRatio, t.settings.warmthBells };
        if (refineEq)
            job.bands = t.settings.bands;
        return job;
    });
    bump();
}

PluginState::ReferenceJob PluginState::readReference (const juce::File& file)
{
    if (auto goal = referenceGoal (file))
        return { std::move (goal) };

    // The analysis API reports one failure. Only on that path, check the header on this worker.
    juce::AudioFormatManager formats;
    formats.registerBasicFormats();
    if (formats.findFormatForFileExtension (file.getFileExtension()) == nullptr)
        return { {}, ReferenceError::unsupported };
    std::unique_ptr<juce::AudioFormatReader> reader (formats.createReaderFor (file));
    if (reader && reader->sampleRate > 0 && (double) reader->lengthInSamples < reader->sampleRate * 6)
        return { {}, ReferenceError::tooShort };
    return { {}, ReferenceError::unreadable };
}

void PluginState::finishJobs()
{
    if (referenceJob.valid())
        referenceJob.wait();
    if (analysisJob.valid())
        analysisJob.wait();
    if (solveJob.valid())
        solveJob.wait();
    tick();
}

void PluginState::tick()
{
    if (const bool running = playing.load(); running != lastPlaying)
    {
        lastPlaying = running;
        bump();
    }

    // Host automation owns the values it writes. Re-measure once it settles, never
    // write gain back over it. The parameter listener only sets an atomic flag.
    if (hostEdit.exchange (false) && section && ! analysisJob.valid())
    {
        invalidateSolve();
        dueMode = SolveMode::measure;
        solveDueMs = nowMs() + kResolveDelayMs;
        bump();
    }
    if (work && solveMode)
        bump();
    followHeard();

    // ANALYZE: listening until the capture is full, then the analysis on a worker.
    if (phase == 1)
    {
        const auto offered = capture.offered();
        if (offered != lastOffered)
        {
            lastOffered = offered;
            lastOfferedMs = nowMs();
        }
        if (const double heard = capture.secondsHeard(); heard != lastHeard)
        {
            lastHeard = heard;
            lastHeardMs = nowMs();
        }
        if (capture.current() == Capture::full)
        {
            invalidateSolve();
            section = std::make_shared<const Section> (capture.take());
            capture.disarm();
            phase = 2;
            analysisJob = std::async (std::launch::async, [sec = section]
            {
                AnalysisJob job;
                job.analysis = analyseSection (*sec);
                job.smart = rankPresets (job.analysis, library(), 10);
                return job;
            });
        }
        bump();
    }

    if (analysisJob.valid() && analysisJob.wait_for (std::chrono::seconds (0)) == std::future_status::ready)
    {
        auto job = analysisJob.get();
        // Listening again is part of the step that started it (Louder part, or the goal or edit).
        const auto reason = std::exchange (relisten, Relisten::none);
        if (reason == Relisten::none)
            remember ("Analysis");
        ++captureId;
        trustedLufs = job.analysis.maxShortTerm;
        loweredDb = 0;
        std::string id;
        {
            const std::scoped_lock guard (lock);
            analysis = job.analysis;
            smart = job.smart;
            if (reason != Relisten::none)
                verdict.reset();   // its frozen fit was measured on the previous section
            id = presetId;
        }
        // The producer's own settings stay when the music changed under them: only the gain follows.
        const auto* preset = findPreset (id);
        if (reason != Relisten::none && presetModified.load())
        {
            followSection();
            startSolve();
        }
        else
            loadPreset (preset != nullptr ? *preset : library().presets.front(), "analysis");   // starts the solve
        resetMeters = true;   // the master's readings start with the master
        bump();
    }

    if (solveJob.valid() && solveJob.wait_for (std::chrono::seconds (0)) == std::future_status::ready)
    {
        const auto job = solveJob.get();
        if (job.generation == solveGeneration && solveMode)
        {
            {
                const std::scoped_lock guard (lock);
                solved = job.solution;
                verdict = job.verdict;
            }
            const bool fitting = solveMode == SolveMode::fit;
            const auto before = fitting ? values() : Values {};
            applying = true;
            if (job.bands)
            {
                auto s = current();
                s.bands = *job.bands;
                presenceRatio = job.presenceRatio;
                warmthBells.store (job.warmthBells);
                for (const auto& [id, value] : paramValues (s, true, false, false, false, false))
                    setParam (id, value);
            }
            if (solveMode != SolveMode::measure && ! gainManual.load() && current().limitOn)
            {
                setParam ("limit.gain", job.solution.gainDb);
                loweredDb = 0;
            }
            applying = false;
            if (fitting)
                recordFit (before, {}, true);
            solveMode.reset();
            work.reset();
            if (analysis)
                louderDb = job.solution.achieved - analysis->maxShortTerm;
        }
        if (solveMode)
            startSolve (*solveMode);
        else if (phase == 2 && ! analysisJob.valid())
            phase = 3;
        bump();
    }

    if (referenceJob.valid() && referenceJob.wait_for (std::chrono::seconds (0)) == std::future_status::ready)
    {
        auto job = referenceJob.get();
        referenceError = job.error;
        if (job.goal)
        {
            {
                const std::scoped_lock guard (lock);
                reference = std::move (job.goal);
            }
            remember ("Reference loaded");
            loadPreset (*findPreset (kReferenceId), "reference");
        }
        bump();
    }

    if (solveDueMs > 0 && nowMs() >= solveDueMs)
    {
        solveDueMs = -1;
        startSolve (dueMode);
    }
}

std::optional<std::string> PluginState::apply (const Command& command)
{
    // A move from the page re-solves the loudness a moment after it settles (level-matched edits).
    const auto scheduleSolve = [this] (const std::string& id)
    {
        if (analysis && id != "bypass")
        {
            dueMode = gainManual.load() || ! current().limitOn ? SolveMode::measure : SolveMode::match;
            solveDueMs = nowMs() + kResolveDelayMs;
            bump();
        }
    };

    if (const auto* set = std::get_if<cmd::ParamSet> (&command))
    {
        if (findParam (set->id) == nullptr)
            return "Unknown parameter " + set->id;
        if (! std::isfinite (set->value))
            return "Not a number for " + set->id;
        if (gestures.count (set->id) == 0)
            remember (editLabel (set->id));
        if (set->id != "bypass")
            invalidateSolve();
        setParam (set->id, set->value);
        // Selecting a goal explicitly also returns to AUTO when it is already selected.
        if (set->id == "limit.gain" || set->id == "limit.target")
        {
            gainManual = set->id == "limit.gain";
            presetModified = true;
            bump();
        }
        if (set->id != "bypass")
            hostEdit = false;
        if (gestures.count (set->id) == 0)
            scheduleSolve (set->id);
    }
    else if (const auto* g = std::get_if<cmd::ParamGesture> (&command))
    {
        auto* param = apvts.getParameter (g->id);
        if (param == nullptr)
            return "Unknown parameter " + g->id;
        if (g->begin && gestures.insert (g->id).second)
        {
            remember (editLabel (g->id));
            param->beginChangeGesture();
            bump();
        }
        else if (! g->begin && gestures.erase (g->id) != 0)
        {
            param->endChangeGesture();
            scheduleSolve (g->id);
        }
    }
    else if (std::holds_alternative<cmd::GainAuto> (command))
    {
        if (gainManual.load())
        {
            remember ("Auto gain");
            invalidateSolve();
            gainManual = false;
            startSolve();
            bump();
        }
    }
    else if (std::holds_alternative<cmd::AnalysisStart> (command))
    {
        startAnalysis();
    }
    else if (std::holds_alternative<cmd::AnalysisCancel> (command))
    {
        capture.disarm();
        if (phase == 1)
        {
            // Cancelling a louder part's capture accepts what was heard: only louder music listens again.
            if (relisten == Relisten::louder)
                trustedLufs = std::max (trustedLufs, loudest);
            relisten = Relisten::none;
            phase = analysis ? 3 : 0;
        }
        bump();
    }
    else if (const auto* load = std::get_if<cmd::PresetLoad> (&command))
    {
        const auto* preset = findPreset (load->id);
        if (preset == nullptr)
            return "Unknown preset " + load->id;
        const bool reapply = preset->id == presetId;
        remember (goalLabel (*preset, reapply));
        loadPreset (*preset, reapply ? "reapply" : "goal");
    }
    else if (const auto* l = std::get_if<cmd::LockSet> (&command))
    {
        const std::scoped_lock guard (lock);
        switch (l->module)
        {
            case Module::eq: locks.eq = l->locked; break;
            case Module::punch: locks.punch = l->locked; break;
            case Module::glue: locks.glue = l->locked; break;
            case Module::stereo: locks.stereo = l->locked; break;
            case Module::limit: locks.limit = l->locked; break;
        }
        bump();
    }
    else if (const auto* sel = std::get_if<cmd::SlotSelect> (&command))
    {
        if (sel->b != slotB)
        {
            slots[slotB ? 1 : 0] = snapshot();
            const auto& there = slots[sel->b ? 1 : 0];
            if (there.params.isValid())
                restoreSnapshot (there, true);
            slotB = sel->b;
            ++outputEpoch;
            bump();
        }
    }
    else if (std::holds_alternative<cmd::SlotCopy> (command))
    {
        const auto other = otherSlot (values());
        if (! other.hasSettings || other.differs)
        {
            remember ("A/B copy", true);
            slots[slotB ? 0 : 1] = snapshot();
        }
        bump();
    }
    else if (const auto* c = std::get_if<cmd::CompareSet> (&command))
    {
        if (compare.exchange (c->on) != c->on)
            ++outputEpoch;
        bump();
    }
    else if (const auto* t = std::get_if<cmd::TransportSetPlaying> (&command))
    {
        internalPlaying = t->playing;
        bump();
    }
    else if (const auto* r = std::get_if<cmd::ReferenceFile> (&command))
    {
        const juce::File file { juce::String (r->path) };
        if (referenceJob.valid())
            return std::string ("A reference track is still being read");
        if (! file.existsAsFile())
        {
            referenceError = ReferenceError::unreadable;
            bump();
            return "No such file: " + r->path;
        }
        referenceError = ReferenceError::none;
        referenceJob = std::async (std::launch::async, [file] { return readReference (file); });
        bump();
    }
    else if (std::holds_alternative<cmd::HistoryUndo> (command))
        travel (past, future);
    else if (std::holds_alternative<cmd::HistoryRedo> (command))
        travel (future, past);
    // ui.ready, meters.reset and reference.choose are the editor's and the processor's.
    return std::nullopt;
}

View PluginState::view() const
{
    View v;
    v.params = values();
    {
        const std::scoped_lock guard (lock);
        v.presetId = presetId;
        v.lastFit = lastFit;
        v.locks = locks;
        v.slotB = slotB;
    }
    v.slots[slotB ? 1 : 0] = { true, false, v.presetId };
    v.slots[slotB ? 0 : 1] = otherSlot (v.params);
    v.presetModified = presetModified.load();
    v.gainManual = gainManual.load();
    v.canUndo = ! past.empty();
    v.canRedo = ! future.empty();
    if (v.canUndo)
        v.undoLabel = past.back().label;
    if (v.canRedo)
        v.redoLabel = future.back().label;
    switch (referenceError)
    {
        case ReferenceError::none: break;
        case ReferenceError::unreadable:
            v.noticeCode = "reference.unreadable";
            v.notice = "Unreadable reference. Try WAV, AIFF, FLAC or MP3, at least 6 s.";
            break;
        case ReferenceError::tooShort:
            v.noticeCode = "reference.tooShort";
            v.notice = "Reference too short. Choose at least 6 s of music.";
            break;
        case ReferenceError::unsupported:
            v.noticeCode = "reference.unsupported";
            v.notice = "Unsupported format. Choose WAV, AIFF, FLAC or MP3.";
            break;
    }
    {
        const std::scoped_lock guard (lock);
        if (reference)
            v.referenceName = reference->name;
    }
    v.smart = smart;
    v.phase = phase;
    if (relisten != Relisten::none)
        v.relisten = relisten == Relisten::louder ? "louder" : "restore";
    // A solve after an edit runs quietly beside the result; the one that tailors a goal is TAILORING.
    v.matching = phase == 3 && section && (solveMode || solveDueMs > 0 || ! gestures.empty() || hostEdit.load());
    if (phase == 3 && ! v.matching)
        v.verdict = verdict;
    if (phase == 1)
    {
        v.progress = std::min (1.0, capture.secondsHeard() / kAnalysisSeconds);
        // The host stopped (or sends nothing at all): the song is not playing. Playing but silent
        // for a while: a quiet intro, or nothing routed into the plug-in.
        const bool noBlocks = nowMs() - lastOfferedMs > 600;
        if (! playing.load() || noBlocks)
            v.waiting = standalone ? "Start the demo loop to continue." : "Play the loudest part in your DAW.";
        else if (nowMs() - lastHeardMs > 1500)
            v.waiting = "No signal. Check that audio reaches the master bus.";
    }
    else if (phase == 2 || (solveMode == SolveMode::fit && work))
    {
        const auto stage = work ? work->stage.load() : FitStage::eq;
        v.stage = stage == FitStage::eq ? "eq" : stage == FitStage::dynamics ? "dynamics" : "loudness";
        // Seven renders per solve on a typical capture, one of them checking the knee. Use the actual
        // cost of completed passes on this machine and allow another pass near the gain limits.
        const int completed = work ? work->passes.load() : 0;
        const int expected = work && ! work->refineEq ? 7 : 14;
        const double perPass = completed ? work->elapsedMs.load() / (1000 * completed) : 0.22 * sampleRate.load() / 44100;
        const int left = std::max (stage == FitStage::loudness ? 1 : 5, expected - completed);
        v.progress = (double) completed / (completed + left);
        v.remainingSeconds = std::max (0.2, perPass * left);
    }
    if (analysis)
    {
        ResultView r;
        r.input = *analysis;
        if (solved)
        {
            r.masterMaxShortTerm = solved->achieved;
            r.reached = solved->reached;
            r.louderDb = solved->achieved - analysis->maxShortTerm;
        }
        v.result = r;
    }
    const auto* preset = findPreset (v.presetId);
    if (preset != nullptr)
    {
        v.targetTone = preset->tone;
        v.targetSide = preset->stereo;
    }
    v.compare = compare.load();
    // The analysis's own figure when there is one: the audio thread's copy lags a block behind and a
    // change of it alone sends no new state.
    v.compareGainDb = std::isfinite (louderDb.load()) ? louderDb.load() : compareGainDb.load();
    v.glueRef = glueRef.load();
    v.presenceArmed = presenceRatio.load() > 0;
    v.warmthBells = warmthBells.load();
    v.sampleRate = sampleRate.load();
    v.latencyMs = latencySamples.load() * 1000.0 / std::max (1.0, v.sampleRate);
    v.standalone = standalone;
    v.playing = playing.load();
    return v;
}

juce::MemoryBlock PluginState::save()
{
    auto state = apvts.copyState();
    {
        const std::scoped_lock guard (lock);
        state.setProperty ("preset", juce::String (presetId), nullptr);
        state.setProperty ("presetModified", presetModified.load(), nullptr);
        state.setProperty ("gainManual", gainManual.load(), nullptr);
        state.setProperty ("locks", juce::String (locks.eq ? "e" : "") + (locks.punch ? "p" : "") + (locks.glue ? "g" : "")
                                     + (locks.stereo ? "s" : "") + (locks.limit ? "l" : ""), nullptr);
    }
    state.setProperty ("glueRef", glueRef.load(), nullptr);
    state.setProperty ("presenceRatio", presenceRatio.load(), nullptr);
    state.setProperty ("warmthBells", bellsText (warmthBells.load()), nullptr);
    state.setProperty ("version", kStateVersion, nullptr);
    // The analysis (not its audio) comes back with the session, so its readings and smart presets stay.
    // Under the lock: a host saves from any thread while the timer may be landing a new analysis.
    const std::scoped_lock guard (lock);
    if (lastFit)
        state.appendChild (fitTree (*lastFit), nullptr);
    if (reference)
    {
        auto* o = new juce::DynamicObject();
        juce::Array<juce::var> tone, stereo;
        for (auto v : reference->tone)
            tone.add (v);
        for (auto v : reference->stereo)
            stereo.add (v);
        o->setProperty ("name", juce::String (reference->name));
        o->setProperty ("tone", tone);
        o->setProperty ("stereo", stereo);
        o->setProperty ("psr", reference->plr);
        o->setProperty ("loudness", reference->loudness);
        o->setProperty ("ceiling", reference->ceiling);
        state.setProperty ("reference", juce::JSON::toString (juce::var (o), true), nullptr);
    }
    if (analysis)
    {
        state.setProperty ("analysis", juce::JSON::toString (analysisToVar (*analysis), true), nullptr);
        juce::StringArray ids;
        for (const auto& id : smart)
            ids.add (id);
        state.setProperty ("smart", ids.joinIntoString (","), nullptr);
        if (solved)
            state.setProperty ("master", solved->achieved, nullptr);
    }
    juce::MemoryBlock data;
    if (const auto xml = state.createXml())
        juce::AudioProcessor::copyXmlToBinary (*xml, data);
    return data;
}

bool PluginState::restore (const void* data, int size)
{
    const auto xml = juce::AudioProcessor::getXmlFromBinary (data, size);
    if (xml == nullptr || ! xml->hasTagName (kStateType))
        return false;
    auto state = juce::ValueTree::fromXml (*xml);
    const auto fit = state.getChildWithName ("FIT");
    if (fit.isValid())
        state.removeChild (fit, nullptr);
    const auto preset = state.getProperty ("preset", kDefaultPreset).toString().toStdString();
    const bool modified = state.getProperty ("presetModified", false);
    const bool manual = state.getProperty ("gainManual", false);
    const auto lockText = state.getProperty ("locks").toString();
    const double ref = state.getProperty ("glueRef", -12.0);
    const double ratio = state.getProperty ("presenceRatio", 0.0);
    const auto bells = bellsFrom (state.getProperty ("warmthBells").toString());
    const auto analysisText = state.getProperty ("analysis").toString();
    const auto smartText = state.getProperty ("smart").toString();
    const double master = state.getProperty ("master", std::numeric_limits<double>::quiet_NaN());
    const auto referenceText = state.getProperty ("reference").toString();
    for (const auto* key : { "preset", "presetModified", "gainManual", "locks", "glueRef", "presenceRatio", "warmthBells", "version", "analysis", "smart", "master", "reference" })
        state.removeProperty (key, nullptr);
    // A parameter the saved state lacks takes its default, as in a fresh instance.
    for (const auto& spec : paramSpecs())
        if (const juce::String id (spec.id); ! state.getChildWithProperty ("id", id).isValid())
            state.appendChild (juce::ValueTree ("PARAM", { { "id", id }, { "value", spec.def } }), nullptr);

    cancelJobs();
    applying = true;
    apvts.replaceState (state);
    applying = false;
    glueRef = std::isfinite (ref) ? ref : -12.0;
    presenceRatio = std::isfinite (ratio) && ratio > 0 ? ratio : 0;
    warmthBells.store (bells);
    std::optional<Preset> restoredReference;
    if (const auto r = juce::JSON::parse (referenceText); r.isObject())
        if (const auto* tone = r["tone"].getArray(); tone != nullptr && tone->size() == kThirds)
            if (const auto* stereo = r["stereo"].getArray(); stereo != nullptr && stereo->size() == kStereoBands)
            {
                Preset p;
                p.id = p.family = kReferenceId;
                p.name = r["name"].toString().toStdString();
                for (int t = 0; t < kThirds; ++t)
                    p.tone[(size_t) t] = (*tone)[t];
                for (int b = 0; b < kStereoBands; ++b)
                    p.stereo[(size_t) b] = (*stereo)[b];
                p.monoLow = p.stereo[0] <= -50;
                p.plr = r["psr"];
                p.loudness = p.goal = r["loudness"];
                p.ceiling = r["ceiling"];
                p.punch = 0.1;
                p.glueMode = GlueMode::dynamic;
                p.drive = 0.2;
                restoredReference = p;
            }
    {
        const std::scoped_lock guard (lock);
        reference = restoredReference;
        referenceError = ReferenceError::none;
        lastFit = readFit (fit);
        past.clear();
        future.clear();
        slots = {};
        slotB = false;
        louderDb = std::numeric_limits<double>::quiet_NaN();
        const bool known = library().find (preset) != nullptr || (preset == kReferenceId && reference.has_value());
        presetId = known ? preset : kDefaultPreset;
        locks = { lockText.containsChar ('e'), lockText.containsChar ('p'), lockText.containsChar ('g'), lockText.containsChar ('s'), lockText.containsChar ('l') };
    }
    presetModified = modified;
    gainManual = manual;
    ++outputEpoch;
    section.reset();
    {
        const std::scoped_lock guard (lock);
        solved.reset();
        verdict.reset();
        smart.clear();
        analysis = analysisText.isEmpty() ? std::nullopt : analysisFromVar (juce::JSON::parse (analysisText));
        if (analysis)
        {
            for (const auto& id : juce::StringArray::fromTokens (smartText, ",", ""))
                if (library().find (id.toStdString()) != nullptr)
                    smart.push_back (id.toStdString());
            if (std::isfinite (master))
            {
                solved = GainSolution { plain (params.gain), master, false };
                louderDb = master - analysis->maxShortTerm;
            }
        }
    }
    relisten = Relisten::none;
    trustedLufs = analysis ? analysis->maxShortTerm : -std::numeric_limits<double>::infinity();
    loweredDb = 0;
    phase = analysis ? 3 : 0;
    bump();
    return true;
}

} // namespace mst
