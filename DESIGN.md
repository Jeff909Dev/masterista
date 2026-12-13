---
name: Masterista
description: A mastering plug-in window drawn as studio hardware, where the signal chain is the navigation and the meter bridge at once.
colors:
  accent: "#F59E0B"
  amber-ink: "#1a0f00"
  out: "#2fc6b4"
  out-line: "#5fe0cf"
  out-body: "#7ad9cd"
  in: "#8e97ab"
  goal-fill: "#1a1e25"
  goal-edge: "#3d4658"
  bad: "#f87171"
  background: "#0e0e10"
  display: "#0a0a0c"
  panel: "#171719"
  raised: "#232327"
  raised-on: "#34343b"
  surface-2: "#1b1b1e"
  surface-hover: "#1f1f23"
  border: "#26262b"
  led-off: "#2c2c31"
  grid: "#16161a"
  grid-hi: "#24242a"
  foreground: "#e6e6ea"
  signal-white: "#ffffff"
  muted: "#9e9ea7"
  muted-foreground: "#85858e"
  disabled: "#93939d"
typography:
  display:
    fontFamily: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "40px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: '"tnum"'
  headline:
    fontFamily: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: '"tnum"'
  wordmark:
    fontFamily: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "15px"
    fontWeight: 700
    letterSpacing: "0.08em"
  title:
    fontFamily: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "14px"
    fontWeight: 600
  body:
    fontFamily: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.375
  body-small:
    fontFamily: '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.375
  action:
    fontFamily: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace'
    fontSize: "13px"
    fontWeight: 600
    letterSpacing: "0.14em"
  readout:
    fontFamily: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace'
    fontSize: "13px"
    fontWeight: 600
    fontFeature: '"tnum"'
  tile:
    fontFamily: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace'
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.16em"
  label:
    fontFamily: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace'
    fontSize: "10px"
    fontWeight: 400
    letterSpacing: "0.14em"
  label-strong:
    fontFamily: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace'
    fontSize: "10px"
    fontWeight: 600
    letterSpacing: "0.14em"
  caption:
    fontFamily: '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace'
    fontSize: "10px"
    fontWeight: 400
    letterSpacing: "0.1em"
    fontFeature: '"tnum"'
rounded:
  hairline: "1px"
  sm: "2px"
  lg: "4px"
  full: "9999px"
spacing:
  s2: "2px"
  s4: "4px"
  s6: "6px"
  s8: "8px"
  s12: "12px"
  s16: "16px"
  s20: "20px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.amber-ink}"
    typography: "{typography.action}"
    rounded: "{rounded.sm}"
    height: "40px"
    padding: "0 24px"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.sm}"
    height: "28px"
    padding: "0 12px"
  button-ghost:
    backgroundColor: "#1c1c1f"
    textColor: "{colors.foreground}"
    typography: "{typography.label-strong}"
    rounded: "{rounded.sm}"
    height: "28px"
    padding: "0 12px"
  button-icon:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    size: "32px"
  button-disabled:
    backgroundColor: "transparent"
    textColor: "{colors.disabled}"
    rounded: "{rounded.sm}"
  toggle-led:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.muted}"
    typography: "{typography.label-strong}"
    rounded: "{rounded.sm}"
    height: "28px"
    padding: "0 8px"
  toggle-led-on:
    backgroundColor: "{colors.raised-on}"
    textColor: "{colors.signal-white}"
  led:
    backgroundColor: "{colors.led-off}"
    rounded: "{rounded.full}"
    size: "5px"
  led-on:
    backgroundColor: "{colors.foreground}"
  segmented:
    backgroundColor: "{colors.display}"
    rounded: "{rounded.sm}"
    height: "28px"
    padding: "2px"
  segmented-option:
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    height: "24px"
  segmented-option-selected:
    backgroundColor: "{colors.raised-on}"
    textColor: "{colors.signal-white}"
  knob:
    textColor: "{colors.foreground}"
    rounded: "{rounded.full}"
    size: "48px"
  chain-tile:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.foreground}"
    typography: "{typography.tile}"
    rounded: "{rounded.lg}"
    height: "76px"
    padding: "0 8px 8px"
  chain-tile-selected:
    backgroundColor: "#1c1c20"
  goal-select:
    backgroundColor: "{colors.display}"
    textColor: "{colors.foreground}"
    typography: "{typography.title}"
    rounded: "{rounded.sm}"
    height: "32px"
    padding: "0 12px"
  menu:
    backgroundColor: "{colors.surface-2}"
    rounded: "{rounded.lg}"
    padding: "4px 0"
  menu-option:
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    height: "28px"
    padding: "0 8px"
  menu-option-hover:
    backgroundColor: "{colors.surface-hover}"
  menu-option-selected:
    textColor: "{colors.accent}"
  tooltip:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.foreground}"
    typography: "{typography.body-small}"
    rounded: "{rounded.lg}"
    padding: "4px 8px"
  readings-well:
    backgroundColor: "{colors.display}"
    rounded: "{rounded.sm}"
    padding: "6px 4px"
  loudness-dial:
    backgroundColor: "{colors.display}"
    rounded: "{rounded.full}"
    size: "176px"
  meter:
    backgroundColor: "{colors.display}"
    rounded: "{rounded.hairline}"
    height: "10px"
    width: "84px"
  eq-node:
    backgroundColor: "{colors.background}"
    textColor: "{colors.signal-white}"
    rounded: "{rounded.full}"
    size: "17px"
  eq-node-selected:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.amber-ink}"
  check-pass:
    backgroundColor: "{colors.out}"
    rounded: "{rounded.full}"
    size: "8px"
  check-fail:
    backgroundColor: "transparent"
    textColor: "{colors.bad}"
    rounded: "{rounded.full}"
    size: "8px"
---

# Design System: Masterista

## Overview

**Creative North Star: "The Meter Bridge"**

Masterista is a piece of studio hardware drawn in a plug-in window: a near-black chassis of graphite panels edged in one-pixel relief, a recessed display-black glass where the music is drawn, and one amber lamp on the thing to press. It is read from a chair in a dim room between listens, so every surface either carries a reading or is a control. Nothing is decorative; the decoration is the signal moving.

The world is inherited, not invented: the family's earlier plug-ins, Effectista among them (Stepista Dirección 3), supply the chassis, the relief, the amber budget, the white LEDs, the Geist pair and the tracked uppercase mono labels. Masterista adds a small set of music tones that live on the display: teal for the master, grey-blue for the mix as it came in, a slate band for the goal's range, and red for a problem. The signature is the chain row: five tiles in signal order that navigate the editor below and, at the same time, meter what each stage is doing.

The window is dense and fixed: a portrait stack of bands where every control stays visible. Motion is data. Meters, tiles and spectra redraw at 30 fps from engine events and the loudness dial sweeps because the level moves. All chrome changes state immediately.

**Key Characteristics:**
- Graphite chassis with 1 px relief; display-black wells for everything measured.
- The family mark is amber. In the interface, amber identifies the primary action, selection and keyboard focus.
- "On" is a white LED and a lighter raised fill, never a colour.
- Four music tones with fixed meanings: teal master, grey-blue mix, slate goal, red problem.
- Geist for big numbers, names and sentences; Geist Mono, uppercase and tracked, for every label and control.
- 2 px corners on controls, 4 px on containers, circles only for things that are round in hardware.

## Colors

A graphite-and-black hardware palette with one amber lamp and four music tones that mean the same thing wherever they appear.

### Primary
- **Stepista Amber** (#F59E0B): the ANALYZE button (drawn as a three-stop gradient, #ffb52a to #f59e0b at 55% to #e08f07), the 1 px ring of the selected chain tile, the fill of the selected EQ node, the current goal's text in the goal menu, every focus ring and text selection. The header mark also carries the permanent family colour. Text on amber is **Amber Ink** (#1a0f00, 8.8:1).

### Secondary
- **Master Teal** (#2fc6b4) identifies the master on the dial, OUT meter, stereo scope, NOW side readings, loudness rail and positive correlation bar.
- **Master Line** (#5fe0cf): the master's averaged spectrum line in the EQ display, the brightest teal, drawn last of the music.
- **Master Body** (#7ad9cd): the "loudest so far" marks (the notch on the dial, the tick on the loudness goal scale).
- **Mix Grey-Blue** (#8e97ab) identifies the incoming mix on the dial's inner arc, the IN meter and the averaged input spectrum. During BYPASS, all monitored output indicators switch to grey-blue. The averaged output line, its legend swatch and the maximum marks use a lighter grey-blue (#c4cde0) so the input remains distinguishable. A darker cousin (#6b7386) draws the "hit in" envelope in PUNCH.
- **Goal Slate** (#1a1e25 fill, #3d4658 edges): the goal's tonal range, a quiet band behind the spectrum. It is deliberately low-contrast: a region to sit inside, not a line to read.

The master's spectrum area runs from #1f6f66 at the top through #123a36 at 55% to #0b1514 at the floor. During BYPASS the same stops use #515e78, #2b3447 and #10141d.

### Tertiary
- **Clip Red** (#f87171) signals a failed check, missed goal, rejected operation, negative correlation or channel peak at or above -0.1 dBFS. Waiting for playback or sound uses the regular foreground colour.

### Neutral
- **Window Black** (#0e0e10): the window behind everything; the chassis itself is a near-flat gradient (#101012 to #0d0d0f). Also the fill of an unselected EQ node.
- **Display Black** (#0a0a0c): every recessed well where values and music are drawn: the EQ display, the dial face, readings strips, meters, the segmented window, the goal select.
- **Panel Graphite** (#171719): the top of the panel gradient (#171719 to #141416) for the editor panel, chain tiles and stereo band columns. Header and footer use a slightly lighter gradient (#19191c to #141416).
- **Raised Graphite** (#232327): the top of the button gradient (#232327 to #1a1a1d) for icon buttons, toggles at rest and the BYPASS button off.
- **Lit Graphite** (#34343b): the top of the "on" gradient (#34343b to #26262b): an on toggle, the chosen segment, BYPASS engaged. Also the knob track on hover and focus.
- **Overlay Graphite** (#1b1b1e): popovers and tooltips. **Hover Graphite** (#1f1f23): a hovered menu row or tile switch.
- **Seam** (#26262b): borders under the header and over the footer, overlay borders, the knob track at rest, the dial's outer track.
- **Dark LED** (#2c2c31): an LED that is off, a check that has not run yet.
- **Grid** (#16161a) and **Grid High** (#24242a): canvas grid lines and the unity line inside chain-tile readouts. The EQ's 0 dB line is #26262c.
- **Paper White** (#e6e6ea): primary text and values (17.4:1 on Display Black); also an LED that is on.
- **Signal White** (#ffffff): "on" text, the EQ curve and nodes, the goal tick on the dial, the selected loudness goal, the stereo handle, a meter's peak tick.
- **Muted Zinc** (#9e9ea7): labels, units, secondary text (5.9:1 on Display Black).
- **Quiet Zinc** (#85858e): tertiary text: menu group titles, version string, scale ends, the en dash in the goal name (5.4:1 on Display Black).
- **Disabled Zinc** (#93939d): anything disabled or switched off (6.5:1 on Display Black). Never opacity.

### Named Rules
**The Amber Budget Rule.** Use amber for ANALYZE, the current selection and focus. The permanent amber header mark is the family branding exception shared with Effectista. The product name stays Paper White.

**The White LED Rule.** "On" is a 5-6 px Paper White LED, a lighter raised fill (#34343b to #26262b) and Signal White text. "Off" is a Dark LED, the plain button gradient and Muted Zinc text. On-ness never borrows the accent.

**The Music Tones Rule.** Teal is the master, grey-blue is the mix, slate is the goal, red is a problem: on the dial, the meters, the spectrum, the scope, the legend and the checks alike. These four never colour chrome, controls or hover states.

**The No-Dimming Rule.** Text and marks step down a fixed grey ladder (Paper White, Muted Zinc, Quiet Zinc, Disabled Zinc); they are never faded with opacity.

## Typography

**Display Font:** Geist (with system-ui, -apple-system, "Segoe UI", sans-serif)
**Label/Mono Font:** Geist Mono (with ui-monospace, "SF Mono", Menlo, monospace)

**Character:** Geist is the instrument's voice for numbers you read across the room and for the plain-English sentences; Geist Mono, uppercase and widely tracked, is the silkscreen printed on the chassis. Both are variable fonts bundled with the plug-in (the WebView has no network) and loaded with `font-display: block`, so nothing ever renders in a fallback face.

### Hierarchy
- **Display** (Geist 600, 40px, line-height 1, -0.02em, tabular): the short-term LUFS in the centre of the loudness dial. One per window.
- **Headline** (Geist 600, 24px, line-height 1, -0.02em, tabular) shows seconds heard, estimated fitting time or the signed loudness change versus the mix. It sits at the right of the action row. The 13px unit and 10px caption use Muted Zinc.
- **Wordmark** (Geist 700, 15px, 0.08em, uppercase): MASTERISTA in the header. The only uppercase Geist.
- **Title** (Geist 600, 14px): the goal's name in the goal select; the family before it is weight 400 in Muted Zinc.
- **Body** (Geist 400, 13px, line-height 1.375): the ANALYZE status line, goal menu rows.
- **Body Small** (Geist 400, 12px, line-height 1.375): the short explanations inside editors, in Muted Zinc; tooltips (12px on a 16px line, at most 280px wide).
- **Action** (Geist Mono 600, 13px, 0.14em, uppercase): the ANALYZE button.
- **Readout** (Geist Mono 600, 13px, tabular): values in readings strips; their units follow at 10px, weight 400, Muted Zinc. Knob values use 15px on the two largest knobs, 13px on LIMIT and 11px with -0.04em tracking on the 40px EQ knobs.
- **Tile** (Geist Mono 600, 11px, 0.14em, uppercase): the five chain tile names, stereo band names.
- **Label** (Geist Mono 400, 10px, 0.14em, uppercase): every label over or under a value (MIX, MASTER, BAND, LUFS · LAST 3 s). Weight 500 under knobs, in the goal select and in menu group titles.
- **Label Strong** (Geist Mono 600, 10px, 0.14em, uppercase): toggles, BYPASS, REAPPLY, meter names (IN, OUT).
- **Caption** (Geist Mono 400, 10px, 0.1em, tabular): chain tile captions, footer latency, legend items, glue timing values.

### Named Rules
**The Silkscreen Rule.** Every label, control caption and unit-bearing readout is Geist Mono, uppercase, tracked 0.1-0.16em. Compact numeric readouts and tile captions use 0.04-0.08em. Units keep their real case (dB, ms, kHz, Hz, s) inside the uppercase run.

**The Ten Pixel Floor Rule.** No text below 10px, and none below 3:1 on the surface it sits on. Aim for 4.5:1 or more on small text, including placeholders. Quiet Zinc is the lowest grey that may carry text.

**The Tabular Rule.** Every number that updates (meters, readings, knob values, captions) uses tabular figures, so a value can change without the row shifting.

## Layout

A fixed portrait stack in a 760 × 800 window (resizable from 680 × 720 to 1400 × 1400), top to bottom: header 48px, goal bar 44px, hero 200px (the 176px loudness dial left, ANALYZE and its readings right, 20px apart, 16px side gutters), chain row of five equal tiles 76px tall with 8px gaps, the editor panel taking all remaining height (12px margin, 8px above, 12px padding), footer 44px. Header and footer are separated from the body by a Seam line; everything else is separated by relief.

Spacing runs on a 4px grid (2px only inside sunken windows, 6px between an LED or icon and its label). Control heights are whole grid steps: 24, 28, 32 and 40px, never below the 24px target. The editor absorbs changes in height. At 1140px and wider the analysis action and status sit alongside the captured readings and live values. When a row runs out of width, a label truncates or shortens; a control is never hidden or removed.

The direction contract planned a 208px hero and 72px tiles; the build settled on 200px and 76px, and the build is the record.

## Elevation & Depth

Depth is relief, not shadow. Every surface is either raised (a control or panel standing off the chassis) or sunken (a display well cut into it), and both are drawn with one-pixel bevels: a faint white line where light catches a top edge, a black line where an edge meets its shadow. There are no blurred drop shadows, no glows and no layered elevation scale; overlays sit on the same plane and are told apart by their lighter fill and border.

### Shadow Vocabulary
- **Relief Up** (`box-shadow: inset 0 1px 0 rgba(255,255,255,.09), inset 0 0 0 1px #0a0a0c, 0 1px 0 rgba(0,0,0,.9)`): buttons, toggles, chain tiles, the editor panel, stereo band columns, the chosen segment, the knob disc.
- **Relief Down** (`box-shadow: inset 0 0 0 1px #000, inset 0 2px 2px rgba(0,0,0,.8), 0 1px 0 rgba(255,255,255,.05)`): display wells: the EQ display, readings strips, the goal select, the segmented window, history and scope canvases, the stereo track.
- **Amber Relief** (`box-shadow: inset 0 1px 0 rgba(255,255,255,.35), inset 0 -1px 0 rgba(0,0,0,.25), 0 1px 0 rgba(0,0,0,.9)`): the primary button only.
- **Selection Ring** (`box-shadow: inset 0 0 0 1px #F59E0B, 0 1px 0 rgba(0,0,0,.9)`): the selected chain tile.
- **Overlay Edge** (`box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 1px 0 #000`, with a 1px Seam border): the goal menu and tooltips.
- **Meter Well** (`box-shadow: inset 0 0 0 1px #000`): small meter tracks and chips on the display (footer meters, tile bars, the EQ legend).
- **Disabled Outline** (`box-shadow: inset 0 0 0 1px #26262b`): a disabled button, which loses its gradient and relief.

### Named Rules
**The Bevel, Not Blur Rule.** Depth is one-pixel light and one-pixel dark. A shadow with a blur radius above 2px, or any coloured glow, does not belong to this chassis.

**The Measured Things Sink Rule.** Anything that shows a measurement or the music is cut into the chassis (Relief Down, Display Black); anything you press stands up from it (Relief Up).

## Shapes

Corners are tight and mechanical: 2px on every control (buttons, toggles, segments, the goal select, menu rows, readings strips), 4px on containers (the editor panel, chain tiles, the menu, tooltips), 1px on thin meter bars and tracks. Circles are reserved for parts that are round in hardware or in the signal: LEDs, knobs, the loudness dial, EQ nodes, check dots and loudness goal stops. The one rotated shape is the master's 8px diamond on the loudness goal scale. Icons are drawn for Masterista as 1.5px-stroke SVGs on a 16px grid with round caps and joins, shown at 13-16px.

### Named Rules
**The Two-to-Four Rule.** A rectangle is 2px if you press it and 4px if it holds things. Nothing rounder.

## Components

### Buttons
Tactile, compact, and quiet except for the one that matters.
- **Shape:** gently squared (2px).
- **Primary** uses the amber gradient with Amber Relief and Amber Ink text, 40px tall and 160px wide for ANALYZE. The waveform icon is 16px. During capture, the primary becomes a recessed readout. WAITING calls for playback or signal. LISTENING shows progress. CANCEL stops listening. TAILORING advances with the completed render passes. Busy states stay steady on hover and press. ANALYZE AGAIN becomes a graphite action beside the comparison button.
- **Secondary:** the library default: button gradient (#232327 to #1a1a1d), Relief Up, Paper White text, 28px. The 40px variant pairs ANALYZE AGAIN and HEAR MATCHED MIX after capture.
- **Ghost:** a darker gradient (#1c1c1f to #151517) with Relief Up and Paper White text in Label Strong (REAPPLY, CANCEL and slot copy). The copy control shows its direction and briefly confirms completion.
- **Icon:** button gradient, Muted Zinc glyph, 32px square (previous and next goal, undo, redo and play).
- **Sizes:** 24, 28, 32, 40px tall (11, 12, 13, 14px text).
- **Hover / Active:** brightness 110% on hover, 95% pressed. Both changes are immediate.
- **Focus:** 2px solid amber outline, 2px offset.
- **Disabled:** no gradient, no relief, a 1px Seam outline and Disabled Zinc text; cursor not-allowed.

### Protecting edits
Copy A into B or B into A in one press. Slot tooltips identify the goal and whether the settings differ. A copy into an empty or different slot offers inline UNDO. It restores the destination, including an empty slot. Identical settings need no history step. Both history buttons name the change in their tooltips and accessible names.

Apply goals, REAPPLY and ANALYZE directly. LOAD REFERENCE opens the native chooser. Choosing CURRENT preserves edits. When the engine replaces edited settings, show the applied action and an inline UNDO in the analysis status row once matching finishes. Keep the notice for seven seconds, pausing while the button has focus or the pointer. The next edit, goal, slot change, comparison or history action clears it. UNDO uses the same history as the header and restores settings. The captured audio and reference file live outside this history.

After a fit, use the 24px header of the readings well for LAST FIT. Show the largest EQ move and PUNCH as before → after pairs. Label the absolute gain LIMIT GAIN. The chevron opens the BEFORE / AFTER table below its trigger, leaving 8px clear at the bottom of the window. Keep the column headings visible while the rows scroll by wheel or keyboard. Group rows in signal order. Combine each EQ band’s type, frequency and gain, adding Q for a move of at least 0.05. Pair GLUE mode with amount and use the STEREO editor’s band names. The capture duration sits beside the mastering steps. Keep the last fit separate from later manual moves and restore it with its slot or history step.

### Toggles and LEDs
- **Style:** a 28px button with a 5px LED and a Label Strong caption (ON, TRUE PEAK, SC 250 Hz). Off: button gradient, Dark LED, Muted Zinc text. On: Lit Graphite gradient, Paper White LED, Signal White text.
- **BYPASS** uses a 32px button with a white on LED and a fixed width for the signed gain. The label reads BYPASS · MIX before analysis and BYPASS · MATCHED with a settled result. HEAR MATCHED MIX and HEAR MASTER operate the same switch beside the result. The status line names the adjacent action and reports comparison errors from either switch. The dial and spectrum legend identify the monitored source.
- **Chain tile switch:** a bare 6px LED in a 24px hit area, hover Hover Graphite.
- **Library variant:** a 24px "letter" toggle that inverts to a light gradient (#f2f2f5 to #d6d6dc) exists in the control set and is not used in this window.

### Segmented control
- **Style:** a sunken Display Black window (Relief Down, 2px padding) holding 24px segments; the group is 28px (a 20px variant holds 16px segments). Segment text is Geist Mono 600 at 11px, tabular.
- **State:** the chosen segment is raised with the Lit Graphite gradient and Relief Up, Signal White text; the others are Muted Zinc, Paper White on hover. When the choice does not sound now, the chosen segment drops to Muted Zinc and the others to Disabled Zinc. Arrow keys move the choice; focus is a 2px amber outline at 1px offset. Used for A|B, BAND 1-7 and GLUE mode.

### Knob
- **Anatomy:** a 2px ring track sweeping 270° from -135°, a flat disc inset by 5/46 of the diameter with a radial graphite gradient (#2a2a2f, #1c1c20 at 60%, #161619) and Relief Up plus a 2px drop, and a 2.5-3px pointer dot. At 40px and up the value is printed inside the disc and the dot rides the ring.
- **Color:** track Seam at rest, Lit Graphite on hover and focus; value arc and pointer Paper White, Disabled Zinc when inactive. Bipolar knobs draw the arc from the top.
- **Sizes in use:** 40px (EQ band strip), 56px (LIMIT), 64px (GLUE amount), 88px (PUNCH). Default 48px.
- **Layouts:** stacked (Label under the dial), inline (Label and value to the right), bare.
- **Behaviour:** vertical drag (150px for the full range, 600px with Shift), wheel, arrows, PageUp/PageDown, Home/End, double-click to default. Focus is a solid 2px amber outline with a 2px gap. Drags belong to one pointer and finish on release, cancellation, lost capture or window blur.

### Goal select and goal menu
- **Select:** a 32px sunken Display Black field with Relief Down: GOAL in Label, the family in Body weight 400 Muted Zinc, an en dash in Quiet Zinc, the goal name in Title, then SMART rank/total and EDITED in Label, and a chevron. Flanked by 32px icon buttons and REAPPLY. A goal or reference error shares the existing 44px goal row with its trigger. A reference error has a RETRY button.
- **Menu:** a non-modal popover in Overlay Graphite with a Seam border and Overlay Edge, 4px corners, matched to the select's width, at most 440px tall. The goal list scrolls beneath a fixed genre/character search field and reference-track action. The panel appears opaque in its final position. Search receives focus as soon as the panel is positioned. The menu flips above the trigger when there is no room below and closes on Escape, an outside press or focus leaving.
- **Rows:** 28px, Body, Paper White; hover and keyboard focus fill Hover Graphite. The current goal has amber text and a CURRENT label. Ranked matches precede the full family lists. Each genre keeps all five goals, including its SMART matches. Each character has a short sound description relative to its family. Search matches these descriptions, genres and names, including the loaded reference. Spaces and hyphens are interchangeable. Search results retain SMART ranks. Focus enters the search field. Arrows enter and navigate the results. Choosing a goal or pressing Escape restores the trigger.
- **Scrollbar:** a 6px thumb (#2a2a2f, #3a3a40 on hover) that appears only while the pointer is over the scroller.

### Tooltip layer
- **Style:** one shared tooltip in Overlay Graphite with a Seam border, Overlay Edge and 4px corners, 4px × 8px padding, Body Small in Paper White, at most 280px wide.
- **Behaviour:** any element's `title` becomes its tooltip on hover rest or keyboard focus; it sits 6px above the element, centred, below it when there is no room, and always 8px inside the window. It does not use the native tooltip.

### Chain row (signature)
- **Style:** five equal tiles, 76px tall, 4px corners, Panel Graphite gradient with Relief Up, in signal order: EQ, PUNCH, GLUE, STEREO, LIMIT. The top row is the LED switch, the name in Tile style, and a 13px lock icon (Paper White when locked, Quiet Zinc when not).
- **Selected:** a slightly lighter gradient (#1c1c20 to #17171a) with the amber Selection Ring. Only one tile is ever selected; it opens its editor in the panel below. Each whole tile is a tab. Arrow keys move between stages and Enter focuses the first control in the editor. Switches and locks remain separate keyboard stops.
- **Micro-readout:** a 22px live graphic over a Caption line, redrawn from the meters. EQ: its response curve over a Grid High unity line. PUNCH draws the latest complete hit and reports the measured change in dB. GLUE and LIMIT: gain reduction growing from the right in a 1px-cornered well. STEREO: four bars from the unity line, a mono band as a 3px Muted Zinc bar on the floor. Ink is Paper White when the stage is on and Disabled Zinc when it is off; the caption pairs a Muted Zinc label with a Paper White value. Switched-off stages say OFF.

### Loudness dial
- **Anatomy (176px):** a Display Black face with a black 1px rim and a 5% white inner hairline; an outer track (6px, Seam) and inner track (3px, #1d1d22) on a 270° sweep from -24 to -3 LUFS with Quiet Zinc ticks every 3 LU.
- **Signal:** the inner arc is the incoming mix (Mix Grey-Blue, 3px). The 6px outer arc and 1.5px maximum notch follow the monitored source's colours. A 2.5px round-capped Signal White tick marks the goal. Arcs are set straight from the 30 Hz meters, without a React render.
- **Centre:** the value in Display, LUFS SHORT-TERM in Label, GOAL in 11px mono Paper White, PEAK … TP in Label Muted Zinc.

### EQ display
Layered bottom to top inside a Display Black well with Relief Down:
1. Grid (#16161a) at 50 Hz to 10 kHz and ±6/±12 dB; the 0 dB line #26262c.
2. The goal's range as a Goal Slate band (#1a1e25 fill, #3d4658 1px edges), centred on the monitored output's level.
3. The monitored live spectrum as a filled area in the source gradient while audio is sounding.
4. The mix's averaged spectrum, a 1.25px Mix Grey-Blue line.
5. The monitored average as a 2px Master Line or light grey-blue line. The legend uses the same colour and labels the original mix INPUT during BYPASS.
6. Frequency labels in 10px Geist Mono in a 16px gutter under the music.
7. The EQ's own response: a 7% white fill to the 0 dB line and a 2px Signal White curve (Disabled Zinc when EQ is off).
8. Seven band nodes: 8.5px radius, Window Black fill, 1.5px Signal White ring, the band number in 10px Geist Mono 600; a band that is off has a dashed ring (2 2); the selected node fills amber with an amber ring and Amber Ink number. Hit radius 14px. Keyboard focus adds a separate 2px amber ring with a gap around the node.
9. When the assistant arms the high-mid bell, show DYNAMIC 4.2 kHz with the live cut in the legend and DYN with the cut beside the tile curve. Show PAUSED with EQ or LIMIT off or AMOUNT at zero.
10. Reserve a 24px legend above the graph and a 32px dB scale on the right so all seven handles stay visible at the edges. Draw the response at the host sample rate.

Below the display, a 62px band strip: BAND segmented, the band type with its ON toggle, FREQ / GAIN / Q knobs at 40px, a hint caption, AMOUNT, and WARMTH with what its two bells do now beside it ("−1.6 dB 4.6k" over "+1.3 dB 430"; FLAT UNTIL ANALYZE before a capture, NOT NEEDED FOR THIS MIX when the fit found nothing). A held or keyboard-focused node shows frequency and gain at the point of edit. Left/right moves frequency, up/down moves gain on shaped bands, and Shift gives finer movement. Wheel adjusts Q. The strip shows DBL-CLICK 0 dB for a shaped node and SHIFT · FINE for the low cut. The three hint lines show from a 700px strip; below that (the minimum window) they become a mouse icon with the same tooltip and screen-reader text, so WARMTH's readout keeps its place. LOW CUT keeps GAIN visible and disabled. A frequency nudge moves at least 1 Hz. AMOUNT scales bells and shelves only, never WARMTH. The white EQ curve includes WARMTH's bells at the knob's amount; a thin dashed white curve shows them alone while they sound, with a dashed WARMTH legend item.

### Stage editors
The minimum window leaves 264px of working height. Keep all controls and explanations inside that space. PUNCH labels its illustration EXAMPLE until the first strong hit. LAST HIT shows 150 ms of linked peaks. Bridge the 10 ms between crests of a 50 Hz kick on the page, using the same envelope and scale for the editor and tile. Draw input in quiet grey-blue (#6b7386), output in white and shade the difference in slate (#3d4658). Overlapping traces show unity. Hold the complete pair through silence. GLUE keeps its transfer curve square and shows the threshold on the curve. STEREO separates width adjustment from the measured and target side levels, with dashes for live readings in silence. LIMIT places the AUTO / MANUAL segmented gain control beside GAIN, above TRUE PEAK. The selected mode is raised and white. Moving GAIN selects MANUAL. Show the measured offset in VS GOAL and a neutral USE AUTO action in the verdict. A stored result alone cannot establish that the goal was reached. PEAK ROOM shows the ceiling minus the loudness goal in dB beside the output readings. With LIMIT off, explain that the stored gain is bypassed and peaks are uncapped. OUT PEAK starts over when settings change. Mark PEAK OVER only on the active limited output. Keep the loudest 3 seconds since reset separate.

Align controls with the top of each editor, below the loudness rail in LIMIT. At window heights of 1000px or more, reserve 30% of window height (320–384px) for PUNCH, GLUE, STEREO or LIMIT and place a read-only TONAL BALANCE display 12px below. It shares the spectrum, goal, frequency labels and legend with EQ. EQ keeps its full editing area at every size and is the only editor with band handles and the EQ gain axis.

### Meters
- **Footer IN / OUT:** an 84 × 10px Display Black track with a Meter Well; the short-term bar inset 2px top and bottom (Mix Grey-Blue for IN, Master Teal for OUT) on a -36 to 0 scale; a 2px Signal White channel peak tick that falls 20 dB per second and turns Clip Red at -0.1 dBFS or above. Integrated LUFS use 11px Geist Mono tabular figures. RESET METERS restarts the readings.
- **Gain-reduction history:** six seconds at 30 fps in a Display Black well. A #2a2a30 area and a 1.5px Paper White trace hang from the top for a cut and rise from the floor for a boost. Grid lines and 10px Muted Zinc labels mark equal 2 dB intervals. The 28px heading gives the measured change, duration and current dB reading. Only draw samples received from the engine.
- **Readings strip:** a sunken Display Black row of 3-4 cells, each a Label over a Readout with its unit.
- **Mastering steps** follow GOAL → ANALYZE → LISTEN → REFINE (optional). Underline the current step and set it in white. Keep ANALYZE in place while listening. Show the current fit stage and an estimated time remaining based on completed passes.
- **Capture verdict** belongs to the last settled render. Pair its status with one next action. Peak and loudness issues take priority. The readings compare MIX → MASTER or FIT → EDIT on the same captured music. SHOW IN EQ selects a band and outlines the measured frequency zone. LIVE shows the monitored loudness, low side level, phase and limiter reduction. Keep these values neutral through a breakdown or meter reset. Only task changes are announced live.
- **Loudness goal scale (LIMIT):** 11px stops on a Seam line. The chosen stop is Signal White with a black 1px ring and the rest are hollow Quiet Zinc rings. Above the stops, an 8px diamond tracks the monitored output over the last 3 seconds. A 2px tick marks the loudest output since meter reset. The legend names the monitored signal and the maximum. STREAMING and CLUB sit at opposite ends of the value row.

## Do's and Don'ts

### Do:
- **Do** keep the family mark amber (#F59E0B). Use amber on controls for ANALYZE, the current selection and keyboard focus.
- **Do** show "on" with a white LED, the Lit Graphite gradient (#34343b to #26262b) and Signal White text.
- **Do** draw every measurement in a sunken Display Black (#0a0a0c) well with Relief Down, and raise every control with Relief Up.
- **Do** keep the music tones to their meanings: Master Teal (#2fc6b4) the master, Mix Grey-Blue (#8e97ab) the mix, Goal Slate the goal, Clip Red (#f87171) a problem.
- **Do** name the problem and the next step alongside any warning colour.
- **Do** set labels in Geist Mono, uppercase, tracked 0.1-0.16em, and every changing number in tabular figures.
- **Do** step disabled and switched-off states down to Disabled Zinc (#93939d).
- **Do** give every chain tile a live micro-readout of its stage, redrawn from the meters.
- **Do** keep control heights on 24, 28, 32 or 40px and spacing on the 4px grid.
- **Do** shorten or truncate a label when a row runs out of width.

### Don't:
- **Don't** use amber for an "on" state, a value, a meter, a hover or a heading.
- **Don't** fade text or marks with opacity; use the grey ladder.
- **Don't** set text below 10px, or text in a grey darker than Quiet Zinc (#85858e).
- **Don't** use blurred drop shadows, glows or corners rounder than 4px on rectangles.
- **Don't** use the music tones for chrome, buttons or hover states.
- **Don't** hide or remove a control to make room.
- **Don't** render in a fallback face: Geist and Geist Mono ship with the plug-in.
- **Don't** animate chrome. Reserve motion for the signal and capture progress.
