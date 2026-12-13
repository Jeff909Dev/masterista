import { LOUDNESS_TARGETS, PARAM_BY_ID, type EngineState, type MasterMeasurement, type Meters, type ToneDeviation } from "@shared/contract";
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
  | { kind: "auto"; label: string }
  | { kind: "eq"; label: string; band: number; hz: number }
  | { kind: "set"; label: string; id: string; value: number }
  | { kind: "limit"; label: string };

export type Review = {
  status: string;
  detail: string;
  problem?: boolean;
  quiet?: boolean;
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

function morePeakRoom(target: number): AdviceAction {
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

export function limitOff(state: EngineState): Review {
  const gain = state.params["limit.gain"] ?? 0;
  const effect = gain > 0 ? "quieter" : "louder";
  return {
    status: "LIMIT OFF · No gain or ceiling",
    detail: gain === 0 ? "Peaks are uncapped. Turn LIMIT on to protect the output."
      : `Peaks are uncapped. Bypassing ${signed(gain)} dB of gain makes the master ${effect}.`,
    action: { kind: "set", id: "limit.on", value: 1, label: "TURN LIMIT ON" },
  };
}

export function quietInput(state: EngineState) {
  const levelIn = state.analysis.result?.input.maxShortTerm;
  return levelIn != null && levelIn < -20 && levelIn > -70 && (state.params["limit.gain"] ?? 0) > 0;
}

/** AUTO stopped under the goal before the top of GAIN: past that point more gain only adds limiting. */
export function stoppedShort(state: EngineState) {
  const m = state.analysis.verdict?.master;
  return !!m && !state.gainManual && m.maxShortTerm < m.target - 0.1
    && (state.params["limit.gain"] ?? 0) < (PARAM_BY_ID.get("limit.gain")?.max ?? 30);
}

export function manualOffset(m: MasterMeasurement) {
  return miss(m) <= 0.1 ? `At the ${level(m.target, 0)} LUFS goal.`
    : `${miss(m).toFixed(1)} dB ${m.maxShortTerm > m.target ? "over" : "under"} the ${level(m.target, 0)} LUFS goal.`;
}

/** One priority, from the final capture alone. Never infer distortion from a loudness number. */
export function review(state: EngineState): Review | null {
  const { phase, matching, verdict } = state.analysis;
  if (phase !== "ready" || matching || !verdict) return null;
  const { master: m, worst, fit } = verdict;
  const edited = fit ? editEffect(m, fit) : "";
  if ((state.params["limit.on"] ?? 1) < 0.5) return limitOff(state);
  if (overshoot(m) > 0.1) {
    const tp = (state.params["limit.tp"] ?? 1) >= 0.5;
    return { status: "PEAKS OVER CEILING", problem: true,
      detail: `Capture peaks are ${overshoot(m).toFixed(1)} dB over ${level(m.ceiling)} dBTP. ${tp ? "Try a lower ceiling." : "TRUE PEAK is off."}`,
      action: tp ? showLimit : { kind: "set", id: "limit.tp", value: 1, label: "ENABLE TRUE PEAK" } };
  }
  if (state.gainManual && miss(m) > 0.1) {
    return { status: `MANUAL GAIN · ${signed(state.params["limit.gain"] ?? 0)} dB`,
      detail: `${manualOffset(m)} AUTO follows the goal.`,
      action: { kind: "auto", label: "USE AUTO" } };
  }
  if (miss(m) > 0.1) {
    const choice = LOUDNESS_TARGETS.findIndex(lufs => lufs === m.reachableTarget);
    const measured = `${level(m.maxShortTerm)} LUFS`;
    const action = choice >= 0 ? { kind: "set", id: "limit.target", value: choice, label: `TRY ${level(m.reachableTarget!, 0)} LUFS` } as const : showLimit;
    const closest = choice >= 0 ? `${level(m.reachableTarget!, 0)} is the closest clean goal.` : "";
    const cause = stoppedShort(state) ? "More gain would only add limiting." : closest ? ""
      : m.maxShortTerm > m.target ? "Check the input level." : "Check the level before Masterista.";
    return { status: `LOUDNESS OFF TARGET · ${level(m.target, 0)} LUFS goal`, problem: true, action,
      detail: [`Measured ${measured}.`, cause, closest].filter(Boolean).join(" ") };
  }
  // An intentional club goal can itself leave less than 6 dB for transients.
  if (m.psr < Math.min(6, m.ceiling - m.target) - 1 && m.target > -14) {
    return { status: "READY · 1 thing to know", detail: `Peaks sit just ${m.psr.toFixed(1)} dB above loudness. A lower goal can give hits more room.`, action: morePeakRoom(m.target) };
  }
  if (worst && (m.toneMatch < 80 || Math.abs(worst.excessDb) >= 3)) {
    const advice = toneAdvice(worst, state);
    if (m.toneMatch < 60) return { ...advice, status: edited ? `REVIEW TONE · ${edited}` : "REVIEW TONE" };
    return edited ? { ...advice, status: `READY · ${edited}` } : advice;
  }
  if (quietInput(state) && !state.gainManual) {
    return { status: `MASTER READY · Quiet mix at ${level(state.analysis.result!.input.maxShortTerm)} LUFS`,
      quiet: true, detail: `Your floating-point DAW has headroom for ${signed(state.params["limit.gain"]!)} dB of gain. Check the master fader or Utility before Masterista.` };
  }
  const goal = state.presets.find(p => p.id === state.preset.id);
  const match = goal ? `Matches ${goal.familyName} – ${goal.name}` : "Matches your goal";
  const outcome = state.gainManual && edited === "Same goal match"
    ? `Manual gain matches ${level(m.target, 0)} LUFS` : edited || match;
  return { status: `MASTER READY · ${outcome}`, detail: "Press HEAR MATCHED MIX to compare at the same loudness." };
}
