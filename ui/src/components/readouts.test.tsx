import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { EngineState, Meters } from "@shared/contract";
import { EVENT_GUARDS } from "../bridge/juce";
import { createMockEngine, mockOptionsFromSearch } from "../bridge/mock";
import { createFeed } from "../state/feed";
import { EngineContext, type EngineView } from "../state/use-engine";
import { Header } from "./header";
import { GoalBar } from "./goal-bar";
import { AnalyzePanel } from "./hero/analyze-panel";
import { PunchEditor } from "./editors/punch-editor";
import { LimitEditor } from "./editors/limit-editor";
import { EqEditor } from "./editors/eq-editor";

async function readings() {
  const engine = createMockEngine(mockOptionsFromSearch("?analysis=ready&presence=armed&t=4"));
  const meters = createFeed<Meters>();
  let state!: EngineState;
  engine.on("state", s => { state = s; });
  engine.on("meters", meters.push);
  try {
    await engine.send({ type: "ui.ready" });
    await engine.send({ type: "param.set", id: "eq.3.gain", value: -3 });
    return { state, meters };
  } finally {
    engine.dispose();
  }
}

function markup(state: EngineState, meters = createFeed<Meters>()) {
  const view: EngineView = {
    kind: "mock", state, meters, spectrum: createFeed(), send: async () => ({ ok: true }),
    compareError: "", commandError: "", replacement: "", dismissReplacement: () => {},
  };
  return renderToStaticMarkup(
    <EngineContext.Provider value={view}>
      <Header state={state} build={{ version: "1", build: 1, commit: "test" }} />
      <GoalBar state={state} />
      <AnalyzePanel state={state} inspect={() => {}} />
      <EqEditor state={state} selected={3} onSelect={() => {}} />
      <PunchEditor state={state} />
      <LimitEditor state={state} />
    </EngineContext.Provider>,
  );
}

it("draws the last fit, labeled history, measured hit, dynamic band and goal headroom", async () => {
  const { state, meters } = await readings();
  const html = markup(state, meters);
  expect(html).toContain("LAST FIT");
  expect(html).toContain("Tone closer to goal");
  expect(html).toContain("TONE MATCH");
  expect(html).toContain("88%");
  expect(html).toContain('aria-label="While playing"');
  expect(html).toContain("EQ 80 Hz 0→+2.1 dB · PUNCH 0→+20 · LIMIT GAIN +10.3 dB");
  expect(html).toContain('aria-label="Undo EQ band 3 gain"');
  expect(html).toContain('title="Undo EQ band 3 gain"');
  expect(html).toContain("LAST HIT · 150 ms");
  expect(html).not.toContain("EXAMPLE");
  expect(html).toContain("DYNAMIC 4.2 kHz");
  expect(html).toMatch(/PEAK ROOM<\/span><span[^>]*>6\.5 /);
  expect(markup(state)).toContain("EXAMPLE");
});

it("offers retry by code even when the displayed text changes", async () => {
  const { state } = await readings();
  expect(markup({ ...state, notice: "No music found.", noticeCode: "reference.unreadable" })).toContain("RETRY");
  expect(markup({ ...state, notice: "A reference audio file", noticeCode: null })).not.toContain("RETRY");
});

it("accepts complete bridge payloads and rejects missing groups and partial hits", async () => {
  const { state, meters } = await readings();
  expect(EVENT_GUARDS.state(state)).toBe(true);
  for (const invalid of [{ stage: "random" }, { remainingSeconds: "soon" }, { verdict: { master: {} } },
    { verdict: { ...state.analysis.verdict, worst: { band: 8 } } }]) {
    expect(EVENT_GUARDS.state({ ...state, analysis: { ...state.analysis, ...invalid } })).toBe(false);
  }
  expect(EVENT_GUARDS.state({ ...state, gainManual: "yes" })).toBe(false);
  expect(EVENT_GUARDS.state({ ...state, slots: {} })).toBe(false);
  expect(EVENT_GUARDS.state({ ...state, lastFit: { ...state.lastFit, context: { "eq.4.gain": "0" } } })).toBe(false);
  expect(EVENT_GUARDS.state({ ...state, lastFit: { ...state.lastFit, changes: {} } })).toBe(false);
  expect(EVENT_GUARDS.meters(meters.latest)).toBe(true);
  expect(EVENT_GUARDS.meters({ ...meters.latest, punchHit: { ...meters.latest?.punchHit, outputDb: [0] } })).toBe(false);
});

it.each([
  ["t=4", "Play the loudest part, then press ANALYZE."],
  ["stage=eq", "Fitting the EQ"],
  ["stage=dynamics", "Setting dynamics"],
  ["stage=loudness", "Matching loudness"],
  ["analysis=ready&mix=quiet", "floating-point DAW"],
  ["analysis=ready&case=cap", "SHOW IN EQ"],
  ["analysis=ready&match=missed", "TRY −7 LUFS"],
  ["analysis=ready&match=pending", "Checking your edit"],
  ["analysis=ready&case=saved", "Saved settings"],
  ["analysis=ready&signal=breakdown", "MASTER READY"],
  ["analysis=ready&compare=1", "HEAR MASTER"],
])("guides the next step for %s", async (query, expected) => {
  const engine = createMockEngine(mockOptionsFromSearch("?" + query));
  let state!: EngineState;
  engine.on("state", s => { state = s; });
  try {
    await engine.send({ type: "ui.ready" });
    const html = markup(state);
    expect(html).toContain(expected);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    if (!state.analysis.verdict) expect(html).not.toContain("MASTER READY");
    expect(EVENT_GUARDS.state(state)).toBe(true);
  } finally {
    engine.dispose();
  }
});
