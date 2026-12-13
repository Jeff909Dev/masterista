import { afterEach, expect, it } from "vitest";
import type { EngineState } from "@shared/contract";
import { createMockEngine, mockOptionsFromSearch } from "../bridge/mock";
import { review } from "./checks";

const engines: ReturnType<typeof createMockEngine>[] = [];
afterEach(() => engines.splice(0).forEach(e => e.dispose()));

/** A capture whose AUTO gain fell short of the goal, below the top of GAIN. */
function missed(): EngineState {
  const engine = createMockEngine(mockOptionsFromSearch("?match=missed&analysis=ready&t=4"));
  engines.push(engine);
  let latest!: EngineState;
  engine.on("state", s => { latest = s; });
  void engine.send({ type: "ui.ready" });
  return latest;
}

it("says AUTO stopped under the goal because more gain would only add limiting", () => {
  const state = missed();
  expect(state.analysis.result?.master.reached).toBe(false);
  expect(review(state)?.detail).toMatch(/^Measured −\d+\.\d LUFS\. More gain would only add limiting\. −\d+ is the closest clean goal\.$/);
  state.analysis.verdict!.master.reachableTarget = null;
  expect(review(state)?.detail).toMatch(/^Measured −\d+\.\d LUFS\. More gain would only add limiting\.$/);
});

it("still points at the level before Masterista when AUTO ran out of GAIN", () => {
  const state = missed();
  state.params["limit.gain"] = 30;
  state.analysis.verdict!.master.reachableTarget = null;
  expect(review(state)?.detail).toMatch(/^Measured −\d+\.\d LUFS\. Check the level before Masterista\.$/);
});
