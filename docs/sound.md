# Sound measurements, 12 December 2026

All eight new masters stayed below their ceiling on an independent 8× peak check. Mix B Loud and Tight went from +0.445 to −0.549 dBTP at essentially −6.00 LUFS. At 6 dB of limiting, 50 Hz THD+N fell from −36.2 to −142.5 dBc. The tables compare the production chain on the same inputs. The listening copies have a separate, verified loudness match. Mix A and Mix B are two unreleased house mixes.

## What changed in the signal path

- **LIMIT** uses two linked gain envelopes. One catches a brief peak immediately and recovers in 35 ms. The other follows the minimum required gain across 12.5 ms plus the attack lookahead, with 40 ms attack and 80 ms release. Repeated bass crests keep this second envelope charged through zero crossings. A short kick can recover on the fast path. The smaller gain feeds the existing lookahead ramp. At the same −13 LUFS on the synthetic beat, peak limiting fell from 7.31 to 5.88 dB.
- **DRIVE** uses the same tanh transfer curve. A second linear-phase halfband stage runs it at 4×. Its 31-tap up filter and 27-tap down filter add exactly seven host samples. The original outer filter stays in the path. DRIVE smoothing advances once per host sample.
- **True peak detection** takes the greater of the meter's estimate and a 48-tap Blackman-windowed sinc reconstruction at quarter-sample intervals. A parabola estimates the crest between those points. A small allowance proportional to the curvature at both ends of the interval covers abrupt treble edges. For a steady 50 Hz bass this allowance is negligible. The readout still uses the original meter, which makes the separate whole-file peak check important.
- **PUNCH** now ignores the 1–1.8 dB gap that its fast and slow envelope followers produce on stationary sines. Its response opens progressively from a 1.8 to 3.8 dB gap. This removes cycle-by-cycle modulation while preserving the original attack and release coefficients.
- **Assistant EQ** takes a second look at each cut after rendering the capture. If the five surrounding thirds still average more than 0.5 dB above target, it trims half that excess, capped at 0.8 dB. The cap is 0.2 dB below 100 Hz to protect the kick fundamental. On a synthetic 2.5 kHz broad excess the residual fell from 1.62 to 1.41 dB. The existing per-band gain limits apply.
- **Host latency** is 55 samples plus the original rounded 1.5 ms, with a one-sample minimum for that term. DRIVE and peak reconstruction use part of the lookahead budget. At low rates with fewer than eight samples left for the attack ramp, the chain uses its original 2× stage and short detector. Delay lines, gain history and FIR coefficients are prepared before playback. The tests check impulse alignment with LIMIT both on and off at nine rates from 8 to 192 kHz.

## Decisions from the trials

A single release after holding every peak cleaned up sustained sines, but increased bass swing under a kick. Separating a brief peak from sustained reduction improved both probes. A 4× filter pair with fractional delay failed the existing neutral-path null test. The integer-delay pair passed it at the existing tolerance.

Simply reducing the suggested DRIVE pushed Mix A House Balanced to 16.3 dB of solved input gain and reduced its whole-song crest from 9.87 to 9.17 dB. Increasing DRIVE added low harmonics on Mix A Loud and Tight. The shipped suggestions use the original profile values. No additional clipper was needed. GLUE already has a soft knee and mode-dependent timing. Its measured behaviour is included below. The SVF response still agrees with the existing EQ response test. These measurements supported concentrating the changes in the detectors, DRIVE reconstruction and the assistant's final EQ pass.

An aggressive second EQ fit improved Mix B while reducing Mix A House Balanced's tonal coverage from 71% to 58%. The bounded trim on persistent excesses performed better across the pair. Deepening a sub-frequency cut by the full 0.8 dB also raised the measured harmonic-to-fundamental ratio on Mix A Streaming. Those trials informed the smaller sub cap.

## Bench measurements

Each cell shows baseline → new. Negative distortion readings are dB relative to the wanted fundamental or carrier, so a more negative value means less unwanted energy. Baseline is commit `edf3ef4d96b67bdd38e04b5056706593121682e9`.

### Distortion at measured gain reduction

The other modules are bypassed. The limiter ceiling is −3 dB. The input peak compensates for the tanh transfer so the meter sees the requested gain reduction with either DRIVE setting. All measured reductions were within 0.04 dB of nominal. THD+N is the RMS residual after subtracting the fitted sine from the final settled second. SMPTE-style IMD sums the power of the first four sideband pairs around 7 kHz with 60 Hz modulation and a 4:1 amplitude ratio.

| GR | DRIVE | 50 Hz THD+N, dBc | 997 Hz THD+N, dBc | 60 Hz + 7 kHz IMD, dBc |
|---:|---:|---:|---:|---:|
| 3 dB | 0% | −43.1 → −144.3 | −89.6 → −144.8 | −44.6 → −104.0 |
| 6 dB | 0% | −36.2 → −142.5 | −89.6 → −143.1 | −37.4 → −104.0 |
| 9 dB | 0% | −31.7 → −145.8 | −89.6 → −144.8 | −32.5 → −104.0 |
| 3 dB | 35% | −32.9 → −35.3 | −35.3 → −35.3 | −25.8 → −26.4 |
| 6 dB | 35% | −25.8 → −28.4 | −28.4 → −28.4 | −18.6 → −19.3 |
| 9 dB | 35% | −18.1 → −19.7 | −19.7 → −19.7 | −9.3 → −9.8 |

The steady, undriven sine reaches the float processing floor. DRIVE deliberately produces harmonics and intermodulation. The 9 dB, 35% case also illustrates how much coloration that combination can produce.

### DRIVE aliasing and independent ceiling checks

Full DRIVE processes a sine with peak amplitude 1.95 and a short fade-in. The limiter meter verifies zero reduction. The measurement removes the fundamental and every legitimate in-band harmonic from one coherent second and reports the residual relative to the fundamental.

| Rate | 5,903 Hz, dBc | 10,007 Hz, dBc | 14,503 Hz, dBc |
|---:|---:|---:|---:|
| 44.1 kHz | −66.3 → −102.3 | −35.1 → −87.6 | −24.5 → −56.2 |
| 48 kHz | −66.7 → −99.9 | −45.6 → −87.3 | −27.3 → −67.0 |

For the ceiling check the test applies 12 dB gain into a −1 dB ceiling. The two channels have differently phased and gated bursts at 0.25, 0.375 and 0.45 times the sample rate. An independent 16-phase, 97-tap windowed sinc measures the largest reconstructed peak. Positive error is over the requested ceiling.

| Sample rate | Reported delay, samples | Worst ceiling error, dB |
|---:|---:|---:|
| 44.1 kHz | 121 → 121 | +1.086 → −0.224 |
| 48 kHz | 127 → 127 | +1.107 → −0.278 |
| 96 kHz | 199 → 199 | +1.105 → −0.280 |

### Kick, bass and module timing

A swept kick with a 52 ms decay plays on the left at 120 BPM. The right channel carries only a steady 50 Hz sub. Twenty-millisecond RMS readings every 5 ms measure the gain imposed on that sub by the left-channel kick. The 100 ms column measures the window starting 100 ms after onset.

| Peak GR | Sub gain swing over a beat, dB | Sub gain at 100 ms, dB |
|---:|---:|---:|
| 3 dB | 2.72 → 2.28 | −1.10 → −0.36 |
| 6 dB | 5.37 → 4.51 | −1.97 → −0.92 |
| 9 dB | 7.90 → 7.36 | −2.64 → −1.72 |

When the solver targets −13 LUFS on this beat, measured short-term loudness is −13.005 → −13.018 LUFS and PSR is 11.955 → 11.968 dB. This is the transient comparison at fixed loudness. The three rows above hold peak reduction fixed, which allows output loudness to differ.

For module timing a 1 kHz bed rises by 20 dB for 200 ms. Each column gives gain relative to the preceding steady bed, averaged over 5 ms starting at the stated time. GLUE uses TIGHT at 70%, reference −15 dB and sidechain HP off to expose the bass to the detector. PUNCH uses +65%. The bass column uses a separate steady 50 Hz sine.

| Module | Bass THD+N, dBc | 1 ms | 100 ms | 220 ms | 450 ms |
|---|---:|---:|---:|---:|---:|
| GLUE | −52.93 → −52.93 | −2.09 → −2.09 | −11.55 → −11.55 | −9.99 → −9.99 | −0.57 → −0.57 |
| PUNCH | −42.45 → −143.36 | +4.80 → +5.50 | +0.18 → +0.03 | −0.73 → 0.00 | −0.73 → 0.00 |

## Both complete songs

The assistant selected the loudest 12 seconds of each original, fitted the goal and solved gain, then the CLI rendered the entire stereo song to 24-bit PCM with latency removed. Both inputs run at 44.1 kHz. All eight captures reached their target within the solver's 0.1 LU success tolerance. A different three seconds can be loudest in the full arrangement.

These are raw master readings. ST is the loudest three seconds and I is gated integrated loudness. TP is the product meter. The independent TP column uses FFmpeg's 8× floating-point resampler, filter size 128, and includes peaks above digital full scale. PSR follows Masterista's definition of whole-file metered TP minus maximum ST.

| Mix | Goal | ST, LUFS | I, LUFS | TP, dBTP | Independent TP, dBTP | PSR, dB |
|---|---|---:|---:|---:|---:|---:|
| A | Tech House · Dynamic and Open | −7.64 → −7.77 | −9.90 → −9.93 | −0.55 → −0.55 | 0.03 → −0.54 | 7.09 → 7.22 |
| A | House · Balanced | −6.78 → −6.79 | −8.92 → −8.60 | −0.55 → −0.55 | 0.08 → −0.54 | 6.23 → 6.24 |
| A | Tech House · Loud and Tight | −5.83 → −5.79 | −8.04 → −7.79 | −0.55 → −0.55 | −0.01 → −0.54 | 5.28 → 5.24 |
| A | Streaming · Balanced | −9.78 → −9.91 | −12.17 → −12.48 | −1.05 → −1.05 | −0.55 → −1.05 | 8.73 → 8.86 |
| B | Tech House · Dynamic and Open | −7.95 → −7.93 | −9.73 → −9.64 | −0.55 → −0.55 | 0.44 → −0.55 | 7.40 → 7.38 |
| B | House · Balanced | −7.01 → −7.02 | −8.47 → −8.35 | −0.55 → −0.55 | 0.43 → −0.55 | 6.46 → 6.47 |
| B | Tech House · Loud and Tight | −6.00 → −6.00 | −7.59 → −7.44 | −0.55 → −0.55 | 0.45 → −0.55 | 5.45 → 5.46 |
| B | Streaming · Balanced | −9.82 → −9.79 | −11.82 → −11.99 | −1.05 → −1.05 | −0.84 → −1.05 | 8.77 → 8.74 |

The second table measures the shape of the same renders. Crest is sample peak over stereo RMS across the whole file. For kick contrast, a 110 Hz low-pass on the original selects strong bass onsets in 5 ms frames, with at least 250 ms between them. The measurement takes the median of broadband peak in the first 30 ms over RMS from 50–120 ms. Both masters use the same 519 events on Mix A and 405 on Mix B. The tonal score is the existing five-third-smoothed percentage inside the goal from 40 Hz through 12 kHz. A single scored bin is 4.17 percentage points.

The LF column measures the change from the original in energy near twice and three times the dominant 40–90 Hz bass frequency, relative to its fundamental. An 8192-sample Hann window with half overlap selects strong, relatively clean notes in the original, with combined harmonic energy below −16 dBc. Both renders use the same original bin and frames, 702 on Mix A and 499 on Mix B. EQ and other instruments contribute to this music measurement. The isolated probes above quantify distortion directly.

| Mix | Goal | Crest, dB | Kick contrast, dB | LF harmonic change, dB | Inside goal, % |
|---|---|---:|---:|---:|---:|
| A | Tech House · Dynamic and Open | 10.79 → 10.99 | 8.25 → 8.54 | 0.35 → 0.26 | 70.8 → 75.0 |
| A | House · Balanced | 9.87 → 9.61 | 7.97 → 7.86 | 0.91 → 0.91 | 70.8 → 75.0 |
| A | Tech House · Loud and Tight | 8.94 → 8.77 | 7.18 → 7.20 | 1.54 → 1.48 | 70.8 → 75.0 |
| A | Streaming · Balanced | 12.62 → 12.94 | 8.13 → 7.95 | 1.92 → 2.22 | 62.5 → 62.5 |
| B | Tech House · Dynamic and Open | 11.32 → 11.28 | 8.09 → 8.20 | −0.38 → −0.85 | 79.2 → 83.3 |
| B | House · Balanced | 9.99 → 9.95 | 7.00 → 7.26 | 0.21 → 0.05 | 83.3 → 83.3 |
| B | Tech House · Loud and Tight | 9.13 → 9.06 | 5.92 → 6.12 | 0.32 → 0.12 | 79.2 → 83.3 |
| B | Streaming · Balanced | 12.90 → 13.08 | 9.53 → 9.65 | 0.32 → 0.09 | 58.3 → 62.5 |

The independent check found all eight original WAVs above their requested ceiling and all eight new WAVs below. The largest original over was 0.945 dB on Mix B Loud and Tight. Tonal coverage improved in six comparisons and held in two. Median kick contrast rose on all four Mix B goals and on two Mix A goals. Mix A House Balanced lost 0.10 dB of kick contrast and 0.26 dB of whole-track crest. Its Streaming version gained 0.29 dB on the LF harmonic proxy and lost 0.19 dB of kick contrast. These are the two pairs to prioritise for a blind listen.

## Listening at the same loudness

Use the paired `baseline.wav` and `new.wav` files in `plugin/build/sound-lab/matched/<mix>/<goal>/`. Each pair has identical length and layout. The driver attenuates the louder file to the quieter file's measured maximum short-term loudness, reopens both 24-bit WAVs and verifies agreement within 0.002 LU. Integrated readings can differ because the gain envelope varies over the song.

- On Mix A, start around **2:07–2:19** with House Balanced. Follow the sustained bass immediately behind the kick. Listen for rasp on the note and how far it dips in the first tenth of a second. Around **0:32**, compare the attack against the top percussion. This passage exposed an inter-sample peak that the original meter missed.
- On Mix B, start around **2:03–2:15** with Dynamic and Open, then compare Loud and Tight during the same passage. Listen to the front of the kick relative to its body and whether the hats retain their pitch and texture over the bass.
- Four commercial club masters were decoded read-only for a context check. They measured −6.8 to −9.6 LUFS ST and 7.3 to 10.2 dB PSR, with four-file medians of −7.4 LUFS and 7.7 dB. The larger calibration in [research.md](research.md) found −6.3 to −7.6 LUFS and 7.2–8.2 dB PSR.
- At exactly −6 LUFS with a −0.5 dBTP ceiling, the maximum permitted PSR is **5.5 dB**. At −8 it is **7.5 dB**. The kick contrast and sub recovery distinguish masters that share that same peak and loudness. A blind listening preference and performance inside a running DAW remain to be tested.

## CPU

| 48 kHz stereo | Baseline | New |
|---|---:|---:|
| Realtime multiplier, median | 111.18× | 69.05× |
| Time per second of audio | 9.00 ms | 14.48 ms |
| Share of one core | 0.90% | 1.45% |
| Relative processing time | 1.00× | 1.61× |

Release arm64 build, 48 kHz stereo, 512-sample host blocks. Eight seconds of deterministic pink noise run through all five active modules, with shaped EQ, linked dynamics, four widths, 40% DRIVE and +10 dB limiter input. The timer surrounds only `MasterChain::process`. Each invocation takes the median of five passes. The driver alternates executables and takes the median of three invocations per build. Preparation, analysis, file I/O and UI rendering are outside this timing.

## Reproduction

Run these commands from the repository root with the frozen executables present.

```sh
export npm_config_cache=/tmp/masterista-npm CLANG_MODULE_CACHE_PATH=/tmp/masterista-clang
npm run plugin:test
python3 plugin/tests/sound_lab.py --render --mix "Mix A=/path/to/mix-a.aif" --mix "Mix B=/path/to/mix-b.aif"
```

The Python driver uses the standard library and FFmpeg on PATH. It writes the probes, CPU passes, full track metrics, match trims, raw renders and matched WAVs under `plugin/build/sound-lab/`. Omit `--render` to remeasure existing raw renders. The baseline mastering binary was frozen immediately after the initial build. The new CLI was also linked against the original production sources to run identical module probes on both engines.

To recreate both baseline binaries from scratch, use a **new empty** source directory under the lab. This uses the approved test build wrapper, a read-only git archive and the existing JUCE tree. The first build runs a headless DSP test because the original full suite attempts to create its reference fixture in the macOS user cache. The instrumented baseline and current full suites use a unique folder beside their test executable for that fixture. All 29 baseline cases and all 37 current cases passed. All changed C++ translation units passed an x86_64 macOS syntax check. The runtime measurements used arm64. Windows/MSVC and a linked universal bundle remain unverified here.

```sh
export npm_config_cache=/tmp/masterista-npm CLANG_MODULE_CACHE_PATH=/tmp/masterista-clang
root="$PWD"
lab="$root/plugin/build/sound-lab"
mkdir -p "$lab"
src=$(mktemp -d "$lab/baseline-source.XXXXXX")
git archive edf3ef4d96b67bdd38e04b5056706593121682e9 package.json shared plugin | tar -xf - -C "$src"
ln -s "$root/plugin/JUCE" "$src/plugin/JUCE"
mkdir -p "$src/ui"
ln -s "$root/ui/dist" "$src/ui/dist"
(cd "$src" && npm run plugin:test -- K-weighting)
cp "$src/plugin/build/tests/MasteristaTests" "$lab/MasteristaTests-baseline"
cp plugin/tests/{Cli.cpp,SoundLab.h,TestMain.cpp,ProcessorTests.cpp} "$src/plugin/tests/"
(cd "$src" && npm run plugin:test)
cp "$src/plugin/build/tests/MasteristaTests" "$lab/MasteristaTests-baseline-probes"
npm run plugin:test
python3 plugin/tests/sound_lab.py --render --mix "Mix A=/path/to/mix-a.aif" --mix "Mix B=/path/to/mix-b.aif"
```

These commands run individual measurements, and `--tone` measures any finished masters on the goals' scale.

```sh
lab="$PWD/plugin/build/sound-lab"
exe="$PWD/plugin/build/tests/MasteristaTests"
"$lab/MasteristaTests-baseline-probes" --measure probes
"$exe" --measure probes
"$exe" --measure cpu
"$exe" --measure song /path/to/mix-a.aif "$lab/new-1/2 <master>.wav" house/balanced
"$exe" --tone /path/to/finished-master-1.wav /path/to/finished-master-2.wav
```
