import { LOUDNESS_TARGETS, type EngineState, type MasterMeasurement, type Meters, type ToneDeviation } from "@shared/contract";
import { freqWithUnit, level, signed } from "./format";

export function goalLufs(state: EngineState): number {
  const index = Math.round(state.params["limit.target"] ?? 3);
  return LOUDNESS_TARGETS[Math.min(LOUDNESS_TARGETS.length - 1, Math.max(0, index))] ?? -9;
}

/** Maximum peak-to-loudness ratio at the selected goal, independent of playback. */
export function peakRoomDb(state: EngineState, ceiling = state.params["limit.ceiling"] ?? -1): number {
  return ceiling - goalLufs(state);
}

/** Live values describe only the monitored signal. A meter reset cannot change the verdict. */
export function liveValues(m: Meters | null) {
  const playing = !!m && m.output.shortTerm > -60;
  return {
    playing,
    loudness: playing ? level(m.output.shortTerm) : "—",
    low: playing ? signed(m.side[0] ?? -60, 0) : "—",
    phase: playing ? signed(m.correlation, 2) : "—",
    reduction: playing ? m.gr.limit.toFixed(1) : "—",
  };
}

export type AdviceAction =
  | { kind: "eq"; label: string; band: number; hz: number }
  | { kind: "set"; label: string; id: string; value: number }
  | { kind: "limit"; label: string };

export type Review = {
  status: string;
  detail: string;
  problem?: boolean;
  action?: AdviceAction;
};

const showLimit = { kind: "limit", label: "SHOW LIMIT" } as const;

function toneAdvice(w: ToneDeviation, state: EngineState): Review {
  const at = freqWithUnit(w.hz);
  const low = w.excessDb < 0;
  const amount = Math.abs(w.excessDb).toFixed(1);
  const change = low ? "lift" : "cut";
  const where = `${at} sits ${amount} dB ${low ? "below" : "above"} range.`;
  const sub = w.hz <= 80 && low;
  const status = "READY · 1 thing to know";
  const action = { kind: "eq", band: w.band, hz: w.hz, label: "SHOW IN EQ" } as const;
  if (state.params["eq.on"] === 0)
    return { status, detail: `EQ is off. ${where} Turn EQ on to hear the correction.`,
      action: { kind: "set", id: "eq.on", value: 1, label: "TURN EQ ON" } };
  if (state.params["eq.mix"] === 0)
    return { status, detail: `EQ AMOUNT is at zero. ${where} Try the full correction.`,
      action: { kind: "set", id: "eq.mix", value: 1, label: "TRY 100%" } };
  switch (w.cause) {
    case "limit":
      return { status, detail: `Auto EQ reached its ${signed(w.bandGainDb, 0)} dB limit near ${at}. ${sub ? "Add sub to the kick or bass in your mix." : `Try a small ${change} there in the mix.`}`, action };
    case "sparse":
      return { status, detail: `The mix has little at ${at}. ${sub ? "Add sub to the kick or bass in your mix." : "Bring up that range in the mix."}`, action };
    case "locked":
      return { status, detail: `EQ was locked. ${where} ${state.locks.eq ? "Unlock EQ, then press REAPPLY." : "Press REAPPLY to fit EQ."}`, action };
    case "off":
      return { status, detail: `${where} EQ isn’t shaping this range. Check ON and AMOUNT.`, action };
    case "edit":
      return { status, detail: `The edit moved ${at} ${amount} dB ${low ? "below" : "above"} range. Try a smaller move.`, action };
    case "mix":
      return { status, detail: `The mix is ${low ? "light" : "strong"} at ${at}. Try a small ${change} on band ${w.band}.`, action };
    case "balance":
      return { status, detail: `${where} Try a small ${change} on band ${w.band}.`, action };
  }
}

function lowerGoal(target: number): AdviceAction {
  const value = LOUDNESS_TARGETS.findLastIndex(lufs => lufs <= target - 2);
  if (value < 0) return showLimit;
  return { kind: "set", id: "limit.target", value, label: `TRY ${level(LOUDNESS_TARGETS[value]!, 0)} LUFS` };
}

const miss = (m: MasterMeasurement) => Math.abs(m.maxShortTerm - m.target);
const overshoot = (m: MasterMeasurement) => Math.max(0, m.truePeak - m.ceiling);

/** Report the dimension that changed. More gain and higher peaks are not inherently better. */
export function editEffect(m: MasterMeasurement, fit: MasterMeasurement): string {
  const peak = overshoot(m) - overshoot(fit);
  if (Math.abs(peak) > 0.1) return peak > 0 ? "Peaks further over ceiling" : "Less peak overshoot";
  if (m.target !== fit.target) return `Goal changed to ${level(m.target, 0)} LUFS`;
  const gap = miss(m) - miss(fit);
  if (Math.abs(gap) > 0.1) return gap < 0 ? "Loudness closer to goal" : "Loudness further from goal";
  if (m.toneMatch !== fit.toneMatch) return m.toneMatch > fit.toneMatch ? "Tone closer to goal" : "Tone further from goal";
  return "Same goal match";
}

/** One priority, from the final capture alone. Never infer distortion from a loudness number. */
export function review(state: EngineState): Review | null {
  const { phase, matching, verdict } = state.analysis;
  if (phase !== "ready" || matching || !verdict) return null;
  const { master: m, worst, fit } = verdict;
  const edited = fit ? editEffect(m, fit) : "";
  if ((state.params["limit.on"] ?? 1) < 0.5) {
    return { status: "LIMIT OFF", detail: "The ceiling is inactive. Turn on LIMIT to match the goal.", problem: true,
      action: { kind: "set", id: "limit.on", value: 1, label: "TURN LIMIT ON" } };
  }
  if (overshoot(m) > 0.1) {
    const tp = (state.params["limit.tp"] ?? 1) >= 0.5;
    return { status: "PEAKS OVER CEILING", problem: true,
      detail: `Peaks exceed ${level(m.ceiling)} dBTP by ${overshoot(m).toFixed(1)} dB. ${tp ? "Lower GAIN in LIMIT." : "TRUE PEAK is off."}`,
      action: tp ? showLimit : { kind: "set", id: "limit.tp", value: 1, label: "ENABLE TRUE PEAK" } };
  }
  if (miss(m) > 0.1) {
    const high = m.maxShortTerm > m.target;
    const manual = !!fit && m.target === fit.target && miss(fit) <= 0.1 && Math.abs(state.params["limit.gain"] ?? 0) < 30;
    const action = manual ? { kind: "set", id: "limit.target", value: LOUDNESS_TARGETS.findIndex(target => target === m.target), label: "MATCH AGAIN" } as const
      : high ? showLimit : lowerGoal(m.target);
    const reason = manual ? "Rematch gain after this edit." : action.kind === "set" ? "A lower goal leaves more room for hits."
      : high ? "Lower GAIN." : "Raise the mix level.";
    return { status: "LOUDNESS OFF TARGET", problem: true, action,
      detail: `The loudest 3 s are ${miss(m).toFixed(1)} dB ${high ? "over" : "under"} ${level(m.target, 0)} LUFS. ${reason}` };
  }
  // An intentional club goal can itself leave less than 6 dB for transients.
  if (m.psr < Math.min(6, m.ceiling - m.target) - 1 && m.target > -14) {
    return { status: "READY · 1 thing to know", detail: `Peaks sit just ${m.psr.toFixed(1)} dB above loudness. A lower goal can give hits more room.`, action: lowerGoal(m.target) };
  }
  if (worst && (m.toneMatch < 80 || Math.abs(worst.excessDb) >= 3)) {
    const advice = toneAdvice(worst, state);
    if (m.toneMatch < 60) return { ...advice, status: edited ? `REVIEW TONE · ${edited}` : "REVIEW TONE" };
    return edited ? { ...advice, status: `READY · ${edited}` } : advice;
  }
  const goal = state.presets.find(p => p.id === state.preset.id);
  const match = goal ? `Matches ${goal.familyName} – ${goal.name}` : "Matches your goal";
  return { status: `MASTER READY · ${edited || match}`, detail: "Press HEAR MATCHED MIX to compare at the same loudness." };
}
