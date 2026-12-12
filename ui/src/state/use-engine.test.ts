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
  [{ type: "preset.load", id: "house/balanced" }, "Goal applied"],
  [{ type: "preset.load", id: "house/warm-deep" }, "Goal reapplied"],
  [{ type: "reference.choose" }, "Reference applied"],
  [{ type: "analysis.start" }, "Analysis applied"],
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
    expect(appliedChange(command, edited, applied)).toBe(label);
    expect(applied.params[edit.id]).not.toBe(edit.value);
    await send({ type: "history.undo" });
    expect(read().params).toEqual(edited.params);
    expect(read().preset).toEqual(edited.preset);
    expect(read().history.canRedo).toBe(true);
    await send({ type: "history.redo" });
    expect(read().params).toEqual(applied.params);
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
