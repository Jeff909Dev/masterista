import { describe, expect, it, vi } from "vitest";
import type { AnalysisPhase, EngineState } from "@shared/contract";
import { fitGroups, fitSummary } from "../../domain/fit";
import { createMockEngine, mockOptionsFromSearch } from "./index";

describe("analysis with a frozen screenshot signal", () => {
  it("can finish tailoring and rank the goals after a cancelled capture", async () => {
    vi.useFakeTimers();
    const engine = createMockEngine(mockOptionsFromSearch("?t=4"));
    try {
      const phases = new Set<AnalysisPhase>();
      let ranked = 0;
      const stages = new Map<string, number>();
      let ready = false;
      engine.on("state", (state) => {
        phases.add(state.analysis.phase);
        if (state.analysis.stage) {
          expect(state.analysis.verdict).toBeNull();
          expect(state.analysis.remainingSeconds).toBeGreaterThan(0);
          stages.set(state.analysis.stage, state.analysis.progress);
        }
        if (state.analysis.phase === "ready") ready = !!state.analysis.verdict;
        ranked = state.smart.length;
      });

      await engine.send({ type: "analysis.start" });
      await engine.send({ type: "analysis.cancel" });
      await engine.send({ type: "analysis.start" });
      vi.advanceTimersByTime(4500);

      expect([...phases]).toContain("idle");
      expect([...phases]).toContain("solving");
      expect([...phases]).toContain("ready");
      expect(ranked).toBe(10);
      expect(ready).toBe(true);
      expect([...stages.keys()]).toEqual(["eq", "dynamics", "loudness"]);
      expect([...stages.values()]).toEqual([...stages.values()].sort((a, b) => a - b));
    } finally {
      engine.dispose();
      vi.useRealTimers();
    }
  });
});

it("keeps the bell armed while EQ, AMOUNT or LIMIT pauses the reduction", async () => {
  vi.useFakeTimers();
  const engine = createMockEngine(mockOptionsFromSearch("?analysis=ready&presence=armed&t=4"));
  let armed = false;
  let reduction = -1;
  engine.on("state", s => { armed = s.presenceArmed; });
  engine.on("meters", m => { reduction = m.presenceDb; });
  try {
    await engine.send({ type: "ui.ready" });
    vi.advanceTimersByTime(60);
    const full = reduction;
    expect(full).toBeGreaterThan(0);
    expect(full).toBeLessThanOrEqual(1.5);
    await engine.send({ type: "param.set", id: "eq.mix", value: 0.5 });
    vi.advanceTimersByTime(60);
    expect(reduction).toBeCloseTo(full / 2);
    for (const id of ["eq.mix", "limit.on", "eq.on"]) {
      await engine.send({ type: "param.set", id, value: 0 });
      vi.advanceTimersByTime(60);
      expect(armed).toBe(true);
      expect(reduction).toBe(0);
      await engine.send({ type: "param.set", id, value: 1 });
      vi.advanceTimersByTime(60);
      expect(reduction).toBeCloseTo(full);
    }
  } finally {
    engine.dispose();
    vi.useRealTimers();
  }
});

it("freezes the gain of a retuned band and the mode of a changed GLUE amount through later edits", async () => {
  const engine = createMockEngine(mockOptionsFromSearch("?analysis=ready&t=4"));
  let state!: EngineState;
  engine.on("state", next => { state = next; });
  try {
    await engine.send({ type: "param.set", id: "eq.2.freq", value: 110 });
    await engine.send({ type: "param.set", id: "glue.amount", value: 0.5 });
    await engine.send({ type: "preset.load", id: "house/warm-deep" });
    await engine.send({ type: "param.set", id: "eq.2.gain", value: -7 });
    await engine.send({ type: "param.set", id: "glue.mode", value: 2 });
    const groups = fitGroups(state.lastFit!);
    expect(groups[0]?.rows[0]).toMatchObject({ before: "110 Hz +2.1 dB", after: "80 Hz +2.1 dB" });
    expect(groups[1]?.rows[0]).toMatchObject({ before: "DYNAMIC 50%", after: "DYNAMIC 36%" });
  } finally {
    engine.dispose();
  }
});

it("reports the initial goal, an analysis and an unchanged reapply without implying a new gain", async () => {
  const engine = createMockEngine(mockOptionsFromSearch("?t=4"));
  let state!: EngineState;
  engine.on("state", next => { state = next; });
  try {
    await engine.send({ type: "ui.ready" });
    const index = state.presets.findIndex(p => p.id === state.preset.id);
    await engine.send({ type: "preset.load", id: state.presets[index + 1]!.id });
    expect(fitSummary(state.lastFit!)).toBe("PUNCH +15 → +45 · GLUE 36% → 30% · DRIVE 35% → 25%");
  } finally {
    engine.dispose();
  }

  const ready = createMockEngine(mockOptionsFromSearch("?analysis=ready&t=4"));
  ready.on("state", next => { state = next; });
  try {
    await ready.send({ type: "ui.ready" });
    expect(fitGroups(state.lastFit!).map(g => g.stage)).toEqual(["eq", "punch", "glue", "stereo", "limit"]);
    await ready.send({ type: "param.set", id: "eq.4.gain", value: 0.5 });
    await ready.send({ type: "lock.set", module: "eq", locked: true });
    await ready.send({ type: "preset.load", id: state.preset.id });
    expect(fitSummary(state.lastFit!)).toBe("No settings changed · LIMIT GAIN +10.3 dB");
  } finally {
    ready.dispose();
  }
});

it("clears the held output over at a chain change and preserves manual gain only until a completed capture", async () => {
  vi.useFakeTimers();
  const engine = createMockEngine(mockOptionsFromSearch("?analysis=ready&case=stale&t=4"));
  let state!: EngineState;
  let peak = -96;
  engine.on("state", s => { state = s; });
  engine.on("meters", m => { peak = m.output.truePeak; });
  try {
    await engine.send({ type: "ui.ready" });
    vi.advanceTimersByTime(100);
    expect(peak).toBe(0.8);
    await engine.send({ type: "param.set", id: "limit.tp", value: 1 });
    vi.advanceTimersByTime(100);
    expect(peak).toBeLessThan(-0.5);
    await engine.send({ type: "param.set", id: "limit.gain", value: 17.9 });
    await engine.send({ type: "analysis.start" });
    await engine.send({ type: "analysis.cancel" });
    expect(state.gainManual).toBe(true);
    await engine.send({ type: "analysis.start" });
    vi.advanceTimersByTime(4500);
    expect(state.gainManual).toBe(false);
    expect(state.analysis.phase).toBe("ready");
  } finally {
    engine.dispose();
    vi.useRealTimers();
  }
});

it("listens again on its own as one undoable step, and a reopened session waits for the song", async () => {
  vi.useFakeTimers();
  const louder = createMockEngine(mockOptionsFromSearch("?analysis=ready&relisten=louder&t=4"));
  const reopened = createMockEngine(mockOptionsFromSearch("?analysis=ready&relisten=restore&t=4"));
  try {
    let a: EngineState | null = null;
    let b: EngineState | null = null;
    louder.on("state", (state) => { a = state; });
    reopened.on("state", (state) => { b = state; });
    await vi.advanceTimersByTimeAsync(100);
    expect(a!.analysis).toMatchObject({ phase: "listening", relisten: "louder", waiting: null });
    expect(a!.history.undoLabel).toBe("Louder part");
    expect(b!.analysis).toMatchObject({ phase: "listening", relisten: "restore", waiting: "Play the loudest part in your DAW." });
    await vi.advanceTimersByTimeAsync(2000);
    expect(b!.analysis).toMatchObject({ phase: "listening", relisten: "restore", waiting: null });
    await vi.advanceTimersByTimeAsync(6000);
    for (const state of [a!, b!]) expect(state.analysis).toMatchObject({ phase: "ready", relisten: null });
    expect(a!.history.undoLabel).toBe("Louder part");
  } finally {
    louder.dispose();
    reopened.dispose();
    vi.useRealTimers();
  }
});
