import type { EngineState, Meters, SpectrumFrame } from "@shared/contract";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { connectEngine, type HostWindow } from "../bridge/connect";
import type { Engine, Send } from "../bridge/types";
import { createFeed, type Feed } from "./feed";

export type EngineView = {
  kind: Engine["kind"] | null;
  state: EngineState | null;
  meters: Feed<Meters>;
  spectrum: Feed<SpectrumFrame>;
  send: Send;
};

const NOT_CONNECTED = { ok: false, error: "The engine is not connected yet" } as const;

/**
 * The C++ engine owns the state; this hook only mirrors it. mst_state becomes React state; the
 * 30 Hz events go into feeds the meters and the displays read directly.
 */
export function useEngineConnection(win: HostWindow): EngineView {
  const [state, setState] = useState<EngineState | null>(null);
  const [kind, setKind] = useState<Engine["kind"] | null>(null);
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
      connected.on("state", setState);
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

  const send = useMemo<Send>(() => (cmd) => engineRef.current?.send(cmd) ?? Promise.resolve(NOT_CONNECTED), []);
  return { kind, state, meters, spectrum, send };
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
