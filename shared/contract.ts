// The contract between the engine (C++) and the page (React). The single source of truth: types,
// the host parameters and their ranges, the commands, the events. plugin/src/domain/Params.cpp and
// plugin/src/bridge/Contract.cpp mirror it by hand; read this file before changing either side.

/** JS -> C++: one native function. C++ -> JS: three events. */
export const NATIVE_COMMAND = "mst_command";
export const EVENT_STATE = "mst_state";
export const EVENT_METERS = "mst_meters";
export const EVENT_SPECTRUM = "mst_spectrum";
export const EVENT_HOVER = "mst_hover";

// ---------------------------------------------------------------------------------------------
// Host parameters. PARAMS is the host's order: append only, never reorder or rename an id.

export type ParamKind = "bool" | "float" | "choice";

export type ParamSpec = {
  id: string;
  name: string;
  kind: ParamKind;
  min: number;
  max: number;
  default: number;
  /** Plain-value step; 0 = continuous. */
  step: number;
  /** A knob's skew: the value at its middle (float only). */
  centre?: number;
  choices?: readonly string[];
};

export const EQ_BANDS = 7;
/** Band types, fixed: LOW CUT, LOW SHELF, four BELLs, HIGH SHELF. */
export const BAND_TYPES = ["lowCut", "lowShelf", "bell", "bell", "bell", "bell", "highShelf"] as const;
export type BandType = (typeof BAND_TYPES)[number];
export const BAND_DEFAULT_FREQ = [20, 100, 250, 800, 2500, 5000, 10000] as const;

/** One of WARMTH's bells at full amount: the edge cut near 4.6 kHz, then the body lift near 350-430 Hz. */
export type WarmthBell = { freq: number; gain: number; q: number };

export const STEREO_BANDS = ["LOW", "LOW MID", "HIGH MID", "HIGH"] as const;
export const STEREO_SPLITS = [150, 600, 3000] as const;
/** At or below this a stereo band is MONO. */
export const SIDE_MONO_DB = -12;
export const SIDE_MAX_DB = 8;

export const GLUE_MODES = ["light", "dynamic", "tight"] as const;
export type GlueMode = (typeof GLUE_MODES)[number];
export const GLUE_MODE_LABELS: Record<GlueMode, string> = { light: "LIGHT", dynamic: "DYNAMIC", tight: "TIGHT" };

/** The loudest 3 s of the master, LUFS short-term: the LIMIT row's nodes. */
export const LOUDNESS_TARGETS = [-14, -12, -10, -9, -8, -7, -6] as const;

export const MODULES = ["eq", "punch", "glue", "stereo", "limit"] as const;
export type ModuleId = (typeof MODULES)[number];
export const MODULE_LABELS: Record<ModuleId, string> = { eq: "EQ", punch: "PUNCH", glue: "GLUE", stereo: "STEREO", limit: "LIMIT" };

const eqBand = (n: number): ParamSpec[] => {
  const shaped = BAND_TYPES[n - 1] !== "lowCut";
  return [
    { id: `eq.${n}.on`, name: `EQ ${n} On`, kind: "bool", min: 0, max: 1, default: 1, step: 1 },
    { id: `eq.${n}.freq`, name: `EQ ${n} Frequency`, kind: "float", min: 20, max: 20000, default: BAND_DEFAULT_FREQ[n - 1] ?? 1000, step: 0, centre: 632 },
    // The low cut has no gain; it keeps the parameter so every band has the same four.
    { id: `eq.${n}.gain`, name: shaped ? `EQ ${n} Gain` : `EQ ${n} Gain (unused)`, kind: "float", min: -12, max: 12, default: 0, step: 0 },
    { id: `eq.${n}.q`, name: `EQ ${n} Q`, kind: "float", min: 0.3, max: 6, default: n === 1 || n === 2 || n === 7 ? 0.7 : 1, step: 0, centre: 1.34 },
  ];
};

export const PARAMS: readonly ParamSpec[] = [
  { id: "bypass", name: "Bypass", kind: "bool", min: 0, max: 1, default: 0, step: 1 },
  { id: "eq.on", name: "EQ On", kind: "bool", min: 0, max: 1, default: 1, step: 1 },
  { id: "eq.mix", name: "EQ Amount", kind: "float", min: 0, max: 1.5, default: 1, step: 0 },
  ...Array.from({ length: EQ_BANDS }, (_, i) => eqBand(i + 1)).flat(),
  { id: "punch.on", name: "Punch On", kind: "bool", min: 0, max: 1, default: 1, step: 1 },
  { id: "punch.amount", name: "Punch", kind: "float", min: -1, max: 1, default: 0, step: 0 },
  { id: "glue.on", name: "Glue On", kind: "bool", min: 0, max: 1, default: 1, step: 1 },
  { id: "glue.mode", name: "Glue Mode", kind: "choice", min: 0, max: 2, default: 0, step: 1, choices: GLUE_MODES },
  { id: "glue.amount", name: "Glue", kind: "float", min: 0, max: 1, default: 0, step: 0 },
  { id: "glue.schp", name: "Glue Sidechain HP", kind: "bool", min: 0, max: 1, default: 1, step: 1 },
  { id: "stereo.on", name: "Stereo On", kind: "bool", min: 0, max: 1, default: 1, step: 1 },
  ...STEREO_BANDS.map((name, i): ParamSpec => ({
    id: `stereo.${i + 1}`,
    name: `Width ${name.toLowerCase()}`,
    kind: "float",
    min: SIDE_MONO_DB,
    max: SIDE_MAX_DB,
    default: 0,
    step: 0,
  })),
  { id: "limit.on", name: "Limit On", kind: "bool", min: 0, max: 1, default: 1, step: 1 },
  { id: "limit.gain", name: "Gain", kind: "float", min: -12, max: 30, default: 0, step: 0 },
  { id: "limit.drive", name: "Drive", kind: "float", min: 0, max: 1, default: 0, step: 0 },
  { id: "limit.ceiling", name: "Ceiling", kind: "float", min: -3, max: 0, default: -1, step: 0.1 },
  { id: "limit.tp", name: "True Peak", kind: "bool", min: 0, max: 1, default: 1, step: 1 },
  { id: "limit.target", name: "Loudness", kind: "choice", min: 0, max: LOUDNESS_TARGETS.length - 1, default: 3, step: 1, choices: LOUDNESS_TARGETS.map(String) },
  // WARMTH scales the two bells the assistant fits before the EQ (EngineState.warmthBells). 0 is flat.
  { id: "eq.warmth", name: "Warmth", kind: "float", min: 0, max: 1, default: 0, step: 0 },
];

export type ParamId = string;
export const PARAM_BY_ID: ReadonlyMap<ParamId, ParamSpec> = new Map(PARAMS.map((p) => [p.id, p]));

// ---------------------------------------------------------------------------------------------
// Presets: goals the assistant tailors to the song (shared/profiles.json).

export type PresetInfo = { id: string; family: string; familyName: string; name: string };
/** The one goal made from a reference track. */
export const REFERENCE_ID = "reference";

// ---------------------------------------------------------------------------------------------
// The engine's state, sent whole on ui.ready and whenever it changes (at most 30 Hz).

export type AnalysisPhase = "idle" | "listening" | "solving" | "ready";
/** Why it listens without ANALYZE: music louder than the capture (AUTO's gain is lowered meanwhile),
 *  or a reopened session, whose audio is not saved, that needs the song before it can solve. */
export type Relisten = "louder" | "restore";

export type AnalysisResult = {
  /** The section as it came in. */
  input: { maxShortTerm: number; integrated: number; truePeak: number; psr: number; correlation: number; side: number[] };
  /** Its balance, dB per third (normalised), on THIRDS. */
  tone: number[];
  /** What the master of this section measures with the current settings, and how much louder it is. */
  master: { maxShortTerm: number; reached: boolean };
  louderDb: number;
  seconds: number;
};

export type MasterMeasurement = {
  maxShortTerm: number;
  target: number;
  truePeak: number;
  ceiling: number;
  psr: number;
  /** Percentage of the captured master's tonal balance inside the goal's range. */
  toneMatch: number;
  /** Nearest lower goal verified by rendering it on the capture, only on an AUTO miss. */
  reachableTarget: number | null;
};

export type ToneDeviation = {
  hz: number;
  /** Signed dB outside the goal's tolerance. */
  excessDb: number;
  /** One-based EQ control to inspect. */
  band: number;
  bandGainDb: number;
  cause: "edit" | "locked" | "off" | "limit" | "sparse" | "mix" | "balance";
};

export type Verdict = {
  master: MasterMeasurement;
  worst: ToneDeviation | null;
  /** Frozen assistant settings measured on this same capture. Only present after edits. */
  fit: MasterMeasurement | null;
};

export type FitStage = "eq" | "dynamics" | "loudness";

export type Analysis = {
  phase: AnalysisPhase;
  /** Only a settled render of the current capture can carry a verdict. */
  verdict: Verdict | null;
  stage: FitStage | null;
  remainingSeconds: number | null;
  /** Fraction heard or estimated fraction of the fit completed, 0..1. */
  progress: number;
  /** Why it is waiting, if it is: "Press play" while nothing comes in. */
  waiting: string | null;
  /** The loudness is being solved again after an edit (quietly, beside the result). */
  matching: boolean;
  relisten: Relisten | null;
  result: AnalysisResult | null;
};

export type FitChange = {
  id: ParamId;
  before: number;
  after: number;
  /** EQ band frequency at the time of the fit, even if it did not move. */
  hz?: number;
};

export type LastFit = {
  action: "analysis" | "goal" | "reapply" | "reference";
  changes: Record<ModuleId, FitChange[]>;
  /** EQ gains and GLUE mode/amount paired with other moves, frozen at fit time. */
  context?: Record<ParamId, number>;
  /** Solved LIMIT gain, including a solve which kept the previous gain. */
  gainDb: number | null;
};

export type Slot = "a" | "b";
export type SlotInfo = { hasSettings: boolean; differs: boolean; presetId: string | null };

export type NoticeCode = "reference.unreadable" | "reference.tooShort" | "reference.unsupported";

export type EngineState = {
  version: 1;
  params: Record<ParamId, number>;
  presets: PresetInfo[];
  preset: { id: string; modified: boolean };
  /** The ten presets that suit the analysed song best, most fitting first. Empty before ANALYZE. */
  smart: string[];
  analysis: Analysis;
  lastFit: LastFit | null;
  /** Assistant-armed 4.2 kHz bell. EQ, AMOUNT and LIMIT determine whether it sounds. */
  presenceArmed: boolean;
  /** The two bells the assistant fitted for WARMTH, before the EQ: what params["eq.warmth"] = 1 plays.
   *  Gain 0 until a fit finds an edge to soften or a body to lift; the knob scales their gain. */
  warmthBells: WarmthBell[];
  /** GAIN belongs to the producer until AUTO or a new fit/goal. */
  gainManual: boolean;
  /** The current goal's tonal target, dB per third (normalised), and its tolerance either side. */
  target: { tone: number[]; tolerance: number[]; side: (number | null)[] };
  locks: Record<ModuleId, boolean>;
  slot: Slot;
  slots: Record<Slot, SlotInfo>;
  /** Level-matched bypass: the original mix at the master's loudness. */
  compare: boolean;
  compareGainDb: number;
  /** The glue's reference level (dB) and what LIMIT's gain is solved for. */
  glueRef: number;
  latencyMs: number;
  sampleRate: number;
  standalone: boolean;
  playing: boolean;
  history: { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null };
  /** The loaded reference track's name (its goal's id is "reference"), or null. */
  reference: string | null;
  /** A problem to say, such as a reference file that is not a song. */
  notice: string | null;
  noticeCode: NoticeCode | null;
};

export const ANALYSIS_SECONDS = 12;

/** Third-octave centres, 1000 * 10^(k/10), k = -17..13. */
export const THIRDS: readonly number[] = Array.from({ length: 31 }, (_, i) => 1000 * 10 ** ((i - 17) / 10));
/** The live display's bins: sixths of an octave from 20 Hz. */
export const DISPLAY_FREQS: readonly number[] = Array.from({ length: 61 }, (_, i) => 20 * 2 ** (i / 6));

// ---------------------------------------------------------------------------------------------
// 30 Hz events.

export type Loudness = { momentary: number; shortTerm: number; integrated: number; truePeak: number; maxShortTerm: number };

/** Latest complete PUNCH envelope. Each bin is a linked peak in dBFS over one millisecond. */
export type PunchHit = { inputDb: number[]; outputDb: number[]; ms: number; sequence: number };

export type Meters = {
  punchHit: PunchHit | null;
  /** Instantaneous high-mid reduction in dB, positive, 0 to 1.5. */
  presenceDb: number;
  input: Loudness;
  /** True peak holds from the last chain change or reset. Max short-term holds from reset. */
  output: Loudness;
  /** Deepest reductions since the last tick, dB (positive). */
  gr: { glue: number; limit: number; punch: number };
  /** Output correlation over the last 300 ms, -1..1. */
  correlation: number;
  /** Output side minus mid per stereo band, dB. */
  side: number[];
  /** Peak level per channel since the last tick, dBFS, for the IN and OUT bars. */
  peaks: { input: [number, number]; output: [number, number] };
};

export type SpectrumFrame = {
  /** Output, dB per third on DISPLAY_FREQS: live (fast) and long-term (slow). */
  output: number[];
  outputAvg: number[];
  /** Input, long-term. */
  inputAvg: number[];
  /** Recent output (mid, side) pairs for the stereo scope, interleaved, -1..1. */
  scope: number[];
};

export type HostHover = { x: number; y: number } | null;

// ---------------------------------------------------------------------------------------------
// Commands. Every one resolves; a rejected one says why.

export type Command =
  | { type: "ui.ready" }
  | { type: "param.set"; id: ParamId; value: number }
  | { type: "param.gesture"; id: ParamId; begin: boolean }
  | { type: "gain.auto" }
  | { type: "analysis.start" }
  | { type: "analysis.cancel" }
  | { type: "preset.load"; id: string }
  | { type: "lock.set"; module: ModuleId; locked: boolean }
  | { type: "slot.select"; slot: Slot }
  | { type: "slot.copy" }
  | { type: "compare.set"; on: boolean }
  | { type: "meters.reset" }
  | { type: "transport.setPlaying"; playing: boolean }
  /** The editor opens a file chooser; the chosen file becomes reference.file. */
  | { type: "reference.choose" }
  | { type: "reference.file"; path: string }
  | { type: "history.undo" }
  | { type: "history.redo" };

export type CommandResult = { ok: true } | { ok: false; error: string };
