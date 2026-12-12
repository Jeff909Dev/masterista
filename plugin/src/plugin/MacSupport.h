#pragma once

// macOS only: where the mouse is over the WKWebView while the plug-in's window is not the key one.
// WebKit hands a page no mouse move without a button then (an inactive page passes them to its
// scrollbars only), so the page gets no :hover and no tooltips. In Live the plug-in window often is
// not key. AppKit still reports those moves to a tracking area that is active always; the editor
// relays them to the page as mst_hover (HoverRelay.h). Ported from Effectista.

#include "HoverRelay.h"

#include <juce_gui_basics/juce_gui_basics.h>

#include <functional>
#include <memory>

class WebHoverWatch
{
public:
    /** Null while `host`'s window holds no web view yet. */
    static std::unique_ptr<WebHoverWatch> start (juce::Component& host, std::function<void (HoverRelay::Hover)> onHover);
    ~WebHoverWatch();

    /** The web view's window is the key one, as WebKit reads it. */
    bool windowIsKey() const;

    struct Native;

private:
    explicit WebHoverWatch (std::unique_ptr<Native>);
    std::unique_ptr<Native> native;

    JUCE_DECLARE_NON_COPYABLE (WebHoverWatch)
};

/** The WKWebView inside `host`'s window as an image (WKWebView takeSnapshot: the app's own pixels, no
    Screen Recording permission). Calls back on the message thread; an invalid image without a web view. */
void snapshotWebView (juce::Component& host, std::function<void (juce::Image)> done);

/** For the self-check only (SelfCheck.h): no Dock icon, no menu bar, never activated. */
void keepAppInBackground();
/** For the self-check only: `host`'s window transparent, deaf to the mouse, out of Mission Control and
    on every Space, with WebKit told it is not occluded so it keeps painting. */
void hideWindow (juce::Component& host);
