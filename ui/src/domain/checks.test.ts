import { describe, expect, it } from "vitest";
import { DISPLAY_FREQS, PARAMS, THIRDS, type EngineState, type Meters } from "@shared/contract";
import { peakRoomDb, runChecks } from "./checks";
import { curveAt } from "./eq";

const state = (): EngineState => ({
  version: 1,
  params: Object.fromEntries(PARAMS.map((p) => [p.id, p.default])),
  presets: [],
  preset: { id: "house/balanced", modified: false },
  smart: [],
  analysis: { phase: "ready", progress: 0, waiting: null, matching: false, result: {
    input: { maxShortTerm: -15, integrated: -17, truePeak: -1, psr: 14, correlation: 0.8, side: [-30, -12, -9, -7] },
    tone: THIRDS.map(() => 0), master: { maxShortTerm: -9, reached: true }, louderDb: 6, seconds: 12,
  } },
  target: { tone: THIRDS.map(() => 0), tolerance: THIRDS.map(() => 2), side: [null, null, null, null] },
  locks: { eq: false, punch: false, glue: false, stereo: false, limit: false },
  lastFit: null,
  presenceArmed: false,
  slot: "a",
  slots: { a: { hasSettings: true, differs: false, presetId: "house/balanced" }, b: { hasSettings: false, differs: false, presetId: null } },
  compare: false,
  compareGainDb: 0,
  glueRef: -12,
  latencyMs: 1.8,
  sampleRate: 48000,
  standalone: false,
  playing: true,
  history: { canUndo: false, canRedo: false, undoLabel: null, redoLabel: null },
  reference: null,
  notice: null,
  noticeCode: null,
});

const meters = (over: Partial<Meters["output"]> = {}, rest: Partial<Meters> = {}): Meters => ({
  input: { momentary: -16, shortTerm: -16, integrated: -17, truePeak: -1, maxShortTerm: -15 },
  output: { momentary: -9, shortTerm: -9.5, integrated: -10, truePeak: -1.1, maxShortTerm: -9, ...over },
  punchHit: null,
  presenceDb: 0,
  gr: { glue: 1, limit: 2, punch: 0 },
  correlation: 0.8,
  side: [-30, -12, -9, -7],
  peaks: { input: [-2, -2], output: [-1.2, -1.3] },
  ...rest,
});

it("calculates peak room from the ceiling and goal even before playback", () => {
  const s = state();
  s.params["limit.target"] = 5;
  s.params["limit.ceiling"] = -0.5;
  expect(peakRoomDb(s)).toBe(6.5);
  s.params["limit.target"] = 6;
  expect(peakRoomDb(s, -3)).toBe(3);
  s.params["limit.target"] = 0;
  expect(peakRoomDb(s, 0)).toBe(14);
});

describe("checks", () => {
  it("judge nothing while nothing plays", () => {
    expect(runChecks(state(), null, null).every((c) => c.ok === null)).toBe(true);
    expect(runChecks(state(), meters({ shortTerm: -70 }), null).every(c => c.ok === null)).toBe(true);
    expect(runChecks(state(), meters(), DISPLAY_FREQS.map(() => -120)).find(c => c.id === "tone")?.ok).toBeNull();
  });
  it("withhold judgments on the last capture during a new capture or match", () => {
    const s = state();
    for (const phase of ["listening", "solving", "ready"] as const) {
      s.analysis.phase = phase;
      s.analysis.matching = phase === "ready";
      expect(runChecks(s, meters(), null).every(c => c.ok === null)).toBe(true);
    }
  });
  it("only suggest enabling true peak when it is off", () => {
    const s = state();
    const detail = () => runChecks(s, meters({ truePeak: 1 }), null).find(c => c.id === "peaks")?.detail;
    expect(detail()).not.toContain("Enable TRUE PEAK");
    s.params["limit.tp"] = 0;
    expect(detail()).toContain("Enable TRUE PEAK");
    s.params["limit.on"] = 0;
    expect(detail()).toContain("Enable LIMIT");
  });
  it("wait for a captured master and suspend checks during matched bypass", () => {
    const captured = state();
    const fresh = { ...captured, analysis: { ...captured.analysis, result: null } };
    for (const waiting of [fresh, { ...captured, compare: true }]) {
      const checks = runChecks(waiting, meters(), DISPLAY_FREQS.map(() => -30));
      expect(checks).toHaveLength(6);
      expect(checks.every((check) => check.ok === null)).toBe(true);
    }
  });
  it("pass a master on its goal, under its ceiling, mono in the lows", () => {
    const flat = DISPLAY_FREQS.map(() => -30);
    const checks = runChecks(state(), meters(), flat);
    expect(checks.map((c) => [c.id, c.ok])).toEqual([
      ["loudness", true],
      ["peaks", true],
      ["low", true],
      ["phase", true],
      ["dynamics", true],
      ["tone", true],
    ]);
  });
  it("name what is wrong", () => {
    const heavy = DISPLAY_FREQS.map((f) => -30 + 8 * Math.exp(-((Math.log2(f / 300) / 0.8) ** 2)));
    const checks = runChecks(state(), meters({ truePeak: 0.4, maxShortTerm: -5 }, { side: [-6, -12, -9, -7], correlation: -0.2 }), heavy);
    const byId = Object.fromEntries(checks.map((c) => [c.id, c]));
    expect(byId.loudness?.ok).toBe(false);
    expect(byId.peaks?.ok).toBe(false);
    expect(byId.low?.detail).toMatch(/MONO/);
    expect(byId.phase?.ok).toBe(false);
    expect(byId.tone?.detail).toMatch(/Too much around/);
    expect(curveAt(THIRDS, state().target.tone, 1000)).toBe(0);
  });
});
