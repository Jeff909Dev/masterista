import { expect, it, vi } from "vitest";
import type { PunchHit } from "@shared/contract";
import { createMockEngine, mockOptionsFromSearch } from "../bridge/mock";
import { exampleHit, hitEnvelope, hitPoints } from "./punch";

it("scales both curves to the same peak and leaves unity hits identical", () => {
  const example = hitPoints(exampleHit(0));
  expect(example.input).toBe(example.output);
  const trace = hitPoints({ inputDb: [-12, -6], outputDb: [-12, 0], ms: 2, sequence: 1 });
  expect(trace.output).toBe("2.0,73.4 398.0,6.0");
  expect(trace.input).toBe("2.0,73.4 398.0,50.9");
});

it("starts without a hit and holds the last pair while stopped", async () => {
  vi.useFakeTimers();
  const engine = createMockEngine(mockOptionsFromSearch("?playing=0&t=4"));
  const hits: (PunchHit | null)[] = [];
  engine.on("meters", m => hits.push(m.punchHit));
  try {
    vi.advanceTimersByTime(100);
    expect(hits.at(-1)).toBeNull();
    await engine.send({ type: "transport.setPlaying", playing: true });
    vi.advanceTimersByTime(100);
    const hit = hits.at(-1);
    expect(hit?.inputDb).toHaveLength(150);
    expect(hit?.outputDb).toHaveLength(150);
    expect(hit?.outputDb).not.toEqual(hit?.inputDb);
    await engine.send({ type: "transport.setPlaying", playing: false });
    vi.advanceTimersByTime(200);
    expect(hits.at(-1)).toEqual(hit);
  } finally {
    engine.dispose();
    vi.useRealTimers();
  }
});

it("follows the decay across the half cycles of a 50 Hz kick without losing its attack", () => {
  const kick = Array.from({ length: 150 }, (_, i) => Math.abs(Math.sin(Math.PI * i / 10)) * Math.exp(-i / 55));
  const env = hitEnvelope(kick, 150);
  expect(env[0]).toBe(0);
  expect(env.indexOf(Math.max(...env))).toBeLessThan(8);
  expect(env[5]).toBeGreaterThan(0.88);
  for (let i = 10; i < 145; ++i) {
    expect(env[i]!).toBeLessThanOrEqual(env[i - 1]! + 0.001);
    expect(env[i]! / Math.exp(-i / 55)).toBeCloseTo(1, 1);
  }
  expect(kick[10]).toBeCloseTo(0);
  expect(env[10]).toBeGreaterThan(0.8);
});

it("shows the measured boost or cut on the same timeline and shades only between the lines", () => {
  for (const sign of [-1, 1]) {
    const trace = hitPoints(exampleHit(sign * 0.4));
    const input = trace.input.split(" ");
    const output = trace.output.split(" ");
    expect(trace.difference.split(" ")).toEqual([...input, ...output.slice().reverse()]);
    const y = (pt: string) => Number(pt.split(",")[1]);
    expect(sign * (y(input[5]!) - y(output[5]!))).toBeGreaterThan(20);
    expect(y(output.at(-1)!)).toBeCloseTo(y(input.at(-1)!), 0);
  }
});

it("exercises real half-cycle troughs in the mock, with a smooth rise and decay on both traces", async () => {
  vi.useFakeTimers();
  const engine = createMockEngine(mockOptionsFromSearch("?analysis=ready&t=4"));
  let hit!: PunchHit;
  engine.on("meters", m => { if (m.punchHit) hit = m.punchHit; });
  try {
    for (const value of [0.2, -0.4, 0]) {
      await engine.send({ type: "param.set", id: "punch.amount", value });
      vi.advanceTimersByTime(60);
      expect(hit.inputDb.some((db, i) => i > 40 && db - hit.inputDb[i - 1]! > 3)).toBe(true);
      const points = hitPoints(hit);
      const ys = [points.input, points.output].map(curve => curve.split(" ").map(pt => Number(pt.split(",")[1])));
      expect(Math.sign(Math.min(...ys[0]!) - Math.min(...ys[1]!))).toBe(Math.sign(value));
      for (const y of ys) {
        expect(Math.min(...y.slice(0, 10))).toBeLessThan(y[0]! - 10);
        expect(y.slice(35).every((v, i) => v >= y[i + 34]! - 0.5)).toBe(true);
      }
    }
  } finally {
    engine.dispose();
    vi.useRealTimers();
  }
});
