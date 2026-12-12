#include "PluginEditor.h"

#include <BinaryData.h>

#if JUCE_MAC
 #include "MacSupport.h"
 #include "SelfCheck.h"
#else
/** The self-check is macOS's. */
class SelfCheck
{
public:
    static std::unique_ptr<SelfCheck> fromEnvironment (MasteristaProcessor&, juce::AudioProcessorEditor&) { return nullptr; }
    void windowChanged() {}
    void tick (juce::WebBrowserComponent&) {}
};
/** Elsewhere WebView2 hands the page its own hover. */
class WebHoverWatch
{
public:
    static std::unique_ptr<WebHoverWatch> start (juce::Component&, std::function<void (HoverRelay::Hover)>) { return nullptr; }
    bool windowIsKey() const { return true; }
};
#endif

#if JUCE_WINDOWS
 #ifndef NOMINMAX
  #define NOMINMAX
 #endif
 #ifndef WIN32_LEAN_AND_MEAN
  #define WIN32_LEAN_AND_MEAN
 #endif
 #include <windows.h>
#endif

namespace
{
    const char* mimeFor (const juce::String& path)
    {
        const auto ext = path.fromLastOccurrenceOf (".", false, false).toLowerCase();
        if (ext == "html") return "text/html";
        if (ext == "js" || ext == "mjs") return "text/javascript";
        if (ext == "css") return "text/css";
        if (ext == "json" || ext == "map") return "application/json";
        if (ext == "svg") return "image/svg+xml";
        if (ext == "png") return "image/png";
        if (ext == "woff2") return "font/woff2";
        if (ext == "woff") return "font/woff";
        if (ext == "ttf") return "font/ttf";
        if (ext == "ico") return "image/x-icon";
        return "text/plain";
    }

    /** The web UI, unzipped once per process from the binary. */
    const std::map<juce::String, std::vector<std::byte>>& webapp()
    {
        static const auto files = []
        {
            std::map<juce::String, std::vector<std::byte>> out;
            juce::MemoryInputStream zipped (BinaryData::webapp_zip, (size_t) BinaryData::webapp_zipSize, false);
            juce::ZipFile zip (zipped);
            for (int i = 0; i < zip.getNumEntries(); ++i)
            {
                const auto* entry = zip.getEntry (i);
                std::unique_ptr<juce::InputStream> in (zip.createStreamForEntry (i));
                if (entry == nullptr || in == nullptr)
                    continue;
                juce::MemoryBlock mb;
                in->readIntoMemoryBlock (mb);
                std::vector<std::byte> bytes (mb.getSize());
                std::memcpy (bytes.data(), mb.getData(), mb.getSize());
                out[entry->filename] = std::move (bytes);
            }
            return out;
        }();
        return files;
    }

   #if JUCE_WINDOWS
    /** This DLL's own file: the folder that holds WebView2Loader.dll. Resolved from an address inside
        this binary, never from the host's executable (Stepista's lesson in FL Studio). */
    juce::File thisModule()
    {
        static int anchor = 0;
        HMODULE module = nullptr;
        if (GetModuleHandleExW (GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                                reinterpret_cast<LPCWSTR> (&anchor), &module) != 0 && module != nullptr)
        {
            wchar_t path[MAX_PATH + 256] = {};
            const auto len = GetModuleFileNameW (module, path, (DWORD) std::size (path));
            if (len != 0 && len < std::size (path))
                return juce::File (juce::String (path));
        }
        return juce::File::getSpecialLocation (juce::File::currentApplicationFile);
    }
   #endif
}

MasteristaEditor::MasteristaEditor (MasteristaProcessor& p)
    : AudioProcessorEditor (&p), owner (p)
{
    setResizable (true, true);
    setResizeLimits (680, 720, 1400, 1400);
    // Before the web view and before the window shows (MASTERISTA_SELFCHECK only).
    selfCheck = SelfCheck::fromEnvironment (p, *this);

    juce::Component::SafePointer<MasteristaEditor> safe (this);
   #if JUCE_WINDOWS
    // WebView2 keeps its profile here; created up front so creating the environment never fails on a
    // folder that is not there (Stepista's lesson).
    const auto webViewData = juce::File::getSpecialLocation (juce::File::userApplicationDataDirectory).getChildFile (JucePlugin_Name "/WebView2");
    webViewData.createDirectory();
   #endif
    auto options = juce::WebBrowserComponent::Options {}
       #if JUCE_WINDOWS
        .withBackend (juce::WebBrowserComponent::Options::Backend::webview2)
        .withWinWebView2Options (juce::WebBrowserComponent::Options::WinWebView2 {}
                                     .withDLLLocation (thisModule().getSiblingFile ("WebView2Loader.dll"))
                                     .withUserDataFolder (webViewData)
                                     .withStatusBarDisabled()
                                     .withBuiltInErrorPageDisabled()
                                     .withBackgroundColour (juce::Colour (0xff0e0e10)))
       #endif
        .withKeepPageLoadedWhenBrowserIsHidden()
        .withNativeIntegrationEnabled (true)
        .withInitialisationData ("pluginVersion", JucePlugin_VersionString)
        .withInitialisationData ("pluginBuild", MST_BUILD_NUMBER)
        .withInitialisationData ("pluginCommit", MST_COMMIT)
        .withInitialisationData ("wrapper", juce::AudioProcessor::getWrapperTypeDescription (p.wrapperType))
        .withResourceProvider ([] (const juce::String& url) -> std::optional<juce::WebBrowserComponent::Resource>
        {
            auto path = url.isEmpty() || url == "/" ? juce::String ("index.html") : url.upToFirstOccurrenceOf ("?", false, false);
            path = path.trimCharactersAtStart ("/");
            const auto& files = webapp();
            const auto it = files.find (path);
            if (it == files.end())
                return std::nullopt;
            return juce::WebBrowserComponent::Resource { it->second, mimeFor (path) };
        })
        .withNativeFunction (mst::bridge::kNativeCommand, [safe] (const juce::Array<juce::var>& args, Completion done)
        {
            if (auto* self = safe.getComponent())
                self->handleCommand (args.isEmpty() ? juce::var() : args[0], std::move (done));
            else
                done (mst::bridge::failure ("Editor closed"));
        });

    web = std::make_unique<juce::WebBrowserComponent> (options);
    addAndMakeVisible (*web);
    // The size last, once the web view exists, so resized() gives it the editor's bounds.
    setSize (kWidth, kHeight);
    web->goToURL (juce::WebBrowserComponent::getResourceProviderRoot());
    owner.log ("editor: open");
    startTimerHz (30);
}

MasteristaEditor::~MasteristaEditor()
{
    stopTimer();
}

void MasteristaEditor::parentHierarchyChanged()
{
    if (selfCheck != nullptr)
        selfCheck->windowChanged();
}

void MasteristaEditor::paint (juce::Graphics& g)
{
    g.fillAll (juce::Colour (0xff0e0e10));
}

void MasteristaEditor::resized()
{
    if (web != nullptr)
        web->setBounds (getLocalBounds());
}

void MasteristaEditor::handleCommand (const juce::var& value, Completion done)
{
    auto parsed = mst::bridge::parseCommand (value);
    if (const auto* error = std::get_if<std::string> (&parsed))
        return done (mst::bridge::failure (*error));
    const auto& command = std::get<mst::Command> (parsed);
    if (std::holds_alternative<mst::cmd::MetersReset> (command))
        owner.resetMeters();
    if (std::holds_alternative<mst::cmd::ReferenceChoose> (command))
    {
        // The chooser answers later; the command is done once it is open.
        chooser = std::make_unique<juce::FileChooser> ("Choose a finished song to aim at",
                                                       juce::File::getSpecialLocation (juce::File::userMusicDirectory),
                                                       "*.wav;*.aif;*.aiff;*.flac;*.mp3");
        juce::Component::SafePointer<MasteristaEditor> safe (this);
        chooser->launchAsync (juce::FileBrowserComponent::openMode | juce::FileBrowserComponent::canSelectFiles, [safe] (const juce::FileChooser& c)
        {
            auto* self = safe.getComponent();
            if (self == nullptr)
                return;
            if (const auto file = c.getResult(); file.existsAsFile())
                self->owner.state().apply (mst::cmd::ReferenceFile { file.getFullPathName().toStdString() });
            self->chooser.reset();
        });
        return done (mst::bridge::ok());
    }
    if (const auto error = owner.state().apply (command))
        return done (mst::bridge::failure (*error));
    if (std::holds_alternative<mst::cmd::UiReady> (command))
    {
        uiReady = true;
        sendState();
    }
    done (mst::bridge::ok());
}

void MasteristaEditor::sendState()
{
    sentSerial = owner.state().serial();
    web->emitEventIfBrowserIsVisible (mst::bridge::kEventState, mst::bridge::toVar (owner.state().view()));
}

void MasteristaEditor::relayHover()
{
    if (hoverWatch == nullptr)
        hoverWatch = WebHoverWatch::start (*this, [this] (HoverRelay::Hover at) { hover.mouse (at); });
    if (hoverWatch == nullptr)
        return;
    hover.tick (hoverWatch->windowIsKey(), juce::Time::getMillisecondCounterHiRes(), [this] (HoverRelay::Hover at)
    {
        juce::var point;
        if (at)
        {
            auto* o = new juce::DynamicObject();
            o->setProperty ("x", (double) at->x);
            o->setProperty ("y", (double) at->y);
            point = juce::var (o);
        }
        web->emitEventIfBrowserIsVisible (mst::bridge::kEventHover, point);
    });
}

void MasteristaEditor::timerCallback()
{
    web->emitEventIfBrowserIsVisible (mst::bridge::kEventMeters, mst::bridge::toVar (owner.takeMeters()));
    web->emitEventIfBrowserIsVisible (mst::bridge::kEventSpectrum, owner.takeSpectrum());
    if (! uiReady)
        return;
    // The state at most 30 times a second, and only when something the page shows has moved. While
    // ANALYZE listens its progress moves every tick.
    if (owner.state().serial() != sentSerial)
        sendState();
    relayHover();
    if (selfCheck != nullptr)
        selfCheck->tick (*web);
    ++frame;
}
