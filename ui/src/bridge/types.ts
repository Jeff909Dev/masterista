import type { Command, CommandResult, EngineState, Meters, SpectrumFrame } from "@shared/contract";

/** The three C++ -> JS events, keyed by the name the UI uses. */
export type EngineEventMap = {
  state: EngineState;
  meters: Meters;
  spectrum: SpectrumFrame;
};

export type EngineEventName = keyof EngineEventMap;
export type Unsubscribe = () => void;
/** Every command resolves, never rejects. */
export type Send = (cmd: Command) => Promise<CommandResult>;

/** What the UI talks to: the JUCE backend inside the plug-in (juce.ts) or the in-browser mock (mock/). */
export interface Engine {
  readonly kind: "juce" | "mock";
  send: Send;
  on<E extends EngineEventName>(event: E, listener: (payload: EngineEventMap[E]) => void): Unsubscribe;
  dispose(): void;
}
