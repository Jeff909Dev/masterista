import { BAND_TYPES, EQ_BANDS, type BandType } from "@shared/contract";

export const TYPE_LABEL: Record<BandType, string> = { lowCut: "LOW CUT", lowShelf: "LOW SHELF", bell: "BELL", highShelf: "HIGH SHELF" };

/** One EQ band as the parameters hold it. */
export type Band = { on: boolean; freq: number; gain: number; q: number };

/**
 * |H| in dB at `freq` for a band: the SVF's analog prototype through the prewarped bilinear
 * transform, line for line the C++ bandResponseDb (plugin/src/dsp/Filters.h), so the curve drawn is
 * the filter heard. Shelves and bells scale their gain by the EQ amount; the low cut does not.
 */
export function bandResponseDb(type: BandType, f0: number, gainDb: number, q: number, freq: number, rate = 48000): number {
  const A = 10 ** (gainDb / 40);
  let g = Math.tan((Math.PI * Math.min(Math.max(f0, 10), rate * 0.49)) / rate);
  let k = 1 / q;
  let m0 = 1;
  let m1 = 0;
  let m2 = 0;
  switch (type) {
    case "bell":
      k = 1 / (q * A);
      m1 = k * (A * A - 1);
      break;
    case "lowShelf":
      g /= Math.sqrt(A);
      m1 = k * (A - 1);
      m2 = A * A - 1;
      break;
    case "highShelf":
      g *= Math.sqrt(A);
      m0 = A * A;
      m1 = k * (1 - A) * A;
      m2 = 1 - A * A;
      break;
    case "lowCut":
      m1 = -k;
      m2 = -1;
      break;
  }
  const w = Math.tan((Math.PI * Math.min(freq, rate * 0.4999)) / rate) / g;
  const dr = 1 - w * w;
  const di = k * w;
  const den = dr * dr + di * di;
  const bandR = (w * di) / den;
  const bandI = (w * dr) / den;
  const lowR = dr / den;
  const lowI = -di / den;
  const hr = m0 + m1 * bandR + m2 * lowR;
  const hi = m1 * bandI + m2 * lowI;
  return 10 * Math.log10(hr * hr + hi * hi + 1e-30);
}

/** The bands from the engine's parameters. */
export function bandsOf(params: Record<string, number>): Band[] {
  return Array.from({ length: EQ_BANDS }, (_, i) => {
    const n = i + 1;
    return {
      on: (params[`eq.${n}.on`] ?? 1) >= 0.5,
      freq: params[`eq.${n}.freq`] ?? 1000,
      gain: params[`eq.${n}.gain`] ?? 0,
      q: params[`eq.${n}.q`] ?? 1,
    };
  });
}

/** The whole EQ's response in dB at `freq`, as the engine plays it. */
export function eqResponseDb(bands: readonly Band[], mix: number, enabled: boolean, freq: number, rate = 48000): number {
  if (!enabled) return 0;
  let db = 0;
  bands.forEach((b, i) => {
    const type = BAND_TYPES[i] ?? "bell";
    if (!b.on) return;
    db += bandResponseDb(type, b.freq, type === "lowCut" ? 0 : b.gain * mix, b.q, freq, rate);
  });
  return db;
}

// Frequency axis: 20 Hz .. 20 kHz, logarithmic.
export const F_MIN = 20;
export const F_MAX = 20000;
export const xOfFreq = (f: number, width: number) => (Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)) * width;
export const freqOfX = (x: number, width: number) => F_MIN * (F_MAX / F_MIN) ** Math.min(1, Math.max(0, x / width));

/** A wheel notch must advance at least one whole Hz, even at the bottom of the log scale. */
export function nudgeLogFrequency(logHz: number, steps: number) {
  const hz = Math.round(10 ** logHz);
  const step = Math.max(1, Math.round(hz * (10 ** 0.001 - 1)));
  return Math.log10(Math.min(F_MAX, Math.max(F_MIN, hz + steps * step)));
}

/** Linear interpolation of a curve given on `freqs` (ascending) at `f`, in log frequency. */
export function curveAt(freqs: readonly number[], values: readonly number[], f: number): number {
  if (f <= (freqs[0] ?? 0)) return values[0] ?? 0;
  for (let i = 1; i < freqs.length; i++) {
    const f1 = freqs[i] ?? 0;
    if (f <= f1) {
      const f0 = freqs[i - 1] ?? 0;
      const t = Math.log(f / f0) / Math.log(f1 / f0);
      return (values[i - 1] ?? 0) + ((values[i] ?? 0) - (values[i - 1] ?? 0)) * t;
    }
  }
  return values[values.length - 1] ?? 0;
}

/** The mean of a curve on `freqs` between 250 Hz and 4 kHz: where the engine normalises a balance. */
export function referenceLevel(freqs: readonly number[], values: readonly number[]): number {
  let sum = 0;
  let n = 0;
  freqs.forEach((f, i) => {
    if (f >= 240 && f <= 4100) {
      sum += values[i] ?? 0;
      n++;
    }
  });
  return n ? sum / n : 0;
}
