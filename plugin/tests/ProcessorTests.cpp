#include "../src/bridge/Contract.h"
#include "../src/plugin/PluginProcessor.h"
#include "Signals.h"
#include "Test.h"

#include <BinaryData.h>
#include <juce_audio_formats/juce_audio_formats.h>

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
    p.state().finishJobs();
    p.state().finishJobs();
    const auto v = p.state().view();
    CHECK (v.phase == 3);
    CHECK (v.result.has_value());
    CHECK (v.smart.size() == 10);
    CHECK (! v.presetModified);
    if (v.result)
    {
        NEAR (v.result->masterMaxShortTerm, -7, 0.15);
        CHECK (v.result->louderDb > 3);
    }
    CHECK (param (p, "limit.gain") > 3);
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
    juce::Thread::sleep (400);
    p.state().tick();
    p.state().finishJobs();
    NEAR (p.state().view().result->masterMaxShortTerm, -7, 0.15);
    CHECK (juce::JSON::toString (fit) == juce::JSON::toString (bridge::toVar (p.state().view())["lastFit"]));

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

TEST ("processor: ANALYZE publishes the fitted presence threshold for a bright club capture")
{
    constexpr int rate = 48000, block = 512;
    MasteristaProcessor p;
    p.setPlayConfigDetails (2, 2, rate, block);
    p.prepareToPlay (rate, block);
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
