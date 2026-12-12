#include "SelfCheck.h"

#include "MacSupport.h"

#include <juce_audio_utils/juce_audio_utils.h>
#include <juce_audio_plugin_client/Standalone/juce_StandaloneFilterWindow.h>

#include <chrono>

namespace
{
    double nowMs() { return juce::Time::getMillisecondCounterHiRes(); }
    constexpr double kAnalysisTimeoutMs = 90000;

    /** The page's own words for what it shows. */
    constexpr const char* kReadPage = R"JS(JSON.stringify({
        main: !!document.querySelector('main[role=tabpanel]'),
        connecting: document.body.innerText.includes('CONNECTING'),
        tiles: document.querySelectorAll('[role=tab]').length,
        goal: (document.getElementById('goal-button') || {}).innerText || null,
        status: (document.querySelector('.analysis-status') || {}).innerText || null,
        analyze: ([...document.querySelectorAll('button')].find(b => /ANALY|LISTEN|TAILOR/.test(b.innerText)) || {}).innerText || null,
        live: [...document.querySelectorAll('[aria-label="While playing"] > span')].map(e => e.innerText.replace(/\s+/g, ' ').trim()),
        width: innerWidth, height: innerHeight
    }))JS";
}

std::unique_ptr<SelfCheck> SelfCheck::fromEnvironment (MasteristaProcessor& processor, juce::AudioProcessorEditor& editor)
{
    const auto folder = juce::SystemStats::getEnvironmentVariable ("MASTERISTA_SELFCHECK", {});
    if (processor.wrapperType != juce::AudioProcessor::wrapperType_Standalone || folder.isEmpty())
        return nullptr;
    // Before the window exists: the app never shows up in the Dock nor takes the screen.
    keepAppInBackground();
    return std::unique_ptr<SelfCheck> (new SelfCheck (processor, editor, juce::File (folder)));
}

SelfCheck::SelfCheck (MasteristaProcessor& p, juce::AudioProcessorEditor& e, juce::File f)
    : processor (p), editor (e), folder (std::move (f))
{
    folder.createDirectory();
    processor.log ("selfcheck: into " + folder.getFullPathName());
}

SelfCheck::~SelfCheck()
{
    *alive = false;
    stopping = true;
    if (feeder.joinable())
        feeder.join();
}

void SelfCheck::windowChanged()
{
    hideWindow (editor);
}

void SelfCheck::startAudio()
{
    // No sound ever reaches a speaker: the Standalone's device is closed and the demo loop is played
    // into the processor from here, twice as fast as real time.
    if (auto* holder = juce::StandalonePluginHolder::getInstance())
        holder->deviceManager.closeAudioDevice();
    processor.setRateAndBufferSizeDetails (48000, 512);
    processor.prepareToPlay (48000, 512);
    processor.state().internalPlaying = true;
    feeder = std::thread ([this]
    {
        juce::AudioBuffer<float> buffer (2, 512);
        juce::MidiBuffer midi;
        const auto begin = std::chrono::steady_clock::now();
        for (long i = 0; i < 48000L * 240 / 512 && ! stopping.load(); ++i)
        {
            buffer.clear();
            processor.processBlock (buffer, midi);
            std::this_thread::sleep_until (begin + std::chrono::microseconds ((long long) ((double) (i + 1) * 512 / 48000 * 1e6 / 2)));
        }
    });
}

void SelfCheck::snapshot (const juce::String& name, std::function<void()> then)
{
    busy = true;
    snapshotWebView (editor, [this, name, then, weak = std::weak_ptr<bool> (alive)] (juce::Image image)
    {
        if (auto a = weak.lock(); ! a || ! *a)
            return;
        if (image.isValid())
        {
            const auto file = folder.getChildFile (name + ".png");
            file.deleteFile();
            juce::FileOutputStream out (file);
            juce::PNGImageFormat().writeImageToStream (image, out);
            shots.add (file.getFullPathName());
        }
        else
            problems.add ("no snapshot for " + name);
        busy = false;
        then();
    });
}

void SelfCheck::finish (const juce::String& error)
{
    if (error.isNotEmpty())
        problems.add (error);
    report->setProperty ("ok", problems.isEmpty());
    report->setProperty ("problems", problems);
    report->setProperty ("shots", shots);
    folder.getChildFile ("report.json").replaceWithText (juce::JSON::toString (juce::var (report.get())));
    processor.log ("selfcheck: done, " + juce::String (problems.size()) + " problems");
    stopping = true;
    step = 99;
    juce::MessageManager::callAsync ([] { juce::JUCEApplicationBase::quit(); });
}

void SelfCheck::tick (juce::WebBrowserComponent& web)
{
    if (busy || step >= 99)
        return;
    const double elapsed = nowMs() - stepStartedMs;
    const auto next = [this] (int s) { step = s; stepStartedMs = nowMs(); };
    const auto read = [this, &web] (const char* key, std::function<void()> then)
    {
        busy = true;
        web.evaluateJavascript (kReadPage, [this, key, then, weak = std::weak_ptr<bool> (alive)] (juce::WebBrowserComponent::EvaluationResult r)
        {
            if (auto a = weak.lock(); ! a || ! *a)
                return;
            if (const auto* v = r.getResult())
            {
                const auto page = juce::JSON::parse (v->toString());
                report->setProperty (key, page);
                // The probe reads the page's own words: an empty field means the page changed under it.
                for (const auto* field : { "goal", "status", "analyze" })
                    if (page[field].toString().trim().isEmpty())
                        problems.add (juce::String (key) + ": the page shows no " + field);
                if ((int) page["tiles"] != 5)
                    problems.add (juce::String (key) + ": " + page["tiles"].toString() + " stage tiles, not 5");
                // LIVE or IDLE, then the output loudness, low side, phase and limiter readouts.
                if (const auto* live = page["live"].getArray(); live == nullptr || live->size() != 5)
                    problems.add (juce::String (key) + ": the live readouts are not all there");
            }
            else
                problems.add (juce::String ("the page did not answer for ") + key);
            busy = false;
            then();
        });
    };

    switch (step)
    {
        case 0:
            hideWindow (editor);
            // WebKit reads the window's occlusion when its view shows: shown again, it reads it now.
            web.setVisible (false);
            web.setVisible (true);
            startAudio();
            next (1);
            break;

        case 1:   // the page as it opens, the demo playing
            if (elapsed < 2500)
                break;
            read ("open", [this, next] { snapshot ("1-open", [next] { next (2); }); });
            break;

        case 2:   // ANALYZE, pressed in the page as a click would
            busy = true;
            web.evaluateJavascript ("(() => { const b = [...document.querySelectorAll('button')].find(x => /ANALYZE/.test(x.innerText)); if (!b) return false; b.click(); return true; })()",
                                    [this, next, weak = std::weak_ptr<bool> (alive)] (juce::WebBrowserComponent::EvaluationResult r)
            {
                if (auto a = weak.lock(); ! a || ! *a)
                    return;
                const bool clicked = r.getResult() != nullptr && (bool) *r.getResult();
                report->setProperty ("analyzeClicked", clicked);
                busy = false;
                if (! clicked)
                    finish ("ANALYZE is not in the page");
                else
                    next (3);
            });
            break;

        case 3:   // the engine hears 12 s, analyses, tailors the goal and solves the loudness
        {
            const auto v = processor.state().view();
            if (v.phase == 3 && v.result && ! v.matching)
            {
                auto* engine = new juce::DynamicObject();
                engine->setProperty ("seconds", elapsed / 1000.0);
                engine->setProperty ("preset", juce::String (v.presetId));
                engine->setProperty ("louderDb", v.result->louderDb);
                engine->setProperty ("masterMaxShortTerm", v.result->masterMaxShortTerm);
                engine->setProperty ("reached", v.result->reached);
                engine->setProperty ("smart", (int) v.smart.size());
                engine->setProperty ("gainDb", processor.state().apvts.getRawParameterValue ("limit.gain")->load());
                report->setProperty ("engine", juce::var (engine));
                next (4);
            }
            else if (elapsed > kAnalysisTimeoutMs)
                finish ("the analysis did not finish in 90 s");
            break;
        }

        case 4:   // the page after the analysis
            if (elapsed < 2500)
                break;
            read ("analysed", [this, next] { snapshot ("2-analysed", [next] { next (5); }); });
            break;

        case 5:   // the LIMIT editor, opened from its chain tile
            busy = true;
            web.evaluateJavascript ("(() => { const t = [...document.querySelectorAll('[role=tab]')].find(x => x.innerText.includes('LIMIT')); if (t) t.click(); return !!t; })()",
                                    [this, next, weak = std::weak_ptr<bool> (alive)] (juce::WebBrowserComponent::EvaluationResult)
            {
                if (auto a = weak.lock(); ! a || ! *a)
                    return;
                busy = false;
                next (6);
            });
            break;

        case 6:
            if (elapsed < 1200)
                break;
            snapshot ("3-limit", [this] { finish ({}); });
            break;

        default:
            break;
    }
}
