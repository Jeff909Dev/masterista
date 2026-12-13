# Research behind Masterista

A digest made on 2026-12-11, before any code: how a mastered song measures. Every number in
`shared/profiles.json` and in the DSP comes from here, and the calibration below corrected it against
finished masters.

## How a master should measure

Sources: ITU-R BS.1770-5, EBU Tech 3341/3342, EBU R128, AES TD1004 and TD1008, Spotify's loudness
documentation, Apple Digital Masters, iZotope's mastering-trends and genre analyses (2024 top-10:
integrated -8.3 ±1 LUFS, short-term max -6 ±1), mixgraph.io genre medians, Pestana, Ma and Reiss
(AES 135, long-term spectra of No. 1 singles), iZotope Tonal Balance Control documentation,
Mastering The Mix on stereo width, FabFilter Pro-L recommended workflow, libebur128.

### Loudness (loudest 3 s, LUFS short-term, and ceilings)

| Family | Finished masters reach | Masterista aims at (goal) | Ceiling | Peak over loudness (PSR) |
|---|---|---|---|---|
| House / Tech House / Techno | -7 (club practice -6.5) | -9 | -0.5 dBTP | 7-7.5 dB |
| EDM | -6 | -9 | -0.5 dBTP | 6 dB |
| Hip Hop | -7 | -9 | -1 dBTP | 7 dB |
| Pop | -7 | -9 | -1 dBTP | 8 dB |
| Rock | -8 | -9 | -1 dBTP | 8 dB |
| Acoustic | -12 | -12 | -1 dBTP | 12 dB |
| Lo-fi | -9 | -9 | -1 dBTP | 9 dB |
| Streaming | -10 (≈ -14 integrated) | -10 | -1 dBTP | 10 dB |

**Why the goal sits under what the charts reach (2026-12-13).** At a -0.5 dBTP ceiling a -7 goal leaves
6.5 dB of peak over loudness. MeterPlugs' Dynameter and Ian Shepherd give 8 dB as the floor "in any genre",
with the loudest part at -10 LUFS short-term at most; iZotope puts typical limiting near 2 dB and Sound On
Sound at 3-4 dB, 6 at most. In a level-matched listening test on two house mixes (the same master at -7
turned down 2.6-2.7 dB against the master at -9) the -9 version won clearly. So no family aims above -9
(PSR 8.5 at -0.5 dBTP, 8 at -1). The "reach" column still calibrates the tailoring: PUNCH and the club width
were tuned at those levels and keep them. The solver, the club bass bell and the dynamic 4.2 kHz band follow
the goal; the last two arm from -8 up (Loud and Tight). LOUDNESS GOAL still offers -8 to -6 for a
producer who wants the chart level.

Streaming services turn loud masters down to about -14 LUFS integrated (Spotify asks for -1 dBTP,
-2 if louder than -14); "-1 dBTP" is advice, not what the charts do (half of the 2024 top 10 peak
between 0 and +0.75 dBTP).

### Tonal balance (third-octave power relative to 500 Hz-2 kHz, pink noise = flat)

| Family | sub 20-60 | bass 60-250 | low-mid 250-500 | mid | hi-mid 2-6k | air 6-20k |
|---|---|---|---|---|---|---|
| Club (house, techno) | +8 | +8 | +2 | 0 | -3 | -8 |
| EDM | +6 | +8 | +2 | 0 | -3 | -7 |
| Hip Hop | +10 | +10 | +3 | 0 | -3.5 | -9.5 |
| Pop | +5 | +8 | +3 | 0 | -4 | -10.5 |
| Rock | -1 | +7.5 | +3.5 | 0 | -4 | -11 |
| Acoustic | +2 | +6 | +3 | 0 | -4.5 | -13 |
| Lo-fi | +4 | +8.5 | +3.5 | 0 | -4.5 | -15 |

Derived from Pestana et al.'s genre slopes (per-Hz slopes plus 3 dB/oct for fractional-octave
power) with a genre bass bump and a steeper roll-off above 6 kHz; treat each value as ±2-3 dB. The
tolerance drawn around a goal is ±2 dB in the mids, ±3 dB at 60 Hz and 10 kHz, ±4 dB at the ends.

### Stereo

Mono below 100-150 Hz (club and hip hop 120-150); side 12 to 6 dB under the mid from 150 Hz to
3 kHz; 8 to 3 dB under it above 3 kHz. Correlation should stay positive.

### Dynamics

Glue: 1.5-2:1, attack 30-50 ms, release 100-300 ms, 1-2 dB of gain reduction (3 at most),
sidechain high-passed. Soft clipping before the limiter shaves 0.5-2 dB. Limiter: lookahead
1-5 ms, release 50-200 ms, 4x oversampled true-peak detection.

### The assistant's EQ

Correction = 0.6 × (target - measured) outside a deadband of half the tolerance, never boosting
a band 40 dB under the loudest, clamped to +4 / -6 dB, smoothed over half an octave, weighted 1.0
from 40 Hz to 12 kHz and 0.3 outside. Fitted with a low shelf and a high shelf (grid of corner
frequencies), up to four bells placed on the largest residual (Q from the half-gain width, 0.5-2.5),
then every gain refined together by weighted least squares on the exact filter responses.

### Hitting the loudness goal

The limiter's input gain is solved offline on the captured section with the real chain: start at
goal minus measured, then secant steps (at most 6 dB each) until the loudest 3 s read the goal to
0.05 LU. Every edit from the page solves it again a moment after the gesture ends, so changes are
heard at the same loudness.

### BS.1770 details used

K-weighting from the analog prototypes (libebur128), which reproduce the 48 kHz coefficients of the
standard to 14 digits and give the right filter at any rate; 400 ms blocks every 100 ms, absolute
gate -70 LUFS, relative gate -10 LU; short-term 3 s; true peak by 4x polyphase interpolation.

## Calibration against real masters (2026-12-11)

The theoretical tonal curves above come from published slopes of No. 1 singles; measured against
finished club masters they are far too dark for club music. `MasteristaTests --tone <files>` measures
finished songs on the goals' scale (the loudest 12 s, third-octave balance normalised at 250 Hz-4 kHz).
Two sets of commercial masters, 10 tracks and 29 tracks (house, tech house, afro house), measured
read-only, gave the same shape; the `club` curve in `shared/profiles.json` is their median:

| | 20 Hz | 32 | 50 | 63 | 100 | 200 | 500 | 1k | 2k | 4k | 8k | 10k | 12.5k | 16k |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| club median | -21 | -3.5 | +13.3 | +11.9 | +8.2 | +3.5 | +1 | +0.5 | +0.1 | -1 | -0.5 | -1.6 | -4.4 | -10.4 |
| research (club) | -11 | +8 | +8 | +8 | +8 | +8 | 0 | 0 | -3 | -3 | -8 | -8 | -8 | -10 |

- The kick and sub sit 12-14 dB over the mids at 50-63 Hz and fall away steeply under 40 Hz.
- The highs are flat to 8-10 kHz, not falling 3-8 dB.
- Side minus mid: LOW -25 to -36 dB (mono), LOW MID -9, HIGH MID -6, HIGH -6.
- Loudest 3 s -6.3 to -7.6 LUFS, PSR 7.2 to 8.2 dB: as the research said.

House, Tech House, Techno and EDM use the club curve (bent per family); the other families keep the
research curves with their highs brightened by 3-5 dB, as old singles are darker than modern masters.

On an unreleased house mix (`MasteristaTests --master` writes a LEEME.txt beside the masters), the
share of its octave-smoothed balance inside the goal's range goes from 54 % (mix) to 71 % (master)
for the club goals, with EQ moves of 1.7 dB at most, the loudness on the goal and the true peak at
the ceiling. Two rules made that happen: the EQ corrects 60 % of the whole error once the balance
leaves the range (not 60 % of the excess beyond it), and after the gain is solved the assistant
renders the section, measures what glue, punch, drive and the limiter did to the balance and fits
the EQ again for it (`tailor` in plugin/src/analysis/Assistant.cpp).

The follow-up [sound measurements and listening guide](sound.md) compares two house mixes at four loudness goals, with distortion, inter-sample peak, kick recovery and CPU measurements against the frozen baseline.

## Club cross-check, 12 December 2026

The original 39-record calibration survives as a median curve and two collection counts.
There is no track manifest in the project. Its 29-record subset came from the collection of
34 used in the next check. Adding 39 and 34 would give overlapping observations. We retained
the original target and measured both collections again, including all 34 and a much larger
sample from the first collection. Exact membership of the historic 39 and their ranges
cannot be reconstructed from their median.

The new survey used the plug-in reader and an independent decode check. Of 651 readable stereo
files lasting 60–600 s at 44.1 kHz or higher, 335 met the broad music selection. This included
the 34-file collection and genre tags containing house or deep tech, or equal to dance, electro,
electronic, electronica or techno. We removed 39 with FFmpeg decode errors, one with a duration
disagreement over a second and 34 probable duplicates. One faulty decode reported +154.8 LUFS.
Duplicate checks used matching recording identifiers, matching artist and title tags, or both
a duration difference under 2 s and a mean absolute difference under 0.3 dB over 50 Hz–10 kHz.
The broad set has 261 records. The closer genre check applies the same quality checks to house
and deep tech tags plus the 32 dance or electro entries from the smaller collection. It has
160 records, including 40 FLACs. These overlapping groups test sensitivity to selection.

Each cell gives the median and full range in dB across records. Average the specified thirds in
dB per file first, relative to its 251 Hz–3.98 kHz mean, except for the explicit 1 kHz comparison.
The first two columns of numbers use the loudest 12 s as in calibration. The last two use the
entire arrangement, as in the master comparison.

| Region | 261, capture | 160, capture | 261, whole | 160, whole |
|---|---:|---:|---:|---:|
| 2–6 kHz | −1.42 (−10.10 to 2.64) | −1.35 (−9.48 to 2.64) | −1.52 (−8.37 to 2.87) | −1.42 (−7.51 to 2.87) |
| 4–5 kHz | −1.55 (−12.92 to 4.61) | −1.54 (−12.92 to 4.15) | −1.41 (−10.66 to 4.37) | −1.20 (−10.66 to 4.37) |
| 6.3–10 kHz | −0.85 (−13.52 to 8.04) | −0.61 (−13.18 to 7.41) | −0.83 (−11.10 to 6.55) | −0.45 (−10.25 to 6.55) |
| 12.6 kHz | −4.45 (−19.45 to 6.10) | −4.33 (−19.45 to 3.91) | −4.21 (−15.41 to 3.53) | −4.16 (−13.52 to 3.11) |
| 15.8 kHz | −10.66 (−70.31 to 3.33) | −10.57 (−31.53 to 0.11) | −10.65 (−62.42 to 0.66) | −10.69 (−25.87 to 0.66) |
| 398–631 Hz | 0.54 (−4.14 to 7.49) | 0.49 (−4.14 to 7.49) | 0.80 (−3.09 to 6.81) | 0.75 (−3.09 to 5.71) |
| 158 Hz vs 1 kHz | 5.52 (−12.62 to 18.45) | 5.47 (−6.50 to 17.02) | 5.72 (−8.66 to 18.37) | 5.81 (−3.28 to 18.37) |

Across all 34, whole-song 4–5 kHz is −2.16 (−6.39 to 4.37), hats −1.77 (−11.10 to 5.84)
and 158 Hz versus 1 kHz +4.50 (−2.28 to 12.83). The 40 FLACs give −1.34 (−10.66 to 1.97),
−0.40 (−10.25 to 6.28) and +5.19 (−3.28 to 13.43) respectively. The 28 records specifically
tagged tech house give −0.94 (−3.71 to 2.11) at 4–5 kHz. Differences in genre, arrangement and
codec matter, particularly above 10 kHz. The calibrated club curve stores −1 dB at both 4 and
5 kHz, −0.93 after normalisation. The evidence supports a more selective fit on bright material.
It gives little reason to move the target for every club record.

To check whether the quieter references drive the result, group the same records by maximum
three-second loudness measured on the full song. Each group starts 0.5 LU below its centre
and ends just below 0.5 LU above. Cells give whole-song 4–5 kHz medians and ranges in dB.
All three loudness groups put the median below −1 dB in both selections.

| ST centre, LUFS | Count from 261 | 4–5 kHz | Count from 160 | 4–5 kHz |
|---|---:|---:|---:|---:|
| −8 | 51 | −1.48 (−6.39 to 4.37) | 32 | −1.22 (−6.39 to 4.37) |
| −7 | 77 | −1.53 (−6.12 to 3.26) | 51 | −1.13 (−5.25 to 3.26) |
| −6 | 60 | −1.11 (−5.36 to 2.51) | 44 | −1.11 (−5.36 to 2.51) |

On the 261 captures the median difference between the 50–79 and 100–200 Hz groups is +5.15 dB
(middle half +3.45 to +6.70). The 160 give +5.22 (+3.68 to +6.94). This relationship is the
basis of the conditional low-end adjustment in [Round 3](sound.md). The same captures give
median side minus mid of −32.85 / −12.40 / −7.38 / −6.88 dB in the four bands for the 261,
and −34.36 / −12.37 / −6.96 / −7.01 for the 160.

## Warmth (13 December 2026)

The masters of Mix A and Mix B at −9 LUFS (House – Balanced) were compared with 129 club masters
(113 tagged house, tech house, deep house or deep tech, 16 club versions tagged dance or electro), each read over its
loudest 12 s after one constant gain brought its ungated K-weighted loudness to −14 LUFS. Two gaps
stood out, the same in both mixes and in Tech House – Balanced:

- **The edge.** The 4–5 kHz band carried 2.1–2.7 dB more energy than the club median, and the loud
  hits stood out more: the 99th percentile of 10 ms powers in a 3.9–5.4 kHz band-pass sat 3.3–3.7 dB
  above it.
- **The body.** 300–600 Hz was 1.3–3.7 dB short of the median, while 150–300 Hz sat at the median.

Both match what engineers mean by warm. Bob Katz: warmth "does not come from just EQ", and reducing
harshness "can give you a warm sound" (https://www.digido.com/?p=1365). Paul White places warmth
"largely with low and low mid-range frequencies" (https://www.soundonsound.com/techniques/secrets-warmth-air).
In crowd-sourced EQ settings, "warm" and "bright" were the two descriptors listeners agreed on most
among 210, and warm curves lift the low mids and lower the highs (Stasis, Stables and Hockman,
*Semantically Controlled Adaptive Equalisation*, Applied Sciences 2016). The evidence for saturation
as warmth is weaker, and DRIVE's tanh is odd, so WARMTH adds no harmonics.

WARMTH is two bells ahead of the EQ bands, fitted by the assistant on its own master of the capture
(the fit as it plays without them), with the same reading. Every threshold is a club quartile or median:

| Bell | Armed when | Gain at 100 % |
|---|---|---|
| 4.6 kHz, Q 1.15, cut | 4–5 kHz RMS over −35.63 dBFS **and** 3.9–5.4 kHz hits over −25.18 (both upper quartiles) | 80 % of the hits' excess over −26.50, at most 2.7 dB |
| 430 or 350 Hz, Q 1.35, lift | 316/398/501 Hz thirds under −0.43 dB **and** 398 Hz under −1.17 (lower quartiles) | 90 % of the shortfall to +0.74, at most 2.25 dB; 430 Hz when 501 Hz is under −0.87 |

On the 129 club masters the cut arms on 16 and the lift on 23; only two would get both. Mix A gets
−2.6 dB and +2.1 dB at 430 Hz, Mix B −2.7 dB and +1.5 dB at 350 Hz. WARMTH scales both gains, then
the gain is solved again for the goal. Across six loud 12 s passages per master, 60 % took 1.25–1.32 dB
off 4–5 kHz and added 0.66–1.09 dB at 300–600 Hz; the kick's peak contrast fell 0.17–0.31 dB. At
0 %, the default, the master is the same sample for sample. Two mixes do not validate the thresholds
for every song; a blind comparison of 0, 60 and 100 % at matched loudness is the open check.
