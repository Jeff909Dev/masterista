import { REFERENCE_ID, type Command, type EngineState, type Meters, type SpectrumFrame } from "@shared/contract";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { connectEngine, type HostWindow } from "../bridge/connect";
import type { Engine, Send } from "../bridge/types";
import { createFeed, type Feed } from "./feed";

export type EngineView = {
  kind: Engine["kind"] | null;
  state: EngineState | null;
  meters: Feed<Meters>;
  spectrum: Feed<SpectrumFrame>;
  send: Send;
  commandError: string;
  compareError: string;
  compared?: boolean;
  replacement: string;
  dismissReplacement: () => void;
};

const NOT_CONNECTED = { ok: false, error: "The engine is not connected yet" } as const;
const ACTION: Partial<Record<Command["type"], string>> = {
  "history.undo": "undo the last change",
  "history.redo": "redo the change",
  "slot.select": "switch slots",
  "slot.copy": "copy these settings",
  "lock.set": "change the lock",
  "meters.reset": "reset the meters",
  "transport.setPlaying": "switch playback",
  "param.set": "apply the edit",
};

function sameSettings(a: EngineState["params"], b: EngineState["params"]) {
  return a === b || (Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(id => a[id] === b[id]));
}

// Opening the native chooser and starting capture both return before any edits change.
// Only offer undo once the engine applies settings and clears EDITED on the same slot.
export function appliedChange(cmd: Command, before: EngineState, after: EngineState): string {
  const label = after.history.undoLabel;
  if (!label || before.slot !== after.slot || !after.history.canUndo || after.history.canRedo) return "";
  if (cmd.type === "slot.copy") {
    const target = before.slot === "a" ? "b" : "a";
    const old = before.slots[target];
    const next = after.slots[target];
    return (!old.hasSettings || old.differs) && next.hasSettings && !next.differs
      ? `${label} · ${before.slot.toUpperCase()} → ${target.toUpperCase()}` : "";
  }
  if (!before.preset.modified || after.preset.modified || sameSettings(before.params, after.params)) return "";
  const replaced = `${label} · edits replaced`;
  switch (cmd.type) {
    case "preset.load":
      return cmd.id === after.preset.id ? replaced : "";
    case "analysis.start":
      return after.analysis.phase === "solving" || after.analysis.phase === "ready" ? replaced : "";
    case "reference.choose":
    case "reference.file":
      return after.preset.id === REFERENCE_ID ? replaced : "";
    default:
      return "";
  }
}

/**
 * The C++ engine owns the state; this hook only mirrors it. mst_state becomes React state; the
 * 30 Hz events go into feeds the meters and the displays read directly.
 */
export function useEngineConnection(win: HostWindow): EngineView {
  const [state, setState] = useState<EngineState | null>(null);
  const [kind, setKind] = useState<Engine["kind"] | null>(null);
  const [commandError, setCommandError] = useState("");
  const [compareError, setCompareError] = useState("");
  const [compared, setCompared] = useState(false);
  const [replacement, setReplacement] = useState("");
  const pending = useRef<Command | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const meters = useMemo(() => createFeed<Meters>(), []);
  const spectrum = useMemo(() => createFeed<SpectrumFrame>(), []);

  useEffect(() => {
    let disposed = false;
    let engine: Engine | null = null;
    void connectEngine(win).then((connected) => {
      if (disposed) {
        connected.dispose();
        return;
      }
      engine = connected;
      engineRef.current = connected;
      let prev: EngineState | null = null;
      connected.on("state", next => {
        if (prev) {
          // A capture tick sends the entire snapshot. Keep unchanged EQ inputs stable.
          const { params, target } = prev;
          const sameParams = sameSettings(params, next.params);
          const sameTarget = (["tone", "tolerance", "side"] as const).every(k =>
            next.target[k].length === target[k].length && next.target[k].every((v, i) => v === target[k][i]));
          next = { ...next, params: sameParams ? params : next.params, target: sameTarget ? target : next.target };
          if (pending.current && (pending.current.type === "slot.copy" || (prev.preset.modified && !next.preset.modified))) {
            setReplacement(appliedChange(pending.current, prev, next));
            pending.current = null;
          } else if ((!prev.preset.modified && next.preset.modified) || prev.slot !== next.slot || !next.history.canUndo || prev.history.undoLabel !== next.history.undoLabel) {
            setReplacement("");
          }
        }
        if (!next.analysis.verdict || next.slot !== prev?.slot || next.preset.id !== prev?.preset.id)
          setCompared(false);
        if (next.compare && next.analysis.verdict && next.playing) setCompared(true);
        prev = next;
        setState(next);
      });
      connected.on("meters", (m) => meters.push(m));
      connected.on("spectrum", (s) => spectrum.push(s));
      setKind(connected.kind);
      void connected.send({ type: "ui.ready" });
    });
    return () => {
      disposed = true;
      engine?.dispose();
      engineRef.current = null;
    };
  }, [win, meters, spectrum]);

  const send = useMemo<Send>(() => async (cmd) => {
    switch (cmd.type) {
      case "slot.copy": case "preset.load": case "analysis.start": case "reference.choose": case "reference.file":
        pending.current = cmd;
        setReplacement("");
        break;
      case "history.undo": case "history.redo": case "analysis.cancel": case "slot.select":
        pending.current = null;
        setReplacement("");
        break;
      case "gain.auto": case "param.set": case "param.gesture": case "compare.set":
        setReplacement("");
        break;
    }
    const reply = await (engineRef.current?.send(cmd) ?? NOT_CONNECTED);
    if (!reply.ok && pending.current === cmd) pending.current = null;
    if (cmd.type !== "param.gesture") {
      const action = ACTION[cmd.type];
      setCommandError(!reply.ok && action ? `Couldn’t ${action}. Try again.` : "");
      setCompareError(!reply.ok && cmd.type === "compare.set" ? "Couldn’t switch BYPASS. Try again." : "");
    }
    return reply;
  }, []);
  const dismissReplacement = useCallback(() => setReplacement(""), []);
  return { kind, state, meters, spectrum, send, commandError, compareError, compared, replacement, dismissReplacement };
}

export const EngineContext = createContext<EngineView | null>(null);

export function useEngine(): EngineView {
  const view = useContext(EngineContext);
  if (!view) throw new Error("useEngine outside <EngineContext>");
  return view;
}

/** The current state; only rendered once it exists. */
export function useEngineState(): EngineState {
  const { state } = useEngine();
  if (!state) throw new Error("useEngineState before the first state");
  return state;
}

/** Calls `fn` with each value of `feed` while mounted. */
export function useFeed<T>(feed: Feed<T>, fn: (value: T) => void) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useEffect(() => feed.subscribe((v) => latest.current(v)), [feed]);
}
