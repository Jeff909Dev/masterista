// The engine as the browser plays it: every command of the contract answered, the analysis
// simulated (12 s of song heard in 3 s), meters and spectra synthesised from the parameters, so
// dragging an EQ node moves the spectrum here as it would in the plug-in.
import {
  DISPLAY_FREQS,
  LOUDNESS_TARGETS,
  PARAMS,
  THIRDS,
  type AnalysisResult,
  type Command,
  type CommandResult,
  type EngineState,
  type Meters,
  type ModuleId,
  type SpectrumFrame,
} from "@shared/contract";
import { bandsOf, curveAt, eqResponseDb, referenceLevel } from "../../domain/eq";
import type { Engine, EngineEventMap, EngineEventName, Unsubscribe } from "../types";
import { MOCK_PRESETS, nearestLoudness, tolerance, type MockPreset } from "./profiles";

export type MockOptions = {
  /** Start with an analysis already made. */
  analysed: boolean;
  /** The song plays (meters move, ANALYZE hears it). */
  playing: boolean;
  preset: string;
  compare: boolean;
  rejectCompare?: boolean;
  hotMix?: boolean;
  unreadableReference?: boolean;
  silent?: boolean;
  standalone?: boolean;
  matching?: boolean;
  missed?: boolean;
  /** Freeze time at this many seconds: the screenshots are the same every run. */
  frozen: number | null;
};

export function mockOptionsFromSearch(search: string): MockOptions {
  const q = new URLSearchParams(search);
  return {
    analysed: q.get("analysis") === "ready",
    playing: q.get("playing") !== "0",
    preset: q.get("preset") ?? "house/warm-deep",
    compare: q.get("compare") === "1",
    rejectCompare: q.get("compare") === "reject",
    hotMix: q.get("mix") === "hot",
    unreadableReference: q.get("reference") === "unreadable",
    silent: q.get("signal") === "silent",
    standalone: q.get("standalone") === "1",
    matching: q.get("match") === "pending",
    missed: q.get("match") === "missed",
    frozen: q.has("t") ? Number(q.get("t")) : null,
  };
}

const ANALYSIS_SECONDS = 12;
const SPEED = 4;

/** The demo mix's balance: heavy around 250 Hz, dull on top, a little light in the sub. */
const MIX_TONE: number[] = (() => {
  const base = MOCK_PRESETS.find((p) => p.id === "house/balanced")?.tone ?? THIRDS.map(() => 0);
  const raw = base.map((v, t) => {
    const f = THIRDS[t] ?? 1000;
    return v + 3.5 * Math.exp(-2.77 * (Math.log2(f / 260) / 1.3) ** 2) - 3.2 * Math.min(1, Math.max(0, Math.log2(f / 5000))) - 2 * Math.exp(-2.77 * (Math.log2(f / 40) / 1) ** 2) + 1.2 * Math.exp(-2.77 * (Math.log2(f / 2500) / 0.8) ** 2);
  });
  const ref = referenceLevel(THIRDS, raw);
  return raw.map((v) => v - ref);
})();

const MIX = { maxShortTerm: -15.4, integrated: -16.8, truePeak: -1.3, psr: 14.1, correlation: 0.81, side: [-17.5, -12.4, -9.6, -7.1] };

function defaults(): Record<string, number> {
  return Object.fromEntries(PARAMS.map((p) => [p.id, p.default]));
}

export function createMockEngine(options: MockOptions): Engine {
  const mixReadings = options.hotMix ? { ...MIX, maxShortTerm: -6, integrated: -7.4, truePeak: -0.5, psr: 5.5 } : MIX;
  let unreadableReference = options.unreadableReference;
  let notice: string | null = null;
  const gesture = new Set<string>();
  const listeners: { [E in EngineEventName]: Set<(p: EngineEventMap[E]) => void> } = { state: new Set(), meters: new Set(), spectrum: new Set() };
  const params = defaults();
  let presetId = options.preset;
  let modified = false;
  let phase: EngineState["analysis"]["phase"] = "idle";
  let heard = 0;
  let solvingTicks = 0;
  let result: AnalysisResult | null = null;
  let smart: string[] = [];
  const locks: Record<ModuleId, boolean> = { eq: false, punch: false, glue: false, stereo: false, limit: false };
  let slot: "a" | "b" = "a";
  const slots: Record<"a" | "b", Record<string, number> | null> = { a: null, b: null };
  let compare = options.compare;
  let transport = options.playing;
  let playing = transport && !options.silent;
  let glueRef = -12;
  let t = options.frozen ?? 0;
  let maxOut = -70;
  let maxIn = -70;
  // Match PluginState's parameter snapshots. The capture and reference file live outside history.
  const snapshot = () => ({ params: { ...params }, presetId, modified, glueRef });
  const past: ReturnType<typeof snapshot>[] = [];
  const future: ReturnType<typeof snapshot>[] = [];
  const remember = () => {
    past.push(snapshot());
    if (past.length > 64) past.shift();
    future.length = 0;
  };
  let reference: MockPreset | null = null;

  const all = () => (reference ? [reference, ...MOCK_PRESETS] : MOCK_PRESETS);
  const preset = () => all().find((p) => p.id === presetId) ?? (MOCK_PRESETS[0] as MockPreset);
  const goal = () => LOUDNESS_TARGETS[Math.round(params["limit.target"] ?? 3)] ?? -9;

  function emit<E extends EngineEventName>(event: E, payload: EngineEventMap[E]) {
    (listeners[event] as Set<(p: EngineEventMap[E]) => void>).forEach((fn) => fn(payload));
  }

  function state(): EngineState {
    const p = preset();
    return {
      version: 1,
      params: { ...params },
      presets: all().map(({ id, family, familyName, name }) => ({ id, family, familyName, name })),
      preset: { id: presetId, modified },
      smart,
      analysis: {
        phase,
        progress: phase === "listening" ? heard / ANALYSIS_SECONDS : phase === "solving" ? 0.5 : 0,
        waiting: phase === "listening" && !playing
          ? transport ? "No signal. Check that audio reaches the master bus." : options.standalone ? "Press play to start the demo loop." : "Press play in your DAW"
          : null,
        matching: !!options.matching,
        result,
      },
      target: { tone: p.tone, tolerance: THIRDS.map((_, i) => tolerance(i)), side: p.side },
      locks: { ...locks },
      slot,
      compare,
      compareGainDb: result ? result.louderDb : 0,
      glueRef,
      latencyMs: 1.79,
      sampleRate: 48000,
      standalone: !!options.standalone,
      playing: transport,
      history: { canUndo: past.length > 0, canRedo: future.length > 0 },
      reference: reference?.name ?? null,
      notice,
    };
  }
  const pushState = () => emit("state", state());

  /** The assistant, simplified: the goal minus the mix at the EQ's own frequencies. */
  function tailor(p: MockPreset) {
    if (!locks.eq) {
      const diff = (f: number) => {
        const d = curveAt(THIRDS, p.tone, f) - curveAt(THIRDS, MIX_TONE, f);
        const v = 0.6 * Math.sign(d) * Math.max(0, Math.abs(d) - 1);
        return Math.round(Math.min(4, Math.max(-6, v)) * 10) / 10;
      };
      const set = (n: number, freq: number, gain: number, q: number) => {
        params[`eq.${n}.on`] = 1;
        params[`eq.${n}.freq`] = freq;
        params[`eq.${n}.gain`] = gain;
        params[`eq.${n}.q`] = q;
      };
      set(1, 20, 0, 0.7);
      set(2, 80, result ? diff(55) : 0, 0.7);
      set(3, 260, result ? diff(260) : 0, 1.1);
      set(4, 900, result ? diff(900) : 0, 1);
      set(5, 2500, result ? diff(2500) : 0, 1.4);
      set(6, 5200, result ? diff(5200) : 0, 1);
      set(7, 10000, result ? diff(12000) : 0, 0.7);
      params["eq.mix"] = 1;
      params["eq.on"] = 1;
    }
    if (!locks.punch) params["punch.amount"] = Math.round(Math.min(1, p.punch + 0.05) * 100) / 100;
    if (!locks.glue) {
      params["glue.mode"] = p.glueMode;
      params["glue.amount"] = Math.round(Math.min(1, 0.18 + p.glueGr * 0.12) * 100) / 100;
      glueRef = -13.2;
    }
    if (!locks.stereo)
      p.side.forEach((s, i) => {
        params[`stereo.${i + 1}`] = s === null ? 0 : s <= -50 ? -12 : Math.round(Math.min(i < 2 ? 0 : 4, Math.max(i < 2 ? -8 : -6, 0.7 * (s - (mixReadings.side[i] ?? 0)))) * 2) / 2;
      });
    if (!locks.limit) {
      params["limit.drive"] = Math.round(p.drive * 100) / 100;
      params["limit.ceiling"] = p.ceiling;
      params["limit.tp"] = 1;
      params["limit.target"] = nearestLoudness(p.loudness);
    }
    if (result) solve();
  }

  function solve() {
    if (!result) return;
    const g = goal() - (options.missed ? 1.5 : 0);
    params["limit.gain"] = Math.round((g - mixReadings.maxShortTerm + 1.9) * 100) / 100;
    result = { ...result, master: { maxShortTerm: g, reached: !options.missed }, louderDb: Math.round((g - mixReadings.maxShortTerm) * 10) / 10 };
  }

  function analyse() {
    result = {
      input: { ...mixReadings, side: [...mixReadings.side] },
      tone: MIX_TONE,
      master: { maxShortTerm: goal(), reached: true },
      louderDb: 0,
      seconds: ANALYSIS_SECONDS,
    };
    smart = ["house/warm-deep", "tech-house/subby-heavy", "house/balanced", "techno/warm-deep", "edm/subby-heavy", "hip-hop/warm-deep", "tech-house/balanced", "streaming/warm-deep", "pop/smooth-polished", "techno/balanced"];
    tailor(preset());
    modified = false;
  }

  if (options.analysed) {
    analyse();
    phase = "ready";
  } else tailor(preset());

  // 30 Hz: meters, spectra and the analysis clock.
  const noise = (k: number) => Math.sin(t * 2.3 + k * 1.7) * 0.5 + Math.sin(t * 5.1 + k * 0.6) * 0.3;
  const tick = () => {
    if (options.frozen === null) t += 1 / 30;
    if (phase === "listening" && playing) {
      heard = Math.min(ANALYSIS_SECONDS, heard + SPEED / 30);
      if (heard >= ANALYSIS_SECONDS) {
        phase = "solving";
        solvingTicks = 21;
      }
      pushState();
    } else if (phase === "solving" && --solvingTicks <= 0) {
      remember();
      analyse();
      phase = "ready";
      pushState();
    }
    emit("meters", meters());
    emit("spectrum", spectrum());
  };

  function meters(): Meters {
    const gainDb = params["limit.gain"] ?? 0;
    const limitOn = (params["limit.on"] ?? 1) >= 0.5;
    const inST = playing ? mixReadings.maxShortTerm - 1.4 + 1.1 * Math.sin(t * 0.7) : -70;
    const inM = playing ? inST + 1.6 * noise(1) : -70;
    const glueGr = playing && (params["glue.on"] ?? 1) >= 0.5 ? (params["glue.amount"] ?? 0) * (1.6 + 1.2 * Math.abs(Math.sin(t * 3.1))) : 0;
    const limitGr = playing && limitOn ? Math.max(0, gainDb - 6.5) * (0.7 + 0.5 * Math.abs(Math.sin(t * 4.3))) : 0;
    const solvedST = result ? result.master.maxShortTerm - 0.9 + 0.7 * Math.sin(t * 0.7) : inST + (limitOn ? gainDb : 0) - glueGr * 0.6 - limitGr * 0.8 + 0.4;
    const outST = playing ? (compare ? inST + (result?.louderDb ?? 0) : solvedST) : -70;
    const outM = playing ? outST + 1.3 * noise(2) : -70;
    maxIn = Math.max(maxIn, inST);
    maxOut = Math.max(maxOut, playing && result && !compare ? result.master.maxShortTerm : outST);
    const ceiling = params["limit.ceiling"] ?? -1;
    const side = [1, 2, 3, 4].map((b, i) => {
      const s = params[`stereo.${b}`] ?? 0;
      return !compare && (params["stereo.on"] ?? 1) >= 0.5 ? (s <= -12 ? -42 : (mixReadings.side[i] ?? -10) + s) : (mixReadings.side[i] ?? -10);
    });
    return {
      input: { momentary: inM, shortTerm: inST, integrated: playing ? mixReadings.integrated : -70, truePeak: playing ? mixReadings.truePeak : -96, maxShortTerm: maxIn },
      output: { momentary: outM, shortTerm: outST, integrated: playing ? outST - 1.3 : -70, truePeak: playing ? (limitOn ? ceiling - 0.15 : -1) : -96, maxShortTerm: maxOut },
      gr: { glue: glueGr, limit: limitGr, punch: playing ? Math.abs(params["punch.amount"] ?? 0) * 4 * Math.abs(Math.sin(t * 8.2)) : 0 },
      correlation: playing ? 0.82 + 0.06 * noise(3) : 1,
      side: side.map((s) => (playing ? s + 0.8 * noise(4) : -60)),
      peaks: {
        input: playing ? [mixReadings.truePeak - 2 + noise(5), mixReadings.truePeak - 2.3 + noise(6)] : [-96, -96],
        output: playing ? [ceiling - 0.4 - 0.6 * Math.abs(noise(7)), ceiling - 0.5 - 0.6 * Math.abs(noise(8))] : [-96, -96],
      },
    };
  }

  function spectrum(): SpectrumFrame {
    const bands = bandsOf(params);
    const eqOn = (params["eq.on"] ?? 1) >= 0.5;
    const mix = params["eq.mix"] ?? 1;
    const gain = (params["limit.on"] ?? 1) >= 0.5 ? (params["limit.gain"] ?? 0) - 5 : 0;
    const base = (f: number) => curveAt(THIRDS, MIX_TONE, f) - 30 + (f > 16000 ? -6 * Math.log2(f / 16000) : 0);
    const inputAvg = DISPLAY_FREQS.map((f) => (playing ? base(f) : -120));
    const outputAvg = DISPLAY_FREQS.map((f) => (playing ? base(f) + (compare ? result?.louderDb ?? 0 : eqResponseDb(bands, mix, eqOn, f) + gain) : -120));
    const output = outputAvg.map((v, i) => (playing ? v + 1.6 * Math.sin(t * 6 + i * 0.35) + 0.8 * Math.sin(t * 2.1 + i * 0.9) - 0.8 : -120));
    const scope: number[] = [];
    for (let i = 0; i < 128; i++) {
      const a = Math.sin(t * 40 + i * 0.37) * 0.5 + Math.sin(i * 1.13 + t * 13) * 0.25;
      const s = Math.sin(t * 29 + i * 0.71) * 0.18 + Math.sin(i * 2.9) * 0.08;
      scope.push(playing ? a * 0.8 : 0, playing ? s : 0);
    }
    return { output, outputAvg, inputAvg, scope };
  }

  const timer = setInterval(tick, 1000 / 30);
  queueMicrotask(tick);

  async function send(cmd: Command): Promise<CommandResult> {
    switch (cmd.type) {
      case "ui.ready":
        break;
      case "param.set":
        if (!(cmd.id in params)) return { ok: false, error: `Unknown parameter ${cmd.id}` };
        if (!gesture.has(cmd.id)) remember();
        params[cmd.id] = cmd.value;
        modified = true;
        if (cmd.id === "limit.target") solve();
        break;
      case "param.gesture":
        if (cmd.begin && !gesture.has(cmd.id)) {
          gesture.add(cmd.id);
          remember();
        }
        if (!cmd.begin) {
          gesture.delete(cmd.id);
          solve();
        }
        break;
      case "analysis.start":
        phase = "listening";
        heard = 0;
        break;
      case "analysis.cancel":
        phase = result ? "ready" : "idle";
        break;
      case "preset.load": {
        const p = all().find((x) => x.id === cmd.id);
        if (!p) return { ok: false, error: `Unknown preset ${cmd.id}` };
        remember();
        presetId = p.id;
        tailor(p);
        modified = false;
        break;
      }
      case "lock.set":
        locks[cmd.module] = cmd.locked;
        break;
      case "slot.select":
        if (cmd.slot !== slot) {
          slots[slot] = { ...params };
          const there = slots[cmd.slot];
          if (there) Object.assign(params, there);
          slot = cmd.slot;
        }
        break;
      case "slot.copy":
        slots[slot === "a" ? "b" : "a"] = { ...params };
        break;
      case "compare.set":
        if (options.rejectCompare) return { ok: false, error: "Comparison unavailable" };
        compare = cmd.on;
        break;
      case "meters.reset":
        maxIn = maxOut = -70;
        break;
      case "transport.setPlaying":
        transport = cmd.playing;
        playing = transport && !options.silent;
        break;
      case "reference.choose":
      case "reference.file": {
        if (unreadableReference) {
          unreadableReference = false;
          notice = "That file could not be read as a song (WAV, AIFF, FLAC or MP3, 6 s or longer)";
          break;
        }
        notice = null;
        // The browser has no file chooser to offer the engine: a reference that sounds like a bright club master.
        const base = MOCK_PRESETS.find((p) => p.id === "edm/bright-punchy") ?? (MOCK_PRESETS[0] as MockPreset);
        reference = { ...base, id: "reference", family: "reference", familyName: "Reference", name: "Favourite Club Master" };
        remember();
        presetId = reference.id;
        tailor(reference);
        modified = false;
        break;
      }
      case "history.undo":
      case "history.redo": {
        const from = cmd.type === "history.undo" ? past : future;
        const to = cmd.type === "history.undo" ? future : past;
        const back = from.pop();
        if (back) {
          to.push(snapshot());
          Object.assign(params, back.params);
          presetId = back.presetId;
          modified = back.modified;
          glueRef = back.glueRef;
        }
        break;
      }
    }
    pushState();
    return { ok: true };
  }

  function on<E extends EngineEventName>(event: E, listener: (payload: EngineEventMap[E]) => void): Unsubscribe {
    (listeners[event] as Set<(p: EngineEventMap[E]) => void>).add(listener);
    if (event === "state") queueMicrotask(pushState);
    return () => (listeners[event] as Set<(p: EngineEventMap[E]) => void>).delete(listener);
  }

  return {
    kind: "mock",
    send,
    on,
    dispose: () => clearInterval(timer),
  };
}
