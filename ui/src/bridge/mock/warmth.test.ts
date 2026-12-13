import { afterEach, expect, it, vi } from "vitest";
import type { EngineState, WarmthBell } from "@shared/contract";
import { createMockEngine, mockOptionsFromSearch } from "./index";

const BRIGHT: WarmthBell[] = [{ freq: 4600, gain: -2.6, q: 1.15 }, { freq: 430, gain: 2.1, q: 1.35 }];
const FLAT: WarmthBell[] = [{ freq: 4600, gain: 0, q: 1.15 }, { freq: 430, gain: 0, q: 1.35 }];

const engines: { dispose: () => void }[] = [];
afterEach(() => {
  engines.splice(0).forEach((e) => e.dispose());
  vi.useRealTimers();
});

async function open(query: string) {
  const engine = createMockEngine(mockOptionsFromSearch(`?${query}`));
  engines.push(engine);
  let state!: EngineState;
  engine.on("state", (s) => { state = s; });
  await engine.send({ type: "ui.ready" });
  return { send: engine.send, read: () => state };
}

it("fits WARMTH's bells on the bright master only, with the knob left at 0", async () => {
  const bright = await open("analysis=ready&presence=armed&t=4");
  expect(bright.read().warmthBells).toEqual(BRIGHT);
  expect(bright.read().params["eq.warmth"]).toBe(0);
  expect((await open("analysis=ready&t=4")).read().warmthBells).toEqual(FLAT);
  expect((await open("presence=armed&t=4")).read().warmthBells).toEqual(FLAT);
});

it("moves WARMTH as an ordinary edit: GAIN stays automatic and is matched again when the gesture ends", async () => {
  const { send, read } = await open("analysis=ready&presence=armed&t=4");
  const gain = read().params["limit.gain"];
  await send({ type: "param.gesture", id: "eq.warmth", begin: true });
  await send({ type: "param.set", id: "eq.warmth", value: 0.6 });
  expect(read().analysis.matching).toBe(true);
  await send({ type: "param.gesture", id: "eq.warmth", begin: false });
  expect(read().analysis).toMatchObject({ matching: false });
  expect(read().analysis.verdict).not.toBeNull();
  expect(read()).toMatchObject({ gainManual: false, preset: { modified: true } });
  expect(read().params["limit.gain"]).toBe(gain);
  expect(read().history.undoLabel).toBe("Warmth");
});

it("keeps the WARMTH amount with each goal and refits its bells", async () => {
  const { send, read } = await open("analysis=ready&presence=armed&t=4");
  await send({ type: "param.set", id: "eq.warmth", value: 0.6 });
  await send({ type: "preset.load", id: "house/balanced" });
  expect(read().params["eq.warmth"]).toBe(0.6);
  expect(read().warmthBells).toEqual(BRIGHT);
  expect(read().lastFit?.changes.eq.map((c) => c.id)).not.toContain("eq.warmth");

  await send({ type: "param.set", id: "eq.warmth", value: 0.4 });
  await send({ type: "lock.set", module: "eq", locked: true });
  await send({ type: "preset.load", id: "techno/balanced" });
  expect(read().params["eq.warmth"]).toBe(0.4);
  expect(read().warmthBells).toEqual(BRIGHT);
  expect(read().lastFit?.changes.eq.map((c) => c.id)).not.toContain("eq.warmth");

  // Before a capture there is nothing to fit: the goal leaves the bells flat and the amount where it was.
  const fresh = await open("presence=armed&t=4");
  await fresh.send({ type: "param.set", id: "eq.warmth", value: 0.5 });
  await fresh.send({ type: "preset.load", id: "house/balanced" });
  expect(fresh.read().params["eq.warmth"]).toBe(0.5);
  expect(fresh.read().warmthBells).toEqual(FLAT);
});

it("keeps each A/B slot's bells and gives them back with UNDO", async () => {
  vi.useFakeTimers();
  const { send, read } = await open("presence=armed&t=4");
  await send({ type: "slot.select", slot: "b" });
  await send({ type: "analysis.start" });
  vi.advanceTimersByTime(4500);
  expect(read().analysis.phase).toBe("ready");
  expect(read().warmthBells).toEqual(BRIGHT);
  await send({ type: "slot.select", slot: "a" });
  expect(read().warmthBells).toEqual(FLAT);
  expect(read().slots.b.differs).toBe(true);
  await send({ type: "slot.select", slot: "b" });
  expect(read().warmthBells).toEqual(BRIGHT);
  await send({ type: "history.undo" });
  expect(read().warmthBells).toEqual(FLAT);
  await send({ type: "history.redo" });
  expect(read().warmthBells).toEqual(BRIGHT);
});
