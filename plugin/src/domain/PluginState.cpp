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

    double nowMs() { return juce::Time::getMillisecondCounterHiRes(); }

    /** A raw APVTS value as written: 0.7200000286 reads 0.72. */
    double plain (const std::atomic<float>* value) { return std::round ((double) value->load() * 1e5) / 1e5; }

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
    if (state.load() != idle)
        arm();
}

void Capture::arm() noexcept
{
    count.store (0);
    blocks.store (0);
    state.store (armed);
}

void Capture::push (const float* l, const float* r, int n) noexcept
{
    if (state.load (std::memory_order_acquire) != armed || capacity == 0)
        return;
    blocks.fetch_add (1, std::memory_order_relaxed);
    double sum = 0;
    for (int i = 0; i < n; ++i)
        sum += (double) l[i] * l[i] + (double) r[i] * r[i];
    if (n == 0 || 10 * std::log10 (sum / (2.0 * n) + 1e-20) < kSilentBlockDb)
        return;   // the song is not playing here: wait for it
    const int at = count.load (std::memory_order_relaxed);
    const int k = std::min (n, capacity - at);
    std::copy_n (l, k, left.data() + at);
    std::copy_n (r, k, right.data() + at);
    count.store (at + k, std::memory_order_release);
    if (at + k >= capacity)
        state.store (full, std::memory_order_release);
}

Section Capture::take() const
{
    Section s;
    const int n = count.load (std::memory_order_acquire);
    s.left.assign (left.begin(), left.begin() + n);
    s.right.assign (right.begin(), right.begin() + n);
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

juce::ValueTree PluginState::snapshot() const
{
    auto tree = const_cast<juce::AudioProcessorValueTreeState&> (apvts).copyState();
    const std::scoped_lock guard (lock);
    tree.setProperty ("glueRef", glueRef.load(), nullptr);
    tree.setProperty ("presenceRatio", presenceRatio.load(), nullptr);
    tree.setProperty ("preset", juce::String (presetId), nullptr);
    tree.setProperty ("presetModified", presetModified.load(), nullptr);
    return tree;
}

void PluginState::restoreSnapshot (const juce::ValueTree& tree)
{
    auto copy = tree.createCopy();
    const double ref = copy.getProperty ("glueRef", glueRef.load());
    const double ratio = copy.getProperty ("presenceRatio", 0.0);
    const auto id = copy.getProperty ("preset", juce::String (presetId)).toString().toStdString();
    const bool modified = copy.getProperty ("presetModified", false);
    for (const auto* key : { "glueRef", "presenceRatio", "preset", "presetModified" })
        copy.removeProperty (key, nullptr);
    applying = true;
    apvts.replaceState (copy);
    applying = false;
    glueRef = ref;
    presenceRatio = ratio;
    {
        const std::scoped_lock guard (lock);
        presetId = id;
    }
    presetModified = modified;
    bump();
}

void PluginState::remember()
{
    past.push_back (snapshot());
    if (past.size() > 64)
        past.erase (past.begin());
    future.clear();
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
    cancel = true;
    finishJobs();
    for (const auto& spec : paramSpecs())
        apvts.removeParameterListener (spec.id, this);
}

void PluginState::parameterChanged (const juce::String& id, float)
{
    bump();
    if (applying || id == "bypass")
        return;
    // A move the assistant did not make (the page's or the host's): the preset is now modified.
    // Any thread: the host's automation calls this from the audio thread, so atomics only.
    presetModified = true;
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
        presenceRatio = s.presenceRatio;
    applying = false;
}

void PluginState::loadPreset (const Preset& preset)
{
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
        setParam ("limit.target", nearestLoudness (preset.loudness));
        applying = false;
    }
    presetModified = false;
    if (section != nullptr)
        startSolve (true);
    bump();
}

void PluginState::startAnalysis()
{
    cancel = true;
    finishJobs();
    cancel = false;
    capture.arm();
    phase = 1;
    armedAtMs = lastOfferedMs = lastHeardMs = nowMs();
    lastOffered = 0;
    lastHeard = 0;
    bump();
}

void PluginState::startSolve (bool refine)
{
    if (section == nullptr)
        return;
    if (solveJob.valid())
    {
        // One solve at a time; the newest settings get solved when this one lands.
        resolvePending = true;
        refinePending = refinePending || refine;
        return;
    }
    const auto settings = current();
    const double target = kLoudnessTargets[(size_t) std::clamp ((int) std::lround (params.target->load()), 0, (int) kLoudnessTargets.size() - 1)];
    const auto generation = ++solveGeneration;
    std::string id;
    bool eqLocked = false;
    {
        const std::scoped_lock guard (lock);
        id = presetId;
        eqLocked = locks.eq;
    }
    // A copy: the job outlives a reference that a new one may replace meanwhile.
    std::optional<Preset> goal;
    if (const auto* p = findPreset (id))
        goal = *p;
    const bool refineEq = refine && ! eqLocked && goal.has_value() && analysis.has_value();
    solveJob = std::async (std::launch::async, [sec = section, settings, target, generation, refineEq, goal, a = analysis]
    {
        if (refineEq)
        {
            const auto t = tailor (*sec, *a, *goal, settings, target, true);
            return SolveJob { t.solution, t.settings.bands, generation, t.settings.presenceRatio };
        }
        return SolveJob { solveGain (*sec, settings, target), std::nullopt, generation };
    });
    bump();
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
        {
            const std::scoped_lock guard (lock);
            analysis = job.analysis;
            smart = job.smart;
        }
        std::string id;
        {
            const std::scoped_lock guard (lock);
            id = presetId;
        }
        const auto* preset = findPreset (id);
        remember();
        loadPreset (preset != nullptr ? *preset : library().presets.front());   // starts the solve
        resetMeters = true;   // the master's readings start with the master
        bump();
    }

    if (solveJob.valid() && solveJob.wait_for (std::chrono::seconds (0)) == std::future_status::ready)
    {
        const auto job = solveJob.get();
        if (job.generation == solveGeneration && ! cancel)
        {
            {
                const std::scoped_lock guard (lock);
                solved = job.solution;
            }
            applying = true;
            if (job.bands)
            {
                auto s = current();
                s.bands = *job.bands;
                presenceRatio = job.presenceRatio;
                for (const auto& [id, value] : paramValues (s, true, false, false, false, false))
                    setParam (id, value);
            }
            setParam ("limit.gain", job.solution.gainDb);
            applying = false;
            if (analysis)
                louderDb = job.solution.achieved - analysis->maxShortTerm;
        }
        if (phase == 2 && ! resolvePending)
            phase = 3;
        if (resolvePending)
        {
            resolvePending = false;
            const bool refine = refinePending;
            refinePending = false;
            startSolve (refine);
        }
        bump();
    }

    if (referenceJob.valid() && referenceJob.wait_for (std::chrono::seconds (0)) == std::future_status::ready)
    {
        if (auto goal = referenceJob.get())
        {
            {
                const std::scoped_lock guard (lock);
                reference = std::move (goal);
            }
            notice.clear();
            remember();
            loadPreset (*findPreset (kReferenceId));
        }
        else
            notice = "That file could not be read as a song (WAV, AIFF, FLAC or MP3, 6 s or longer)";
        bump();
    }

    if (solveDueMs > 0 && nowMs() >= solveDueMs)
    {
        solveDueMs = -1;
        startSolve();
    }
}

std::optional<std::string> PluginState::apply (const Command& command)
{
    // A move from the page re-solves the loudness a moment after it settles (level-matched edits).
    const auto scheduleSolve = [this] (const std::string& id)
    {
        if (section != nullptr && id != "limit.gain" && id != "bypass")
            solveDueMs = nowMs() + kResolveDelayMs;
    };

    if (const auto* set = std::get_if<cmd::ParamSet> (&command))
    {
        if (findParam (set->id) == nullptr)
            return "Unknown parameter " + set->id;
        if (! std::isfinite (set->value))
            return "Not a number for " + set->id;
        if (gestures.count (set->id) == 0)
            remember();
        setParam (set->id, set->value);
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
            remember();
            param->beginChangeGesture();
        }
        else if (! g->begin && gestures.erase (g->id) != 0)
        {
            param->endChangeGesture();
            scheduleSolve (g->id);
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
            phase = analysis ? 3 : 0;
        bump();
    }
    else if (const auto* load = std::get_if<cmd::PresetLoad> (&command))
    {
        const auto* preset = findPreset (load->id);
        if (preset == nullptr)
            return "Unknown preset " + load->id;
        remember();
        loadPreset (*preset);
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
            auto here = apvts.copyState();
            here.setProperty ("glueRef", glueRef.load(), nullptr);
            here.setProperty ("presenceRatio", presenceRatio.load(), nullptr);
            here.setProperty ("preset", juce::String (presetId), nullptr);
            slots[slotB ? 1 : 0] = here;
            auto& there = slots[sel->b ? 1 : 0];
            if (there.isValid())
            {
                applying = true;
                const double ref = there.getProperty ("glueRef", glueRef.load());
                const auto id = there.getProperty ("preset", juce::String (presetId)).toString().toStdString();
                auto copy = there.createCopy();
                copy.removeProperty ("glueRef", nullptr);
                copy.removeProperty ("presenceRatio", nullptr);
                copy.removeProperty ("preset", nullptr);
                apvts.replaceState (copy);
                glueRef = ref;
                presenceRatio = (double) there.getProperty ("presenceRatio", 0.0);
                {
                    const std::scoped_lock guard (lock);
                    presetId = id;
                }
                applying = false;
            }
            {
                const std::scoped_lock guard (lock);
                slotB = sel->b;
            }
            if (section != nullptr)
                startSolve();
            bump();
        }
    }
    else if (std::holds_alternative<cmd::SlotCopy> (command))
    {
        auto here = apvts.copyState();
        here.setProperty ("glueRef", glueRef.load(), nullptr);
        here.setProperty ("presenceRatio", presenceRatio.load(), nullptr);
        here.setProperty ("preset", juce::String (presetId), nullptr);
        slots[slotB ? 0 : 1] = here;
        bump();
    }
    else if (const auto* c = std::get_if<cmd::CompareSet> (&command))
    {
        compare = c->on;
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
        if (! file.existsAsFile())
            return "No such file: " + r->path;
        if (referenceJob.valid())
            return std::string ("A reference track is still being read");
        notice.clear();
        referenceJob = std::async (std::launch::async, [file] { return referenceGoal (file); });
        bump();
    }
    else if (std::holds_alternative<cmd::HistoryUndo> (command))
    {
        if (! past.empty())
        {
            future.push_back (snapshot());
            const auto back = past.back();
            past.pop_back();
            restoreSnapshot (back);
        }
    }
    else if (std::holds_alternative<cmd::HistoryRedo> (command))
    {
        if (! future.empty())
        {
            past.push_back (snapshot());
            const auto back = future.back();
            future.pop_back();
            restoreSnapshot (back);
        }
    }
    // ui.ready, meters.reset and reference.choose are the editor's and the processor's.
    return std::nullopt;
}

View PluginState::view() const
{
    View v;
    for (const auto& spec : paramSpecs())
        v.params.emplace_back (spec.id, plain (apvts.getRawParameterValue (spec.id)));
    {
        const std::scoped_lock guard (lock);
        v.presetId = presetId;
        v.locks = locks;
        v.slotB = slotB;
    }
    v.presetModified = presetModified.load();
    v.canUndo = ! past.empty();
    v.canRedo = ! future.empty();
    v.notice = referenceJob.valid() ? std::string() : notice;
    {
        const std::scoped_lock guard (lock);
        if (reference)
            v.referenceName = reference->name;
    }
    v.smart = smart;
    v.phase = phase;
    // A solve after an edit runs quietly beside the result; the one that tailors a goal is TAILORING.
    v.matching = phase == 3 && solveJob.valid();
    if (phase == 1)
    {
        v.progress = std::min (1.0, capture.secondsHeard() / kAnalysisSeconds);
        // The host stopped (or sends nothing at all): the song is not playing. Playing but silent
        // for a while: a quiet intro, or nothing routed into the plug-in.
        const bool noBlocks = nowMs() - lastOfferedMs > 600;
        if (! playing.load() || noBlocks)
            v.waiting = "Press play in your DAW";
        else if (nowMs() - lastHeardMs > 1500)
            v.waiting = "Waiting for sound: play the loudest part";
    }
    else if (phase == 2)
        v.progress = 0.5;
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
        state.setProperty ("locks", juce::String (locks.eq ? "e" : "") + (locks.punch ? "p" : "") + (locks.glue ? "g" : "")
                                     + (locks.stereo ? "s" : "") + (locks.limit ? "l" : ""), nullptr);
    }
    state.setProperty ("glueRef", glueRef.load(), nullptr);
    state.setProperty ("presenceRatio", presenceRatio.load(), nullptr);
    state.setProperty ("version", kStateVersion, nullptr);
    // The analysis (not its audio) comes back with the session, so its readings and smart presets stay.
    // Under the lock: a host saves from any thread while the timer may be landing a new analysis.
    const std::scoped_lock guard (lock);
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
    const auto preset = state.getProperty ("preset", kDefaultPreset).toString().toStdString();
    const bool modified = state.getProperty ("presetModified", false);
    const auto lockText = state.getProperty ("locks").toString();
    const double ref = state.getProperty ("glueRef", -12.0);
    const double ratio = state.getProperty ("presenceRatio", 0.0);
    const auto analysisText = state.getProperty ("analysis").toString();
    const auto smartText = state.getProperty ("smart").toString();
    const double master = state.getProperty ("master", std::numeric_limits<double>::quiet_NaN());
    const auto referenceText = state.getProperty ("reference").toString();
    for (const auto* key : { "preset", "presetModified", "locks", "glueRef", "presenceRatio", "version", "analysis", "smart", "master", "reference" })
        state.removeProperty (key, nullptr);
    // A parameter the saved state lacks takes its default, as in a fresh instance.
    for (const auto& spec : paramSpecs())
        if (const juce::String id (spec.id); ! state.getChildWithProperty ("id", id).isValid())
            state.appendChild (juce::ValueTree ("PARAM", { { "id", id }, { "value", spec.def } }), nullptr);

    cancel = true;
    finishJobs();
    cancel = false;
    applying = true;
    apvts.replaceState (state);
    applying = false;
    glueRef = std::isfinite (ref) ? ref : -12.0;
    presenceRatio = std::isfinite (ratio) && ratio > 0 ? ratio : 0;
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
                p.loudness = r["loudness"];
                p.ceiling = r["ceiling"];
                p.punch = 0.1;
                p.glueMode = GlueMode::dynamic;
                p.drive = 0.2;
                restoredReference = p;
            }
    {
        const std::scoped_lock guard (lock);
        reference = restoredReference;
        const bool known = library().find (preset) != nullptr || (preset == kReferenceId && reference.has_value());
        presetId = known ? preset : kDefaultPreset;
        locks = { lockText.containsChar ('e'), lockText.containsChar ('p'), lockText.containsChar ('g'), lockText.containsChar ('s'), lockText.containsChar ('l') };
    }
    presetModified = modified;
    section.reset();
    {
        const std::scoped_lock guard (lock);
        solved.reset();
        smart.clear();
        analysis = analysisText.isEmpty() ? std::nullopt : analysisFromVar (juce::JSON::parse (analysisText));
        if (analysis)
        {
            for (const auto& id : juce::StringArray::fromTokens (smartText, ",", ""))
                if (library().find (id.toStdString()) != nullptr)
                    smart.push_back (id.toStdString());
            if (std::isfinite (master))
            {
                solved = GainSolution { plain (params.gain), master, true };
                louderDb = master - analysis->maxShortTerm;
            }
        }
    }
    phase = analysis ? 3 : 0;
    bump();
    return true;
}

} // namespace mst
