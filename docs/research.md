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

| Family | Loudness goal | Ceiling | Peak over loudness (PSR) |
|---|---|---|---|
| House / Tech House / Techno | -7 (club practice -6.5) | -0.5 dBTP | 7-7.5 dB |
| EDM | -6 | -0.5 dBTP | 6 dB |
| Hip Hop | -7 | -1 dBTP | 7 dB |
| Pop | -7 | -1 dBTP | 8 dB |
| Rock | -8 | -1 dBTP | 8 dB |
| Acoustic | -12 | -1 dBTP | 12 dB |
| Lo-fi | -9 | -1 dBTP | 9 dB |
| Streaming | -10 (≈ -14 integrated) | -1 dBTP | 10 dB |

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
