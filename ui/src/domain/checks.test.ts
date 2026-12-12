import { afterEach, describe, expect, it } from "vitest";
import type { EngineState, Meters } from "@shared/contract";
import { createMockEngine, mockOptionsFromSearch } from "../bridge/mock";
import { liveValues, peakRoomDb, review } from "./checks";

function session(query = "") {
  const engine = createMockEngine(mockOptionsFromSearch("?" + query + "&analysis=ready&t=4"));
  engines.push(engine);
  let latest!: EngineState;
  engine.on("state", s => { latest = s; });
  void engine.send({ type: "ui.ready" });
  return { read: () => latest, send: engine.send };
}

const engines: ReturnType<typeof createMockEngine>[] = [];
afterEach(() => engines.splice(0).forEach(e => e.dispose()));

it("calculates peak room from the ceiling and goal even before playback", () => {
  const s = session("analysis=idle").read();
  s.params["limit.target"] = 5;
  s.params["limit.ceiling"] = -0.5;
  expect(peakRoomDb(s)).toBe(6.5);
  s.params["limit.target"] = 6;
  expect(peakRoomDb(s, -3)).toBe(3);
  s.params["limit.target"] = 0;
  expect(peakRoomDb(s, 0)).toBe(14);
});

describe("the capture verdict", () => {
  it.each(["analysis=idle", "case=saved", "match=pending", "stage=eq", "stage=dynamics", "stage=loudness"])("withholds stale results for %s", q => {
    expect(review(session(q).read())).toBeNull();
  });
  it("is unaffected by a quiet breakdown, playing the mix, a reset or silence", async () => {
    const { read, send } = session("signal=breakdown");
    const verdict = review(read());
    expect(verdict?.status).toContain("MASTER READY");
    await send({ type: "meters.reset" });
    await send({ type: "compare.set", on: true });
    expect(review(read())).toEqual(verdict);
    expect(review(session("playing=0").read())).toEqual(verdict);
    expect(liveValues(null).loudness).toBe("—");
    expect(liveValues({ output: { shortTerm: -24 }, side: [-10], correlation: -0.3, gr: { limit: 0 } } as Meters))
      .toEqual({ playing: true, loudness: "−24.0", low: "−10", phase: "−0.30", reduction: "0.0" });
  });
  it.each([["cap", "+3 dB limit"], ["sparse", "little at 40 Hz"], ["locked", "EQ was locked"]])("explains %s and selects the measured zone", (scenario, reason) => {
    const advice = review(session("case=" + scenario).read());
    expect(advice?.action).toMatchObject({ kind: "eq", band: 2, hz: 40 });
    expect(advice?.detail).toContain(reason);
  });
  it("offers a real, undoable lower goal and prioritises peaks", async () => {
    const { read, send } = session("match=missed&case=peak");
    expect(review(read())?.action).toMatchObject({ id: "limit.tp", value: 1 });
    await send({ type: "param.set", id: "limit.tp", value: 1 });
    const action = review(read())?.action;
    expect(action).toMatchObject({ kind: "set", id: "limit.target", label: "TRY −8 LUFS", value: 4 });
    if (action?.kind !== "set") throw Error("missing action");
    await send({ type: "param.set", id: action.id, value: action.value });
    expect(read().analysis.verdict?.master.target).toBe(-8);
    expect(read().analysis.result?.master.reached).toBe(true);
    await send({ type: "history.undo" });
    expect(read().analysis.result?.master.reached).toBe(false);
  });
  it.each(["eq.on", "eq.mix", "limit.on"])("offers to restore %s and lets the producer undo that action", async id => {
    const { read, send } = session();
    await send({ type: "param.set", id, value: 0 });
    const action = review(read())?.action;
    expect(action).toMatchObject({ kind: "set", id, value: 1 });
    if (action?.kind !== "set") throw Error("missing action");
    await send({ type: "param.set", id: action.id, value: action.value });
    expect(review(read())?.status).toContain("MASTER READY");
    await send({ type: "history.undo" });
    expect(read().params[id]).toBe(0);
  });
  it("offers a rematch for manual gain and a quieter goal for short peaks", async () => {
    const { read, send } = session();
    const gain = read().params["limit.gain"]!;
    await send({ type: "param.set", id: "limit.gain", value: gain - 1 });
    const action = review(read())?.action;
    expect(action?.label).toBe("MATCH AGAIN");
    if (action?.kind !== "set") throw Error("missing action");
    await send({ type: "param.set", id: action.id, value: action.value });
    expect(read().params["limit.gain"]).toBe(gain);
    expect(review(session("case=soft").read())?.action).toMatchObject({ id: "limit.target", label: "TRY −9 LUFS" });
  });
  it("compares all edits with one fit and restores the baseline on undo", async () => {
    const { read, send } = session();
    const fit = read().analysis.verdict!.master;
    const id = "eq.3.gain";
    const gain = read().params[id]!;
    await send({ type: "param.set", id, value: gain - 0.5 });
    expect(review(read())?.status).toContain("closer");
    await send({ type: "param.set", id, value: gain + 2 });
    expect(review(read())?.status).toContain("further");
    expect(read().analysis.verdict?.fit).toEqual(fit);
    expect(read().analysis.verdict?.worst?.cause).toBe("edit");
    await send({ type: "history.undo" });
    expect(review(read())?.status).toContain("closer");
    await send({ type: "history.undo" });
    expect(read().analysis.verdict?.fit).toBeNull();
  });
});
