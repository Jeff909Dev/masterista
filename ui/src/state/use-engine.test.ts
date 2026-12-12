import { afterEach, describe, expect, it, vi } from "vitest";
import type { Command, EngineState } from "@shared/contract";
import { createMockEngine, mockOptionsFromSearch } from "../bridge/mock";
import { appliedChange } from "./use-engine";

function session(query = "") {
  vi.useFakeTimers();
  const engine = createMockEngine(mockOptionsFromSearch("?analysis=ready&t=4&" + query));
  let state: EngineState;
  engine.on("state", next => { state = next; });
  return { send: engine.send, read: () => state };
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

const edit: Command = { type: "param.set", id: "eq.4.gain", value: 3 };
const changes: [Command, string][] = [
  [{ type: "preset.load", id: "house/balanced" }, "Goal: House – Balanced"],
  [{ type: "preset.load", id: "house/warm-deep" }, "Reapply: House – Warm and Deep"],
  [{ type: "reference.choose" }, "Reference loaded"],
  [{ type: "analysis.start" }, "Analysis"],
];

describe("undo after replacing edits", () => {
  it.each(changes)("offers undo only after %j applies and restores the edited settings", async (command, label) => {
    const { send, read } = session();
    await send(edit);
    const edited = read();
    await send(command);
    if (command.type === "analysis.start") {
      vi.advanceTimersByTime(3100);
      expect(appliedChange(command, edited, read())).toBe("");
      vi.advanceTimersByTime(1000);
    }
    const applied = read();
    expect(applied.history.undoLabel).toBe(label);
    expect(appliedChange(command, edited, applied)).toBe(`${label} · edits replaced`);
    expect(applied.params[edit.id]).not.toBe(edit.value);
    await send({ type: "history.undo" });
    expect(read().params).toEqual(edited.params);
    expect(read().preset).toEqual(edited.preset);
    expect(read().history.canRedo).toBe(true);
    expect(read().history.redoLabel).toBe(label);
    expect(read().history.undoLabel).toBe("EQ band 4 gain");
    expect(read().lastFit).toEqual(edited.lastFit);
    await send({ type: "history.redo" });
    expect(read().params).toEqual(applied.params);
    expect(read().lastFit).toEqual(applied.lastFit);
    expect(read().preset).toEqual(applied.preset);
  });

  it("keeps the previous history step after a cancelled capture or unreadable file", async () => {
    const { send, read } = session("reference=unreadable");
    await send(edit);
    const before = read();
    await send({ type: "analysis.start" });
    await send({ type: "analysis.cancel" });
    expect(appliedChange({ type: "analysis.start" }, before, read())).toBe("");
    await send({ type: "reference.choose" });
    expect(appliedChange({ type: "reference.choose" }, before, read())).toBe("");
    expect(read().preset.modified).toBe(true);
    await send({ type: "history.undo" });
    expect(read().history.canUndo).toBe(false);
  });

  it("does not claim to replace unedited or unchanged settings", async () => {
    const { send, read } = session();
    const goal = { type: "preset.load", id: "house/balanced" } as const;
    await send({ type: "ui.ready" });
    const initial = read();
    await send(goal);
    expect(appliedChange(goal, initial, read())).toBe("");
    await send({ type: "lock.set", module: "eq", locked: true });
    await send(edit);
    const edited = read();
    await send(goal);
    expect(read().params).toEqual(edited.params);
    expect(appliedChange(goal, edited, read())).toBe("");
  });
});

describe("A/B history", () => {
  it("saves the destination and treats an identical copy as a no-op", async () => {
    const { send, read } = session();
    const copy = { type: "slot.copy" } as const;
    await send({ type: "ui.ready" });
    const first = read();
    expect(first.slots.b).toEqual({ hasSettings: false, differs: false, presetId: null });
    await send(copy);
    const copied = read();
    expect(appliedChange(copy, first, copied)).toBe("A/B copy · A → B");
    expect(copied.slots.a).toEqual(copied.slots.b);
    await send(copy);
    expect(appliedChange(copy, copied, read())).toBe("");
    await send({ type: "slot.select", slot: "b" });
    await send({ type: "history.undo" });
    expect(read().slots.b.hasSettings).toBe(false);
    expect(read().slot).toBe("a");
    expect(read().history.undoLabel).toBeNull();
    expect(read().history.redoLabel).toBe("A/B copy");
    await send({ type: "history.redo" });
    expect(read().slots.b.hasSettings).toBe(true);
  });

  it("brings back an overwritten goal, fit and edits when undoing from the other slot", async () => {
    const { send, read } = session();
    await send({ type: "slot.select", slot: "b" });
    await send({ type: "preset.load", id: "pop/balanced" });
    await send(edit);
    const edited = read();
    await send({ type: "slot.select", slot: "a" });
    expect(read().slots.b).toEqual({ hasSettings: true, differs: true, presetId: "pop/balanced" });
    await send({ type: "slot.copy" });
    expect(read().slots.b.differs).toBe(false);
    await send({ type: "history.undo" });
    expect(read().slots.b.differs).toBe(true);
    await send({ type: "slot.select", slot: "b" });
    expect(read().params).toEqual(edited.params);
    expect(read().lastFit).toEqual(edited.lastFit);
    expect(read().preset).toEqual(edited.preset);
    await send({ type: "history.redo" });
    expect(read().preset.id).toBe("house/warm-deep");
  });
});

it.each(["unreadable", "tooShort", "unsupported"])("keeps the goal on %s and clears both fields on retry", async error => {
  const { send, read } = session(`reference=${error}`);
  await send({ type: "reference.choose" });
  expect(read().noticeCode).toBe(`reference.${error}`);
  expect(read().notice).toBeTruthy();
  expect(read().history.undoLabel).toBeNull();
  expect(read().preset.id).toBe("house/warm-deep");
  await send({ type: "reference.choose" });
  expect(read().noticeCode).toBeNull();
  expect(read().notice).toBeNull();
  expect(read().lastFit?.action).toBe("reference");
});
