import { describe, expect, it } from "vitest";
import { PARAMS, type WarmthBell } from "@shared/contract";
import { bandResponseDb, eqOf, eqResponseDb, nudgeLogFrequency, warmthLines, warmthResponseDb, type Band } from "./eq";

describe("EQ response (the C++ bandResponseDb, line for line)", () => {
  it("nudges the logarithmic frequency dial in whole Hz at the low end and clamps both limits", () => {
    const move = (hz: number, steps: number) => Math.round(10 ** nudgeLogFrequency(Math.log10(hz), steps));
    expect(move(20, 1)).toBe(21);
    expect(move(20, -1)).toBe(20);
    expect(move(120, -1)).toBe(119);
    expect(move(20000, 10)).toBe(20000);
    expect(move(10000, 1)).toBeGreaterThan(10001);
  });
  it("a bell gives its gain at its frequency", () => {
    expect(bandResponseDb("bell", 1000, 6, 1, 1000)).toBeCloseTo(6, 6);
    expect(bandResponseDb("bell", 250, -4.5, 2, 250)).toBeCloseTo(-4.5, 6);
  });
  it("shelves reach their gain far from the corner and half of it at the corner", () => {
    expect(bandResponseDb("lowShelf", 100, 4, 0.7, 20)).toBeCloseTo(4, 0);
    expect(bandResponseDb("lowShelf", 100, 4, 0.7, 100)).toBeCloseTo(2, 1);
    expect(bandResponseDb("highShelf", 8000, -3, 0.7, 20000)).toBeCloseTo(-3, 0);
  });
  it("the low cut is -3 dB at its frequency with a Butterworth Q", () => {
    expect(bandResponseDb("lowCut", 40, 0, Math.SQRT1_2, 40)).toBeCloseTo(-3.01, 1);
    expect(bandResponseDb("lowCut", 40, 0, Math.SQRT1_2, 1000)).toBeCloseTo(0, 2);
  });
  it("the amount scales boosts and cuts but never the low cut", () => {
    const bands: Band[] = [
      { on: true, freq: 30, gain: 0, q: Math.SQRT1_2 },
      { on: true, freq: 100, gain: 0, q: 0.7 },
      { on: true, freq: 1000, gain: 6, q: 1 },
      { on: false, freq: 800, gain: 0, q: 1 },
      { on: true, freq: 2500, gain: 0, q: 1 },
      { on: true, freq: 5000, gain: 0, q: 1 },
      { on: true, freq: 10000, gain: 0, q: 0.7 },
    ];
    const eq = (mix: number, on = true) => ({ on, mix, bands, warmth: [] });
    expect(eqResponseDb(eq(0.5), 1000)).toBeCloseTo(3, 1);
    expect(eqResponseDb(eq(0), 30)).toBeCloseTo(-3, 0);
    expect(eqResponseDb(eq(1, false), 1000)).toBe(0);
  });
});

describe("WARMTH", () => {
  // The fit of a bright master with a thin body, at 100 %, and every band at rest.
  const fitted: WarmthBell[] = [{ freq: 4600, gain: -2.6, q: 1.15 }, { freq: 430, gain: 2.1, q: 1.35 }];
  const flat: WarmthBell[] = [{ freq: 4600, gain: 0, q: 1.15 }, { freq: 430, gain: 0, q: 1.35 }];
  const params = (edits: Record<string, number>) => ({ ...Object.fromEntries(PARAMS.map((p) => [p.id, p.default])), ...edits });

  it("plays each bell's fitted gain times the knob, ahead of the bands", () => {
    const at = (warmth: number, hz: number) => eqResponseDb(eqOf(params({ "eq.warmth": warmth }), fitted), hz);
    expect(at(0, 4600)).toBeCloseTo(0, 2);
    expect(at(0.6, 4600)).toBeCloseTo(-1.56, 1);
    expect(at(0.6, 430)).toBeCloseTo(1.26, 1);
    expect(at(1, 4600)).toBeCloseTo(-2.6, 1);
    expect(at(1, 430)).toBeCloseTo(2.1, 1);
    // A band on top adds to it: band 4 lifted 3 dB at 430 Hz.
    const both = eqOf(params({ "eq.warmth": 1, "eq.4.freq": 430, "eq.4.gain": 3 }), fitted);
    expect(eqResponseDb(both, 430)).toBeCloseTo(5.1, 1);
    expect(warmthResponseDb(both, 430)).toBeCloseTo(2.1, 1);
  });

  it("is bypassed with the EQ and never scaled by EQ AMOUNT", () => {
    const off = eqOf(params({ "eq.warmth": 1, "eq.on": 0 }), fitted);
    expect(eqResponseDb(off, 4600)).toBe(0);
    expect(warmthResponseDb(off, 4600)).toBe(0);
    for (const mix of [0, 0.5, 1.5]) {
      const eq = eqOf(params({ "eq.warmth": 0.6, "eq.mix": mix }), fitted);
      expect(eqResponseDb(eq, 4600)).toBeCloseTo(-1.56, 1);
      expect(warmthResponseDb(eq, 430)).toBeCloseTo(1.26, 1);
    }
  });

  it("is flat when the fit found nothing, whatever the knob says", () => {
    const eq = eqOf(params({ "eq.warmth": 1 }), flat);
    for (const hz of [430, 4600, 10000]) expect(eqResponseDb(eq, hz)).toBeCloseTo(0, 2);
  });

  it("reads out what each bell the fit moved does at the knob's amount", () => {
    expect(warmthLines(fitted, 0.6)).toEqual(["−1.6 dB 4.6k", "+1.3 dB 430"]);
    expect(warmthLines(fitted, 1)).toEqual(["−2.6 dB 4.6k", "+2.1 dB 430"]);
    expect(warmthLines(fitted, 0)).toEqual(["0.0 dB 4.6k", "0.0 dB 430"]);
    expect(warmthLines([fitted[0]!, { freq: 350, gain: 0, q: 1.35 }], 0.5)).toEqual(["−1.3 dB 4.6k"]);
    expect(warmthLines([flat[0]!, { freq: 350, gain: 2.2, q: 1.35 }], 1)).toEqual(["+2.2 dB 350"]);
    expect(warmthLines(flat, 1)).toEqual([]);
  });
});
