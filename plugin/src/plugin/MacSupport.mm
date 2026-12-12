#import <AppKit/AppKit.h>
#import <WebKit/WebKit.h>
#import <objc/message.h>
#import <objc/runtime.h>

// juce::ObjCClass, for a class whose name no other plug-in in the host's process can take.
#define JUCE_CORE_INCLUDE_OBJC_HELPERS 1
#include "MacSupport.h"

static WKWebView* findWebView (NSView* view)
{
    if ([view isKindOfClass: [WKWebView class]])
        return (WKWebView*) view;
    for (NSView* child in [view subviews])
        if (auto* found = findWebView (child))
            return found;
    return nil;
}

struct WebHoverWatch::Native
{
    WKWebView* web = nil;          // retained
    NSTrackingArea* area = nil;    // retained
    id owner = nil;                // retained: a tracking area does not retain its owner
    std::function<void (HoverRelay::Hover)> onHover;
};

namespace
{
    struct HoverOwnerClass final : juce::ObjCClass<NSObject>
    {
        HoverOwnerClass() : ObjCClass ("MasteristaHoverOwner_")
        {
            addIvar<WebHoverWatch::Native*> ("native");
            addMethod (@selector (mouseEntered:), at);
            addMethod (@selector (mouseMoved:), at);
            addMethod (@selector (mouseExited:), [] (id self, SEL, NSEvent*) { nativeOf (self)->onHover (std::nullopt); });
            registerClass();
        }

        static WebHoverWatch::Native* nativeOf (id self) { return juce::getIvar<WebHoverWatch::Native*> (self, "native"); }

        /** In the web view's CSS pixels. */
        static void at (id self, SEL, NSEvent* e)
        {
            auto* native = nativeOf (self);
            WKWebView* web = native->web;
            const NSPoint p = [web convertPoint: [e locationInWindow] fromView: nil];
            native->onHover (HoverRelay::Point { (float) p.x, (float) ([web isFlipped] ? p.y : NSHeight ([web bounds]) - p.y) });
        }
    };

    HoverOwnerClass& hoverOwnerClass()
    {
        static HoverOwnerClass cls;
        return cls;
    }
}

std::unique_ptr<WebHoverWatch> WebHoverWatch::start (juce::Component& host, std::function<void (HoverRelay::Hover)> onHover)
{
    auto* root = (NSView*) host.getWindowHandle();
    WKWebView* web = root != nil ? findWebView (root) : nil;
    if (web == nil)
        return nullptr;
    auto native = std::make_unique<Native>();
    native->web = [web retain];
    native->onHover = std::move (onHover);
    native->owner = [hoverOwnerClass().createInstance() init];
    object_setInstanceVariable (native->owner, "native", native.get());
    native->area = [[NSTrackingArea alloc] initWithRect: NSZeroRect
                                                options: NSTrackingMouseEnteredAndExited | NSTrackingMouseMoved | NSTrackingActiveAlways | NSTrackingInVisibleRect
                                                  owner: native->owner
                                               userInfo: nil];
    [web addTrackingArea: native->area];
    return std::unique_ptr<WebHoverWatch> (new WebHoverWatch (std::move (native)));
}

WebHoverWatch::WebHoverWatch (std::unique_ptr<Native> n) : native (std::move (n)) {}

WebHoverWatch::~WebHoverWatch()
{
    [native->web removeTrackingArea: native->area];
    [native->area release];
    [native->owner release];
    [native->web release];
}

bool WebHoverWatch::windowIsKey() const
{
    return [[native->web window] isKeyWindow];
}

void snapshotWebView (juce::Component& host, std::function<void (juce::Image)> done)
{
    auto* root = (NSView*) host.getWindowHandle();
    WKWebView* web = root != nil ? findWebView (root) : nil;
    if (web == nil)
    {
        done ({});
        return;
    }
    auto callback = std::make_shared<std::function<void (juce::Image)>> (std::move (done));
    [web takeSnapshotWithConfiguration: [[WKSnapshotConfiguration new] autorelease]
                     completionHandler: ^(NSImage* image, NSError*)
    {
        juce::Image result;
        if (image != nil)
        {
            NSData* tiff = [image TIFFRepresentation];
            NSBitmapImageRep* rep = tiff != nil ? [NSBitmapImageRep imageRepWithData: (NSData* _Nonnull) tiff] : nil;
            NSData* png = [rep representationUsingType: NSBitmapImageFileTypePNG properties: @{}];
            if (png != nil && [png bytes] != nullptr)
                result = juce::ImageFileFormat::loadFrom ((const void*) [png bytes], (size_t) [png length]);
        }
        (*callback) (result);
    }];
}

void keepAppInBackground()
{
    // Prohibited would be stricter, but macOS then never orders the window in and WebKit paints nothing.
    [NSApp setActivationPolicy: NSApplicationActivationPolicyAccessory];
}

void hideWindow (juce::Component& host)
{
    auto* view = (NSView*) host.getWindowHandle();
    NSWindow* window = [view window];
    if (window == nil)
        return;
    [window setAlphaValue: 0];
    [window setIgnoresMouseEvents: YES];
    [window setCollectionBehavior: NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorTransient | NSWindowCollectionBehaviorIgnoresCycle];
    WKWebView* web = findWebView (view);
    const SEL occlusion = NSSelectorFromString (@"_setWindowOcclusionDetectionEnabled:");
    if (web != nil && [web respondsToSelector: occlusion])
        ((void (*) (id, SEL, BOOL)) objc_msgSend) (web, occlusion, NO);
}
