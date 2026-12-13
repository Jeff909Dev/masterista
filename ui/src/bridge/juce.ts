import { EQ_BANDS, MODULES, EVENT_HOVER, EVENT_METERS, EVENT_SPECTRUM, EVENT_STATE, NATIVE_COMMAND, type Command, type CommandResult, type HostHover } from "@shared/contract";
import type { Engine, EngineEventMap, EngineEventName, Unsubscribe } from "./types";

/**
 * JUCE 8 WebBrowserComponent protocol for the pinned JUCE revision:
 * - JS -> C++: emit `__juce__invoke` {name, params, resultId}; the native function gets `params`.
 * - C++ -> JS: its completion arrives as `__juce__complete` {promiseId, result}.
 * - Events from `emitEventIfBrowserIsVisible(id, payload)` arrive through `backend.addEventListener`.
 */
export type JuceBackend = {
  addEventListener: (eventId: string, fn: (payload: unknown) => void) => unknown;
  removeEventListener: (handle: unknown) => void;
  emitEvent: (eventId: string, payload: unknown) => void;
};

export type JuceGlobal = { backend?: JuceBackend; initialisationData?: Record<string, unknown> };

const TIMEOUT_MS = 5000;
const EVENT_IDS: Record<EngineEventName, string> = { state: EVENT_STATE, meters: EVENT_METERS, spectrum: EVENT_SPECTRUM };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isNumbers = (v: unknown, length?: number) => Array.isArray(v) && (length === undefined || v.length === length) && v.every(isNumber);

/** The C++ side is another program: check the result's shape before trusting it. */
export function parseCommandResult(raw: unknown): CommandResult {
  if (!isRecord(raw) || typeof raw.ok !== "boolean") return { ok: false, error: "The engine sent a malformed result" };
  if (!raw.ok) return { ok: false, error: typeof raw.error === "string" ? raw.error : "Unknown engine error" };
  return { ok: true };
}

const isLoudness = (l: unknown) => isRecord(l) && ["momentary", "shortTerm", "integrated", "truePeak", "maxShortTerm"].every((k) => isNumber(l[k]));

const isOptionalString = (v: unknown) => v === null || typeof v === "string";
const isSlot = (v: unknown) => isRecord(v) && typeof v.hasSettings === "boolean" && typeof v.differs === "boolean" && isOptionalString(v.presetId);
const isFit = (v: unknown) => {
  if (v === null) return true;
  if (!isRecord(v) || typeof v.action !== "string" || !["analysis", "goal", "reapply", "reference"].includes(v.action) ||
    (v.gainDb !== null && !isNumber(v.gainDb))) return false;
  if (v.context !== undefined && (!isRecord(v.context) || Array.isArray(v.context) || !Object.values(v.context).every(isNumber))) return false;
  const changes = v.changes;
  return isRecord(changes) && MODULES.every(module => {
    const rows = changes[module];
    return Array.isArray(rows) && rows.every(row => isRecord(row) && typeof row.id === "string" &&
      row.id.startsWith(`${module}.`) && isNumber(row.before) && isNumber(row.after) && (row.hz === undefined || isNumber(row.hz)));
  });
};

const isMeasurement = (m: unknown) => isRecord(m) && (m.reachableTarget === null || isNumber(m.reachableTarget)) &&
  ["maxShortTerm", "target", "truePeak", "ceiling", "psr", "toneMatch"].every(k => isNumber(m[k]));
function isVerdict(v: unknown) {
  if (v === null) return true;
  if (!isRecord(v) || !isMeasurement(v.master) || !(v.fit === null || isMeasurement(v.fit))) return false;
  const w = v.worst;
  return w === null || (isRecord(w) && isNumber(w.hz) && w.hz > 0 && isNumber(w.excessDb) && isNumber(w.bandGainDb) &&
    isNumber(w.band) && Number.isInteger(w.band) && w.band >= 1 && w.band <= EQ_BANDS &&
    typeof w.cause === "string" && ["edit", "locked", "off", "limit", "sparse", "mix", "balance"].includes(w.cause));
}

/** WARMTH's two bells, the edge cut then the body lift, as the engine fits them. */
const isWarmthBells = (v: unknown) => Array.isArray(v) && v.length === 2 &&
  v.every(b => isRecord(b) && isNumber(b.freq) && b.freq > 0 && isNumber(b.gain) && isNumber(b.q) && b.q > 0);

const isHit = (v: unknown) => v === null || (isRecord(v) && isNumber(v.sequence) && isNumber(v.ms) &&
  v.ms > 0 && isNumbers(v.inputDb, 150) && isNumbers(v.outputDb, 150));

/** Event payload guards: drop what cannot be drawn instead of crashing the view. */
export const EVENT_GUARDS: { [E in EngineEventName]: (p: unknown) => p is EngineEventMap[E] } = {
  state: (p): p is EngineEventMap["state"] =>
    isRecord(p) &&
    p.version === 1 &&
    isRecord(p.params) &&
    Array.isArray(p.presets) &&
    isRecord(p.preset) &&
    typeof p.preset.id === "string" &&
    isRecord(p.analysis) &&
    typeof p.analysis.phase === "string" && isNumber(p.analysis.progress) && isVerdict(p.analysis.verdict) &&
    (p.analysis.stage === null || p.analysis.stage === "eq" || p.analysis.stage === "dynamics" || p.analysis.stage === "loudness") &&
    (p.analysis.remainingSeconds === null || isNumber(p.analysis.remainingSeconds)) &&
    (p.analysis.relisten === null || p.analysis.relisten === "louder" || p.analysis.relisten === "restore") &&
    isRecord(p.target) &&
    isNumbers(p.target.tone, 31) &&
    isRecord(p.locks) && isFit(p.lastFit) &&
    isRecord(p.slots) && isSlot(p.slots.a) && isSlot(p.slots.b) &&
    isRecord(p.history) && isOptionalString(p.history.undoLabel) && isOptionalString(p.history.redoLabel) &&
    typeof p.gainManual === "boolean" && typeof p.presenceArmed === "boolean" && isWarmthBells(p.warmthBells) && isOptionalString(p.noticeCode),
  meters: (p): p is EngineEventMap["meters"] =>
    isRecord(p) && isLoudness(p.input) && isLoudness(p.output) && isRecord(p.gr) && isNumber(p.correlation) && isNumbers(p.side, 4) && isRecord(p.peaks) &&
    isHit(p.punchHit) && isNumber(p.presenceDb),
  spectrum: (p): p is EngineEventMap["spectrum"] =>
    isRecord(p) && isNumbers(p.output, 61) && isNumbers(p.outputAvg, 61) && isNumbers(p.inputAvg, 61) && isNumbers(p.scope),
};

/** Calls `listener` with each mst_hover the editor sends; anything else is dropped. */
export function onHostHover(backend: JuceBackend, listener: (at: HostHover) => void): Unsubscribe {
  const handle = backend.addEventListener(EVENT_HOVER, (p) => {
    if (p === null) listener(null);
    else if (isRecord(p) && isNumber(p.x) && isNumber(p.y)) listener({ x: p.x, y: p.y });
  });
  return () => backend.removeEventListener(handle);
}

export function createJuceEngine(juce: JuceGlobal & { backend: JuceBackend }): Engine {
  const { backend } = juce;
  const pending = new Map<number, (raw: unknown) => void>();
  const handles: unknown[] = [];
  let nextId = 0;

  const completion = backend.addEventListener("__juce__complete", (payload) => {
    if (!isRecord(payload) || typeof payload.promiseId !== "number") return;
    const resolve = pending.get(payload.promiseId);
    if (!resolve) return;
    pending.delete(payload.promiseId);
    resolve(payload.result);
  });

  function send(cmd: Command): Promise<CommandResult> {
    const resultId = nextId++;
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        if (!pending.delete(resultId)) return;
        resolve({ ok: false, error: `The engine did not answer ${cmd.type}` });
      }, TIMEOUT_MS);
      pending.set(resultId, (raw) => {
        clearTimeout(timeout);
        resolve(parseCommandResult(raw));
      });
      backend.emitEvent("__juce__invoke", { name: NATIVE_COMMAND, params: [cmd], resultId });
    });
  }

  function on<E extends EngineEventName>(event: E, listener: (payload: EngineEventMap[E]) => void): Unsubscribe {
    const guard = EVENT_GUARDS[event] as (p: unknown) => p is EngineEventMap[E];
    const handle = backend.addEventListener(EVENT_IDS[event], (payload) => {
      if (guard(payload)) listener(payload);
    });
    handles.push(handle);
    return () => backend.removeEventListener(handle);
  }

  function dispose() {
    backend.removeEventListener(completion);
    handles.splice(0).forEach((h) => backend.removeEventListener(h));
    pending.clear();
  }

  return { kind: "juce", send, on, dispose };
}
