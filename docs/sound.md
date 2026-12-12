# Round 3 · 12 December 2026

**Start with Mix B Open at 2:03.4 and Mix A House at 3:38.1.** At equal maximum short-term loudness, B Open gains 0.272 dB of body after the kick and 0.079 dB of kick contrast. In the A House passage the 4–5 kHz band falls 0.746 dB and the hats fall 0.195 dB. A Loud recovers four of the 24 thirds inside the goal. The six club masters still run bright, especially Mix A. No audio was played. The listening cues below come from measurements.

## What stayed

All changes are in the offline assistant for presets using the calibrated club curve at −8 LUFS or louder. The two Streaming controls reproduce R2 byte for byte. The DSP, metering, loudness targets, curves, normalisation, tolerances and host parameters are unchanged.

- **Presence.** Keep R2's arming test on the first rendered capture, a mean excess over 1.5 dB at 3.16, 3.98 and 5.01 kHz with EQ and LIMIT active. At 32 kHz and up, refine existing bands when both upper thirds are high. Fade the correction in from 0.75 to 1.25 dB mean excess. On Mix B a broad cut becomes a 4.3 kHz bell at Q 1.35. On Mix A both 2 and 2.5 kHz are low. Move their existing boost to 2.2 kHz, capped at +3 dB, and focus a nearby cut at 4.5 kHz where available. With a deep dip, lower the detector margin by up to 1 dB to account for the rise in its reference. Open / House / Loud ratios are 0.4658 / 0.4542 / 0.4625 on A and 0.5865 / 0.5718 / 0.5822 on B. Solve gain again with the bell armed.
- **Air and width.** On A, excess in the 6.3 and 7.9 kHz thirds continues through 12.6 and 15.8 kHz. Move the existing shelf from 6 to about 8 kHz, varying the slope with the presence cut. The median whole-song 12.6 / 15.8 kHz levels across A's club renders move from −0.99 / −6.33 to −1.84 / −7.57 dB. B was already closer at −4.86 / −9.74 and ends at −4.94 / −10.01. Allow up to 4.5 dB of narrowing in the 600 Hz–3 kHz band. A's median capture side minus mid moves from −1.94 to −3.10 dB against −7.38 in the larger survey. B moves from −6.81 to −6.80. Keep the low-band mono policy and the other width limits.
- **Low mids.** The 398–631 Hz region was low, particularly on A's loud passages. When 398 Hz is low and a nearby fitted boost still misses a broad dip, add up to 0.3 dB. When the upper neighbour is already balanced, move the boost down by up to one third. This changes 501 Hz on A and moves 1 kHz to 794 Hz on B. Against the same build with just this step omitted, whole-song 398–631 Hz gains 0.14–0.15 dB on A and 0.27–0.33 dB on B. Against R2 the six-render mean moves from −0.57 to −0.47 dB. A House and A Loud still lose 0.04 and 0.02 dB in that comparison.
- **Bass and PUNCH.** Concentrate a cut where the shelf and bell overlap, and compensate for predicted limiting with PUNCH. This applies to B. The detailed test and trade-offs are below.

## Reference check

The [survey and ranges](research.md#club-cross-check-12-december-2026) cover 261 distinct records including the 34 from R2, with a second selection of 160 closer in genre. The original 39 survive as a calibrated curve. The project has no file list for those 39 and 29 came from the smaller collection. Adding the two historic counts would double-count records.

| Whole songs, median (minimum to maximum), dB | 4–5 kHz | 6.3–10 kHz | 158 Hz vs 1 kHz |
|---|---:|---:|---:|
| All 34 from R2 | −2.16 (−6.39 to 4.37) | −1.77 (−11.10 to 5.84) | 4.50 (−2.28 to 12.83) |
| Broader selection, 261 | −1.41 (−10.66 to 4.37) | −0.83 (−11.10 to 6.55) | 5.72 (−8.66 to 18.37) |
| Closer genres, 160 | −1.20 (−10.66 to 4.37) | −0.45 (−10.25 to 6.55) | 5.81 (−3.28 to 18.37) |
| Club renders, R2 | 0.72 (−0.13 to 2.06) | 1.28 (0.55 to 1.93) | 6.60 (6.08 to 7.44) |
| Club renders, R3 | −0.05 (−0.79 to 1.43) | 1.04 (0.48 to 1.48) | 6.51 (5.83 to 7.28) |

Average thirds in dB within each record before taking medians. Levels use that record's 251 Hz–3.98 kHz mean unless marked otherwise. The middle half of the 261 at 4–5 kHz spans −2.93 to 0.00 dB. On the loudest 12 s the survey medians are −1.55 and −1.54 dB. The six club captures move from a median +0.47 to −0.27 dB. The 28 specifically tagged tech house records give −0.94 over whole songs. The stored club target is −0.93 after normalisation. The spread favours a conditional correction over a change to every preset.

## R2 → R3 on the full songs

R2 is the frozen Round 2 executable. Its six club WAVs reproduced the earlier files byte for byte. Open is Tech House · Dynamic and Open (−8 LUFS), House is House · Balanced (−7), Loud is Tech House · Loud and Tight (−6) and Streaming is Streaming · Balanced (−10). The ceilings are −0.5 dBTP for club and −1 for Streaming. Dry 12 s captures start at 2:07.0 on A and 2:03.4 on B. The largest R3 solve error there is 0.046 LU on A House. A later or earlier passage can have a higher maximum.

| Mix and goal | Max ST, LUFS | I, LUFS | 8× TP, dBTP | PSR, dB |
|---|---:|---:|---:|---:|
| A Open | −7.803 → −7.817 | −10.014 → −10.037 | −0.539 → −0.544 | 7.254 → 7.267 |
| A House | −6.771 → −6.827 | −8.615 → −8.709 | −0.539 → −0.541 | 6.223 → 6.279 |
| A Loud | −5.800 → −5.805 | −7.847 → −7.865 | −0.539 → −0.538 | 5.252 → 5.256 |
| A Streaming | −9.908 → −9.908 | −12.445 → −12.445 | −1.053 → −1.053 | 8.859 → 8.859 |
| B Open | −7.929 → −7.915 | −9.706 → −9.636 | −0.550 → −0.550 | 7.380 → 7.365 |
| B House | −7.024 → −7.030 | −8.378 → −8.359 | −0.550 → −0.550 | 6.474 → 6.480 |
| B Loud | −6.008 → −6.013 | −7.422 → −7.410 | −0.548 → −0.545 | 5.459 → 5.464 |
| B Streaming | −9.779 → −9.779 | −12.041 → −12.041 | −1.050 → −1.050 | 8.729 → 8.729 |

Full-length 44.1 kHz stereo 24-bit renders before listening trims. ST is the loudest three seconds, I is gated integrated loudness. Independent TP uses FFmpeg float reconstruction at 352.8 kHz with filter_size=128. The highest R3 value is −0.538271 dBTP. PSR uses the product peak meter.

| Mix and goal | Crest, dB | Kick, dB | LF change, dB | Inside, % |
|---|---:|---:|---:|---:|
| A Open | 11.161 → 11.185 | 9.003 → 9.131 | 0.338 → 0.402 | 79.2 → 87.5 |
| A House | 9.641 → 9.708 | 7.876 → 7.965 | 0.913 → 0.900 | 79.2 → 87.5 |
| A Loud | 8.900 → 8.920 | 7.276 → 7.280 | 1.184 → 1.117 | 75.0 → 91.7 |
| A Streaming | 12.960 → 12.960 | 8.108 → 8.108 | 2.336 → 2.336 | 62.5 → 62.5 |
| B Open | 11.359 → 11.301 | 8.297 → 8.376 | −1.153 → −0.588 | 87.5 → 87.5 |
| B House | 9.984 → 9.973 | 7.477 → 7.624 | −0.156 → 0.147 | 87.5 → 91.7 |
| B Loud | 9.075 → 9.061 | 6.410 → 6.515 | 0.166 → 0.242 | 87.5 → 91.7 |
| B Streaming | 13.196 → 13.196 | 9.934 → 9.934 | 0.217 → 0.217 | 75.0 → 75.0 |

Crest is sample peak over stereo RMS. Kick is the median of peak over body RMS, 0–30 vs 50–120 ms, at 519 / 405 onsets found in the dry mixes. LF measures the change in H2 + H3 relative to the fundamental on 702 / 499 dry frames. EQ also affects it. Inside counts 24 thirds after five-third smoothing. Mean club coverage goes from 82.64% to 89.58%.

**A Loud goes from 18 to 22 inside.** The 2 kHz third rises from −7.02 to −5.75 dB while 5 kHz drops from +2.27 to +1.71. Restoring lower mids and adjusting width also changes the balance against which bass is scored. The smoothed errors at 158 and 251 Hz fall from +2.052 / +2.040 to +1.678 / +1.755 dB with the same ±2 dB tolerance. The 316 Hz and 6.31 kHz thirds also come back inside. The two remaining misses are 50 Hz (−7.34 dB) and 5.01 kHz (+2.09 dB). Kick is effectively tied at +0.004 dB.

## Edge, hats and attack

The 2–6 kHz error is the mean absolute deviation from the goal at the five third centres from 1,995 to 5,012 Hz. It falls on all six, averaging 2.128 → 1.699 dB. Mean 4–5 kHz level goes from +0.902 to +0.233 dB. The first three columns use the usual midrange reference. The Δ columns compare summed power in the same frequency bands at matched maximum ST, in dB. This separates a change in the reference from a change in the hats themselves.

| Mix and goal | 2–6 kHz error | 4–5 kHz | Hats | Δ 4–5 kHz | Δ hats |
|---|---:|---:|---:|---:|---:|
| A Open | 3.285 → 2.614 | 2.061 → 1.429 | 1.925 → 1.481 | −0.264 | −0.070 |
| A House | 2.774 → 1.972 | 0.976 → 0.132 | 1.510 → 1.099 | −0.559 | −0.074 |
| A Loud | 3.138 → 2.494 | 1.892 → 1.330 | 1.706 → 1.386 | −0.254 | −0.011 |
| A Streaming | 3.398 → 3.398 | 0.625 → 0.625 | 1.051 → 1.051 | 0.000 | 0.000 |
| B Open | 1.281 → 1.047 | 0.462 → −0.223 | 1.044 → 0.978 | −0.563 | +0.046 |
| B House | 1.139 → 1.050 | −0.132 → −0.791 | 0.552 → 0.481 | −0.541 | +0.040 |
| B Loud | 1.152 → 1.017 | 0.153 → −0.479 | 0.692 → 0.666 | −0.525 | +0.072 |
| B Streaming | 2.409 → 2.409 | −0.136 → −0.136 | −0.707 → −0.707 | 0.000 | 0.000 |

For each bright column, select the strongest 5% of R2 windows separately in that band and sum both renders over those same windows. Use 16,384-sample periodic Hann windows, half overlap and fractional bin edges. Click and body are median per-hit RMS changes at matched ST, measured with causal third-order Butterworth band-pass designs. Click covers 1.8–5.6 kHz in the first 30 ms, body covers 70–282 Hz at 50–120 ms. All entries are R3 minus R2 in dB.

| Mix and goal | Δ bright 4–5 kHz | Δ bright hats | Δ click | Δ body |
|---|---:|---:|---:|---:|
| A Open | −0.276 | −0.037 | +0.002 | −0.025 |
| A House | −0.591 | −0.025 | −0.063 | −0.023 |
| A Loud | −0.285 | +0.014 | +0.040 | −0.028 |
| A Streaming | 0.000 | 0.000 | 0.000 | 0.000 |
| B Open | −0.502 | +0.110 | −0.074 | +0.272 |
| B House | −0.497 | +0.099 | −0.024 | +0.119 |
| B Loud | −0.498 | +0.100 | −0.018 | +0.067 |
| B Streaming | 0.000 | 0.000 | 0.000 | 0.000 |

The broadband click measure hides a shift in the first 30 ms. Across the six renders the 1.8–3.5 kHz component gains 0.110–0.522 dB while 3.5–5.6 kHz loses 0.253–0.586 dB. These band measurements include other instruments that coincide with the kick. They cannot establish that the timbre is equally good by ear.

## Weight against punch

In the 261 captures the mean of the 50–79 Hz thirds exceeds the mean at 100–200 Hz by a median 5.15 dB. The middle half spans 3.45–6.70. Mix A starts at 7.71, Mix B at 2.10. Require both a small gap (below 4 dB) and excess upper bass (over 2 dB above the goal). The effect reaches full strength by a 2.5 dB gap and 4 dB excess. With EQ, PUNCH and LIMIT unlocked, predicted loss of 3–5 dB ramps in up to 15 extra points of positive PUNCH.

If the first render still has over 2 dB of local surplus and a shelf and a 125–200 Hz bell both cut bass, narrow the bell and allow at most another 0.5 dB of cut at its centre. B's 158 Hz bell goes from Q 1.18 to 3 / 2.5 / 2 as available headroom falls. Gains go from −2.8 / −2.6 / −2.7 to −3.3 / −3.1 / −3.2 dB. This spares the neighbouring notes. On B Open the 126 / 200 Hz thirds relative to 1 kHz go from +6.72 / +4.97 to +7.67 / +5.90 dB. PUNCH settings are 57 / 28 / 31 → 73 / 43 / 46 after rounding. The gain solver sees those settings. GLUE stays at R2.

**B Open recovers the missing body.** At matched maximum ST the 70–282 Hz body increases on 370 of 405 B Open hits (91.4%), on 72.3% in B House and on 78.0% in B Loud. Relative to the original 4a8c236 at equal maximum ST, 70–282 Hz post-hit body goes from −0.255 to +0.067 dB. Against that same original, B House goes from −0.306 to −0.223 and Loud from −0.273 to −0.258. Medians of per-hit differences are taken separately for each pair and need not add. B gains 0.079 / 0.147 / 0.105 dB of kick contrast over R2. The cost on B Open is 0.058 dB of crest and a +0.565 dB movement in the LF harmonic measure, which remains below the dry value. The bass rule stays off on A. The other changes there cost 0.023–0.028 dB of post-hit body.

## Trials reverted

- **Lower threshold alone.** Removing the full 2 dB margin reduced 4–5 kHz by only 0.056–0.067 dB and lost 0.004–0.031 dB of kick across the six.
- **Broader high cut.** Moving the shelf to 4 kHz at −2.6 dB with a 2 kHz lift and narrower mids took 1.126 dB off A Loud at 4–5 kHz. The relative hats fell 0.794 dB, the matched click lost 0.306 and kick contrast fell 0.056. Another 0.3 dB on the retained 501 Hz boost took A Loud just below R2 on kick (−0.003 dB).
- **GLUE or PUNCH alone.** Taking 15 points off GLUE on B lost 0.018 / 0.021 / 0.091 dB of kick. Adding 12 points of PUNCH gained 0.160 / 0.164 / 0.143 but lost 0.079 / 0.090 / 0.079 of body. Combining that PUNCH move with 0.5 dB less bass cut and a stronger presence cut gave +0.009 / −0.011 / −0.002 dB of body. Changing the bandwidth was the useful lever.

## Probes, load and tests

The frozen and current executables produce byte-identical probe tables with the bell off and at the same 0.58 ratio. The comparison below changes the fitted ratio only. On a 50 Hz bed of 0.28 peak the limiter stays idle and summed sidebands at ±1…5 multiples of 50 Hz stay below −154 dBc.

| Probe | 0.58, typical B | 0.46, typical A |
|---|---:|---:|
| 4.2 kHz gain at carrier peaks 0.10 / 0.20 / 0.28, dB | −0.001 / −0.490 / −1.501 | −0.001 / −0.715 / −1.501 |
| 50 / 997 Hz THD+N at 6 dB, DRIVE off, dBc | −142.479 / −142.770 | −142.479 / −142.770 |
| IMD at 6 / 9 dB, DRIVE off, dBc | −103.002 / −103.348 | −103.002 / −103.484 |
| Sub swing at 3 / 6 / 9 dB, dB | 2.183 / 4.469 / 7.352 | 2.183 / 4.469 / 7.352 |
| Gain 100 ms after a 9 dB kick, dB | −0.573 | −0.573 |
| Alias at 10,007 Hz, 44.1 / 48 kHz, dBc | −87.854 / −87.270 | −87.899 / −87.259 |
| Burst ceiling error at 44.1 / 48 / 96 kHz, dB | −0.222 / −0.280 / −0.281 | −0.222 / −0.280 / −0.281 |

With the full chain and detector active, processing ran at 66.282× → 66.229× realtime, or **1.509% → 1.510% of one core**. Three interleaved calls per executable, each the median of five passes over eight seconds of stereo pink noise, 48 kHz, blocks of 512. A second run measuring user plus system time including setup gave 1.539% → 1.515%. The difference is within run variation. Delay is still 121 / 127 / 199 samples at 44.1 / 48 / 96 kHz.

All **51 tests passed** on macOS arm64. Four new tests cover the club flag, bass, width, locks, detector ratio, residual response and low-mid fitting. Windows/MSVC, other source mixes, DAW playback and blind preference remain unverified.

## Listening files

Under `plugin/build/sound-lab/round-3/matched/`, compare `baseline.wav` (R2) with `new.wav` (R3) in each directory. Use `matched-I/` for the separate integrated comparison. Both sets use attenuation only. All eight pairs in each set were reopened and agree to 0.001 LU on the selected measure. The two Streaming pairs also match byte for byte. Cues select the greatest absolute reduction of summed 4–5 kHz power over 32 consecutive frames, about six seconds. Deltas are 4–5 kHz / hats at matched ST in that passage.

| Directory | Passage | Δ dB | Listen for |
|---|---|---:|---|
| Mix A/tech-house-dynamic-open/ | 3:38.1–3:44.1 | −0.37 / −0.15 | Bright hits and decay. Check the kick at 1:18–1:24. |
| Mix A/house-balanced/ | 3:38.1–3:44.1 | −0.75 / −0.20 | Largest change. Check hat texture and centre image. |
| Mix A/tech-house-loud-tight/ | 3:38.1–3:44.1 | −0.38 / −0.09 | Attack above the bass. Check bass rasp at 1:12–1:24. |
| Mix B/tech-house-dynamic-open/ | 4:22.8–4:28.8 | −0.65 / −0.03 | Check weight and separation at 2:03.4–2:15.4 first. |
| Mix B/house-balanced/ | 4:33.3–4:39.3 | −0.59 / −0.01 | Hat decay between kicks. |
| Mix B/tech-house-loud-tight/ | 4:31.6–4:37.6 | −0.56 / +0.04 | Click and high percussion against the low end. |
| Mix A/streaming-balanced/ | 2:07–2:19 | 0 / 0 | Identical control. |
| Mix B/streaming-balanced/ | 2:03.4–2:15.4 | 0 / 0 | Identical control. |

## Reproduction

Run at repository root with the frozen R2 executable and the two dry inputs supplied as `R2`, `MIX_A` and `MIX_B`. A repeat in a fresh directory reproduced the 16 raw WAVs, 32 listening WAVs, `songs.tsv` and `details.tsv` byte for byte. Use a fresh directory for a new render. Omit `--render` to remeasure existing raw masters. FFmpeg is required. The extra matched analysis uses NumPy and SciPy.

```sh
export npm_config_cache=/tmp/masterista-npm CLANG_MODULE_CACHE_PATH=/tmp/masterista-clang
npm run plugin:test
exe="$PWD/plugin/build/tests/MasteristaTests"
lab="$PWD/plugin/build/sound-lab/round-3"
mkdir -p "$lab"
run=$(mktemp -d "$lab/repeat.XXXXXX")
cp "$R2" "$run/MasteristaTests-baseline"
python3 plugin/tests/sound_lab.py --lab "$run" --render --integrated \
  --mix "Mix A=$MIX_A" --mix "Mix B=$MIX_B"
python3 plugin/tests/sound_lab.py --lab "$run" --details-only \
  --mix "Mix A=$MIX_A" --mix "Mix B=$MIX_B"
"$R2" --measure presence > "$run/r2.tsv"
"$exe" --measure presence 0.58 > "$run/armed58.tsv"
"$exe" --measure presence 0.46 > "$run/armed46.tsv"
cmp "$run/r2.tsv" "$run/armed58.tsv"
"$exe" --measure survey "$run"/baseline-*/*.wav "$run"/new-*/*.wav > "$run/spectra.tsv"
```

The driver writes `songs.tsv`, `details.tsv`, `cpu.tsv` and the unarmed probes alongside the WAVs. Use `--measure survey` on each reference passing the selection in the survey notes. It emits anonymous indices, one capture and one whole-song row per record. Keep the two spans separate when aggregating.

---

# Round 2 · 12 December 2026

**One addition survived.** Listen to Mix A Loud at 3:36.2. The loud 4–5 kHz edge comes down 0.54 dB in that passage, while the 6.3–10 kHz band moves +0.01 dB. The assistant now arms a dynamic bell when a loud goal and a bright capture coincide. The R1 bass fit, PUNCH and linked limiter stay. **The weight trade-off remains**, especially on Mix B Open. A correction that restored all six bass thirds lost kick contrast on three renders against the original. No sound was played. Preference and the texture of the hats still need listening.

## Reading the results

Every three-way arrow reads **frozen 4a8c236 → R1 → final**. R1 is the reviewed build with the three changes in the following historical section. Both frozen executables reproduced their twelve earlier WAVs byte for byte before the trials.

Open is Tech House · Dynamic and Open (−8 LUFS), House is House · Balanced (−7) and Loud is Tech House · Loud and Tight (−6). All use a −0.5 dBTP ceiling. The same dry captures start at 2:07.0 on Mix A and 2:03.4 on Mix B. The last solve on each capture reported an error of at most 0.009 LU before gain rounding. Whole songs can peak elsewhere. Every trial refitted the goal and solved gain again.

| Mix and goal | ST, LUFS | I, LUFS | 8× TP, dBTP | PSR, dB |
|---|---:|---:|---:|---:|
| A Open | −7.769 → −7.776 → −7.803 | −9.932 → −10.018 → −10.014 | −0.542 → −0.540 → −0.539 | 7.219 → 7.227 → 7.254 |
| A House | −6.792 → −6.750 → −6.771 | −8.600 → −8.607 → −8.615 | −0.539 → −0.539 → −0.539 | 6.244 → 6.201 → 6.223 |
| A Loud | −5.792 → −5.781 → −5.800 | −7.786 → −7.835 → −7.847 | −0.539 → −0.539 → −0.539 | 5.243 → 5.233 → 5.252 |
| B Open | −7.928 → −7.931 → −7.929 | −9.643 → −9.715 → −9.706 | −0.550 → −0.550 → −0.550 | 7.378 → 7.381 → 7.380 |
| B House | −7.024 → −7.022 → −7.024 | −8.346 → −8.369 → −8.378 | −0.549 → −0.550 → −0.550 | 6.475 → 6.472 → 6.474 |
| B Loud | −6.004 → −6.007 → −6.008 | −7.440 → −7.413 → −7.422 | −0.549 → −0.548 → −0.548 | 5.455 → 5.458 → 5.459 |

| Mix and goal | Crest, dB | Kick, dB | LF change, dB | Inside, % |
|---|---:|---:|---:|---:|
| A Open | 10.987 → 11.190 → 11.161 | 8.543 → 8.987 → 9.003 | 0.260 → 0.345 → 0.338 | 75.0 → 79.2 → 79.2 |
| A House | 9.607 → 9.657 → 9.641 | 7.864 → 7.899 → 7.876 | 0.910 → 0.909 → 0.913 | 75.0 → 79.2 → 79.2 |
| A Loud | 8.767 → 8.919 → 8.900 | 7.196 → 7.332 → 7.276 | 1.481 → 1.170 → 1.184 | 75.0 → 83.3 → 75.0 |
| B Open | 11.282 → 11.386 → 11.359 | 8.199 → 8.338 → 8.297 | −0.847 → −1.176 → −1.153 | 83.3 → 87.5 → 87.5 |
| B House | 9.954 → 9.998 → 9.984 | 7.265 → 7.488 → 7.477 | 0.046 → −0.156 → −0.156 | 83.3 → 87.5 → 87.5 |
| B Loud | 9.065 → 9.089 → 9.075 | 6.120 → 6.416 → 6.410 | 0.115 → 0.150 → 0.166 | 83.3 → 87.5 → 87.5 |

These are full-length 44.1 kHz, stereo 24-bit renders before listening trims. ST is maximum three-second loudness and I is gated integrated loudness. Independent TP uses FFmpeg float reconstruction at 352.8 kHz with filter_size=128. The highest final value is −0.538588 dBTP. PSR uses the product peak meter. Crest is sample peak over stereo RMS. Kick is the median peak of the first 30 ms relative to body RMS at 50–120 ms on 519 / 405 dry onsets. LF is the H2 + H3 change relative to the fundamental on 702 / 499 dry frames, a music proxy which also responds to EQ. Inside counts 24 smoothed thirds.

The final build retains higher kick contrast and crest than the original on all six. Compared with R1, kick changes by −0.056 to +0.016 dB and crest by −0.029 to −0.014 dB. On A Loud the five-third errors centred on 158 and 251 Hz cross the +2 dB tolerance, +1.99/+1.98 → +2.05/+2.04 dB. Cutting high mids also lowers the normalising mean. This costs two bins even though those two unsmoothed bass thirds move by less than 0.01 dB relative to 1 kHz. The six-render mean coverage is 79.17 → 84.03 → 82.64%.

## Weight under the kick

Each number is the full-song stereo power in one third minus that file's 1 kHz third, in dB. Subtract first, then take the median across files. The nominal 40, 80 and 250 Hz centres are 39.81, 79.43 and 251.19 Hz. The next centre is 316 Hz. At 44.1 kHz use a 16,384-sample periodic Hann, 50% overlap, accumulated linear power and fractional bin edges. No octave smoothing. This differs from the inside-goal test.

The same four commercial files are the primary comparison. A second check takes every MP3 in the smaller reference folder on the day, 34 files including two from the four. The sets overlap and the wider set spans different arrangements. Neither is the original 39-record calibration. Decode was read-only. FFmpeg flagged two bitstream warnings in the four-file set. A separate decode with the product reader agrees within 0.059 dB per bass third on those files and 0.001 dB on the renders.

| Hz | Four, median | Four, range | 34, median (range) |
|---|---:|---:|---:|
| 40 | 6.22 | −8.67 to 10.59 | 7.58 (−14.17 to 20.10) |
| 50 | 16.18 | 8.71 to 20.86 | 13.96 (−9.22 to 23.40) |
| 63 | 15.84 | 10.53 to 18.43 | 11.03 (−8.67 to 20.35) |
| 79 | 13.41 | 9.33 to 14.64 | 9.90 (−4.28 to 18.47) |
| 100 | 9.65 | 8.59 to 11.78 | 7.99 (−0.27 to 16.32) |
| 126 | 10.56 | 7.20 to 11.50 | 7.52 (−6.38 to 17.57) |
| 158 | 9.59 | 5.26 to 9.82 | 4.49 (−2.28 to 12.85) |
| 200 | 6.54 | 3.91 to 6.86 | 3.04 (−5.34 to 12.56) |
| 251 | 4.13 | −0.85 to 5.71 | 1.17 (−6.74 to 9.34) |

| Hz | A Open | A House | A Loud |
|---|---:|---:|---:|
| 40 | 3.50 → 2.59 → 2.60 | 3.53 → 3.49 → 3.51 | 4.29 → 3.65 → 3.67 |
| 50 | 14.40 → 13.67 → 13.67 | 14.07 → 13.79 → 13.78 | 14.58 → 13.98 → 13.97 |
| 63 | 14.33 → 13.89 → 13.90 | 13.89 → 13.56 → 13.55 | 14.00 → 13.55 → 13.54 |
| 79 | 11.98 → 11.70 → 11.71 | 11.68 → 11.41 → 11.40 | 11.75 → 11.42 → 11.41 |
| 100 | 8.43 → 7.97 → 7.98 | 8.84 → 8.40 → 8.41 | 8.99 → 8.51 → 8.52 |
| 126 | 4.51 → 4.06 → 4.06 | 4.59 → 4.14 → 4.14 | 4.63 → 4.14 → 4.14 |
| 158 | 6.49 → 6.07 → 6.08 | 6.79 → 6.56 → 6.57 | 6.60 → 6.12 → 6.12 |
| 200 | 7.24 → 6.80 → 6.78 | 7.16 → 7.06 → 7.05 | 6.80 → 6.41 → 6.40 |
| 251 | 3.51 → 3.27 → 3.26 | 3.34 → 3.26 → 3.25 | 2.88 → 2.64 → 2.64 |

| Hz | B Open | B House | B Loud |
|---|---:|---:|---:|
| 40 | 1.25 → 0.64 → 0.64 | 0.61 → 0.42 → 0.44 | 0.88 → 0.35 → 0.36 |
| 50 | 9.28 → 8.65 → 8.66 | 8.71 → 8.48 → 8.49 | 9.02 → 8.45 → 8.46 |
| 63 | 13.35 → 12.87 → 12.87 | 12.98 → 12.68 → 12.68 | 13.09 → 12.40 → 12.40 |
| 79 | 8.76 → 8.12 → 8.12 | 8.67 → 8.13 → 8.13 | 8.78 → 7.91 → 7.91 |
| 100 | 10.90 → 10.11 → 10.12 | 11.03 → 10.45 → 10.47 | 11.12 → 10.24 → 10.26 |
| 126 | 7.74 → 6.72 → 6.72 | 7.55 → 6.73 → 6.74 | 7.65 → 6.61 → 6.62 |
| 158 | 7.59 → 6.63 → 6.64 | 8.11 → 7.42 → 7.44 | 8.09 → 7.12 → 7.14 |
| 200 | 5.78 → 4.98 → 4.97 | 5.62 → 5.07 → 5.08 | 5.74 → 4.95 → 4.96 |
| 251 | 0.65 → 0.03 → 0.02 | −0.02 → −0.47 → −0.47 | 0.01 → −0.63 → −0.63 |

R1 sits farther below the four-file median in the 126 and 158 Hz thirds on all six. The larger group puts its 158 Hz median 5.10 dB lower. Mix B is still above both medians at 100 Hz. This disagreement matters when considering a fixed bass boost. On B Open the local cut accounts for only part of the 0.96 dB loss at 158 Hz. The assistant also lifts the 1 kHz bell from +1.0 to +1.6 dB. A House loses 0.45 dB at 126 Hz without a local bass bell at all.

To separate a moving reference from audible level, the table below measures at matched maximum ST. Each pair is R1 / final, both relative to 4a8c236, in dB. Body is median per-hit RMS change over the same dry time spans. The extra band checks use a causal third-order Butterworth band-pass design at 70–282 Hz and 35–70 Hz, applied identically to each stereo render.

| Mix and goal | Full-band body | 70–282 Hz body | 70–282 Hz whole | 35–70 Hz whole |
|---|---:|---:|---:|---:|
| A Open | −0.175 / −0.113 | −0.208 / −0.119 | −0.178 / −0.112 | −0.385 / −0.316 |
| A House | −0.107 / −0.068 | −0.170 / −0.110 | −0.149 / −0.097 | −0.154 / −0.108 |
| A Loud | −0.164 / −0.122 | −0.184 / −0.125 | −0.190 / −0.136 | −0.310 / −0.259 |
| B Open | −0.129 / −0.105 | −0.301 / −0.255 | −0.261 / −0.225 | −0.021 / +0.013 |
| B House | −0.142 / −0.141 | −0.349 / −0.306 | −0.212 / −0.178 | +0.090 / +0.112 |
| B Loud | −0.080 / −0.094 | −0.300 / −0.273 | −0.196 / −0.162 | +0.031 / +0.053 |

**Weight trials reverted.** In `guard`, measure the capture again with the broad corrections and mid boosts in place. Allow up to 0.5 dB extra cut only when the mean of three local thirds relative to 1 kHz exceeds the four-file median curve. All five applicable bells failed that test, by 0.10–4.77 dB. This reproduced the no-extra-trim run. It restored 0.46 dB at 158 Hz on B Open, leaving a 0.50 dB shortfall to the original. On B Loud the 79 Hz third remained 0.83 dB down. A Loud dropped to 75% coverage.

Reducing the shelf cut by 0.6 dB and bell cut by 0.5 dB from that no-trim run, with half the extra boost around 1 kHz, restored the 79–251 Hz ratios but lost 0.130 dB of kick on B Open against the original. In `both`, combine the retained dynamic bell with 0.6 dB less low-shelf cut, a local cut capped at 0.1 dB and no extra boost at 794–1259 Hz. Every one of the 36 ratios recovers, by +0.026 to +0.545 dB against the original. B Open regains 0.163 dB of broadband body but loses 0.196 dB of kick against the original, 0.335 against R1. Moving the shelf to 160 Hz with 0.5 dB relief still lost 0.134 dB of kick against the original there. Adding 15 points of PUNCH with a smaller shelf change and further midrange restraint still put A Loud 0.072 dB below the original. No new song-dependent bass rule shipped.

## What the dynamic bell does

A fresh unlocked EQ fit checks the first rendered capture. For targets of −8 LUFS or louder, with EQ and LIMIT on and rate at least 16 kHz, the mean excess at 3.16, 3.98 and 5.01 kHz must exceed 1.5 dB. It was 1.63–2.08 dB across the six captures. The assistant estimates the power two band-pass filters would receive from the goal's thirds at the project rate. The saved trigger ratio is 2 dB above their expected ratio, about 0.57–0.59 here. The static fit runs first to avoid chasing a moving cut. The final gain solve includes the bell.

After DRIVE and before true-peak detection, two linked power detectors compare 4.2 kHz (Q 1.5) with 1 kHz (Q 0.7). Each uses two 22 ms smoothing stages. The reference power has a −13 dBFS floor and the threshold a −16 dBFS floor, summed stereo. Only loud excess requests reduction, 0.35 dB per dB over, up to 1.5 dB, with 5 ms attack and 50 ms release. Subtract that fraction of the band-pass signal from each channel. Flat gain gives the input exactly. EQ amount scales the action to unity. Either module off disables the request. The threshold follows EQ lock, undo, A/B and session recall. Sessions without it open at zero. No new host parameter, allocation, crossover or delay.

The high-mid metric uses the five centres 1,995–5,012 Hz covering the nominal 2–6 kHz range. Average **absolute** deviations from the goal across those thirds to keep a hole at 2 kHz from hiding a peak at 5 kHz. The other two level columns use the usual 250 Hz–4 kHz mean as reference. Four commercial files give a median −2.54 dB at 4–5 kHz (−3.93 to −0.12) and +0.68 dB at 6.3–10 kHz (−1.80 to +4.12). The last two columns give final minus R1 power in dB at matched ST, summed over the strongest 5% of R1 Hann windows in each band separately. Hats are a spectral proxy.

| Mix and goal | Mean absolute error, 2–5 kHz | 4–5 kHz | 6.3–10 kHz | Δ bright windows, 4–5 kHz | Δ bright windows, hats |
|---|---:|---:|---:|---:|---:|
| A Open | 3.64 → 3.39 → 3.28 | 2.63 → 2.28 → 2.06 | 2.40 → 1.93 → 1.92 | −0.270 | −0.007 |
| A House | 3.19 → 2.93 → 2.77 | 1.66 → 1.30 → 0.98 | 1.97 → 1.50 → 1.51 | −0.452 | −0.002 |
| A Loud | 3.55 → 3.31 → 3.14 | 2.56 → 2.23 → 1.89 | 2.10 → 1.70 → 1.71 | −0.516 | −0.007 |
| B Open | 1.47 → 1.36 → 1.28 | 0.74 → 0.62 → 0.46 | 1.19 → 1.06 → 1.04 | −0.245 | −0.041 |
| B House | 1.33 → 1.26 → 1.14 | 0.22 → 0.12 → −0.13 | 0.62 → 0.56 → 0.55 | −0.344 | −0.052 |
| B Loud | 1.38 → 1.27 → 1.15 | 0.53 → 0.40 → 0.15 | 0.87 → 0.70 → 0.69 | −0.340 | −0.053 |

Mean absolute high-mid error falls from 2.427 to 2.253 to 2.128 dB. The average signed level tells a different story. A House is already low over the whole region, −1.47 → −1.62 dB from R1 to final, against a four-file median of −1.38. The narrower 4–5 kHz excess falls on all six and the hat proxy changes less than 0.053 dB in the strongest windows. That local improvement was worth the small crest losses. The upper end is still brighter than the four-file median.

**Other dynamic trials reverted.** A 3.5 kHz Q 1 bell before PUNCH during both fits improved average absolute error only to 2.202 dB and raised the A House hat region from +1.50 to +1.80. Moving a 4.2 kHz bell after the static fit with a broadband level gate reached 2.031 dB, but spent 60–70% of the songs above 0.1 dB reduction and cost B Open 0.081 dB of kick. A stricter 2.5 dB margin reached 2.187 dB. Moving after STEREO still lost 0.049 dB of kick on B Open.

A hard broadband threshold after DRIVE created −45.05 dBc of sidebands on a 4.2 kHz carrier when a 50 Hz tone crossed the gate (both peaks 0.28, limiter idle). Two-stage smoothing and a soft gate reached −89.69 dBc there, −86.39 at bass peak 0.35. Removing the broadband gate and flooring the midrange reference eliminated that coupling. A higher 0.1 reference floor reduced the strongest B Open windows by only 0.050 dB. The retained 0.05 floor gives 0.245 dB there.

## Complementary limiting, reverted

The `split` build divides each channel after DRIVE with a 125 Hz trapezoidal one-pole low-pass and its exact residual. Each band has its own linked peak, held body, fast gain and smoothed lookahead ramp. The band's peak request is bounded by the unsplit peak. Low hold / fast release are 20 / 32 ms, high 5 / 14 ms. Two fifths of the available ramp delay go to the bands. Recombine as high gain × original + (low gain − high gain) × low, then run the true-peak limiter on that sum with the remaining delay. At unity the split contributes exactly zero. The neutral-path and all-rate impulse tests passed. The full trial suite failed distortion and GR assertions. A meter reporting the deepest individual stage also understated the combined reduction. The comparisons below hold input fixed.

The `low` variant processes only the low branch at half depth, limits the request with a held full-band peak and uses 30 ms fast release. A separate steady 50 Hz tone 6 dB over the threshold in L pulled a quiet 7 kHz tone in R down 6.00 dB in R1, 1.90 in split and 4.12 in low. This confirms useful decoupling. It came with these costs.

| Probe | R1 | split | low |
|---|---:|---:|---:|
| Sub swing at 3 / 6 / 9 dB input over, dB | 2.183 / 4.469 / 7.352 | 2.292 / 4.081 / 6.555 | 2.167 / 4.640 / 8.049 |
| Gain at 100 ms, same order | −0.071 / −0.227 / −0.573 | −0.071 / −0.156 / −0.488 | −0.071 / −0.224 / −0.561 |
| IMD, 6 dB, DRIVE off, dBc | −103.00 | −46.94 | −107.48 |
| THD+N 50 Hz, 9 dB, DRIVE off, dBc | −145.79 | −47.58 | −142.86 |
| THD+N 50 Hz, 6 dB, DRIVE 35%, dBc | −28.42 | −25.76 | −27.31 |
| Highest independent 8× peak, dBTP | −0.53858 | −0.53721 | −0.53290 |
| 48 kHz CPU, % of one core | 1.444 | 1.481 | 1.514 |

The strongest split helped A House by 0.335 dB of kick but lost 0.532 / 0.982 / 0.703 dB on B. Low lost contrast on all three A renders, with at most 0.007 dB gained on B. The 9 dB sub swing and driven distortion both went the wrong way. No split remains in the audio path.

<details>
<summary>All six renders of the two weight checks and both split builds</summary>

The same units and dry analysis apply as above. The `both` trial includes the retained presence band. The other three start from R1.

| Mix and goal | Variant | ST | I | 8× TP | PSR | Crest | Kick | LF | Inside % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A Open | guard | −7.783 | −10.011 | −0.541 | 7.233 | 11.184 | 8.940 | 0.523 | 75.0 |
| A Open | both | −7.835 | −9.954 | −0.545 | 7.285 | 10.993 | 8.786 | 0.356 | 75.0 |
| A Open | split | −7.773 | −10.042 | −0.540 | 7.226 | 11.156 | 8.871 | 0.005 | 79.2 |
| A Open | low | −7.773 | −10.002 | −0.537 | 7.226 | 11.127 | 8.964 | 0.148 | 79.2 |
| A House | guard | −6.750 | −8.607 | −0.539 | 6.201 | 9.657 | 7.899 | 0.909 | 79.2 |
| A House | both | −6.824 | −8.642 | −0.539 | 6.275 | 9.574 | 7.791 | 0.777 | 79.2 |
| A House | split | −6.737 | −8.733 | −0.539 | 6.188 | 9.706 | 8.234 | 0.348 | 79.2 |
| A House | low | −6.755 | −8.607 | −0.537 | 6.207 | 9.651 | 7.867 | 1.090 | 79.2 |
| A Loud | guard | −5.782 | −7.821 | −0.538 | 5.234 | 8.905 | 7.298 | 1.351 | 75.0 |
| A Loud | both | −5.808 | −7.795 | −0.539 | 5.260 | 8.751 | 7.117 | 1.304 | 75.0 |
| A Loud | split | −5.764 | −7.843 | −0.537 | 5.215 | 8.850 | 7.414 | 1.308 | 79.2 |
| A Loud | low | −5.783 | −7.833 | −0.539 | 5.237 | 8.919 | 7.297 | 1.453 | 75.0 |
| B Open | guard | −7.921 | −9.697 | −0.550 | 7.371 | 11.353 | 8.333 | −0.910 | 87.5 |
| B Open | both | −7.913 | −9.669 | −0.550 | 7.363 | 11.191 | 8.003 | −1.076 | 83.3 |
| B Open | split | −7.935 | −9.780 | −0.550 | 7.385 | 11.435 | 7.806 | −1.104 | 87.5 |
| B Open | low | −7.931 | −9.730 | −0.550 | 7.382 | 11.415 | 8.344 | −1.193 | 87.5 |
| B House | guard | −7.024 | −8.377 | −0.550 | 6.474 | 9.994 | 7.515 | 0.070 | 87.5 |
| B House | both | −7.054 | −8.502 | −0.550 | 6.504 | 10.001 | 7.327 | −0.098 | 83.3 |
| B House | split | −7.018 | −8.380 | −0.550 | 6.468 | 9.863 | 6.506 | −0.151 | 87.5 |
| B House | low | −7.019 | −8.381 | −0.550 | 6.472 | 10.019 | 7.495 | −0.119 | 87.5 |
| B Loud | guard | −6.009 | −7.421 | −0.548 | 5.460 | 9.081 | 6.455 | 0.385 | 87.5 |
| B Loud | both | −6.052 | −7.545 | −0.548 | 5.502 | 9.080 | 6.314 | 0.197 | 83.3 |
| B Loud | split | −6.020 | −7.391 | −0.547 | 5.472 | 9.004 | 5.713 | 0.240 | 87.5 |
| B Loud | low | −6.007 | −7.419 | −0.533 | 5.459 | 9.104 | 6.415 | 0.220 | 87.5 |

</details>

## Probes, load and tests

The production `--measure probes` output with the bell disabled equals the R1 file byte for byte. `--measure presence` arms the actual band at a representative ratio of 0.58. Flat static EQ, limiter enabled. The extended baseline probe executable supplies the extra sub tests. Unless indicated, DRIVE is off. R1's complete original distortion sweep is retained below.

| Probe | Frozen → R1 → final armed |
|---|---|
| 50 Hz THD+N at 6 dB, dBc | −142.479 → −142.479 → −142.479 |
| 997 Hz THD+N at 6 dB, dBc | −143.145 → −142.770 → −142.770 |
| IMD at 6 / 9 dB, dBc | −103.977 / −103.967 → −103.002 / −102.990 → −103.002 / −103.348 |
| 50 Hz THD+N / IMD at 6 dB, DRIVE 35%, dBc | −28.418 / −19.282 → −28.418 / −19.282 → −28.418 / −19.282 |
| 25 Hz THD+N at 6 dB, dBc | −50.071 → −145.451 → −145.451 |
| Sub swing at 3 / 6 / 9 dB, dB | 2.275 / 4.510 / 7.361 → 2.183 / 4.469 / 7.352 → 2.183 / 4.469 / 7.352 |
| Gain at 100 ms after 9 dB kick, dB | −1.717 → −0.573 → −0.573 |
| Alias at 44.1 kHz, dBc | −102.312 / −87.602 / −56.155 → −102.312 / −87.602 / −56.155 → −101.791 / −87.854 / −56.155 |
| Alias at 48 kHz, dBc | −99.852 / −87.338 / −67.038 → −99.852 / −87.338 / −67.038 → −99.271 / −87.270 / −67.038 |
| 16-phase burst ceiling error at 44.1 / 48 / 96 kHz, dB | −0.224 / −0.278 / −0.280 → −0.224 / −0.278 / −0.280 → −0.222 / −0.280 / −0.281 |
| CPU, % of one core | 1.433 → 1.444 → 1.496 |

The alias frequencies are 5,903 / 10,007 / 14,503 Hz at full DRIVE. The largest increase was 0.581 dB, with the residual still below −99 dBc there. On a 50 Hz bed of 0.28 peak, 4.2 kHz carriers at 0.10 / 0.20 / 0.28 peak measured −0.001 / −0.001 / −0.001 dB unarmed and −0.001 / −0.490 / −1.501 armed. Summed sidebands at ±1…5 multiples of 50 Hz remained below −154 dBc, with zero limiter reduction. Delay remains 121 / 127 / 199 samples at 44.1 / 48 / 96 kHz. All 47 tests passed on macOS arm64, including the original 41 and new amplitude, distortion, stereo masking, block boundary, recovery, fit, lock and state checks. A bright synthetic capture also passes through the processor and ANALYZE to check that the fitted threshold reaches the audio thread.

CPU is median wall time over three interleaved calls per binary, each the median of five eight-second passes at 48 kHz and 512 samples. Final includes the armed detector. Realtime factors were 69.767× → 69.258× → 66.827×. Including setup, user plus system CPU time divided by the full 40 s per call gave 1.449 → 1.463 → 1.511%. The audio thread reads one additional atomic value. The state and coefficients live in the chain, with no delay buffer added.

## Listening files

Under `plugin/build/sound-lab/round-2/`, use **matched/baseline-vs-final/** or **matched/R1-vs-final/**, then the directory in this table. Open `baseline.wav` and `new.wav`. The first file is the named comparator, the second is final. These are full-length stereo 24-bit files. Attenuation only. The first set matches maximum ST. Replace `matched/` with `matched-I/` for a second, separately integrated-matched set. Both sets were reopened and measured. All twelve pairs in each set read equal at 0.001 LU precision on the selected measure. The maximum difference in the other measure is 0.062 LU against baseline and 0.031 LU against R1.

| Directory | R1 vs final | 4–5 kHz / hats, dB | Listening cue | Also check against baseline |
|---|---|---:|---|---|
| Mix A/tech-house-dynamic-open/ | 5:17.5–5:23.5 | −0.37 / −0.02 | Upper percussion bite and decay | 1:18–1:24, front of kick |
| Mix A/house-balanced/ | 3:38.1–3:44.1 | −0.38 / +0.02 | Hard edge against the ticking top | 4:18–4:24, midrange weight |
| Mix A/tech-house-loud-tight/ | 3:36.2–3:42.2 | −0.54 / +0.01 | Strongest edge reduction, check attack | 1:12–1:24, bass rasp |
| Mix B/tech-house-dynamic-open/ | 4:31.6–4:37.6 | −0.26 / −0.04 | High-mid sting as the groove fills | 2:03.4–2:09.4, body after kick |
| Mix B/house-balanced/ | 4:31.6–4:37.6 | −0.35 / −0.05 | Hat definition between hits | 4:09.7–4:15.7, kick separation |
| Mix B/tech-house-loud-tight/ | 5:27.7–5:33.7 | −0.36 / −0.05 | Repeated bright hits above the bass | 2:03.4–2:09.4, bass recovery |

Passages maximise the absolute drop in summed 4–5 kHz energy across 32 consecutive Hann frames at matched ST. These are suggested cues. The static EQ display cannot show instantaneous reduction. A future UI could indicate when the band is armed and show live reduction. No additional knob proposed. Translation in a DAW or club, blind preference, other mixes, automation, and Windows/MSVC remain unverified.

Three rejected sets under `rejected/{guard,both,split}/matched/` use the same subdirectories, with R1 as baseline and the discarded trial as new. Compare `both` on B Open at 2:03.4 for extra body and a softer attack. Compare `split` on B House at 4:09.7 for the largest kick loss.

## Reproduction

Run at repository root on the same machine. Rebuild only the production executable. Use the original frozen binaries. Each fresh comparison root gets its own matched and matched-I directories. Omit `--render` to remeasure existing raw files in the driver's layout. Re-running the driver on the raw files reproduced all 48 final comparison WAVs byte for byte. The extra probe mode arms the bell even on synthetic signals. The thirds mode prints anonymous file indices in argument order, with dB relative to 1 kHz and the ordinary midrange mean. Reference readers can differ slightly on compressed files.

```sh
export npm_config_cache=/tmp/masterista-npm CLANG_MODULE_CACHE_PATH=/tmp/masterista-clang
npm run plugin:test
exe="$PWD/plugin/build/tests/MasteristaTests"
lab="$PWD/plugin/build/sound-lab/round-2"
"$exe" --measure presence
"$exe" --measure thirds /path/to/reference-1.mp3 /path/to/reference-2.mp3
for comparator in baseline R1
do
  dest=$(mktemp -d "$lab/repeat.XXXXXX")
  cp "$lab/MasteristaTests-$comparator" "$dest/MasteristaTests-baseline"
  if [ "$comparator" = baseline ]
  then
    cp "$lab/MasteristaTests-baseline-probes" "$dest/"
  fi
  python3 plugin/tests/sound_lab.py --render --club-only --integrated --lab "$dest" \
    --mix "Mix A=/path/to/mix-a.aif" --mix "Mix B=/path/to/mix-b.aif"
  "$exe" --measure thirds "$dest"/baseline-1/*.wav "$dest"/new-1/*.wav
done
```

---

# Club masters at matched loudness, 12 December 2026 · second round

Start with **Mix A, Tech House · Dynamic and Open at 1:18** and **Mix B, Tech House · Loud and Tight at 2:03.4**. The first gained 0.444 dB of median kick contrast and the second gained 0.296 dB. All six club masters gained contrast, crest and at least one third inside the goal. The largest change in maximum short-term loudness was 0.042 LU. The loudest independently reconstructed peak was −0.5386 dBTP against a −0.5 dBTP ceiling.

These are measurements and listening cues. No audio was played during the round. The main listening question is whether the separation between kick and bass is worth a little less weight behind the attack.

## What stood out against club records

The four commercial files from the previous check were decoded again, read-only. Their loudest 12 s still gave median ST −7.4 LUFS and PSR 7.7 dB. Masterista at −7 LUFS and a −0.5 dBTP ceiling can reach at most 6.5 dB PSR. An extra clipper cannot change that arithmetic. The useful comparisons here are the shape of the kick, recovery of the bass and balance across bands.

As a separate whole-song check, the table averages the indicated third-octave levels in dB relative to 250 Hz–4 kHz, then takes the median over four references or six club renders. The references span different arrangements and include compressed audio. The decoder reported two bitstream warnings during this extra spectral check, so the four-file medians are approximate. They give context for the [larger calibration](research.md), with considerable spread.

| Region | Four references | Baseline → new |
|---|---:|---:|
| 50–79 Hz | +14.74 | +12.08 → +11.70 |
| 100–200 Hz | +8.33 | +7.66 → +7.13 |
| 398–631 Hz | +1.09 | −0.81 → −0.64 |
| 5–8 kHz | +0.07 | +2.08 → +1.79 |

The new balance moves closer in the lower mids and treble. It moves farther away in the bass. Mix B has much less 50–79 Hz than these four references. The 39-track club curve remains the target. For example, Mix A House already had **+14.9 dB at 50 Hz** against a goal of +13.4. The five-third score reads about 6 dB low there because it includes the steep roll-off at 32 and 40 Hz. Boosting that bin to raise the score would be misleading.

## Changes retained

1. **PUNCH now accounts for the headroom the goal will take away.** The previous rule backed off on an open mix even when the gain solve would push its attacks into heavy limiting. Subtract the available PSR (ceiling minus selected ST target) from the input PSR. Above 3 dB of expected reduction, discount up to 4 dB of input openness in the existing suggestion, worth up to 20 extra percentage points. The existing adjustment bounds still apply. This requires a valid analysis, a positive PUNCH goal and unlocked PUNCH and LIMIT. For Open, House and Loud, suggestions moved from 42/7/7 to 57/27/27% on Mix A and from 46/11/11 to 57/28/31% on Mix B. The audio detector is unchanged.
2. **The second EQ fit checks three neighbouring thirds around an existing bell.** The original weighted least-squares fit, broad five-third cut check and gain caps stay in place. A neighbouring peak could hide a midrange dip in the broad average. Starting 0.75 dB outside balance, the local check adds up to 1 dB to a confirmed boost at 100 Hz–3 kHz or up to 0.5 dB to a confirmed cut from 100 Hz up to but excluding 500 Hz. It leaves shelves and sub fundamentals alone and skips extra boosts whose centre is more than 40 dB below the loudest third. No new bands are created. On pink noise with opposing 5 dB deviations centred at 160 and 500 Hz, mean residual upper bass fell from 2.255 to 1.680 dB and the midrange deficit fell from 2.525 to 2.024 dB.
3. **LIMIT bridges successive bass crests and recovers sooner after a kick.** The linked body detector holds for 20 ms plus the attack ramp, covering a half-cycle at 25 Hz. Its attack/release changed from 40/80 to 35/25 ms. The immediate path now recovers in 30 ms instead of 35. Only the history allocated in prepare and the coefficients changed. The 4× DRIVE path, reconstruction, ceiling allowance, audio delay and signal routing stay intact. Existing sessions with LIMIT enabled also get this timing. The assistant changes take effect on a fresh fit.

The CLI chose the loudest dry 12 s at 2:07.0 on Mix A and 2:03.4 on Mix B. The plug-in uses the section fed to ANALYZE. The gain solver reported errors within 0.009 LU on all eight new captures before rounding gain to 0.01 dB. Other parts can be louder after mastering, notably Mix A around 3:42. No changes were made to capture, gain solve, GLUE, crossover, width suggestions or profiles. No extra controls or UI changes are needed.

## Measurements on the production chain

Baseline is `4a8c236ac2367b09bc36581634a2b3b3f80bf656`. All levels below come from the raw full-length 44.1 kHz, 24-bit renders. The methods for the kick, LF proxy and coverage are the same as in the earlier round below. Both versions use the same 519 dry hits and 702 LF frames on Mix A, 405 hits and 499 LF frames on Mix B. ST is maximum three-second loudness, I is gated integrated loudness. TP uses independent 8× floating-point reconstruction with a 128-tap resampling filter setting. PSR uses the product meter, which is why subtracting ST from this independent TP can differ slightly.

**Open** is Tech House · Dynamic and Open (−8 LUFS), **House** is House · Balanced (−7), **Loud** is Tech House · Loud and Tight (−6). **Stream** is an additional Streaming · Balanced control (−10, ceiling −1 dBTP). Every arrow compares the frozen baseline with the combined changes.

| Mix and goal | ST, LUFS | I, LUFS | 8× TP, dBTP | PSR, dB |
|---|---:|---:|---:|---:|
| A Open | −7.769 → −7.776 | −9.932 → −10.018 | −0.542 → −0.540 | 7.219 → 7.227 |
| A House | −6.792 → −6.750 | −8.600 → −8.607 | −0.539 → −0.539 | 6.244 → 6.201 |
| A Loud | −5.792 → −5.781 | −7.786 → −7.835 | −0.539 → −0.539 | 5.243 → 5.233 |
| A Stream | −9.907 → −9.908 | −12.485 → −12.445 | −1.053 → −1.053 | 8.858 → 8.859 |
| B Open | −7.928 → −7.931 | −9.643 → −9.715 | −0.550 → −0.550 | 7.378 → 7.381 |
| B House | −7.024 → −7.022 | −8.346 → −8.369 | −0.549 → −0.550 | 6.475 → 6.472 |
| B Loud | −6.004 → −6.007 | −7.440 → −7.413 | −0.549 → −0.548 | 5.455 → 5.458 |
| B Stream | −9.795 → −9.779 | −11.987 → −12.041 | −1.051 → −1.050 | 8.745 → 8.729 |

| Mix and goal | Crest, dB | Kick contrast, dB | LF harmonic change, dB | Inside goal, % |
|---|---:|---:|---:|---:|
| A Open | 10.987 → 11.190 | 8.543 → 8.987 | 0.260 → 0.345 | 75.0 → 79.2 |
| A House | 9.607 → 9.657 | 7.864 → 7.899 | 0.910 → 0.909 | 75.0 → 79.2 |
| A Loud | 8.767 → 8.919 | 7.196 → 7.332 | 1.481 → 1.170 | 75.0 → 83.3 |
| A Stream | 12.941 → 12.960 | 7.947 → 8.108 | 2.218 → 2.336 | 62.5 → 62.5 |
| B Open | 11.282 → 11.386 | 8.199 → 8.338 | −0.847 → −1.176 | 83.3 → 87.5 |
| B House | 9.954 → 9.998 | 7.265 → 7.488 | 0.046 → −0.156 | 83.3 → 87.5 |
| B Loud | 9.065 → 9.089 | 6.120 → 6.416 | 0.115 → 0.150 | 83.3 → 87.5 |
| B Stream | 13.078 → 13.196 | 9.648 → 9.934 | 0.090 → 0.217 | 62.5 → 75.0 |

One bin is 4.17 percentage points. LF measures harmonic energy relative to the dry fundamental and includes the effect of EQ and instrumentation. A negative change can mean less upper bass. Mix B Open deserves a check for thinness. Both Stream controls show a small rise in the LF proxy.

On the matched club files, the median per-hit change in early peak was between −0.038 and +0.006 dB. Body RMS at 50–120 ms fell by 0.080–0.175 dB. A second check replaced the early peak with RMS in the first 30 ms. The median per-hit change in that RMS contrast was +0.059 to +0.200 dB across the six files. The larger contrast comes partly from the level after the attack. Medians of differences and differences of medians need not agree.

## Bass, distortion and ceiling probes

At 48 kHz with 6 dB of measured limiting and DRIVE off, the sustained test subtracts the fitted sine in the final second. The onset test projects harmonics 2–5 in the first 200 ms after latency, an integer number of cycles at each frequency. It includes the attack envelope. The very low steady figures are at the floating-point floor.

| Hz | Settled THD+N, dBc | Onset H2–H5, dBc |
|---:|---:|---:|
| 25 | −50.07 → −145.45 | −26.07 → −26.93 |
| 30 | −66.27 → −144.45 | −27.26 → −27.84 |
| 35 | −99.75 → −144.09 | −28.13 → −28.60 |
| 40 | −144.61 → −144.61 | −28.87 → −29.28 |
| 50 | −144.20 → −144.20 | −30.20 → −30.58 |

The separate 120 BPM swept kick and steady 50 Hz sub probe holds peak reduction constant. The biggest change is how much level has returned 100 ms after the hit. At a fixed −13 LUFS target the solved beat read −13.018 → −13.015 LUFS, PSR 11.968 → 11.965 dB and peak reduction 5.883 → 5.803 dB.

| Peak reduction | Sub swing, dB | Sub gain at 100 ms, dB |
|---:|---:|---:|
| 3 dB | 2.275 → 2.183 | −0.358 → −0.071 |
| 6 dB | 4.510 → 4.469 | −0.922 → −0.227 |
| 9 dB | 7.361 → 7.352 | −1.717 → −0.573 |

The existing distortion sweep uses a −3 dB ceiling. Its IMD reading sums four pairs of sidebands around 7 kHz with a 60 Hz modulator. The undriven IMD floor rose by about 1 dB. The two assistant-only builds returned identical module probe files to the instrumented baseline. LIMIT alone returned identical readings to the combined build.

| GR | DRIVE | THD+N 50 Hz, dBc | THD+N 997 Hz, dBc | IMD, dBc |
|---:|---:|---:|---:|---:|
| 3 | 0% | −144.35 → −144.35 | −144.79 → −144.61 | −103.96 → −102.98 |
| 6 | 0% | −142.48 → −142.48 | −143.15 → −142.77 | −103.98 → −103.00 |
| 9 | 0% | −145.79 → −145.79 | −144.81 → −144.48 | −103.97 → −102.99 |
| 3 | 35% | −35.30 → −35.30 | −35.30 → −35.30 | −26.42 → −26.42 |
| 6 | 35% | −28.42 → −28.42 | −28.42 → −28.42 | −19.28 → −19.28 |
| 9 | 35% | −19.74 → −19.74 | −19.74 → −19.74 | −9.76 → −9.76 |

- Full-DRIVE alias residuals at 5,903 / 10,007 / 14,503 Hz stayed at −102.31 / −87.60 / −56.16 dBc at 44.1 kHz and −99.85 / −87.34 / −67.04 at 48 kHz.
- Worst 16-phase burst ceiling errors stayed at −0.224 / −0.278 / −0.280 dB at 44.1 / 48 / 96 kHz. Latency stayed at 121 / 127 / 199 samples. The enabled and bypassed impulse tests cover nine sample rates from 8 to 192 kHz.
- PUNCH and GLUE still measured −143.36 and −52.93 dBc on the isolated 50 Hz tests. The low-band side level on the six club renders stayed at least 43.9 dB below mid. There was little reason to change the mono crossover.

## Isolating each change

Each row after Baseline enables exactly one change from this round and repeats both EQ passes and the gain solve. Changes interact, so their differences do not add. PUNCH alone improved median kick contrast on all six. EQ alone improved coverage on five and held it on one. LIMIT alone raised crest on all six but lost up to 0.027 dB of kick contrast and raised the LF proxy by 0.220 dB on Mix B Loud.

| Mix and goal | Build | ST | I | 8× TP | PSR | Crest | Kick | LF change | Inside % |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A Open | Baseline | −7.769 | −9.932 | −0.542 | 7.219 | 10.987 | 8.543 | 0.260 | 75.0 |
| A Open | PUNCH | −7.739 | −9.886 | −0.543 | 7.189 | 10.972 | 8.687 | 0.127 | 75.0 |
| A Open | EQ | −7.758 | −9.971 | −0.545 | 7.209 | 11.062 | 8.500 | 0.140 | 75.0 |
| A Open | LIMIT | −7.823 | −10.006 | −0.542 | 7.274 | 11.051 | 8.548 | 0.287 | 75.0 |
| A House | Baseline | −6.792 | −8.600 | −0.539 | 6.244 | 9.607 | 7.864 | 0.910 | 75.0 |
| A House | PUNCH | −6.779 | −8.569 | −0.539 | 6.231 | 9.615 | 7.941 | 0.900 | 75.0 |
| A House | EQ | −6.794 | −8.621 | −0.539 | 6.245 | 9.657 | 7.990 | 0.926 | 79.2 |
| A House | LIMIT | −6.814 | −8.684 | −0.539 | 6.266 | 9.671 | 7.838 | 0.929 | 75.0 |
| A Loud | Baseline | −5.792 | −7.786 | −0.539 | 5.243 | 8.767 | 7.196 | 1.481 | 75.0 |
| A Loud | PUNCH | −5.778 | −7.786 | −0.539 | 5.233 | 8.865 | 7.313 | 1.396 | 75.0 |
| A Loud | EQ | −5.788 | −7.815 | −0.538 | 5.240 | 8.827 | 7.247 | 1.269 | 79.2 |
| A Loud | LIMIT | −5.806 | −7.819 | −0.539 | 5.259 | 8.849 | 7.169 | 1.453 | 75.0 |
| B Open | Baseline | −7.928 | −9.643 | −0.550 | 7.378 | 11.282 | 8.199 | −0.847 | 83.3 |
| B Open | PUNCH | −7.926 | −9.608 | −0.550 | 7.376 | 11.272 | 8.296 | −0.813 | 87.5 |
| B Open | EQ | −7.936 | −9.666 | −0.550 | 7.387 | 11.333 | 8.256 | −1.107 | 87.5 |
| B Open | LIMIT | −7.921 | −9.736 | −0.550 | 7.371 | 11.365 | 8.191 | −0.889 | 83.3 |
| B House | Baseline | −7.024 | −8.346 | −0.549 | 6.475 | 9.954 | 7.265 | 0.046 | 83.3 |
| B House | PUNCH | −7.024 | −8.299 | −0.549 | 6.474 | 9.937 | 7.405 | −0.064 | 87.5 |
| B House | EQ | −7.021 | −8.318 | −0.550 | 6.471 | 9.948 | 7.254 | −0.160 | 87.5 |
| B House | LIMIT | −7.024 | −8.457 | −0.550 | 6.474 | 10.026 | 7.319 | 0.064 | 83.3 |
| B Loud | Baseline | −6.004 | −7.440 | −0.549 | 5.455 | 9.065 | 6.120 | 0.115 | 83.3 |
| B Loud | PUNCH | −6.006 | −7.387 | −0.548 | 5.456 | 9.059 | 6.358 | 0.089 | 83.3 |
| B Loud | EQ | −6.003 | −7.415 | −0.548 | 5.454 | 9.067 | 6.111 | −0.026 | 87.5 |
| B Loud | LIMIT | −6.042 | −7.538 | −0.549 | 5.493 | 9.132 | 6.213 | 0.335 | 83.3 |

## Trials left out

- **Additional soft clipping.** After the existing tanh and before downsampling, the 4× trial reduced the magnitude above 1.35 by `0.35 × excess² / (0.25 + excess)`. On the −13 LUFS beat, peak limiter reduction went from 5.883 to 5.400 dB. With the same input as the undriven 6 dB GR test, 50 Hz THD+N rose from −142.48 to −61.83 dBc and IMD from −103.98 to −66.24 dBc (actual GR 5.98 dB). All six files passed the independent ceiling check. The changes in kick contrast for Open / House / Loud were −0.070 / +0.147 / +0.031 dB on Mix A and −0.005 / −0.087 / +0.016 on Mix B. Mix A House lost one tonal bin. Less meter movement alone was a poor reason to add another nonlinear stage.
- **More aggressive EQ.** Lowering the ridge coefficient from 0.05 to 0.012 of summed weight and penalising adjacent response differences with weight 0.4 held Mix A at 75% and moved Mix B to 87.5%. Mix B House crest fell 9.954 → 9.909 dB and Mix A Loud kick contrast fell 7.196 → 7.169 dB. Up to 0.8 dB of further broad cuts got the same scores but lost kick contrast on all six, up to 0.195 dB on Mix B Open. Reinforcing existing boosts alone raised coverage on four of six but left Mix A Loud at 75% with LF change +1.397 dB. Adding the local upper-bass check brought that to 79.2% and +1.269 dB on the EQ-only build. A separate dynamic high-mid stage was left untested.
- **More rapid recovery.** A 20 ms hold with 18 ms fast release and 50/45 ms body timing gave −1.175 dB on the sub at 100 ms after a 9 dB kick. It worsened the 50 Hz onset harmonics from −30.20 to −26.57 dBc. A faster 20 ms body attack with 30 ms release and 25 ms fast recovery improved those harmonics to −33.82 dBc, but Mix A House fell from 7.864 to 7.382 dB of kick contrast and 75% to 66.7% coverage. The retained linked detector improved recovery without another crossover. A split-band limiter was not built.
- **Fixed assistant changes.** Zero PUNCH on Open dropped kick contrast from 8.543 to 7.781 dB on Mix A and 8.199 to 7.757 on Mix B. A flat 25-point increase lifted Mix A Open to 9.020 dB but cut coverage to 70.8%. Reducing suggested DRIVE by a fifth cost crest on all six (Mix A House 9.607 → 9.395 dB) and took Mix B Loud LF change from +0.115 to +0.300 dB. Allowing 5 dB of upper-band narrowing moved Mix A House high-mid side/mid closer to the references (−1.7 → −2.9 dB on the loudest 12 s) but reduced House kick contrast 7.864 → 7.842 and Loud coverage 75 → 70.8%.

## Listening guide

The round folder is `plugin/build/sound-lab/club-4a8c236/`. Append each directory below and open **baseline.wav** and **new.wav**. Each pair has identical sample count and layout. Attenuating the louder version to the quieter maximum ST and reopening the files gave equal readings at 0.001 LU precision in all 32 pairs (eight final, 18 single changes and six clipper trials). The six combined club pairs differ by at most 0.079 LU integrated after matching. The 8× measurements above refer to the untrimmed masters.

The suggested loops come from six-second comparisons of aligned differences and band levels. They are starting points for a blind listen. At 1:18 on Mix A Open, the 398–631 Hz region gained 0.43 dB relative to the mids and 5–8 kHz fell 0.51 dB. At 2:03.4 on Mix B Loud, median attack RMS gained 0.12 dB on nine hits.

| Directory relative to round | Start–end | Listen for |
|---|---|---|
| `matched/Mix A/tech-house-dynamic-open/` | 1:18–1:24 | Kick leading edge against the bass tail. Check that the body still feels substantial. |
| `matched/Mix A/house-balanced/` | 4:18–4:24 and 2:07–2:13 | Lower-mid detail under the hats. The kick difference is small here. |
| `matched/Mix A/tech-house-loud-tight/` | 1:12–1:24 | Bass rasp and the first tenth of a second behind the kick. |
| `matched/Mix B/tech-house-dynamic-open/` | 2:03.4–2:09.4 | Weight of the upper bass under the midrange. Check for over-thinning. |
| `matched/Mix B/house-balanced/` | 4:09.7–4:15.7 | Kick separation and the level between hits. |
| `matched/Mix B/tech-house-loud-tight/` | 2:03.4–2:09.4 and 4:09.7–4:15.7 | Front of the kick and bass recovery at the highest target. |
| `matched/Mix A/streaming-balanced/` | 0:18–0:24 | Bass colour at the quieter target. |
| `matched/Mix B/streaming-balanced/` | 2:03.4–2:09.4 | Low-mid body versus the kick. |

The same six club directories also exist under `isolated/punch/`, `isolated/eq/` and `isolated/limit/`, each with its own match against the original. Use the same timestamps. Focus on the attack for PUNCH, lower-mid weight for EQ and the recovery into the next note for LIMIT. Under `rejected/clip/matched/`, `new.wav` is the discarded 4× clipping experiment. Compare the contrasting results on House at 2:07 on Mix A and 4:09.7 on Mix B.

## CPU, checks and reproduction

Release arm64, 48 kHz stereo, 512 samples. Each `--measure cpu` result is the median of five eight-second passes through all modules. After the builds and renders finished, three alternating runs per build gave **67.777× → 67.130×** realtime, **14.75 → 14.90 ms** per second of audio, or **1.475% → 1.490%** of one core. Process user plus system time divided by the full 40 s per invocation, including setup, gave 1.493% → 1.500%. A separate forward/reverse/forward sweep gave 1.463% baseline, 1.468% PUNCH, 1.470% EQ, 1.463% LIMIT and 1.465% combined. These differences are small relative to run-to-run variation. The two assistant edits run offline.

All 37 original cases passed on the baseline. All 41 passed on the final build. The baseline executable was frozen before editing production code. A second baseline build with only the extended measurement CLI provided the additional bass probes. The full baseline renders matched the previous round's final renders byte for byte. The independent re-run of the Python driver reproduced all 16 combined listening files byte for byte. Windows/MSVC, other material, DAW playback, automation, blind preference and translation to a club system remain unverified.

The example uses a fresh directory beside the frozen binaries. For an existing render, set `lab` to its folder and omit `--render`. The driver falls back to the original executable for probes if the extended baseline is absent.

```sh
export npm_config_cache=/tmp/masterista-npm CLANG_MODULE_CACHE_PATH=/tmp/masterista-clang
frozen="$PWD/plugin/build/sound-lab/club-4a8c236"
lab=$(mktemp -d "$PWD/plugin/build/sound-lab/repeat.XXXXXX")
cp "$frozen/MasteristaTests-baseline" "$frozen/MasteristaTests-baseline-probes" "$lab/"
npm run plugin:test
python3 plugin/tests/sound_lab.py --lab "$lab" --render \
  --mix "Mix A=/path/to/mix-a.aif" --mix "Mix B=/path/to/mix-b.aif"
```

To rebuild from scratch, follow the archive procedure in the earlier round below with commit `4a8c236` and a new lab directory. Build the baseline first, then copy only `plugin/tests/Cli.cpp` and `plugin/tests/SoundLab.h` from this round into the extracted test tree for the extended probes. For the individual comparisons, start each build from the same baseline with the extended probes. Apply just the `suggest` change for PUNCH, the `tailor` change for EQ or the `MasterChain.cpp` timing change for LIMIT. Use `npm run plugin:test` from that tree and the same three club goals in the order Open, House, Loud. The local round also holds the frozen `MasteristaTests-punch`, `MasteristaTests-eq` and `MasteristaTests-limit` executables and `isolated/<module>/songs.tsv` tables.

---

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
