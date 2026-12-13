#include "../src/bridge/Contract.h"
#include "../src/plugin/PluginProcessor.h"
#include "Signals.h"
#include "Test.h"

#include <BinaryData.h>
#include <juce_audio_formats/juce_audio_formats.h>

#include <cstdlib>
#include <memory>
#include <numeric>

using namespace mst;

namespace
{
    /** Feeds `seconds` of a test song (the demo loop, pink noise behind it) through the processor. */
    void play (MasteristaProcessor& p, double seconds, int block = 512)
    {
        Demo demo;
        demo.prepare (p.getSampleRate());
        juce::AudioBuffer<float> buffer (2, block);
        juce::MidiBuffer midi;
        const int blocks = (int) (seconds * p.getSampleRate() / block);
        for (int i = 0; i < blocks; ++i)
        {
            demo.render (buffer.getWritePointer (0), buffer.getWritePointer (1), block, true);
            p.processBlock (buffer, midi);
            if (i % 8 == 0)
                p.state().tick();
        }
    }

    double param (MasteristaProcessor& p, const char* id) { return p.state().apvts.getRawParameterValue (id)->load(); }

    std::optional<std::string> send (MasteristaProcessor& p, const char* json)
    {
        const auto parsed = bridge::parseCommand (juce::JSON::parse (json));
        if (const auto* e = std::get_if<std::string> (&parsed))
            return *e;
        return p.state().apply (std::get<Command> (parsed));
    }
}

TEST ("processor: reports the chain's latency and plays finite audio")
{
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, 48000, 512);
    p.prepareToPlay (48000, 512);
    CHECK (p.getLatencySamples() > 0);
    play (p, 2);
    const auto m = p.takeMeters();
    CHECK (std::isfinite (m.output.momentary));
    CHECK (m.output.truePeak <= -0.5 + 0.3);
}

namespace
{
    constexpr int transitionRate = 48000, changeAt = 24576; // a block boundary at all three sizes
    const bool reportTransitions = std::getenv ("MST_REPORT_TRANSITIONS") != nullptr;

    test::Stereo transitionMix (double seconds = 1.1)
    {
        auto x = test::pink (0.25, seconds, transitionRate, 7);
        for (int i = 0; i < x.size(); ++i)
        {
            // Put a swept kick inside the two opposing gain ramps. Keep the bass continuous.
            const double t = (double) ((i + changeAt - 576) % changeAt) / transitionRate;
            const double kick = 0.53 * std::exp (-t / 0.052)
                              * std::sin (2 * std::numbers::pi * (55 * t + 5 * (1 - std::exp (-t / 0.025))));
            const double bass = 0.19 * std::sin (2 * std::numbers::pi * 50 * i / transitionRate);
            x.left[(size_t) i] += (float) (kick + bass);
            x.right[(size_t) i] += (float) (kick + bass);
        }
        return x;
    }

    // Same independent 16-phase, 97-tap Blackman sinc as SoundLab's ceilingMargin,
    // here applied to an arbitrary output interval, with history on both sides.
    double reconstructedDb (const test::Stereo& x, int first, int end)
    {
        constexpr int half = 48;
        double peak = 0;
        for (int phase = 0; phase < 16; ++phase)
        {
            std::array<double, 2 * half + 1> taps {};
            for (int j = -half; j <= half; ++j)
            {
                const double t = j - phase / 16.0;
                const double w = std::numbers::pi * t / half;
                const double sinc = t == 0 ? 1 : std::sin (std::numbers::pi * t) / (std::numbers::pi * t);
                taps[(size_t) (j + half)] = std::abs (t) >= half ? 0 : sinc * (0.42 + 0.5 * std::cos (w) + 0.08 * std::cos (2 * w));
            }
            for (const auto* ch : { &x.left, &x.right })
                for (int i = first; i < end; ++i)
                {
                    const double y = std::inner_product (taps.begin(), taps.end(), ch->data() + i - half, 0.0);
                    peak = std::max (peak, std::abs (y));
                }
        }
        return toDb (peak);
    }

    void checkTransition (const test::Stereo& x, int block, const std::string& name, double ceiling, bool tone,
                          int first = changeAt, int end = 2 * changeAt)
    {
        // At 50 Hz the largest natural step of a full-scale sine is 0.00655.
        // Leave room for DRIVE harmonics, gain ramps and a restart at a crest.
        double worst = 0;
        for (const auto* ch : { &x.left, &x.right })
            for (int i = first; i < end; ++i)
            {
                const double sample = (*ch)[(size_t) i];
                CHECK (std::isfinite (sample));
                worst = std::max (worst, std::abs (sample - (*ch)[(size_t) i - 1]));
            }
        const double value = tone ? worst : reconstructedDb (x, first, end) - ceiling;
        const bool ok = tone ? value < 0.02 : value <= 0.0 && value > -12;
        if (reportTransitions || ! ok)
            std::cout << "      " << block << " " << name << " " << value << (tone ? " step" : " dB") << "\n";
        CHECK (ok);
    }

    void processorTransitions (int block, bool tone)
    {
        const auto mix = tone ? test::sine (50, 0.22, 1.1, transitionRate, 1.48) : transitionMix();
        MasteristaProcessor p;
        p.setPlayConfigDetails (2, 2, transitionRate, block);
        p.prepareToPlay (transitionRate, block);
        auto& state = p.state();
        const auto set = [&] (const char* id, double value) { CHECK (! state.apply (cmd::ParamSet { id, value })); };
        const auto render = [&] (const std::string& name, auto change)
        {
            auto x = mix;
            juce::MidiBuffer midi;
            const auto before = state.current();
            for (int i = 0; i < x.size(); i += block)
            {
                if (i == changeAt)
                    change();
                float* channels[] = { x.left.data() + i, x.right.data() + i };
                juce::AudioBuffer<float> buffer (channels, 2, std::min (block, x.size() - i));
                p.processBlock (buffer, midi);
            }
            const auto after = state.current();
            const int aligned = changeAt + p.getLatencySamples();
            if (! tone && ! after.truePeak)
            {
                // Check the TP handoff through one fast release. In settled sample
                // mode check sample peaks and compare ISP to an always-off control.
                if (before.truePeak)
                    checkTransition (x, block, name, after.ceilingDb, false, changeAt, aligned + transitionRate * 30 / 1000);
                const double limit = fromDb (after.ceilingDb);
                for (const auto* ch : { &x.left, &x.right })
                    for (int i = changeAt; i < 2 * changeAt; ++i)
                        CHECK (std::abs ((*ch)[(size_t) i]) <= limit);
                return reconstructedDb (x, changeAt, 2 * changeAt) - after.ceilingDb;
            }
            // A lower ceiling must hold by the time the first affected sample comes out.
            const bool falling = ! tone && after.ceilingDb < before.ceilingDb;
            if (falling)
                CHECK (reconstructedDb (x, changeAt, aligned) <= before.ceilingDb);
            checkTransition (x, block, name, after.ceilingDb, tone, falling ? aligned : changeAt);
            return 0.0;
        };

        for (auto id : { "eq.on", "punch.on", "glue.on", "stereo.on", "limit.on" })
            set (id, 0);
        set ("limit.gain", 18);
        set ("limit.drive", 0);
        set ("limit.ceiling", -0.5);
        set ("limit.tp", 1);
        render ("LIMIT on", [&] { set ("limit.on", 1); });
        render ("LIMIT off", [&] { set ("limit.on", 0); });
        const double heldPeak = p.takeMeters().output.truePeak;
        CHECK (heldPeak <= -0.5);
        set ("limit.on", 1);
        const double switched = render ("TP off", [&] { set ("limit.tp", 0); });
        const double sampleMode = render ("TP already off", [] {});
        if (! tone)
        {
            if (reportTransitions)
                std::cout << "      " << block << " held " << heldPeak << " dBTP, TP off vs control "
                          << switched << " / " << sampleMode << " dB\n";
            CHECK (sampleMode > 0);
            NEAR (switched, sampleMode, 0.001);
        }
        render ("TP on", [&] { set ("limit.tp", 1); });
        render ("ceiling down", [&] { set ("limit.ceiling", -3); });
        render ("ceiling up", [&] { set ("limit.ceiling", -0.5); });
        render ("DRIVE up", [&] { set ("limit.drive", 1); });
        render ("DRIVE down", [&] { set ("limit.drive", 0); });
        render ("gain up", [&] { set ("limit.gain", 24.6); });
        render ("gain down", [&] { set ("limit.gain", 17.9); });
        set ("eq.2.gain", 4);
        set ("punch.amount", 0.75);
        set ("glue.amount", 0.85);
        set ("stereo.1", -12);
        set ("stereo.4", 3);
        for (auto id : { "eq.on", "punch.on", "glue.on", "stereo.on" })
        {
            render (id, [&] { set (id, 1); });
            render (std::string (id) + " -> off", [&] { set (id, 0); });
        }
        state.apply (cmd::SlotSelect { true });
        set ("limit.on", 0);
        set ("limit.gain", 24.6);
        set ("limit.drive", 0.35);
        set ("stereo.on", 1);
        state.apply (cmd::SlotSelect { false });
        render ("A to B", [&] { state.apply (cmd::SlotSelect { true }); });
        CHECK (! state.current().limitOn);
        render ("B to A", [&] { state.apply (cmd::SlotSelect { false }); });
        CHECK (state.current().limitOn);
        render ("preset", [&] { CHECK (! state.apply (cmd::PresetLoad { "house/balanced" })); });

        // Two mastered slots can also recall different fitted compressor levels.
        const auto configureSlot = [&] (double gain, double ref, GlueMode mode)
        {
            for (auto id : { "eq.on", "punch.on", "stereo.on", "limit.drive" })
                set (id, 0);
            set ("limit.on", 1);
            set ("limit.gain", gain);
            set ("glue.on", 1);
            set ("glue.amount", 0.85);
            set ("glue.mode", (int) mode);
            state.glueRef = ref;
        };
        configureSlot (17.9, -22, GlueMode::light);
        state.apply (cmd::SlotSelect { true });
        configureSlot (24.6, -12, GlueMode::tight);
        state.apply (cmd::SlotSelect { false });
        render ("masters A to B", [&] { state.apply (cmd::SlotSelect { true }); });
        render ("masters B to A", [&] { state.apply (cmd::SlotSelect { false }); });
    }
}

TEST ("transitions: high gain stays inside LIMIT at host block boundaries")
{
    for (int block : { 32, 512, 2048 })
        for (bool tone : { false, true })
            processorTransitions (block, tone);
}

TEST ("transitions: quiet mix at -27.8 LUFS with large solved gains")
{
    auto mix = transitionMix (3.2);
    const auto loud = measure (mix.left.data(), mix.right.data(), mix.size(), transitionRate);
    const float trim = (float) fromDb (-27.8 - loud.maxShortTerm);
    for (auto* ch : { &mix.left, &mix.right })
        for (auto& sample : *ch)
            sample *= trim;
    for (double gain : { 24.6, 17.9 })
    {
        MasterChain chain;
        constexpr int block = 512;
        chain.prepare (transitionRate, block);
        ChainSettings s;
        s.eqOn = s.punchOn = s.glueOn = s.stereoOn = false;
        s.gainDb = gain;
        s.ceilingDb = -0.5;
        chain.snapTo (s);
        auto x = mix;
        ChainMeters meters;
        for (int i = 0; i < x.size(); i += block)
        {
            s.limitOn = i < changeAt || i >= 2 * changeAt;
            chain.process (x.left.data() + i, x.right.data() + i, std::min (block, x.size() - i), s, meters);
        }
        checkTransition (x, block, "quiet off " + std::to_string (gain), s.ceilingDb, false);
        checkTransition (x, block, "quiet on " + std::to_string (gain), s.ceilingDb, false, 2 * changeAt, 3 * changeAt);
    }
}

TEST ("transitions: high gain on prepare, reset and direct preset snap")
{
    for (int block : { 32, 512, 2048 })
        for (bool tone : { false, true })
        {
            const auto mix = tone ? test::sine (50, 0.22, 1.1, transitionRate, 1.48) : transitionMix();
            for (std::string mode : { "cold", "prepare", "reset", "snap off", "snap on", "snap gain" })
            {
                MasterChain chain;
                ChainSettings s;
                s.eqOn = s.punchOn = s.glueOn = s.stereoOn = false;
                s.gainDb = 18;
                s.ceilingDb = -0.5;
                s.limitOn = mode != "snap on";
                chain.prepare (transitionRate, block);
                auto x = mix;
                ChainMeters meters;
                if (mode == "cold")
                    for (auto* ch : { &x.left, &x.right })
                        std::fill_n (ch->begin(), changeAt, 0.0f);
                for (int i = mode == "cold" ? changeAt : 0; i < x.size(); i += block)
                {
                    if (i == changeAt)
                    {
                        if (mode == "prepare")
                            chain.prepare (transitionRate, block);
                        else if (mode == "reset")
                            chain.reset();
                        else if (mode != "cold")
                        {
                            if (mode == "snap gain")
                                s.gainDb = 24.6;
                            else
                                s.limitOn = ! s.limitOn;
                            chain.snapTo (s);
                        }
                    }
                    chain.process (x.left.data() + i, x.right.data() + i, std::min (block, x.size() - i), s, meters);
                }
                checkTransition (x, block, mode, s.ceilingDb, tone);
            }
        }
}

TEST ("parameters: the C++ table is the contract's, in the host's order")
{
    // shared/golden/params.json is written from shared/contract.ts PARAMS by the UI's tests.
    const auto file = juce::File (MST_SOURCE_DIR).getChildFile ("../shared/golden/params.json");
    const auto golden = juce::JSON::parse (file.loadFileAsString());
    const auto* list = golden.getArray();
    CHECK (list != nullptr);
    if (list == nullptr)
        return;
    const auto& specs = paramSpecs();
    CHECK ((int) specs.size() == list->size());
    for (int i = 0; i < std::min ((int) specs.size(), list->size()); ++i)
    {
        const auto& g = (*list)[i];
        const auto& s = specs[(size_t) i];
        CHECK (g["id"].toString().toStdString() == s.id);
        NEAR ((double) g["min"], s.min, 1e-9);
        NEAR ((double) g["max"], s.max, 1e-9);
        NEAR ((double) g["default"], s.def, 1e-9);
    }
}

TEST ("state: ANALYZE listens, tailors the preset and solves the loudness")
{
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, 48000, 512);
    p.prepareToPlay (48000, 512);
    CHECK (! send (p, R"({"type":"preset.load","id":"tech-house/balanced"})"));
    CHECK (! send (p, R"({"type":"analysis.start"})"));
    CHECK (p.state().view().phase == 1);
    play (p, kAnalysisSeconds + 1);
    p.state().tick();
    CHECK (p.state().view().phase == 2);
    CHECK (p.state().view().stage == "eq");
    CHECK (p.state().view().remainingSeconds > 0);
    CHECK (! p.state().view().verdict);
    p.state().finishJobs();
    p.state().finishJobs();
    const auto v = p.state().view();
    CHECK (v.phase == 3);
    CHECK (v.result.has_value());
    CHECK (v.smart.size() == 10);
    CHECK (! v.presetModified);
    if (v.result)
    {
        NEAR (v.result->masterMaxShortTerm, -9, 0.15);   // the goal, under the -7 club masters reach
        CHECK (v.result->louderDb > 3);
    }
    CHECK (param (p, "limit.gain") > 3);
    const auto rendered = bridge::toVar (v)["analysis"];
    CHECK (rendered["stage"].isVoid() && rendered["remainingSeconds"].isVoid());
    CHECK (rendered["verdict"]["fit"].isVoid());
    const auto master = rendered["verdict"]["master"];
    NEAR ((double) master["target"], -9, 1e-6);
    NEAR ((double) master["ceiling"], param (p, "limit.ceiling"), 1e-6);
    NEAR ((double) master["maxShortTerm"], (double) rendered["result"]["master"]["maxShortTerm"], 1e-9);
    NEAR ((double) master["psr"], (double) master["truePeak"] - (double) master["maxShortTerm"], 1e-9);
    CHECK (master["toneMatch"].isDouble());
    const auto fit = bridge::toVar (v)["lastFit"];
    CHECK (fit["action"].toString() == "analysis");
    NEAR ((double) fit["gainDb"], param (p, "limit.gain"), 1e-4);
    CHECK (fit["changes"]["eq"].size() > 0);
    CHECK (fit["changes"]["limit"].size() > 0);
    if (v.lastFit)
        for (const auto& c : v.lastFit->changes)
        {
            CHECK (c.before != c.after);
            NEAR (c.after, param (p, c.id.c_str()), 1e-4);
        }
    CHECK (param (p, "stereo.1") <= kSideMonoDb + 1e-3);

    // A move from the page marks the preset modified and solves the loudness again.
    CHECK (! send (p, R"({"type":"param.set","id":"eq.4.gain","value":3})"));
    CHECK (p.state().view().presetModified);
    CHECK (p.state().view().matching && ! p.state().view().verdict);
    juce::Thread::sleep (400);
    p.state().tick();
    p.state().finishJobs();
    NEAR (p.state().view().result->masterMaxShortTerm, -9, 0.15);
    CHECK (juce::JSON::toString (fit) == juce::JSON::toString (bridge::toVar (p.state().view())["lastFit"]));

    const auto edited = bridge::toVar (p.state().view())["analysis"]["verdict"];
    CHECK (juce::JSON::toString (edited["fit"]) == juce::JSON::toString (master));
    CHECK (edited["master"].isObject());

    // A gain edit must be measured without moving the knob, even across a cancelled
    // recapture. Subsequent edits compare with the assistant, not with this measurement.
    p.state().apply (cmd::ParamSet { "limit.gain", 1.25 });
    p.state().apply (cmd::AnalysisStart {});
    p.state().apply (cmd::AnalysisCancel {});
    CHECK (p.state().view().matching && ! p.state().view().verdict);
    juce::Thread::sleep (400);
    p.state().tick();
    p.state().finishJobs();
    NEAR (param (p, "limit.gain"), 1.25, 1e-4);
    const auto manual = p.state().view();
    CHECK (manual.verdict && manual.verdict->fit && manual.result && ! manual.result->reached);
    if (manual.verdict && manual.verdict->fit)
        NEAR (manual.verdict->fit->maxShortTerm, (double) master["maxShortTerm"], 1e-9);
    p.state().apply (cmd::HistoryUndo {});
    CHECK (juce::JSON::toString (bridge::toVar (p.state().view())["analysis"]["verdict"]) == juce::JSON::toString (edited));

    // Undo while a different goal is still refining, then redo that pending fit.
    const auto editedGain = param (p, "limit.gain");
    p.state().apply (cmd::PresetLoad { "pop/balanced" });
    CHECK (p.state().view().matching);
    p.state().apply (cmd::HistoryUndo {});
    p.state().finishJobs();
    NEAR (param (p, "limit.gain"), editedGain, 1e-4);
    CHECK (p.state().view().lastFit->action == "analysis");
    p.state().apply (cmd::HistoryRedo {});
    p.state().finishJobs();
    const auto redone = p.state().view();
    CHECK (redone.lastFit && redone.lastFit->action == "goal" && redone.lastFit->gainDb.has_value());
    CHECK (! redone.matching);
    CHECK (redone.verdict && ! redone.verdict->fit);
    // A manually set gain in the overwritten slot must also survive the next worker result.
    p.state().apply (cmd::SlotSelect { true });
    p.state().apply (cmd::ParamSet { "limit.gain", 1.25 });
    p.state().apply (cmd::SlotSelect { false });
    p.state().apply (cmd::SlotCopy {});
    p.state().apply (cmd::HistoryUndo {});
    p.state().apply (cmd::SlotSelect { true });
    p.state().finishJobs();
    NEAR (param (p, "limit.gain"), 1.25, 1e-4);
    p.state().apply (cmd::SlotSelect { false });
    const auto saved = p.state().save();
    CHECK (p.state().restore (saved.getData(), (int) saved.getSize()));
    const auto restored = p.state().view();
    CHECK (restored.lastFit && restored.lastFit->gainDb.has_value());
    CHECK (! restored.verdict && restored.result && ! restored.result->reached);
    if (restored.lastFit && restored.lastFit->gainDb)
        NEAR (*restored.lastFit->gainDb, param (p, "limit.gain"), 1e-4);
}

TEST ("state: a saved session comes back with its parameters, preset, locks and analysis")
{
    MasteristaProcessor a;
    a.setPlayConfigDetails (2, 2, 44100, 512);
    a.prepareToPlay (44100, 512);
    CHECK (! send (a, R"({"type":"preset.load","id":"pop/bright-punchy"})"));
    CHECK (! send (a, R"({"type":"lock.set","module":"stereo","locked":true})"));
    CHECK (! send (a, R"({"type":"param.set","id":"punch.amount","value":0.42})"));
    juce::MemoryBlock saved;
    a.getStateInformation (saved);

    MasteristaProcessor b;
    b.setStateInformation (saved.getData(), (int) saved.getSize());
    const auto v = b.state().view();
    CHECK (v.presetId == "pop/bright-punchy");
    CHECK (v.locks.stereo && ! v.locks.eq);
    NEAR (param (b, "punch.amount"), 0.42, 1e-4);
}

TEST ("state: A/B keeps two sets of settings")
{
    MasteristaProcessor p;
    CHECK (! send (p, R"({"type":"param.set","id":"glue.amount","value":0.2})"));
    CHECK (! send (p, R"({"type":"slot.select","slot":"b"})"));
    CHECK (! send (p, R"({"type":"param.set","id":"glue.amount","value":0.8})"));
    CHECK (! send (p, R"({"type":"slot.select","slot":"a"})"));
    NEAR (param (p, "glue.amount"), 0.2, 1e-4);
    CHECK (! send (p, R"({"type":"slot.select","slot":"b"})"));
    NEAR (param (p, "glue.amount"), 0.8, 1e-4);
}

TEST ("bridge: malformed commands are rejected with a reason")
{
    MasteristaProcessor p;
    CHECK (send (p, R"({"type":"nope"})").has_value());
    CHECK (send (p, R"({"type":"param.set","id":"nope","value":1})").has_value());
    CHECK (send (p, R"({"type":"preset.load","id":"nope"})").has_value());
    CHECK (send (p, R"({"type":"lock.set","module":"x","locked":true})").has_value());
}

TEST ("webapp: the zipped page in the binary has index.html and every file it links")
{
    juce::MemoryInputStream zipped (BinaryData::webapp_zip, (size_t) BinaryData::webapp_zipSize, false);
    juce::ZipFile zip (zipped);
    CHECK (zip.getNumEntries() > 0);
    const auto* index = zip.getEntry ("index.html");
    CHECK (index != nullptr);
    if (index == nullptr)
        return;
    std::unique_ptr<juce::InputStream> in (zip.createStreamForEntry (*index));
    const auto html = in->readEntireStreamAsString();
    // Every ./assets/... the page links must be in the zip: the plug-in has no network.
    int from = 0;
    while ((from = html.indexOf (from, "./assets/")) >= 0)
    {
        const auto end = html.indexOfAnyOf ("\"' >", from);
        const auto path = html.substring (from + 2, end);
        CHECK (zip.getEntry (path) != nullptr);
        from = end;
    }
}

TEST ("processor: the meters and the spectrum can be read before prepareToPlay (an editor opened first)")
{
    // pluginval opens the editor before preparing the plug-in; its 30 Hz timer reads both at once.
    MasteristaProcessor p;
    const auto m = p.takeMeters();
    CHECK (std::isfinite (m.correlation));
    const auto s = p.takeSpectrum();
    CHECK (s["output"].isArray());
    juce::MemoryBlock state;
    p.getStateInformation (state);
    CHECK (state.getSize() > 0);
}

TEST ("reference: a finished song becomes the goal, and comes back with the session")
{
    // A 20 s song on disk: the demo loop, written as a 24-bit WAV.
    const auto folder = juce::File::getSpecialLocation (juce::File::currentExecutableFile)
                            .getSiblingFile ("reference-" + juce::Uuid().toString());
    const auto created = folder.createDirectory();
    CHECK (created.wasOk());
    if (created.failed())
        return;
    const auto file = folder.getChildFile ("Masterista Reference Test.wav");
    {
        Demo demo;
        demo.prepare (44100);
        juce::AudioBuffer<float> audio (2, 44100 * 20);
        for (int i = 0; i < audio.getNumSamples(); i += 512)
            demo.render (audio.getWritePointer (0) + i, audio.getWritePointer (1) + i, std::min (512, audio.getNumSamples() - i), true);
        juce::WavAudioFormat wav;
        std::unique_ptr<juce::OutputStream> stream (file.createOutputStream());
        std::unique_ptr<juce::AudioFormatWriter> writer (wav.createWriterFor (stream.get(), 44100, 2, 24, {}, 0));
        CHECK (writer != nullptr);
        if (! writer)
            return;
        stream.release();
        writer->writeFromAudioSampleBuffer (audio, 0, audio.getNumSamples());
    }
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, 44100, 512);
    p.prepareToPlay (44100, 512);
    CHECK (! send (p, (R"({"type":"reference.file","path":")" + file.getFullPathName().replace ("\\", "\\\\").toStdString() + R"("})").c_str()));
    p.state().finishJobs();
    auto v = p.state().view();
    CHECK (v.presetId == "reference");
    CHECK (v.referenceName == "Masterista Reference Test");
    CHECK (v.lastFit && v.lastFit->action == "reference");
    NEAR (referenceLevel (v.targetTone), 0.0, 1e-9);
    CHECK (v.notice.empty());
    CHECK (bridge::toVar (v)["noticeCode"].isVoid());
    CHECK (v.undoLabel == "Reference loaded");

    juce::MemoryBlock saved;
    p.getStateInformation (saved);
    MasteristaProcessor b;
    b.setStateInformation (saved.getData(), (int) saved.getSize());
    const auto w = b.state().view();
    CHECK (w.presetId == "reference");
    CHECK (w.referenceName == "Masterista Reference Test");
    for (size_t t = 0; t < w.targetTone.size(); ++t)
        NEAR (w.targetTone[t], v.targetTone[t], 1e-6);

    // Not a song: the page says so and the goal stays.
    const auto text = folder.getChildFile ("Masterista not a song.wav");
    text.replaceWithText ("hello");
    CHECK (! send (p, (R"({"type":"reference.file","path":")" + text.getFullPathName().replace ("\\", "\\\\").toStdString() + R"("})").c_str()));
    p.state().finishJobs();
    v = p.state().view();
    CHECK (! v.notice.empty());
    CHECK (bridge::toVar (v)["noticeCode"].toString() == "reference.unreadable");
    CHECK (v.presetId == "reference");
    const auto unsupported = folder.getChildFile ("test.unknown");
    unsupported.replaceWithText ("hello");
    auto load = [&] (const juce::File& song)
    {
        CHECK (! p.state().apply (cmd::ReferenceFile { song.getFullPathName().toStdString() }));
        CHECK (p.state().view().noticeCode.empty());
        p.state().finishJobs();
        return p.state().view().noticeCode;
    };
    CHECK (load (unsupported) == "reference.unsupported");
    const auto shortFile = folder.getChildFile ("short.wav");
    {
        juce::WavAudioFormat wav;
        std::unique_ptr<juce::OutputStream> stream (shortFile.createOutputStream());
        auto writer = wav.createWriterFor (stream, juce::AudioFormatWriterOptions {}
            .withSampleRate (44100).withNumChannels (2).withBitsPerSample (24));
        CHECK (writer != nullptr);
        if (writer)
        {
            juce::AudioBuffer<float> audio (2, 44100);
            audio.clear();
            writer->writeFromAudioSampleBuffer (audio, 0, audio.getNumSamples());
        }
    }
    CHECK (load (shortFile) == "reference.tooShort");
    CHECK (p.state().view().presetId == "reference");
    CHECK (load (file).empty());
    CHECK (p.state().view().notice.empty());
    shortFile.deleteFile();
    unsupported.deleteFile();
    file.deleteFile();
    text.deleteFile();
    folder.deleteFile();
}

TEST ("history: UNDO and REDO walk back and forth through the page's changes")
{
    MasteristaProcessor p;
    CHECK (! p.state().view().canUndo);
    CHECK (! send (p, R"({"type":"param.set","id":"punch.amount","value":0.3})"));
    CHECK (! send (p, R"({"type":"param.gesture","id":"glue.amount","begin":true})"));
    CHECK (! send (p, R"({"type":"param.set","id":"glue.amount","value":0.4})"));
    CHECK (! send (p, R"({"type":"param.set","id":"glue.amount","value":0.6})"));
    CHECK (! send (p, R"({"type":"param.gesture","id":"glue.amount","begin":false})"));
    CHECK (! send (p, R"({"type":"preset.load","id":"pop/balanced"})"));
    CHECK (p.state().view().presetId == "pop/balanced");
    CHECK (! send (p, R"({"type":"history.undo"})"));
    CHECK (p.state().view().presetId == "house/balanced");
    NEAR (param (p, "glue.amount"), 0.6, 1e-4);
    CHECK (! send (p, R"({"type":"history.undo"})"));   // the whole drag at once
    NEAR (param (p, "punch.amount"), 0.3, 1e-4);
    CHECK (! send (p, R"({"type":"history.redo"})"));
    NEAR (param (p, "glue.amount"), 0.6, 1e-4);
    CHECK (p.state().view().canRedo);
    CHECK (! send (p, R"({"type":"param.set","id":"punch.amount","value":-0.2})"));
    CHECK (! p.state().view().canRedo);   // a new change drops the redo
}

TEST ("state: the fitted presence threshold follows EQ through session, history and A/B")
{
    MasteristaProcessor p;
    auto& state = p.state();
    juce::MemoryBlock old;
    if (const auto xml = state.apvts.copyState().createXml())
        juce::AudioProcessor::copyXmlToBinary (*xml, old); // no fitted threshold in older projects
    state.presenceRatio = 0.58;
    const auto fitted = state.save();
    CHECK (! send (p, R"({"type":"preset.load","id":"house/balanced"})"));
    NEAR (state.current().presenceRatio, 0, 1e-9);
    CHECK (! send (p, R"({"type":"history.undo"})"));
    NEAR (state.current().presenceRatio, 0.58, 1e-9);
    CHECK (! send (p, R"({"type":"slot.select","slot":"b"})"));
    state.presenceRatio = 0.35;
    CHECK (! send (p, R"({"type":"slot.select","slot":"a"})"));
    NEAR (state.current().presenceRatio, 0.58, 1e-9);
    CHECK (! send (p, R"({"type":"slot.select","slot":"b"})"));
    NEAR (state.current().presenceRatio, 0.35, 1e-9);
    CHECK (state.restore (fitted.getData(), (int) fitted.getSize()));
    NEAR (state.current().presenceRatio, 0.58, 1e-9);
    CHECK (state.restore (old.getData(), (int) old.getSize()));
    NEAR (state.current().presenceRatio, 0, 1e-9);
}

TEST ("processor: ANALYZE publishes the fitted presence threshold for a bright capture on a loud club goal")
{
    constexpr int rate = 48000, block = 512;
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, rate, block);
    p.prepareToPlay (rate, block);
    CHECK (! send (p, R"({"type":"preset.load","id":"house/loud-tight"})"));   // -8: the band arms from -8 up
    CHECK (! send (p, R"({"type":"analysis.start"})"));
    auto x = test::pink (0.18, kAnalysisSeconds, rate, 745);
    for (int i = 0; i < x.size(); ++i)
    {
        const double phase = 2 * std::numbers::pi * i / rate;
        const float bright = (float) (0.13 * (std::sin (3150 * phase) + std::sin (3980 * phase) + std::sin (5000 * phase)));
        x.left[(size_t) i] += bright;
        x.right[(size_t) i] += bright;
    }
    juce::MidiBuffer midi;
    for (int i = 0; i < x.size(); i += block)
    {
        float* channels[] = { x.left.data() + i, x.right.data() + i };
        juce::AudioBuffer<float> buffer (channels, 2, std::min (block, x.size() - i));
        p.processBlock (buffer, midi);
    }
    p.state().tick();
    p.state().finishJobs();
    p.state().finishJobs();
    CHECK (p.state().view().phase == 3);
    NEAR (p.state().current().presenceRatio, 0.58, 0.02);
    CHECK ((bool) bridge::toVar (p.state().view())["presenceArmed"]);
}

TEST ("fit: changes are per module, survive saving and follow settings through history")
{
    MasteristaProcessor p;
    auto& state = p.state();
    CHECK (! state.view().lastFit);
    state.apply (cmd::PresetLoad { "pop/balanced" });
    CHECK (bridge::toVar (state.view())["lastFit"]["action"].toString() == "goal");
    state.apply (cmd::ParamSet { "eq.3.gain", 7 });
    const auto glueMode = param (p, "glue.mode");
    state.apply (cmd::ParamSet { "glue.amount", 0.81 });
    state.apply (cmd::ParamSet { "punch.amount", -0.5 });
    state.apply (cmd::LockSet { Module::punch, true });
    state.apply (cmd::PresetLoad { "pop/balanced" });
    const auto fit = bridge::toVar (state.view())["lastFit"];
    CHECK (fit["action"].toString() == "reapply");
    NEAR ((double) fit["context"]["eq.3.gain"], 7, 1e-4);
    NEAR ((double) fit["context"]["glue.mode"], glueMode, 1e-4);
    NEAR ((double) fit["context"]["glue.amount"], 0.81, 1e-4);
    CHECK (fit["gainDb"].isVoid());
    CHECK (fit["changes"]["punch"].size() == 0);
    CHECK (fit["changes"]["eq"].size() > 0);
    if (fit["changes"]["eq"].size() > 0)
    {
        const auto row = fit["changes"]["eq"][0];
        CHECK (row["id"].toString() == "eq.3.gain");
        NEAR ((double) row["before"], 7, 1e-4);
        NEAR ((double) row["after"], 0, 1e-4);
        NEAR ((double) row["hz"], param (p, "eq.3.freq"), 1e-4);
    }
    state.apply (cmd::HistoryUndo {});
    CHECK (bridge::toVar (state.view())["lastFit"]["action"].toString() == "goal");
    state.apply (cmd::HistoryRedo {});
    state.apply (cmd::ParamSet { "eq.3.gain", -2 });
    state.apply (cmd::ParamSet { "glue.mode", 2 });
    const auto saved = state.save();
    CHECK (state.restore (saved.getData(), (int) saved.getSize()));
    CHECK (juce::JSON::toString (fit) == juce::JSON::toString (bridge::toVar (state.view())["lastFit"]));
}

TEST ("slots: undo and redo restore only the copy destination, including an empty slot")
{
    MasteristaProcessor p;
    auto& s = p.state();
    auto page = [&] { return bridge::toVar (s.view()); };
    CHECK ((bool) page()["slots"]["a"]["hasSettings"]);
    CHECK (page()["slots"]["b"]["presetId"].isVoid());
    CHECK (page()["history"]["undoLabel"].isVoid());
    s.apply (cmd::SlotCopy {});
    CHECK (page()["history"]["undoLabel"].toString() == "A/B copy");
    CHECK (! (bool) page()["slots"]["b"]["differs"]);
    s.apply (cmd::SlotCopy {});  // identical, no extra step
    s.apply (cmd::HistoryUndo {});
    CHECK (! s.view().slots[1].hasSettings);
    CHECK (! s.view().canUndo);
    CHECK (page()["history"]["redoLabel"].toString() == "A/B copy");
    s.apply (cmd::HistoryRedo {});
    s.apply (cmd::SlotSelect { true });
    s.apply (cmd::PresetLoad { "pop/balanced" });
    s.apply (cmd::ParamSet { "eq.3.gain", 4 });
    CHECK (s.view().undoLabel == "EQ band 3 gain");
    s.apply (cmd::SlotSelect { false });
    CHECK (s.view().slots[1].differs);
    CHECK (page()["slots"]["b"]["presetId"].toString() == "pop/balanced");
    s.apply (cmd::SlotCopy {});
    CHECK (! s.view().slots[1].differs);
    s.apply (cmd::HistoryUndo {});
    CHECK (s.view().slots[1].differs && ! s.view().slotB);
    CHECK (! s.view().lastFit);
    s.apply (cmd::SlotSelect { true });
    CHECK (s.view().presetModified && s.view().lastFit);
    NEAR (param (p, "eq.3.gain"), 4, 1e-4);
    s.apply (cmd::HistoryRedo {});
    CHECK (s.view().slotB && ! s.view().presetModified && ! s.view().lastFit);
    CHECK (s.view().presetId == kDefaultPreset);
    s.apply (cmd::HistoryUndo {});
    s.apply (cmd::HistoryUndo {});
    CHECK (s.view().undoLabel.starts_with ("Goal: Pop"));
    CHECK (s.view().redoLabel == "EQ band 3 gain");
}

TEST ("PUNCH: only complete linked hits are published and held through silence")
{
    PunchMeter meter;
    meter.prepare (44100);
    for (int i = 0; i < 6614; ++i)
        meter.push (0.25f, 0.5f);
    CHECK (! meter.latest());
    meter.push (0.25f, 0.5f);
    const auto first = meter.latest();
    CHECK (first.has_value());
    if (! first)
        return;
    NEAR (first->inputDb.front(), -12.0412, 0.001);
    NEAR (first->outputDb.back(), -6.0206, 0.001);
    for (int i = 0; i < 15000; ++i)
        meter.push (0.001f, 0.001f);
    CHECK (meter.latest()->sequence == first->sequence);
    for (int i = 0; i < 8000; ++i)
        meter.push (0.5f, 0.25f);
    const auto second = meter.latest();
    CHECK (second && second->sequence != first->sequence);
    if (second)
        NEAR (second->outputDb.front(), -12.0412, 0.001);
    meter.prepare (48000);
    CHECK (! meter.latest());
}

TEST ("processor: PUNCH meters measure the attack before and after shaping across host blocks")
{
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, 48000, 127);
    p.state().apply (cmd::ParamSet { "punch.amount", 1.0 });
    p.prepareToPlay (48000, 127);
    CHECK (bridge::toVar (p.takeMeters())["punchHit"].isVoid());
    juce::AudioBuffer<float> audio (2, 127);
    juce::MidiBuffer midi;
    for (int block = 0; block < 160; ++block)
    {
        audio.clear();
        if (block >= 80 && block < 84)
            for (int i = 0; i < audio.getNumSamples(); ++i)
                audio.setSample (1, i, 0.4f);
        p.processBlock (audio, midi);
    }
    const auto hit = bridge::toVar (p.takeMeters())["punchHit"];
    CHECK ((int) hit["ms"] == 150);
    CHECK (hit["inputDb"].size() == 150 && hit["outputDb"].size() == 150);
    if (hit.isObject())
    {
        CHECK ((double) hit["outputDb"][3] > (double) hit["inputDb"][3] + 1);
        CHECK ((double) hit["inputDb"][0] > -12);
        CHECK ((double) hit["inputDb"][149] < -40);
    }
}

TEST ("processor: instantaneous presence reduction follows the fitted bell and EQ amount")
{
    MasteristaProcessor p;
    constexpr int rate = 48000, block = 480;
    p.setPlayConfigDetails (2, 2, rate, block);
    p.prepareToPlay (rate, block);
    CHECK (! (bool) bridge::toVar (p.state().view())["presenceArmed"]);
    auto measure = [&]
    {
        juce::AudioBuffer<float> audio (2, block);
        juce::MidiBuffer midi;
        for (int b = 0; b < 60; ++b)
        {
            for (int i = 0; i < block; ++i)
            {
                const auto x = (float) (0.7 * std::sin (2 * std::numbers::pi * kPresenceHz * i / rate));
                audio.setSample (0, i, x);
                audio.setSample (1, i, x);
            }
            p.processBlock (audio, midi);
        }
        return (double) bridge::toVar (p.takeMeters())["presenceDb"];
    };
    NEAR (measure(), 0, 0.001);
    p.state().presenceRatio = 0.58;
    NEAR (measure(), 1.5, 0.01);
    p.state().apply (cmd::ParamSet { "eq.mix", 0.5 });
    NEAR (measure(), 0.75, 0.01);
    for (const auto* id : { "eq.mix", "limit.on", "eq.on" })
    {
        p.state().apply (cmd::ParamSet { id, 0 });
        NEAR (measure(), 0, 0.01);
        CHECK (p.state().view().presenceArmed);
        p.state().apply (cmd::ParamSet { id, 1 });
        NEAR (measure(), 1.5, 0.01);
    }
}

TEST ("PUNCH: the meter tap leaves every sample and the reported latency unchanged")
{
    MasterChain plain, metered;
    PunchMeter hit;
    constexpr int rate = 48000, block = 512;
    hit.prepare (rate);
    plain.prepare (rate, block);
    metered.prepare (rate, block);
    ChainSettings s;
    s.punch = -0.5;
    s.drive = 0.3;
    s.presenceRatio = 0.58;
    plain.snapTo (s);
    metered.snapTo (s);
    CHECK (plain.latency() == metered.latency());
    auto a = test::pink (0.25, 1, rate);
    auto b = a;
    ChainMeters dry, wet;
    wet.punchMeter = &hit;
    for (int i = 0; i < a.size(); i += block)
    {
        const int n = std::min (block, a.size() - i);
        plain.process (a.left.data() + i, a.right.data() + i, n, s, dry);
        metered.process (b.left.data() + i, b.right.data() + i, n, s, wet);
    }
    CHECK (hit.latest().has_value());
    CHECK (a.left == b.left && a.right == b.right);
}

TEST ("processor: 48 kHz processing cost with live PUNCH and presence metering")
{
    constexpr int rate = 48000, block = 512, duration = 4;
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, rate, block);
    p.prepareToPlay (rate, block);
    p.state().presenceRatio = 0.58;
    p.state().apply (cmd::ParamSet { "punch.amount", 0.3 });
    p.state().apply (cmd::ParamSet { "limit.drive", 0.4 });
    p.state().apply (cmd::ParamSet { "limit.gain", 10 });
    const auto source = test::pink (0.8, duration, rate);
    juce::MidiBuffer midi;
    std::array<double, 5> load {};
    for (auto& trial : load)
    {
        auto audio = source;
        const double start = juce::Time::getMillisecondCounterHiRes();
        for (int i = 0; i < audio.size(); i += block)
        {
            float* channels[] = { audio.left.data() + i, audio.right.data() + i };
            juce::AudioBuffer<float> buffer (channels, 2, std::min (block, audio.size() - i));
            p.processBlock (buffer, midi);
        }
        trial = (juce::Time::getMillisecondCounterHiRes() - start) / (duration * 10);
    }
    std::sort (load.begin(), load.end());
    // Report the median without a machine-dependent timing assertion on shared CI runners.
    std::cout << "      48 kHz, 512 samples: " << load[2] << "% of one core\n";
    CHECK (p.takeMeters().punchHit.has_value());
}

TEST ("GAIN: manual belongs to its slot, survives LIMIT and other edits, and AUTO is undoable")
{
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, 24000, 512);
    p.prepareToPlay (24000, 512);
    auto& state = p.state();
    const auto set = [&] (const char* id, double value) { CHECK (! state.apply (cmd::ParamSet { id, value })); };
    const auto settle = [&]
    {
        juce::Thread::sleep (380);
        state.tick();
        state.finishJobs();
        state.finishJobs();
        CHECK (! state.view().matching);
    };
    CHECK (! state.view().gainManual);
    set ("limit.gain", 17.9);
    const auto saved = state.save();
    CHECK (bridge::toVar (state.view())["gainManual"]);
    CHECK (! send (p, R"({"type":"gain.auto"})"));
    CHECK (! state.view().gainManual);
    CHECK (state.restore (saved.getData(), (int) saved.getSize()));
    CHECK (state.view().gainManual);
    state.apply (cmd::AnalysisStart {});
    play (p, kAnalysisSeconds + 1);
    state.finishJobs();
    state.finishJobs();
    CHECK (! state.view().gainManual);
    const double automatic = param (p, "limit.gain");
    const auto original = state.view().verdict;
    CHECK (original && original->master.reachableTarget == std::nullopt);
    set ("limit.gain", 17.9);
    set ("limit.on", 0);
    settle();
    CHECK (state.view().gainManual);
    NEAR (param (p, "limit.gain"), 17.9, 0.001);
    const auto off = state.view().verdict;
    CHECK (off && off->fit);
    set ("limit.on", 1);
    settle();
    CHECK (state.view().gainManual);
    NEAR (param (p, "limit.gain"), 17.9, 0.001);
    CHECK (off && state.view().verdict && state.view().verdict->master.maxShortTerm > off->master.maxShortTerm);
    set ("eq.3.gain", 0.5);
    set ("limit.ceiling", -1.0);
    settle();
    NEAR (param (p, "limit.gain"), 17.9, 0.001);
    CHECK (state.view().gainManual);
    state.apply (cmd::SlotCopy {});
    state.apply (cmd::GainAuto {});
    CHECK (! state.view().gainManual);
    state.finishJobs();
    CHECK (state.view().result && state.view().result->reached);
    CHECK (std::abs (param (p, "limit.gain") - 17.9) > 0.01);
    state.apply (cmd::HistoryUndo {});
    CHECK (state.view().gainManual);
    NEAR (param (p, "limit.gain"), 17.9, 0.001);
    state.apply (cmd::HistoryRedo {});
    CHECK (! state.view().gainManual);
    state.apply (cmd::SlotSelect { true });
    CHECK (state.view().gainManual);
    NEAR (param (p, "limit.gain"), 17.9, 0.001);
    set ("limit.target", 4);
    CHECK (! state.view().gainManual);
    settle();
    NEAR (state.view().result->masterMaxShortTerm, -8, 0.11);
    set ("limit.gain", 17.9);
    state.apply (cmd::PresetLoad { kDefaultPreset });
    CHECK (! state.view().gainManual);
    state.finishJobs();
    NEAR (param (p, "limit.gain"), automatic, 0.01);
    // A gain write arriving from the host while a solve runs supersedes that job.
    set ("limit.target", 3);
    juce::Thread::sleep (380);
    state.tick();
    auto* gain = state.apvts.getParameter ("limit.gain");
    gain->setValueNotifyingHost (gain->convertTo0to1 (17.9f));
    state.finishJobs();
    settle();
    CHECK (state.view().gainManual);
    NEAR (param (p, "limit.gain"), 17.9, 0.001);
}

TEST ("peak hold: a chain change drops a previous over even when stopped, retaining integrated loudness")
{
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, 48000, 512);
    p.prepareToPlay (48000, 512);
    const auto set = [&] (const char* id, double value) { p.state().apply (cmd::ParamSet { id, value }); };
    set ("limit.on", 0);
    juce::AudioBuffer<float> buffer (2, 512);
    juce::MidiBuffer midi;
    for (int i = 0; i < 50; ++i)
    {
        buffer.clear();
        buffer.setSample (0, 100, 2.f);
        p.processBlock (buffer, midi);
    }
    const auto old = p.takeMeters().output;
    CHECK (old.truePeak > 0);
    CHECK (std::isfinite (old.integrated));
    set ("limit.on", 1);
    CHECK (p.takeMeters().output.truePeak < -95);
    CHECK (p.takeMeters().output.integrated == old.integrated);
    const auto measure = [&]
    {
        play (p, 0.25);
        const auto peak = p.takeMeters().output.truePeak;
        CHECK (peak > -60 && peak <= 0);
        CHECK (p.takeMeters().output.truePeak == peak);
    };
    measure();
    set ("limit.ceiling", -2);
    CHECK (p.takeMeters().output.truePeak < -95);
    measure();
    set ("limit.gain", 3);
    CHECK (p.takeMeters().output.truePeak < -95);
    measure();
    p.state().apply (cmd::SlotSelect { true });
    CHECK (p.takeMeters().output.truePeak < -95);
    measure();
    p.state().apply (cmd::PresetLoad { kDefaultPreset });
    CHECK (p.takeMeters().output.truePeak < -95);
}

namespace
{
    /** A host whose transport runs: AUTO follows the song only while it plays. */
    struct RunningHost final : juce::AudioPlayHead
    {
        juce::Optional<PositionInfo> getPosition() const override
        {
            PositionInfo info;
            info.setIsPlaying (true);
            return info;
        }
    };

    /** The test song at 48 kHz, played on without restarting, as a DAW plays it. `gainDb` is its fader. */
    struct Playback
    {
        MasteristaProcessor& p;
        RunningHost host;
        Demo demo;

        explicit Playback (MasteristaProcessor& processor) : p (processor)
        {
            p.setPlayHead (&host);
            p.setPlayConfigDetails (2, 2, 48000, 512);
            p.prepareToPlay (48000, 512);
            demo.prepare (48000);
        }
        ~Playback() { p.setPlayHead (nullptr); }

        void play (double seconds, double gainDb = 0)
        {
            juce::AudioBuffer<float> buffer (2, 512);
            juce::MidiBuffer midi;
            for (int i = 0; i < (int) (seconds * 48000 / 512); ++i)
            {
                demo.render (buffer.getWritePointer (0), buffer.getWritePointer (1), 512, true);
                buffer.applyGain ((float) fromDb (gainDb));
                p.processBlock (buffer, midi);
                if (i % 4 == 0)
                    p.state().tick();   // the state's 20 Hz timer
            }
        }

        void settle()
        {
            for (int i = 0; i < 3; ++i)
                p.state().finishJobs();
        }

        /** ANALYZE on the song at `gainDb`. */
        void analyse (double gainDb = 0)
        {
            CHECK (! p.state().apply (cmd::AnalysisStart {}));
            play (kAnalysisSeconds + 1, gainDb);
            settle();
            CHECK (p.state().view().phase == 3);
        }

        juce::var relisten() { return bridge::toVar (p.state().view())["analysis"]["relisten"]; }
        double gain() { return param (p, "limit.gain"); }
        double captured() { return p.state().view().result->input.maxShortTerm; }

        /** The capture's master against its goal, as the page reads them. */
        void checkGoalReached()
        {
            const auto v = p.state().view();
            CHECK (v.phase == 3 && v.result && v.verdict);
            if (v.result && v.verdict)
            {
                NEAR (v.result->masterMaxShortTerm, v.verdict->master.target, 0.1);
                CHECK (v.result->reached);
            }
        }
    };
}

TEST ("relisten: AUTO gain follows a part louder than the capture, as one undoable step")
{
    MasteristaProcessor p;
    Playback song (p);
    song.analyse();
    const double before = song.gain(), captured = song.captured();
    song.play (5);
    CHECK (song.relisten().isVoid());

    // The fader 8 dB up: GAIN comes down within the meter's 3 s, while a new capture fills.
    song.play (4, 8);
    CHECK (p.state().view().phase == 1);
    CHECK (song.relisten().toString() == "louder");
    NEAR (song.gain(), before - 8, 0.25);

    song.play (kAnalysisSeconds, 8);
    song.settle();
    CHECK (song.relisten().isVoid());
    NEAR (song.captured(), captured + 8, 0.1);
    NEAR (song.gain(), before - 8, 0.1);
    song.checkGoalReached();
    const double followed = song.gain();

    // The new capture covers what plays now: it does not listen again.
    song.play (8, 8);
    CHECK (p.state().view().phase == 3 && song.relisten().isVoid());
    NEAR (song.gain(), followed, 1e-4);

    CHECK (p.state().view().undoLabel == "Louder part");
    p.state().apply (cmd::HistoryUndo {});
    p.state().finishJobs();
    NEAR (song.gain(), before, 1e-4);
    p.state().apply (cmd::HistoryRedo {});
    p.state().finishJobs();
    NEAR (song.gain(), followed, 1e-4);
}

TEST ("relisten: after the producer's edits, a louder part moves only the gain")
{
    MasteristaProcessor p;
    Playback song (p);
    song.analyse();
    const double before = song.gain();
    CHECK (! p.state().apply (cmd::ParamSet { "eq.3.gain", 1.5 }));
    CHECK (! p.state().apply (cmd::ParamSet { "glue.amount", 0.6 }));
    juce::Thread::sleep (400);   // the edit's solve waits for it to settle
    song.settle();
    const double edited = song.gain();
    song.play (4, 8);
    CHECK (song.relisten().toString() == "louder");
    song.play (kAnalysisSeconds, 8);
    song.settle();
    CHECK (p.state().view().presetModified);
    NEAR (param (p, "eq.3.gain"), 1.5, 1e-4);
    NEAR (param (p, "glue.amount"), 0.6, 1e-4);
    NEAR (song.gain(), edited - 8, 0.15);
    CHECK (std::abs (edited - before) > 0.05);
    song.checkGoalReached();
}

TEST ("relisten: a part under 1 LU louder, MANUAL gain and LIMIT off keep the gain")
{
    {
        MasteristaProcessor p;
        Playback song (p);
        song.analyse();
        const double before = song.gain();
        song.play (16, 0.5);
        song.settle();
        CHECK (p.state().view().phase == 3 && song.relisten().isVoid());
        NEAR (song.gain(), before, 1e-4);
    }
    {
        MasteristaProcessor p;
        Playback song (p);
        song.analyse();
        CHECK (! p.state().apply (cmd::ParamSet { "limit.gain", 14 }));
        song.play (16, 8);
        song.settle();
        CHECK (p.state().view().phase == 3 && song.relisten().isVoid());
        CHECK (p.state().view().gainManual);
        NEAR (song.gain(), 14, 1e-4);
    }
    {
        MasteristaProcessor p;
        Playback song (p);
        song.analyse();
        const double before = song.gain();
        CHECK (! p.state().apply (cmd::ParamSet { "limit.on", 0 }));
        song.play (16, 8);
        song.settle();
        CHECK (p.state().view().phase == 3 && song.relisten().isVoid());
        NEAR (song.gain(), before, 1e-4);
    }
}

TEST ("relisten: a reopened session that plays 10 dB louder solves the gain again")
{
    // Three processors do not fit in the 1 MB stack Windows gives the main thread: keep them on the heap.
    const auto a = std::make_unique<MasteristaProcessor>(), fresh = std::make_unique<MasteristaProcessor>();
    juce::MemoryBlock saved;
    double quiet = 0, captured = 0, expected = 0;
    {
        Playback song (*a);
        song.analyse (-10);
        quiet = song.gain();
        captured = song.captured();
        a->getStateInformation (saved);
    }
    {
        Playback song (*fresh);
        song.analyse();
        expected = song.gain();
    }

    const auto b = std::make_unique<MasteristaProcessor>();
    Playback song (*b);
    b->setStateInformation (saved.getData(), (int) saved.getSize());
    NEAR (song.gain(), quiet, 1e-4);
    song.play (4);
    CHECK (song.relisten().toString() == "louder");
    NEAR (song.gain(), quiet - 10, 0.25);
    song.play (kAnalysisSeconds);
    song.settle();
    NEAR (song.captured(), captured + 10, 0.1);
    // Where a fresh ANALYZE at this level lands.
    NEAR (song.gain(), expected, 0.1);
    song.checkGoalReached();
}

TEST ("relisten: a goal chosen in a reopened session is fitted on the song it plays next")
{
    constexpr const char* goal = "streaming/balanced";
    const auto a = std::make_unique<MasteristaProcessor>(), fresh = std::make_unique<MasteristaProcessor>();
    juce::MemoryBlock saved;
    double expected = 0;
    {
        Playback song (*a);
        song.analyse();
        a->getStateInformation (saved);
    }
    {
        // The reference: a fresh instance that analyses with this goal.
        Playback song (*fresh);
        CHECK (! fresh->state().apply (cmd::PresetLoad { goal }));
        song.analyse();
        expected = song.gain();
    }

    const auto b = std::make_unique<MasteristaProcessor>();
    Playback song (*b);
    b->setStateInformation (saved.getData(), (int) saved.getSize());
    CHECK (! b->state().apply (cmd::PresetLoad { goal }));
    // No audio came back with the session: it waits for the song before it solves.
    CHECK (b->state().view().phase == 1);
    CHECK (song.relisten().toString() == "restore");
    song.play (kAnalysisSeconds + 4);
    song.settle();
    CHECK (song.relisten().isVoid());
    NEAR (song.gain(), expected, 0.1);
    song.checkGoalReached();
    CHECK (b->state().view().undoLabel.starts_with ("Goal: Streaming"));
}

TEST ("relisten: the other A/B slot's AUTO gain follows the louder capture too")
{
    MasteristaProcessor p;
    Playback song (p);
    song.analyse();
    const double before = song.gain();
    p.state().apply (cmd::SlotCopy {});
    song.play (5);
    song.play (kAnalysisSeconds + 4, 8);
    song.settle();
    const double followed = song.gain();
    NEAR (followed, before - 8, 0.1);
    p.state().apply (cmd::SlotSelect { true });
    song.settle();
    NEAR (song.gain(), followed, 0.1);
    song.checkGoalReached();
}

TEST ("drive: every goal at its own DRIVE still reaches the loudness the plug-in aims at")
{
    Demo demo;
    demo.prepare (24000);
    Section section;
    section.sampleRate = 24000;
    section.left.resize (4 * 24000);
    section.right.resize (4 * 24000);
    for (int i = 0; i < section.size(); i += 512)
        demo.render (section.left.data() + i, section.right.data() + i, std::min (512, section.size() - i), true);
    const auto a = analyseSection (section);
    MasteristaProcessor p;   // no analysis: choosing a goal only sets its controls
    for (const auto& goal : library().presets)
    {
        CHECK (! p.state().apply (cmd::PresetLoad { goal.id }));
        const double target = kLoudnessTargets[(size_t) std::lround (param (p, "limit.target"))];
        const auto solved = solveGain (section, suggest (a, goal, {}, {}), target);
        if (! solved.reached)
            std::cout << "  " << goal.id << " misses " << target << " at " << solved.achieved << " LUFS\n";
        CHECK (solved.reached);
    }
}

TEST ("drive: with DRIVE off, AUTO stops short of a -6 LUFS goal instead of crushing the master")
{
    MasteristaProcessor p;
    Playback song (p);
    song.analyse();
    auto& state = p.state();
    CHECK (! state.apply (cmd::ParamSet { "limit.target", 6 }));   // -6 LUFS
    CHECK (! state.apply (cmd::ParamSet { "limit.drive", 0 }));
    juce::Thread::sleep (400);   // the edit's solve waits for it to settle
    song.settle();

    // The page says the goal was missed, how loud the master got, and a quieter goal it reaches.
    const auto v = state.view();
    CHECK (v.phase == 3 && v.result && v.verdict && ! v.gainManual);
    if (v.result && v.verdict)
    {
        const auto& m = v.verdict->master;
        CHECK (! v.result->reached);
        CHECK (m.maxShortTerm < -6.1 && m.maxShortTerm > -8);
        NEAR (v.result->masterMaxShortTerm, m.maxShortTerm, 1e-9);
        CHECK (m.reachableTarget && *m.reachableTarget < -6 && *m.reachableTarget <= m.maxShortTerm + 0.1);
    }

    // It stopped at the knee: the last dB of GAIN bought the master 0.1 LU, as MANUAL measures it.
    const double gain = song.gain();
    CHECK (gain < 30);
    CHECK (! state.apply (cmd::ParamSet { "limit.gain", gain - 1 }));
    juce::Thread::sleep (400);
    song.settle();
    const auto lower = state.view();
    CHECK (lower.gainManual && lower.verdict);
    if (v.verdict && lower.verdict)
        NEAR (v.verdict->master.maxShortTerm - lower.verdict->master.maxShortTerm, 0.1, 0.02);
}

TEST ("state: WARMTH and its bells follow EQ through goals, locks, history, A/B and sessions")
{
    MasteristaProcessor p;
    auto& state = p.state();
    const WarmthBells fitted { Bell { 4600, -2.6, 1.15 }, Bell { 430, 2.1, 1.35 } };
    const auto warmth = [&] { return state.current().warmth; };
    state.warmthBells.store (fitted);
    CHECK (! send (p, R"({"type":"param.set","id":"eq.warmth","value":0.6})"));
    NEAR (warmth(), 0.6, 1e-6);
    const auto saved = state.save();
    const auto sent = bridge::toVar (state.view())["warmthBells"];
    CHECK (sent.size() == 2 && (double) sent[0]["gain"] == -2.6 && (double) sent[1]["freq"] == 430);

    // A goal keeps the amount and flattens the bells until its fit; UNDO brings the bells back.
    CHECK (! send (p, R"({"type":"preset.load","id":"house/balanced"})"));
    CHECK (state.current().warmthBells == kFlatWarmth);
    NEAR (warmth(), 0.6, 1e-6);
    CHECK (! send (p, R"({"type":"history.undo"})"));
    CHECK (state.current().warmthBells == fitted);
    NEAR (warmth(), 0.6, 1e-6);

    // EQ's lock keeps both through another goal.
    CHECK (! send (p, R"({"type":"lock.set","module":"eq","locked":true})"));
    CHECK (! send (p, R"({"type":"preset.load","id":"tech-house/balanced"})"));
    CHECK (state.current().warmthBells == fitted);
    NEAR (warmth(), 0.6, 1e-6);
    CHECK (! send (p, R"({"type":"lock.set","module":"eq","locked":false})"));

    // Each A/B slot has its own bells, and bells alone make the slots differ.
    CHECK (! send (p, R"({"type":"slot.copy"})"));
    CHECK (! send (p, R"({"type":"slot.select","slot":"b"})"));
    CHECK (! state.view().slots[0].differs);
    state.warmthBells.store (kFlatWarmth);
    CHECK (state.view().slots[0].differs);
    CHECK (! send (p, R"({"type":"slot.select","slot":"a"})"));
    CHECK (state.current().warmthBells == fitted);
    CHECK (! send (p, R"({"type":"slot.select","slot":"b"})"));
    CHECK (state.current().warmthBells == kFlatWarmth);

    // The session brings them back; one from before WARMTH opens flat and at 0.
    CHECK (state.restore (saved.getData(), (int) saved.getSize()));
    CHECK (state.current().warmthBells == fitted);
    NEAR (warmth(), 0.6, 1e-6);
    auto tree = juce::ValueTree::fromXml (*juce::AudioProcessor::getXmlFromBinary (saved.getData(), (int) saved.getSize()));
    tree.removeProperty ("warmthBells", nullptr);
    tree.removeChild (tree.getChildWithProperty ("id", "eq.warmth"), nullptr);
    juce::MemoryBlock old;
    juce::AudioProcessor::copyXmlToBinary (*tree.createXml(), old);
    CHECK (state.restore (old.getData(), (int) old.getSize()));
    CHECK (state.current().warmthBells == kFlatWarmth);
    NEAR (warmth(), 0, 1e-9);
}

TEST ("processor: ANALYZE fits WARMTH's bells at 0, and turning it up solves the gain level-matched")
{
    constexpr int rate = 44100, block = 512;
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, rate, block);
    p.prepareToPlay (rate, block);
    auto& state = p.state();
    CHECK (! send (p, R"({"type":"preset.load","id":"house/balanced"})"));
    CHECK (! send (p, R"({"type":"analysis.start"})"));
    // A mix whose edge hits stand out: a 10 ms burst at 4.5 kHz every half second over pink noise.
    auto x = test::pink (0.2, kAnalysisSeconds, rate, 345);
    for (int i = 0; i < x.size(); ++i)
        if (i % (rate / 2) < rate / 100)
        {
            const auto burst = (float) (0.5 * std::sin (2 * std::numbers::pi * 4500 * i / rate));
            x.left[(size_t) i] += burst;
            x.right[(size_t) i] += burst;
        }
    juce::MidiBuffer midi;
    for (int i = 0; i < x.size(); i += block)
    {
        float* channels[] = { x.left.data() + i, x.right.data() + i };
        juce::AudioBuffer<float> buffer (channels, 2, std::min (block, x.size() - i));
        p.processBlock (buffer, midi);
    }
    state.tick();
    state.finishJobs();
    state.finishJobs();
    CHECK (state.view().phase == 3);
    const auto bells = state.current().warmthBells;
    CHECK (bells[0].gain <= -1.1);
    NEAR (state.current().warmth, 0, 1e-9);
    const double gain = param (p, "limit.gain");
    const double master = state.view().result->masterMaxShortTerm;

    CHECK (! send (p, R"({"type":"param.set","id":"eq.warmth","value":0.6})"));
    juce::Thread::sleep (400);   // the edit's solve waits for it to settle
    state.tick();
    state.finishJobs();
    state.finishJobs();
    CHECK (state.current().warmthBells == bells);
    CHECK (std::abs (param (p, "limit.gain") - gain) >= 0.01);
    NEAR (state.view().result->masterMaxShortTerm, master, 0.1);
}
