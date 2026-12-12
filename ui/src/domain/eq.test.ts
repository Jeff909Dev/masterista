import { describe, expect, it } from "vitest";
import { bandResponseDb, eqResponseDb, nudgeLogFrequency, type Band } from "./eq";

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
    expect(eqResponseDb(bands, 0.5, true, 1000)).toBeCloseTo(3, 1);
    expect(eqResponseDb(bands, 0, true, 30)).toBeCloseTo(-3, 0);
    expect(eqResponseDb(bands, 1, false, 1000)).toBe(0);
  });
});
