import { DISPLAY_FREQS, LOUDNESS_TARGETS, THIRDS, type EngineState, type Meters } from "@shared/contract";
import { curveAt, referenceLevel } from "./eq";
import { freqWithUnit } from "./format";

export type CheckId = "loudness" | "peaks" | "low" | "phase" | "dynamics" | "tone";
export type Check = {
  id: CheckId;
  label: string;
  /** null while waiting for an analysed master to play. */
  ok: boolean | null;
  /** What it found and, when it is a problem, what to do. */
  detail: string;
};

export const CHECK_LABELS: Record<CheckId, string> = {
  loudness: "LOUDNESS",
  peaks: "PEAKS",
  low: "LOW END",
  phase: "PHASE",
  dynamics: "DYNAMICS",
  tone: "TONE",
};

export function goalLufs(state: EngineState): number {
  const index = Math.round(state.params["limit.target"] ?? 3);
  return LOUDNESS_TARGETS[Math.min(LOUDNESS_TARGETS.length - 1, Math.max(0, index))] ?? -9;
}

/** Maximum peak-to-loudness ratio at the selected goal, independent of playback. */
export function peakRoomDb(state: EngineState, ceiling = state.params["limit.ceiling"] ?? -1): number {
  return ceiling - goalLufs(state);
}

/** The six lights under ANALYZE: what a mastering engineer checks before a master leaves the room. */
export function runChecks(state: EngineState, meters: Meters | null, outputAvg: readonly number[] | null): Check[] {
  const out = meters?.output;
  const sounding = !!out && out.shortTerm > -60;
  const goal = goalLufs(state);
  const ceiling = state.params["limit.ceiling"] ?? -1;
  const checks: Check[] = [];
  const idle = (id: CheckId, detail = "Play the song to check") => ({ id, label: CHECK_LABELS[id], ok: null, detail });

  const busy = state.analysis.matching || state.analysis.phase === "listening" || state.analysis.phase === "solving";
  if (!state.analysis.result || state.compare || busy || !sounding || !out) {
    const reason = state.compare ? "Turn off BYPASS to check the master" : busy ? "Waiting for the new result" : !state.analysis.result ? "Analyze the mix to check the master" : "Play the song to check";
    return (Object.keys(CHECK_LABELS) as CheckId[]).map((id) => idle(id, reason));
  }

  const loudest = out.maxShortTerm;
  const off = loudest - goal;
  checks.push({
    id: "loudness",
    label: CHECK_LABELS.loudness,
    ok: Math.abs(off) <= 1,
    detail:
      Math.abs(off) <= 1
        ? `Loudest part at ${loudest.toFixed(1)} LUFS, within 1 dB of the goal`
        : off > 0
          ? `${off.toFixed(1)} dB over the goal. Check LIMIT.`
          : `${(-off).toFixed(1)} dB below the goal. Analyze the loudest part.`,
  });

  const over = out.truePeak - ceiling;
  checks.push({
    id: "peaks",
    label: CHECK_LABELS.peaks,
    ok: over <= 0.1,
    detail: over <= 0.1 ? `True peak ${out.truePeak.toFixed(1)} dBTP. Ceiling ${ceiling.toFixed(1)} dBTP.`
      : `${over.toFixed(1)} dB over the ceiling. ${(state.params["limit.on"] ?? 1) < 0.5 ? "Enable LIMIT." : (state.params["limit.tp"] ?? 1) < 0.5 ? "Enable TRUE PEAK." : "Check LIMIT gain."}`,
  });

  const lowSide = meters.side[0] ?? -60;
  checks.push({
    id: "low",
    label: CHECK_LABELS.low,
    ok: lowSide <= -15,
    detail: lowSide <= -15 ? "Below 150 Hz, the sides are at least 15 dB below the centre." : "Wide bass. Try MONO on the LOW band in STEREO.",
  });

  const corr = meters.correlation;
  checks.push({
    id: "phase",
    label: CHECK_LABELS.phase,
    ok: corr >= 0.2,
    detail: corr >= 0.2 ? `Left/right correlation ${corr.toFixed(2)}` : "Low correlation. Check in mono or narrow STEREO.",
  });

  const psr = out.truePeak - out.shortTerm;
  checks.push({
    id: "dynamics",
    label: CHECK_LABELS.dynamics,
    ok: psr >= 6,
    detail: psr >= 6 ? `Peaks ${psr.toFixed(1)} dB above short-term loudness.` : "Peaks close to average. Try less GLUE or a lower goal.",
  });

  checks.push(toneCheck(state, outputAvg));
  return checks;
}

/** The output's long-term balance against the goal's range, from 40 Hz to 12 kHz. */
export function toneCheck(state: EngineState, outputAvg: readonly number[] | null): Check {
  if (!outputAvg || Math.max(...outputAvg) <= -110) return { id: "tone", label: CHECK_LABELS.tone, ok: null, detail: "Play the song to check" };
  const ref = referenceLevel(DISPLAY_FREQS, outputAvg);
  let worst = 0;
  let worstAt = 1000;
  let inside = 0;
  let count = 0;
  // A run of sixth-octave bins outside the range by more than 1.5 dB: half an octave of it is a
  // problem an engineer would hear, however much of the rest is fine.
  let run = 0;
  let longest = 0;
  DISPLAY_FREQS.forEach((f, i) => {
    if (f < 40 || f > 12000) return;
    const target = curveAt(THIRDS, state.target.tone, f);
    const tol = curveAt(THIRDS, state.target.tolerance, f);
    const d = (outputAvg[i] ?? -120) - ref - target;
    const excess = Math.abs(d) - tol;
    count++;
    if (excess <= 0) inside++;
    run = excess > 1.5 ? run + 1 : 0;
    longest = Math.max(longest, run);
    if (excess > Math.abs(worst)) {
      worst = d > 0 ? excess : -excess;
      worstAt = f;
    }
  });
  const ok = count > 0 && inside / count >= 0.8 && longest < 3;
  return {
    id: "tone",
    label: CHECK_LABELS.tone,
    ok,
    detail: ok
      ? "Most of the tonal balance falls within the goal's range."
      : `${worst > 0 ? "Too much" : "Not enough"} around ${freqWithUnit(worstAt)}. Check EQ.`,
  };
}
