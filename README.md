# Masterista

A mastering plug-in that listens to your song and tailors the master to it. VST3 and Audio Unit for
macOS, VST3 for Windows, plus a Standalone app.

[![Latest release](https://img.shields.io/github/v/release/Jeff909Dev/masterista)](https://github.com/Jeff909Dev/masterista/releases/latest)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
![macOS 11+ and Windows 10+](https://img.shields.io/badge/platform-macOS%2011%2B%20%7C%20Windows%2010%2B-lightgrey)

[Download Masterista](https://github.com/Jeff909Dev/masterista/releases/latest) · macOS (Apple silicon and Intel) · Windows (64-bit)

<p align="center">
  <img src="docs/images/master.png" width="600" alt="Masterista after ANALYZE: the path GOAL, ANALYZE, LISTEN, REFINE with LISTEN current, the verdict MASTER READY · Matches House – Balanced, LAST FIT with what each stage changed, the loudness dial at -9.7 LUFS against a -9 goal, the five chain tiles and the EQ's seven numbered nodes over the spectrum of the mix, the master and the goal's tonal range, with the AMOUNT and WARMTH knobs">
</p>

## What it does

Put Masterista last on the master track, play the loudest part of your song and press **ANALYZE**.
It listens for 12 seconds and measures the song: tonal balance per third of an octave, stereo width
per band, loudness, peaks and dynamics. It ranks the ten goals that suit the song best and sets up
the whole chain for the goal you pick:

- **EQ**: seven parametric bands, fitted to the goal's tonal balance. Drag them over the live spectrum
  and the goal's range, nudge them with the arrow keys, set Q with the wheel. **WARMTH**, at 0 % until
  you turn it up, plays two bells ahead of them that soften the 4–5 kHz edge and lift the 350–430 Hz
  body by what the assistant measured on the song's master.
- **PUNCH**: more or less attack on the transients.
- **GLUE**: bus compression in three characters: LIGHT, DYNAMIC and TIGHT.
- **STEREO**: width in four bands, with the lows folded to mono when the goal asks for it.
- **LIMIT** has a true-peak limiter with lookahead and an oversampled DRIVE. In **AUTO**, Masterista
  adjusts GAIN so the loudest 3 seconds of the capture match the goal. If it falls short, it tests
  quieter goals on that audio before suggesting one. When the song plays more than 1 LU louder than
  the capture, AUTO lowers GAIN at once and listens to that part again. A reopened session keeps no
  audio, so a new goal or edit waits until it hears the loudest part.

Moving GAIN selects **MANUAL**. Your gain stays put through other edits and switching LIMIT off and
on. **VS GOAL** shows the measured difference on the same 12 seconds. Select **AUTO** to match just
the gain again. Choosing a goal, REAPPLY and completing a new analysis also return to AUTO.

With LIMIT off, the signal after STEREO passes through without gain, drive or a ceiling. OUT PEAK
starts over when the settings change. OUT MAX still shows the loudest 3 seconds since meter reset.
BYPASS lets you hear your original mix at the master's loudness.

- **50 goals**: House, Tech House, Techno, EDM, Hip Hop, Pop, Rock, Acoustic, Lo-fi and Streaming, each
  in five characters such as Balanced, Warm and Deep, Bright and Punchy, and Loud and Tight. The club
  goals are calibrated on finished commercial masters ([where the numbers come from](docs/research.md)).
- **Reference tracks**: LOAD REFERENCE… in the goal menu turns a finished song into a goal of its own:
  its balance, its width per band and its loudness.
- **Master verdict** with the loudest 3 seconds, true peak, dynamics and tonal match. The live meters
  follow playback while the verdict stays with the captured section.
- **Two slots** (A and B, with A→B to copy), UNDO and REDO through every change, and a lock on each
  stage so goals and ANALYZE leave it as it is.

## Install

Download the files from the [latest release](https://github.com/Jeff909Dev/masterista/releases/latest).

### macOS (11 or later, Apple silicon and Intel)

1. Open `Masterista-<version>-macOS.pkg`. The installer isn't notarized, so macOS blocks it the
   first time. Go to **System Settings → Privacy & Security**, scroll down, click **Open Anyway** next
   to the message about Masterista, and confirm with your password. On macOS 14 and earlier you can
   right-click the file and choose **Open** instead. [Apple's instructions](https://support.apple.com/en-us/102445)
2. Choose what to install (everything by default): the VST3, the Audio Unit and the Standalone app.
   It asks for your password.
3. Open your DAW and put Masterista last on the master track. If it isn't listed, rescan plug-ins (in
   Ableton Live: **Settings → Plug-ins**). It appears under **Stepista**. Logic Pro uses the Audio Unit.

### Windows (10 or 11, 64-bit)

1. Run `Masterista-<version>-Windows.exe`. The installer isn't signed, so SmartScreen may warn you the
   first time: click **More info**, then **Run anyway**.
2. It installs the VST3 into `C:\Program Files\Common Files\VST3` and the Standalone app into Program
   Files. Rescan plug-ins in your DAW.
3. The interface runs on the Microsoft Edge WebView2 Runtime, which Windows 11 and most Windows 10
   PCs already have.

`Masterista-<version>-Windows-VST3.zip` holds the same VST3 for a manual install: unzip it into
`C:\Program Files\Common Files\VST3`.

The Standalone app works without a DAW: it plays its own demo loop, so you can try ANALYZE straight away.

### Check a download

Each release lists the SHA-256 of every file in `SHA256SUMS.txt` and carries a GitHub build attestation,
which proves the file was built by this repository's release workflow from the tagged source. Put the
files and `SHA256SUMS.txt` in one folder and run:

```sh
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
gh attestation verify Masterista-<version>-macOS.pkg -R Jeff909Dev/masterista
```

## Master a song

1. Insert Masterista on the master track, after every other plug-in.
2. Keep the current **GOAL**, pick another from the menu, or load a reference track.
3. Play the loudest part of the song and press **ANALYZE**. Silence pauses the 12-second count.
   **CANCEL** stops listening. Once the capture is complete you can stop playback. The assistant fits
   the unlocked stages and measures the finished master. **LAST FIT** shows every change.
4. Read the verdict. If it suggests a change, try it and check the new readings. Press
   **HEAR MATCHED MIX** during playback, then **HEAR MASTER** to compare at equal loudness.
5. If you prefer the master, bounce it from your DAW. To refine it, select a stage or try one of the
   ten **SMART** goals ranked for this song. The readings compare your edits with the assistant’s fit.
   **UNDO** takes back a change. Use slots A and B to keep two versions.

<p align="center">
  <img src="docs/images/limit.png" width="600" alt="The LIMIT stage: the loudness goal scale from -14 to -6 LUFS with -9 selected, the CEILING, DRIVE and GAIN knobs, the AUTO and MANUAL gain switch, TRUE PEAK, the readings OUT MAX, OUT PEAK, PEAK ROOM and GOAL REACHED, and the limiter's gain reduction over time">
</p>

## How it works

The engine is C++ on [JUCE](https://juce.com). The interface is a React page that runs inside the plug-in
window (WKWebView on macOS, WebView2 on Windows). It draws the state the engine owns and sends it commands.

- **Analysis**: a BS.1770 loudness meter (K-weighting, gating, 4× true peak), third-octave balance and
  width per band, measured on the 12 seconds you play.
- **The assistant**: it fits the EQ to the goal's balance with shelves and up to four bells, refined
  together by weighted least squares. Then it renders the captured section through the whole chain,
  measures what the dynamics did to the balance, and fits the EQ again.
- **Loudness**: the limiter's input gain is solved on the captured section with secant steps until the
  loudest 3 seconds read the goal within 0.05 LU. It never adds a dB of gain that buys less than 0.1 LU.
  Past that knee the limiter takes nearly all of each dB, so AUTO stops there and reports the goal as missed.
- **Limiter**: two linked gain envelopes (a fast one for brief peaks, a slower one for sustained bass),
  peak detection by windowed-sinc reconstruction, and DRIVE at 4× oversampling. It reports its latency
  (under 3 ms) to the host.

The targets, sources and calibration are in [docs/research.md](docs/research.md). Distortion,
inter-sample peak and CPU measurements are in [docs/sound.md](docs/sound.md).

## Uninstall

**macOS**: quit your DAW and delete:

- `/Library/Audio/Plug-Ins/VST3/Masterista.vst3`
- `/Library/Audio/Plug-Ins/Components/Masterista.component`
- `/Applications/Masterista.app`
- Optional, its log and settings: `~/Library/Logs/Masterista` and
  `~/Library/Application Support/Masterista.settings`

**Windows**: open **Settings → Apps → Installed apps**, find Masterista and choose **Uninstall**.
Optional: delete `%APPDATA%\Masterista` (its log and the interface's WebView2 data) and
`%APPDATA%\Masterista.settings`.

## Troubleshooting

- **ANALYZE keeps waiting.** It listens to the audio that reaches the plug-in. Start playback in your
  DAW, and make sure Masterista is on a track that carries the song (the master track).
- **The window is blank on Windows.** Install the
  [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) and reopen the plug-in.
- **The DAW doesn't list it.** Rescan plug-ins. On macOS, check the Audio Unit in Terminal with
  `auval -v aufx Mstr Stpa`.
- **The master is out of time with other tracks.** Turn on your DAW's delay compensation. Masterista
  reports its latency to the host.
- **It reads a different loudness than my meter.** The loudness goal is the loudest 3 seconds in
  LUFS short-term, not the integrated loudness of the whole song. For streaming, choose a Streaming goal.

## Build from source

You need CMake 3.22 or later, Node.js 22 or later, and Xcode (macOS) or Visual Studio 2022 (Windows).

```sh
npm run plugin:setup     # fetches JUCE 8 at the pinned commit
npm --prefix ui ci
npm run plugin:test      # C++ tests: loudness, true peak, EQ, limiter, assistant, state, bridge
npm run plugin:full      # builds with the interface and installs VST3, AU and Standalone (macOS)
npm run installer        # dist/Masterista-<version>-macOS.pkg (universal)
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the Windows build, the interface's own checks and what a pull
request should include.

## Limitations

- The macOS installer isn't notarized and the Windows installer isn't signed, so each OS warns you the
  first time (see Install).
- No AAX (Pro Tools) and no Linux build.
- ANALYZE hears the 12 seconds you play, not the whole song: play the loudest part.
- The Windows build is validated in CI with [pluginval](https://github.com/Tracktion/pluginval), the
  VST3 validator and its own tests. It is not checked by hand in every Windows DAW.

## License

Masterista is licensed under the [GNU Affero General Public License, version 3](LICENSE). It uses
[JUCE](https://juce.com) under its AGPLv3 option, the Steinberg VST3 SDK (MIT) and Apple's AudioUnitSDK
(Apache 2.0), both shipped with JUCE, React and Tailwind CSS (MIT), and the Geist fonts (SIL Open Font License). Every
installed bundle carries these notices in `Contents/Resources/Licenses`. VST is a registered trademark of
Steinberg Media Technologies GmbH.
