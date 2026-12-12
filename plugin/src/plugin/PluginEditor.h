#pragma once

#include "HoverRelay.h"
#include "PluginProcessor.h"

#include <juce_gui_extra/juce_gui_extra.h>

class WebHoverWatch;
class SelfCheck;

/** The WebView host and the bridge of shared/contract.ts: the native function mst_command and the
    events mst_state (when PluginState::serial moves, at most 30 Hz), mst_meters and mst_spectrum
    (30 Hz), plus mst_hover on macOS. The page is ui/dist, zipped into the binary. */
class MasteristaEditor final : public juce::AudioProcessorEditor,
                               private juce::Timer
{
public:
    explicit MasteristaEditor (MasteristaProcessor&);
    ~MasteristaEditor() override;

    void paint (juce::Graphics&) override;
    void resized() override;
    void parentHierarchyChanged() override;

    static constexpr int kWidth = 760, kHeight = 800;

private:
    using Completion = juce::WebBrowserComponent::NativeFunctionCompletion;

    void timerCallback() override;
    void handleCommand (const juce::var& command, Completion done);
    void sendState();
    void relayHover();

    MasteristaProcessor& owner;
    std::unique_ptr<SelfCheck> selfCheck;   // MASTERISTA_SELFCHECK, the macOS Standalone only; before `web`
    std::unique_ptr<juce::WebBrowserComponent> web;
    bool uiReady = false;
    std::uint64_t sentSerial = 0;
    int frame = 0;
    HoverRelay hover;
    std::unique_ptr<WebHoverWatch> hoverWatch;
    std::unique_ptr<juce::FileChooser> chooser;   // REFERENCE's, while it is open

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (MasteristaEditor)
};
