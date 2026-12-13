// The engine as the browser plays it: every command of the contract answered, the analysis
// simulated (12 s of song heard in 3 s), meters and spectra synthesised from the parameters, so
// dragging an EQ node moves the spectrum here as it would in the plug-in.
import {
  DISPLAY_FREQS,
  LOUDNESS_TARGETS,
  PARAMS,
  PARAM_BY_ID,
  THIRDS,
  type AnalysisResult,
  type Command,
  type CommandResult,
  type EngineState,
  type LastFit,
  type FitStage,
  type Verdict,
  type Meters,
  type ModuleId,
  type NoticeCode,
  type PunchHit,
  type Relisten,
  type Slot,
  type SlotInfo,
  type SpectrumFrame,
  type WarmthBell,
} from "@shared/contract";
import { curveAt, eqOf, eqResponseDb, referenceLevel } from "../../domain/eq";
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
  quietMix?: boolean;
  referenceError?: NoticeCode;
  silent?: boolean;
  standalone?: boolean;
  matching?: boolean;
  missed?: boolean;
  noHit?: boolean;
  bright?: boolean;
  scenario?: string;
  stage?: FitStage;
  breakdown?: boolean;
  /** Start analysed and listening again on its own: a louder part, or a reopened session. */
  relisten?: Relisten;
  /** Freeze time at this many seconds: the screenshots are the same every run. */
  frozen: number | null;
};

export function mockOptionsFromSearch(search: string): MockOptions {
  const q = new URLSearchParams(search);
  const referenceError = Object.keys(messages).find(code => code === `reference.${q.get("reference")}`) as NoticeCode | undefined;
  return {
    analysed: q.get("analysis") === "ready",
    playing: q.get("playing") !== "0",
    preset: q.get("preset") ?? "house/warm-deep",
    compare: q.get("compare") === "1",
    rejectCompare: q.get("compare") === "reject",
    hotMix: q.get("mix") === "hot",
    quietMix: q.get("mix") === "quiet",
    referenceError,
    silent: q.get("signal") === "silent",
    standalone: q.get("standalone") === "1",
    matching: q.get("match") === "pending",
    missed: q.get("match") === "missed",
    noHit: q.get("hit") === "none",
    bright: q.get("presence") === "armed",
    scenario: q.get("case") ?? undefined,
    stage: (["eq", "dynamics", "loudness"] as const).find(id => id === q.get("stage")),
    breakdown: q.get("signal") === "breakdown",
    relisten: (["louder", "restore"] as const).find(id => id === q.get("relisten")),
    frozen: q.has("t") ? Number(q.get("t")) : null,
  };
}

const messages: Record<NoticeCode, string> = {
  "reference.unreadable": "Unreadable reference. Try WAV, AIFF, FLAC or MP3, at least 6 s.",
  "reference.tooShort": "Reference too short. Choose at least 6 s of music.",
  "reference.unsupported": "Unsupported format. Choose WAV, AIFF, FLAC or MP3.",
};

const ANALYSIS_SECONDS = 12;
const SPEED = 4;

// A kick pitches down into a 50 Hz body. Keep the same half-cycle valleys as
// the processor's 1 ms bins so the mock exercises the display's peak follower.
const kickPeaks = Array.from({ length: 150 }, (_, i) => {
  let peak = 0;
  for (let sample = 0; sample < 48; sample++) {
    const ms = i + sample / 48;
    const phase = 2 * Math.PI * (0.05 * ms + 0.9 * (1 - Math.exp(-ms / 9)));
    const shape = (1 - Math.exp(-ms / 1.6)) * (0.35 * Math.exp(-ms / 10) + 0.65 * Math.exp(-ms / 66));
    peak = Math.max(peak, Math.abs(shape * Math.sin(phase)));
  }
  return -5 + 20 * Math.log10(peak);
});

function kickHit(amount: number, sequence: number): PunchHit {
  const inputDb = kickPeaks.slice();
  const outputDb = inputDb.map((db, i) => db + amount * 9 * (1 - Math.exp(-(i + 1))) * Math.exp(-Math.max(0, i - 7) / 14));
  return { inputDb, outputDb, ms: 150, sequence };
}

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

/** WARMTH before a fit, and for a song that needs neither bell (the engine's kFlatWarmth). */
const FLAT_WARMTH: readonly WarmthBell[] = [{ freq: 4600, gain: 0, q: 1.15 }, { freq: 430, gain: 0, q: 1.35 }];
/** What the fit finds on the bright demo master: a loud 4.6 kHz edge to soften and a thin body to lift. */
const BRIGHT_WARMTH: readonly WarmthBell[] = [{ freq: 4600, gain: -2.6, q: 1.15 }, { freq: 430, gain: 2.1, q: 1.35 }];

const MIX = { maxShortTerm: -15.4, integrated: -16.8, truePeak: -1.3, psr: 14.1, correlation: 0.81, side: [-17.5, -12.4, -9.6, -7.1] };

function defaults(): Record<string, number> {
  return Object.fromEntries(PARAMS.map((p) => [p.id, p.default]));
}

function editLabel(id: string) {
  const [, band, field] = /^eq\.(\d)\.(.+)$/.exec(id) ?? [];
  if (band) return `EQ band ${band} ${field === "freq" ? "frequency" : field === "q" ? "Q" : field}`;
  return PARAM_BY_ID.get(id)?.name ?? id;
}

export function createMockEngine(options: MockOptions): Engine {
  const mixReadings = options.quietMix ? { ...MIX, maxShortTerm: -27.8, integrated: -30.4, truePeak: -15.7, psr: 12.1 }
    : options.hotMix ? { ...MIX, maxShortTerm: -6, integrated: -7.4, truePeak: -0.5, psr: 5.5 } : MIX;
  let referenceError = options.referenceError;
  let noticeCode: NoticeCode | null = null;
  const gesture = new Set<string>();
  const listeners: { [E in EngineEventName]: Set<(p: EngineEventMap[E]) => void> } = { state: new Set(), meters: new Set(), spectrum: new Set() };
  const params = defaults();
  let presetId = options.preset;
  let modified = false;
  let phase: EngineState["analysis"]["phase"] = "idle";
  let relisten: Relisten | null = null;
  // A reopened session waits this many ticks for music as loud as its analysis.
  let gateTicks = 0;
  let heard = 0;
  let solvingTicks = 0;
  let result: AnalysisResult | null = null;
  let verdict: Verdict | null = null;
  let gainManual = false;
  let fittedEq = 0;
  let lockedAtFit = false;
  let lastFit: LastFit | null = null;
  let smart: string[] = [];
  const locks: Record<ModuleId, boolean> = { eq: false, punch: false, glue: false, stereo: false, limit: false };
  let slot: "a" | "b" = "a";

  let compare = options.compare;
  let transport = options.playing;
  let playing = transport && !options.silent;
  let glueRef = -12;
  let presenceArmed = false;
  let warmthBells = FLAT_WARMTH;
  let t = options.frozen ?? 0;
  let maxOut = -70;
  let maxIn = -70;
  let heldPeak = -96;
  let punchHit: PunchHit | null = null;
  let lastBeat = -1;
  // Match PluginState's parameter snapshots. The capture and reference file live outside history.
  const snapshot = () => ({ params: { ...params }, presetId, modified, glueRef, presenceArmed, warmthBells, lastFit, verdict, gainManual, fittedEq, lockedAtFit, master: result?.master, louderDb: result?.louderDb });
  type Snapshot = ReturnType<typeof snapshot>;
  const slots: Record<"a" | "b", Snapshot | null> = { a: null, b: null };
  function restore(saved: Snapshot) {
    Object.assign(params, saved.params);
    ({ presetId, modified, glueRef, presenceArmed, warmthBells, lastFit, verdict, gainManual, fittedEq, lockedAtFit } = saved);
    if (result && saved.master) result = { ...result, master: saved.master, louderDb: saved.louderDb ?? 0 };
  }
  function slotInfo(id: Slot): SlotInfo {
    if (slot === id) return { hasSettings: true, differs: false, presetId };
    const other = slots[id];
    if (!other) return { hasSettings: false, differs: false, presetId: null };
    const differs = other.gainManual !== gainManual || other.presetId !== presetId || other.glueRef !== glueRef || other.presenceArmed !== presenceArmed ||
      other.warmthBells !== warmthBells || PARAMS.some(p => params[p.id] !== other.params[p.id]);
    return { hasSettings: true, differs, presetId: other.presetId };
  }
  type Step = { label: string; target: Slot; saved: Snapshot | null; copy: boolean };
  const past: Step[] = [];
  const future: Step[] = [];
  const remember = (label: string, target: Slot = slot) => {
    past.push({ label, target, saved: target === slot ? snapshot() : slots[target], copy: target !== slot });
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
    const matching = !!options.matching || (phase === "ready" && gesture.size > 0);
    const stage = phase === "solving" ? options.stage ?? (solvingTicks > 13 ? "eq" : solvingTicks > 9 ? "dynamics" : "loudness") : null;
    const progress = stage ? { eq: 0.23, dynamics: 0.46, loudness: 0.78 }[stage] : phase === "listening" ? heard / ANALYSIS_SECONDS : 0;
    return {
      version: 1,
      params: { ...params },
      presets: all().map(({ id, family, familyName, name }) => ({ id, family, familyName, name })),
      preset: { id: presetId, modified },
      smart,
      lastFit,
      presenceArmed,
      warmthBells: warmthBells.map((b) => ({ ...b })),
      gainManual,
      analysis: {
        phase,
        progress,
        stage,
        remainingSeconds: stage ? (1 - progress) * 2.6 : null,
        verdict: phase === "ready" && !matching && options.scenario !== "saved" ? verdict : null,
        waiting: phase !== "listening" ? null
          : !playing && transport ? "No signal. Check that audio reaches the master bus."
          : !playing || gateTicks > 0 ? options.standalone ? "Start the demo loop to continue." : "Play the loudest part in your DAW."
          : null,
        matching,
        relisten,
        result,
      },
      target: { tone: p.tone, tolerance: THIRDS.map((_, i) => tolerance(i)), side: p.side },
      locks: { ...locks },
      slot,
      slots: { a: slotInfo("a"), b: slotInfo("b") },
      compare,
      compareGainDb: result ? result.louderDb : 0,
      glueRef,
      latencyMs: 1.79,
      sampleRate: 48000,
      standalone: !!options.standalone,
      playing: transport,
      history: {
        canUndo: past.length > 0, canRedo: future.length > 0,
        undoLabel: past.at(-1)?.label ?? null, redoLabel: future.at(-1)?.label ?? null,
      },
      reference: reference?.name ?? null,
      notice: noticeCode ? messages[noticeCode] : null,
      noticeCode,
    };
  }
  const pushState = () => emit("state", state());

  /** The assistant, simplified: the goal minus the mix at the EQ's own frequencies. */
  function tailor(p: MockPreset, action?: LastFit["action"]) {
    const before = { ...params };
    gainManual = false;
    heldPeak = -96;
    if (!locks.eq) {
      const diff = (f: number) => {
        const d = curveAt(THIRDS, p.tone, f) - curveAt(THIRDS, MIX_TONE, f);
        const v = 0.6 * Math.sign(d) * Math.max(0, Math.abs(d) - 1);
        return Math.round(Math.min(3, Math.max(-4, v)) * 10) / 10;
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
      presenceArmed = !!result && !!options.bright;
      // A goal keeps the WARMTH amount and refits the bells on the capture.
      warmthBells = result && options.bright ? BRIGHT_WARMTH : FLAT_WARMTH;
      params["eq.mix"] = 1;
      params["eq.on"] = 1;
    }
    if (!locks.punch) params["punch.amount"] = Math.round(Math.min(1, p.punch + (result ? 0.05 : 0)) * 100) / 100;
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
      params["limit.target"] = nearestLoudness(p.goal);
    }
    if (result) {
      if (options.scenario === "cap" && !locks.eq) params["eq.2.gain"] = 3;
      if ((options.scenario === "peak" || options.scenario === "stale") && !locks.limit) params["limit.tp"] = 0;
      if (options.missed) params["limit.target"] = 6;
      fittedEq = params["eq.3.gain"] ?? 0;
      lockedAtFit = locks.eq;
      verdict = null;
      solve();
    }
    if (action) {
      const changes: LastFit["changes"] = { eq: [], punch: [], glue: [], stereo: [], limit: [] };
      for (const [id, after] of Object.entries(params)) {
        const previous = before[id];
        if (previous === undefined || previous === after || id === "bypass") continue;
        const [module, band, field] = id.split(".");
        const hz = module === "eq" && field ? params[`eq.${band}.freq`] : undefined;
        changes[module as ModuleId].push({ id, before: previous, after, hz });
      }
      const context = Object.fromEntries(Object.entries(before).filter(([id]) =>
        (id.startsWith("eq.") && id.endsWith(".gain")) || id === "glue.mode" || id === "glue.amount"));
      lastFit = { action, changes, context, gainDb: result ? params["limit.gain"] ?? null : null };
    }
  }

  // Keep the mock capture independent of the playback clock, meter reset and bypass.
  function solve() {
    if (!result) return;
    const fit = verdict?.fit ?? verdict?.master ?? null;
    const target = goal();
    const ceiling = params["limit.ceiling"] ?? -1;
    const missed = options.missed && target === -6;
    const limit = !!params["limit.on"];
    let g = target - (missed ? 1.5 : 0);
    const automatic = Math.round((g - mixReadings.maxShortTerm + (options.quietMix ? 3.8 : 1.9)) * 100) / 100;
    if (!limit) g = mixReadings.maxShortTerm;
    else if (gainManual) g += (params["limit.gain"] ?? 0) - automatic;
    else params["limit.gain"] = automatic;
    const reachableTarget = missed && limit && !gainManual ? -7 : null;
    const soft = options.scenario === "soft" && target > -9;
    const truePeak = limit ? ceiling + (params["limit.tp"] ? (soft ? -2.5 : -0.05) : 0.7) : mixReadings.truePeak;
    const move = (params["eq.3.gain"] ?? 0) - fittedEq;
    const change = Math.round(move * 2);
    const cap = options.scenario === "cap" && params["eq.2.gain"] === 3;
    const sparse = options.scenario === "sparse";
    const off = !params["eq.on"] || !params["eq.mix"];
    const note = cap || sparse || lockedAtFit || off;
    const toneMatch = Math.max(0, Math.min(100, (note ? 76 : 88) - change * 4));
    const worst: Verdict["worst"] = move > 0
      ? { hz: 251, excessDb: 0.9 + move, band: 3, bandGainDb: fittedEq + move, cause: "edit" }
      : note ? { hz: 40, excessDb: -3.2, band: 2, bandGainDb: params["eq.2.gain"] ?? 0,
        cause: off ? "off" : lockedAtFit ? "locked" : cap ? "limit" : "sparse" }
      : toneMatch < 100 ? { hz: 126, excessDb: 0.44, band: 2, bandGainDb: params["eq.2.gain"] ?? 0, cause: "mix" } : null;
    verdict = { master: { maxShortTerm: g, target, truePeak, ceiling, psr: truePeak - g, toneMatch, reachableTarget }, worst, fit };
    result = { ...result, master: { maxShortTerm: g, reached: Math.abs(g - target) <= 0.1 }, louderDb: Math.round((g - mixReadings.maxShortTerm) * 10) / 10 };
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
    tailor(preset(), "analysis");
    modified = false;
  }

  if (options.scenario === "locked") locks.eq = true;
  if (options.stage) {
    tailor(preset());
    phase = "solving";
  } else if (options.analysed) {
    analyse();
    phase = "ready";
    if (options.relisten === "louder") {
      // What the engine does at once: GAIN comes down by the excess, and the capture opens with the 3 s heard.
      remember("Louder part");
      params["limit.gain"] = Math.round(((params["limit.gain"] ?? 0) - 6) * 100) / 100;
      heard = 3;
    } else if (options.relisten) gateTicks = 45;
    if (options.relisten) {
      relisten = options.relisten;
      phase = "listening";
    }
  } else tailor(preset());

  if (options.scenario === "stale") heldPeak = 0.8;

  // 30 Hz: meters, spectra and the analysis clock.
  const noise = (k: number) => Math.sin(t * 2.3 + k * 1.7) * 0.5 + Math.sin(t * 5.1 + k * 0.6) * 0.3;
  const tick = () => {
    if (options.frozen === null) t += 1 / 30;
    if (phase === "listening" && playing && gateTicks > 0) {
      gateTicks--;
      pushState();
    } else if (phase === "listening" && playing) {
      heard = Math.min(ANALYSIS_SECONDS, heard + SPEED / 30);
      if (heard >= ANALYSIS_SECONDS) {
        phase = "solving";
        solvingTicks = 21;
      }
      pushState();
    } else if (phase === "solving" && !options.stage) {
      if (--solvingTicks <= 0) {
        // Listening again belongs to the step that started it.
        if (!relisten) remember("Analysis");
        relisten = null;
        analyse();
        phase = "ready";
      }
      pushState();
    }
    emit("meters", meters());
    emit("spectrum", spectrum());
  };

  function meters(): Meters {
    const beat = Math.floor((t - 0.15) * 2);
    if (!options.noHit && playing && beat >= 0 && beat !== lastBeat) {
      lastBeat = beat;
      const amount = params["punch.on"] ? params["punch.amount"] ?? 0 : 0;
      punchHit = kickHit(amount, (punchHit?.sequence ?? 0) + 1);
    }
    const gainDb = params["limit.gain"] ?? 0;
    const limitOn = (params["limit.on"] ?? 1) >= 0.5;
    const drop = options.breakdown ? 14 : 0;
    const inST = playing ? mixReadings.maxShortTerm - drop - 1.4 + 1.1 * Math.sin(t * 0.7) : -70;
    const inM = playing ? inST + 1.6 * noise(1) : -70;
    const glueGr = playing && (params["glue.on"] ?? 1) >= 0.5 ? (params["glue.amount"] ?? 0) * (1.6 + 1.2 * Math.abs(Math.sin(t * 3.1))) : 0;
    const limitGr = playing && limitOn ? Math.max(0, gainDb - (options.quietMix ? 20.8 : 6.5)) * (0.7 + 0.5 * Math.abs(Math.sin(t * 4.3))) : 0;
    const solvedST = result ? result.master.maxShortTerm - drop - 0.9 + 0.7 * Math.sin(t * 0.7) : inST + (limitOn ? gainDb : 0) - glueGr * 0.6 - limitGr * 0.8 + 0.4;
    const outST = playing ? (compare ? inST + (result?.louderDb ?? 0) : solvedST) : -70;
    const outM = playing ? outST + 1.3 * noise(2) : -70;
    maxIn = Math.max(maxIn, inST);
    maxOut = Math.max(maxOut, playing && result && !compare && !options.breakdown ? result.master.maxShortTerm : outST);
    const ceiling = params["limit.ceiling"] ?? -1;
    if (playing) heldPeak = Math.max(heldPeak, limitOn || compare ? ceiling - 0.15 : mixReadings.truePeak);
    const side = [1, 2, 3, 4].map((b, i) => {
      const s = params[`stereo.${b}`] ?? 0;
      return !compare && (params["stereo.on"] ?? 1) >= 0.5 ? (s <= -12 ? -42 : (mixReadings.side[i] ?? -10) + s) : (mixReadings.side[i] ?? -10);
    });
    return {
      input: { momentary: inM, shortTerm: inST, integrated: playing ? mixReadings.integrated : -70, truePeak: playing ? mixReadings.truePeak : -96, maxShortTerm: maxIn },
      output: { momentary: outM, shortTerm: outST, integrated: playing ? outST - 1.3 : -70, truePeak: heldPeak, maxShortTerm: maxOut },
      punchHit,
      presenceDb: playing && presenceArmed && limitOn && params["eq.on"]
        ? Math.min(1, params["eq.mix"] ?? 1) * (0.85 + 0.6 * Math.sin(t * 3.1)) : 0,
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
    const eq = eqOf(params, warmthBells);
    const gain = (params["limit.on"] ?? 1) >= 0.5 ? (params["limit.gain"] ?? 0) - 5 : 0;
    const base = (f: number) => curveAt(THIRDS, MIX_TONE, f) - (options.breakdown ? (f < 150 ? 30 : 14) : 0) - 30 + (f > 16000 ? -6 * Math.log2(f / 16000) : 0);
    const inputAvg = DISPLAY_FREQS.map((f) => (playing ? base(f) : -120));
    const outputAvg = DISPLAY_FREQS.map((f) => (playing ? base(f) + (compare ? result?.louderDb ?? 0 : eqResponseDb(eq, f) + gain) : -120));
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
    if (["param.set", "compare.set", "slot.select", "history.undo", "history.redo", "meters.reset", "gain.auto"].includes(cmd.type)) heldPeak = -96;
    switch (cmd.type) {
      case "ui.ready":
        break;
      case "param.set":
        if (!(cmd.id in params)) return { ok: false, error: `Unknown parameter ${cmd.id}` };
        if (!gesture.has(cmd.id)) remember(editLabel(cmd.id));
        params[cmd.id] = cmd.value;
        if (cmd.id === "limit.gain" || cmd.id === "limit.target") gainManual = cmd.id === "limit.gain";
        if (options.frozen !== null && cmd.id.startsWith("punch.")) lastBeat = -1;
        modified = true;
        if (!gesture.has(cmd.id) && cmd.id !== "bypass") solve();
        break;
      case "param.gesture":
        if (cmd.begin && !gesture.has(cmd.id)) {
          gesture.add(cmd.id);
          remember(editLabel(cmd.id));
        }
        if (!cmd.begin) {
          gesture.delete(cmd.id);
          solve();
        }
        break;
      case "gain.auto":
        if (gainManual) {
          remember("Auto gain");
          gainManual = false;
          solve();
        }
        break;
      case "analysis.start":
        phase = "listening";
        relisten = null;
        gateTicks = 0;
        heard = 0;
        break;
      case "analysis.cancel":
        phase = result ? "ready" : "idle";
        relisten = null;
        gateTicks = 0;
        break;
      case "preset.load": {
        const p = all().find((x) => x.id === cmd.id);
        if (!p) return { ok: false, error: `Unknown preset ${cmd.id}` };
        const name = p.id === "reference" ? p.name : `${p.familyName} – ${p.name}`;
        remember(`${p.id === presetId ? "Reapply" : "Goal"}: ${name}`);
        tailor(p, p.id === presetId ? "reapply" : "goal");
        presetId = p.id;
        modified = false;
        break;
      }
      case "lock.set":
        locks[cmd.module] = cmd.locked;
        break;
      case "slot.select":
        if (cmd.slot !== slot) {
          slots[slot] = snapshot();
          const there = slots[cmd.slot];
          if (there) restore(there);
          slot = cmd.slot;
        }
        break;
      case "slot.copy": {
        const target = slot === "a" ? "b" : "a";
        if (!slots[target] || slotInfo(target).differs) {
          remember("A/B copy", target);
          slots[target] = snapshot();
        }
        break;
      }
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
        noticeCode = referenceError ?? null;
        referenceError = undefined;
        if (noticeCode) break;
        // The browser has no file chooser to offer the engine: a reference that sounds like a bright club master.
        const base = MOCK_PRESETS.find((p) => p.id === "edm/bright-punchy") ?? (MOCK_PRESETS[0] as MockPreset);
        reference = { ...base, id: "reference", family: "reference", familyName: "Reference", name: "Favourite Club Master" };
        remember("Reference loaded");
        presetId = reference.id;
        tailor(reference, "reference");
        modified = false;
        break;
      }
      case "history.undo":
      case "history.redo": {
        const from = cmd.type === "history.undo" ? past : future;
        const to = cmd.type === "history.undo" ? future : past;
        const back = from.pop();
        if (back) {
          const { target, saved, copy } = back;
          to.push({ label: back.label, target, saved: target === slot ? snapshot() : slots[target], copy });
          if (target !== slot && copy) slots[target] = saved;
          else if (!saved) {
            slots[target] = null;
            slot = slot === "a" ? "b" : "a";
            restore(slots[slot]!);
          } else {
            if (target !== slot) slots[slot] = snapshot();
            slot = target;
            restore(saved);
          }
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
