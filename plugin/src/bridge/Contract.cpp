#include "Contract.h"

#include <cmath>

namespace mst::bridge
{

namespace
{
    juce::var object (std::initializer_list<std::pair<const char*, juce::var>> fields)
    {
        auto* o = new juce::DynamicObject();
        for (const auto& [k, v] : fields)
            o->setProperty (k, v);
        return juce::var (o);
    }

    bool isNumber (const juce::var& v) { return v.isInt() || v.isInt64() || v.isDouble(); }

    /** JSON has no -Infinity: a reading below the floor goes out as the floor. */
    double finite (double v, double floor = -70.0) { return std::isfinite (v) ? std::max (v, floor) : floor; }

    template <typename Array>
    juce::var list (const Array& values, double floor = -200.0)
    {
        juce::Array<juce::var> out;
        for (const auto v : values)
            out.add (std::round (finite ((double) v, floor) * 100) / 100);
        return out;
    }

    juce::var loudness (const LoudnessReading& r)
    {
        return object ({ { "momentary", finite (r.momentary) }, { "shortTerm", finite (r.shortTerm) }, { "integrated", finite (r.integrated) },
                         { "truePeak", finite (r.truePeak, -96) }, { "maxShortTerm", finite (r.maxShortTerm) } });
    }

    juce::var slotVar (const SlotInfo& slot)
    {
        return object ({ { "hasSettings", slot.hasSettings }, { "differs", slot.differs },
                         { "presetId", slot.hasSettings ? juce::var (juce::String (slot.presetId)) : juce::var() } });
    }

    juce::var measurementVar (const MasterMeasurement& m)
    {
        return object ({ { "maxShortTerm", finite (m.maxShortTerm) }, { "target", m.target },
                         { "truePeak", finite (m.truePeak, -96) }, { "ceiling", m.ceiling },
                         { "psr", finite (m.psr, 0) }, { "toneMatch", m.toneMatch },
                         { "reachableTarget", m.reachableTarget ? juce::var (*m.reachableTarget) : juce::var() } });
    }

    juce::var verdictVar (const std::optional<Verdict>& verdict)
    {
        if (! verdict)
            return {};
        juce::var worst;
        if (const auto& w = verdict->worst)
            worst = object ({ { "hz", w->hz }, { "excessDb", w->excessDb }, { "band", w->band },
                              { "bandGainDb", w->bandGainDb }, { "cause", juce::String (w->cause) } });
        return object ({ { "master", measurementVar (verdict->master) }, { "worst", worst },
                         { "fit", verdict->fit ? measurementVar (*verdict->fit) : juce::var() } });
    }

    juce::var bellsVar (const WarmthBells& bells)
    {
        juce::Array<juce::var> out;
        for (const auto& b : bells)
            out.add (object ({ { "freq", b.freq }, { "gain", b.gain }, { "q", b.q } }));
        return out;
    }

    juce::var fitVar (const std::optional<LastFit>& fit)
    {
        if (! fit)
            return {};
        auto* changes = new juce::DynamicObject();
        for (const auto* module : kModuleIds)
        {
            juce::Array<juce::var> rows;
            for (const auto& c : fit->changes)
                if (c.id.starts_with (std::string (module) + "."))
                {
                    auto row = object ({ { "id", juce::String (c.id) }, { "before", c.before }, { "after", c.after } });
                    if (c.hz > 0)
                        row.getDynamicObject()->setProperty ("hz", c.hz);
                    rows.add (row);
                }
            changes->setProperty (module, rows);
        }
        auto* context = new juce::DynamicObject();
        for (const auto& [id, value] : fit->context)
            context->setProperty (juce::Identifier (id), value);
        return object ({ { "action", juce::String (fit->action) }, { "changes", juce::var (changes) },
                         { "context", juce::var (context) },
                         { "gainDb", fit->gainDb ? juce::var (*fit->gainDb) : juce::var() } });
    }

    std::optional<Module> moduleOf (const juce::var& v)
    {
        for (size_t i = 0; i < kModuleIds.size(); ++i)
            if (v == juce::var (kModuleIds[i]))
                return (Module) i;
        return std::nullopt;
    }
}

std::variant<Command, std::string> parseCommand (const juce::var& v)
{
    if (! v.isObject())
        return std::string ("A command is an object");
    const auto type = v["type"].toString();
    if (type == "ui.ready") return cmd::UiReady {};
    if (type == "gain.auto") return cmd::GainAuto {};
    if (type == "analysis.start") return cmd::AnalysisStart {};
    if (type == "analysis.cancel") return cmd::AnalysisCancel {};
    if (type == "slot.copy") return cmd::SlotCopy {};
    if (type == "meters.reset") return cmd::MetersReset {};
    if (type == "reference.choose") return cmd::ReferenceChoose {};
    if (type == "history.undo") return cmd::HistoryUndo {};
    if (type == "history.redo") return cmd::HistoryRedo {};
    if (type == "reference.file")
    {
        if (! v["path"].isString())
            return std::string ("reference.file needs a path");
        return cmd::ReferenceFile { v["path"].toString().toStdString() };
    }
    if (type == "param.set")
    {
        if (! v["id"].isString() || ! isNumber (v["value"]))
            return std::string ("param.set needs an id and a value");
        return cmd::ParamSet { v["id"].toString().toStdString(), (double) v["value"] };
    }
    if (type == "param.gesture")
    {
        if (! v["id"].isString() || ! v["begin"].isBool())
            return std::string ("param.gesture needs an id and begin");
        return cmd::ParamGesture { v["id"].toString().toStdString(), (bool) v["begin"] };
    }
    if (type == "preset.load")
    {
        if (! v["id"].isString())
            return std::string ("preset.load needs an id");
        return cmd::PresetLoad { v["id"].toString().toStdString() };
    }
    if (type == "lock.set")
    {
        const auto module = moduleOf (v["module"]);
        if (! module || ! v["locked"].isBool())
            return std::string ("lock.set needs a module and locked");
        return cmd::LockSet { *module, (bool) v["locked"] };
    }
    if (type == "slot.select")
    {
        const auto slot = v["slot"].toString();
        if (slot != "a" && slot != "b")
            return std::string ("slot.select needs slot a or b");
        return cmd::SlotSelect { slot == "b" };
    }
    if (type == "compare.set")
    {
        if (! v["on"].isBool())
            return std::string ("compare.set needs on");
        return cmd::CompareSet { (bool) v["on"] };
    }
    if (type == "transport.setPlaying")
    {
        if (! v["playing"].isBool())
            return std::string ("transport.setPlaying needs playing");
        return cmd::TransportSetPlaying { (bool) v["playing"] };
    }
    return "Unknown command " + type.toStdString();
}

juce::var toVar (const View& view)
{
    auto* params = new juce::DynamicObject();
    for (const auto& [id, value] : view.params)
        params->setProperty (juce::Identifier (id), value);

    juce::Array<juce::var> presets;
    std::map<std::string, std::string> familyNames;
    for (const auto& f : library().families)
        familyNames[f.id] = f.name;
    if (! view.referenceName.empty())
        presets.add (object ({ { "id", juce::String (kReferenceId) }, { "family", juce::String (kReferenceId) },
                               { "familyName", "Reference" }, { "name", juce::String (view.referenceName) } }));
    for (const auto& p : library().presets)
        presets.add (object ({ { "id", juce::String (p.id) }, { "family", juce::String (p.family) },
                               { "familyName", juce::String (familyNames[p.family]) }, { "name", juce::String (p.name) } }));

    juce::Array<juce::var> smart;
    for (const auto& id : view.smart)
        smart.add (juce::String (id));

    static constexpr std::array<const char*, 4> phases { "idle", "listening", "solving", "ready" };
    juce::var result;
    if (view.result)
    {
        const auto& r = *view.result;
        const auto& in = r.input;
        result = object ({
            { "input", object ({ { "maxShortTerm", finite (in.maxShortTerm) }, { "integrated", finite (in.integrated) },
                                 { "truePeak", finite (in.truePeak, -96) }, { "psr", finite (in.psr, 0) }, { "correlation", in.correlation },
                                 { "side", list (in.side, -60) } }) },
            { "tone", list (in.tone, -60) },
            { "master", object ({ { "maxShortTerm", finite (r.masterMaxShortTerm) }, { "reached", r.reached } }) },
            { "louderDb", std::round (r.louderDb * 10) / 10 },
            { "seconds", in.seconds },
        });
    }

    juce::Array<juce::var> tolerance, side;
    for (int t = 0; t < kThirds; ++t)
        tolerance.add (Library::tolerance (t));
    for (const auto s : view.targetSide)
        side.add (std::isfinite (s) ? juce::var (s <= -50 ? -100.0 : s) : juce::var());

    auto* locks = new juce::DynamicObject();
    locks->setProperty ("eq", view.locks.eq);
    locks->setProperty ("punch", view.locks.punch);
    locks->setProperty ("glue", view.locks.glue);
    locks->setProperty ("stereo", view.locks.stereo);
    locks->setProperty ("limit", view.locks.limit);

    return object ({
        { "version", 1 },
        { "params", juce::var (params) },
        { "presets", presets },
        { "preset", object ({ { "id", juce::String (view.presetId) }, { "modified", view.presetModified } }) },
        { "smart", smart },
        { "lastFit", fitVar (view.lastFit) },
        { "presenceArmed", view.presenceArmed },
        { "warmthBells", bellsVar (view.warmthBells) },
        { "gainManual", view.gainManual },
        { "analysis", object ({ { "phase", phases[(size_t) std::clamp (view.phase, 0, 3)] }, { "progress", view.progress }, { "matching", view.matching },
                                { "waiting", view.waiting.empty() ? juce::var() : juce::var (juce::String (view.waiting)) },
                                { "verdict", verdictVar (view.verdict) },
                                { "stage", view.stage.empty() ? juce::var() : juce::var (juce::String (view.stage)) },
                                { "relisten", view.relisten.empty() ? juce::var() : juce::var (juce::String (view.relisten)) },
                                { "remainingSeconds", view.stage.empty() ? juce::var() : juce::var (view.remainingSeconds) },
                                { "result", result } }) },
        { "target", object ({ { "tone", list (view.targetTone, -60) }, { "tolerance", tolerance }, { "side", side } }) },
        { "locks", juce::var (locks) },
        { "slot", view.slotB ? "b" : "a" },
        { "slots", object ({ { "a", slotVar (view.slots[0]) }, { "b", slotVar (view.slots[1]) } }) },
        { "compare", view.compare },
        { "compareGainDb", std::round (view.compareGainDb * 10) / 10 },
        { "glueRef", view.glueRef },
        { "latencyMs", std::round (view.latencyMs * 100) / 100 },
        { "sampleRate", view.sampleRate },
        { "standalone", view.standalone },
        { "playing", view.playing },
        { "history", object ({ { "canUndo", view.canUndo }, { "canRedo", view.canRedo },
                               { "undoLabel", view.canUndo ? juce::var (juce::String (view.undoLabel)) : juce::var() },
                               { "redoLabel", view.canRedo ? juce::var (juce::String (view.redoLabel)) : juce::var() } }) },
        { "reference", view.referenceName.empty() ? juce::var() : juce::var (juce::String (view.referenceName)) },
        { "noticeCode", view.noticeCode.empty() ? juce::var() : juce::var (juce::String (view.noticeCode)) },
        { "notice", view.notice.empty() ? juce::var() : juce::var (juce::String (view.notice)) },
    });
}

juce::var toVar (const MetersView& m)
{
    juce::var hit;
    if (m.punchHit)
        hit = object ({ { "sequence", (juce::int64) m.punchHit->sequence }, { "ms", (int) PunchHit::bins },
                        { "inputDb", list (m.punchHit->inputDb) }, { "outputDb", list (m.punchHit->outputDb) } });
    return object ({
        { "punchHit", hit },
        { "presenceDb", std::round (m.presenceDb * 100) / 100 },
        { "input", loudness (m.input) },
        { "output", loudness (m.output) },
        { "gr", object ({ { "glue", std::round (m.glueGr * 100) / 100 }, { "limit", std::round (m.limitGr * 100) / 100 }, { "punch", std::round (m.punch * 100) / 100 } }) },
        { "correlation", std::round (m.correlation * 1000) / 1000 },
        { "side", list (m.side, -60) },
        { "peaks", object ({ { "input", list (m.inputPeaks, -96) }, { "output", list (m.outputPeaks, -96) } }) },
    });
}

juce::var spectrumVar (const DisplayCurve& output, const DisplayCurve& outputAvg, const DisplayCurve& inputAvg, const float* scope, int scopeValues)
{
    juce::Array<juce::var> points;
    for (int i = 0; i < scopeValues; ++i)
        points.add (std::round (scope[i] * 1000) / 1000);
    return object ({ { "output", list (output, -120) }, { "outputAvg", list (outputAvg, -120) }, { "inputAvg", list (inputAvg, -120) }, { "scope", points } });
}

juce::var ok() { return object ({ { "ok", true } }); }

juce::var failure (const std::string& error) { return object ({ { "ok", false }, { "error", juce::String (error) } }); }

} // namespace mst::bridge
