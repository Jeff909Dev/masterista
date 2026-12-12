#pragma once

// MASTERISTA_SELFCHECK=<folder>, Standalone on macOS only: the real plug-in, its real WKWebView and its
// real engine, checked without anyone seeing or hearing it. The app takes no focus and has no Dock
// icon, its window is transparent and deaf to the mouse, the audio device is closed and the demo loop
// is fed to the processor from a thread of its own. It checks that the page connects, presses ANALYZE
// in the page, waits for the analysis, snapshots the web view (its own pixels) after each step, writes
// report.json and quits. plugin/scripts/check-real.mjs runs it with a throwaway home.

#include "PluginProcessor.h"

#include <juce_gui_extra/juce_gui_extra.h>

#include <thread>

class SelfCheck
{
public:
    static std::unique_ptr<SelfCheck> fromEnvironment (MasteristaProcessor&, juce::AudioProcessorEditor&);
    ~SelfCheck();

    void windowChanged();
    /** The editor's 30 Hz timer, once the page said ui.ready. */
    void tick (juce::WebBrowserComponent& web);

private:
    SelfCheck (MasteristaProcessor&, juce::AudioProcessorEditor&, juce::File folder);
    void startAudio();
    void snapshot (const juce::String& name, std::function<void()> then);
    void finish (const juce::String& error);

    MasteristaProcessor& processor;
    juce::AudioProcessorEditor& editor;
    juce::File folder;
    std::thread feeder;
    std::atomic<bool> stopping { false };
    juce::DynamicObject::Ptr report { new juce::DynamicObject() };
    juce::Array<juce::var> shots, problems;
    int step = 0;
    double stepStartedMs = 0;
    bool busy = false;
    std::shared_ptr<bool> alive = std::make_shared<bool> (true);
};
