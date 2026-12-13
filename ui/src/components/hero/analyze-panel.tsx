import { ANALYSIS_SECONDS, type EngineState, type FitStage, type Meters } from "@shared/contract";
import { useEffect, useRef, useState } from "react";
import { limitOff, liveValues, review, type AdviceAction, type Review } from "../../domain/checks";
import { freqWithUnit, level, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { Button } from "../controls/button";
import { FitSummary } from "./fit-summary";
import { IconAnalyze, IconChevronRight } from "../icons";

const stages: Record<FitStage, string> = { eq: "Fitting the EQ", dynamics: "Setting dynamics", loudness: "Matching loudness" };
const steps = ["GOAL", "ANALYZE", "LISTEN", "REFINE"] as const;
type Step = typeof steps[number];
type Inspect = (stage: "eq" | "limit", node?: { band: number; hz: number }) => void;

function guidance(state: EngineState, listened: boolean): Review & { step: Step } {
  const a = state.analysis;
  if (a.phase === "listening" && a.relisten === "louder") return {
    step: "ANALYZE", status: "Louder part heard · listening again",
    detail: a.waiting || "GAIN lowered for now. Keep playing to fit it exactly.",
  };
  if (a.phase === "listening" && a.relisten === "restore") return {
    step: "ANALYZE", status: "Reopened session · listening for the song",
    detail: a.waiting || "Sessions keep no audio. Keep playing to fit the goal.",
  };
  if (a.phase === "listening") return {
    step: "ANALYZE", status: a.waiting ? "Waiting for music" : "Listening to the loudest part",
    detail: a.waiting || "Keep playing. Silence pauses the count.",
  };
  if (a.stage || a.phase === "solving") return {
    step: "ANALYZE", status: stages[a.stage ?? "eq"],
    detail: "Capture complete. You can stop playback while the settings update.",
  };
  if (!state.compare && state.params["limit.on"] === 0) return { ...limitOff(state), step: "REFINE" };
  if (a.matching && state.gainManual) return { step: "REFINE", status: `MANUAL GAIN · ${signed(state.params["limit.gain"] ?? 0)} dB`,
    detail: "Measuring this gain on the same 12 seconds." };
  if (a.matching) return { step: "REFINE", status: "Checking your edit", detail: "Measuring the same 12 seconds. No need to play them again." };
  if (state.compare) return {
    step: "LISTEN", status: a.result ? "Matched mix" : "Mix with live gain matching.",
    detail: !a.result ? "Press BYPASS to return to the chain." : state.playing
      ? "Press HEAR MASTER to compare the kick and bass at the same level."
      : "Start playback to hear the mix. Press HEAR MASTER to switch back.",
  };
  const result = review(state);
  if (!result && state.gainManual) return { step: "ANALYZE", status: `MANUAL GAIN · ${signed(state.params["limit.gain"] ?? 0)} dB`,
    detail: "Play the loudest part and press ANALYZE to fit the goal in AUTO." };
  if (!result) return {
    step: a.result || state.lastFit ? "ANALYZE" : "GOAL",
    status: a.result ? "Saved settings · Analyze again to check this mix" : state.lastFit ? "Goal selected" : "Keep the current goal or choose one above.",
    detail: state.standalone && !state.playing ? "Start the demo loop, then press ANALYZE." : "Play the loudest part, then press ANALYZE.",
  };
  const refine = !!result.action || listened;
  return { ...result, step: refine ? "REFINE" : "LISTEN",
    detail: result.action || (result.quiet && !listened) ? result.detail : listened ? "Prefer the master? You’re done. Select a stage to fine-tune it."
      : state.playing ? result.detail : "Start playback and press HEAR MATCHED MIX to compare." };
}

export function AnalyzePanel({ state, inspect }: { state: EngineState; inspect: Inspect }) {
  const { send, replacement, compareError, compared } = useEngine();
  const [commandError, setCommandError] = useState("");
  const primary = useRef<HTMLButtonElement>(null);
  const a = state.analysis;
  const listening = a.phase === "listening";
  const solving = a.phase === "solving" || !!a.stage;
  const busy = listening || solving;
  const heard = Math.min(ANALYSIS_SECONDS, Math.max(0, a.progress * ANALYSIS_SECONDS));
  const fault = compareError || commandError;
  const undo = !busy && !a.matching && !fault && state.history.canUndo ? replacement : "";
  const action = listening ? (a.waiting ? "WAITING" : "LISTENING") : solving ? "TAILORING" : a.result ? "ANALYZE AGAIN" : "ANALYZE";
  const next = guidance(state, !!compared);
  const capture = async (type: "analysis.start" | "analysis.cancel") => {
    setCommandError("");
    const reply = await send({ type });
    if (!reply.ok) {
      setCommandError(type === "analysis.start" ? "Capture didn’t start. Press ANALYZE to retry." : "Couldn’t stop capture. Press CANCEL to retry.");
    }
  };
  const act = (suggestion: AdviceAction) => {
    if (suggestion.kind === "auto") {
      primary.current?.focus({ preventScroll: true });
      void send({ type: "gain.auto" });
    } else if (suggestion.kind === "set") {
      primary.current?.focus({ preventScroll: true });
      void send({ type: "param.set", id: suggestion.id, value: suggestion.value });
    } else if (suggestion.kind === "eq") inspect("eq", suggestion);
    else inspect("limit");
  };

  return (
    <div className="analysis-panel min-w-0 flex-1">
      <div className="analysis-path flex items-center justify-between font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]">
        <ol aria-label="Mastering steps" className="flex items-center gap-2">
          {steps.map((step, index) => (
            <li key={step} aria-current={next.step === step ? "step" : undefined}
              className="flex items-center gap-1.5 aria-[current=step]:font-semibold aria-[current=step]:text-white aria-[current=step]:underline aria-[current=step]:underline-offset-2">
              {index > 0 && <IconChevronRight size={12} className="text-[var(--muted-foreground)]" />}
              {step}{step === "REFINE" && !next.problem && " (OPTIONAL)"}
            </li>
          ))}
        </ol>
        <span className="font-sans text-[11px] tracking-normal whitespace-nowrap">{a.verdict ? "12 s capture" : a.result && listening ? "Previous 12 s capture" : ""}</span>
      </div>
      <div className="analysis-action flex items-center gap-2">
        <Button
          ref={primary}
          variant={a.verdict || a.matching ? "ghost" : "primary"}
          size="lg"
          aria-disabled={busy}
          style={busy ? { backgroundImage: "none", backgroundColor: "var(--display)", boxShadow: "var(--stp-relief-down)", color: "var(--foreground)", filter: "none" }
            : a.verdict || a.matching ? { color: "var(--muted)" } : undefined}
          className="relative w-[160px] overflow-hidden px-2! font-mono text-[12px]! tracking-[0.1em] whitespace-nowrap aria-disabled:cursor-default"
          title={busy ? next.status : "Capture 12 seconds of music and fit unlocked stages to the goal"}
          onClick={() => { if (!busy) void capture("analysis.start"); }}
        >
          {busy && <span aria-hidden="true" className="absolute inset-y-0 left-0 origin-left bg-[#34343b]" style={{ width: `${100 * a.progress}%` }} />}
          <span className="relative inline-flex items-center gap-2"><IconAnalyze size={16} />{action}</span>
        </Button>
        {a.result && a.phase === "ready" && (
          <Button size="lg" className="w-[156px] px-2! font-mono text-[12px]! tracking-[0.08em]"
            title={state.compare ? "Turn off BYPASS and hear the master" : "Hear the original mix at matched loudness"}
            onClick={() => void send({ type: "compare.set", on: !state.compare })}>
            {state.compare ? "HEAR MASTER" : a.matching ? "HEAR MIX" : "HEAR MATCHED MIX"}
          </Button>
        )}
        {listening && (
          <Button variant="ghost" size="sm" className="font-mono tracking-[0.1em]" onClick={() => {
            primary.current?.focus({ preventScroll: true });
            void capture("analysis.cancel");
          }}>CANCEL</Button>
        )}
        <Delta state={state} heard={heard} solving={solving} />
      </div>
      <div className="analysis-status flex min-w-0 items-center gap-2 leading-4">
        <div role="status" className="min-w-0 flex-1">
          <div className={`truncate text-[14px] font-semibold ${next.problem ? "text-[var(--mst-bad)]" : ""}`} title={next.status}>{next.status}</div>
          <div className={`text-[12px] ${fault ? "text-[var(--mst-bad)]" : undo ? "truncate" : "text-[var(--muted)]"}`}>
            {fault || undo || next.detail}
          </div>
        </div>
        {undo ? <UndoReplacement key={undo} onUndo={() => {
          primary.current?.focus({ preventScroll: true });
          void send({ type: "history.undo" });
        }} /> : !fault && next.action && <Button size="sm" className="px-2! font-mono text-[11px]! tracking-[0.06em]"
          onClick={() => next.action && act(next.action)}>{next.action.label}</Button>}
      </div>
      <Readings state={state} />
      <LiveReadings key={state.compare ? "mix" : "master"} state={state} />
    </div>
  );
}

function Delta({ state, heard, solving }: { state: EngineState; heard: number; solving: boolean }) {
  const a = state.analysis;
  const listening = a.phase === "listening";
  const delta = Number(a.result?.louderDb.toFixed(1) ?? 0);
  const meaning = delta > 0 ? "LOUDER THAN YOUR MIX" : delta < 0 ? "QUIETER THAN YOUR MIX" : "SAME LEVEL AS YOUR MIX";
  const seconds = Math.ceil(a.remainingSeconds ?? 0);
  const value = listening ? heard.toFixed(1) : solving ? seconds ? `~${seconds}` : "…" : a.verdict ? signed(delta) : a.matching ? "…" : "12";
  const caption = listening ? "OF 12 s" : solving ? "EST. LEFT" : a.verdict ? "VS MIX" : a.matching ? "UPDATING" : "OF MUSIC";
  return (
    <div className="analysis-delta ml-auto text-right tabular-nums" role={listening || solving ? "progressbar" : undefined}
      aria-label={listening ? "Audio captured" : solving ? "Estimated fit progress" : undefined}
      aria-valuenow={listening ? Number(heard.toFixed(1)) : solving ? Math.round(a.progress * 100) : undefined}
      aria-valuemax={listening ? ANALYSIS_SECONDS : solving ? 100 : undefined}
      title={a.verdict ? meaning : undefined}>
      <div className="text-[24px] leading-6 font-semibold tracking-[-0.02em]">{value}
        {value !== "…" && <span className="ml-1 text-[13px] text-[var(--muted)]">{a.verdict ? "dB" : "s"}</span>}
      </div>
      <div className="font-mono text-[10px] leading-3 tracking-[0.1em] text-[var(--muted)]">{caption}</div>
      {a.verdict && <span className="sr-only">{meaning}</span>}
    </div>
  );
}

function Readings({ state }: { state: EngineState }) {
  const { verdict, result, phase, stage, matching } = state.analysis;
  const before = verdict?.fit ?? result?.input;
  const m = verdict?.master;
  const fit = state.lastFit;
  const worst = verdict?.worst;
  const toneDetail = worst ? ` Largest gap at ${freqWithUnit(worst.hz)}, ${Math.abs(worst.excessDb).toFixed(1)} dB ${worst.excessDb < 0 ? "below" : "above"} range.` : "";
  const cells = [
    ["3 s · LUFS", before && level(before.maxShortTerm), m && level(m.maxShortTerm), `Loudest 3 seconds of the capture. Goal ${level(m?.target ?? 0, 0)} LUFS.`],
    ["PEAK · dBTP", before && level(before.truePeak, 1, -95), m && level(m.truePeak, 1, -95), `Highest true peak in the capture. Ceiling ${level(m?.ceiling ?? 0)} dBTP.`],
    ["DYN · dB", before?.psr.toFixed(1), m?.psr.toFixed(1), "Dynamics (peak-to-loudness ratio, PSR) shows how far peaks sit above loudness."],
    ["TONE MATCH", verdict?.fit && Math.round(verdict.fit.toneMatch) + "%", m && Math.round(m.toneMatch) + "%", `Share of the captured balance inside the goal’s range from 40 Hz to 12 kHz, averaged across nearby frequencies.${toneDetail}`],
  ] as const;
  return (
    <div role="group" aria-label="Captured section readings" className="analysis-readings @container grid h-full min-w-0 grid-cols-4 items-center rounded-[2px] px-1 py-0.5"
      style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      {fit && <FitSummary fit={fit} />}
      {verdict && before && m ? (
        <div className="col-span-4 grid grid-cols-[0.85fr_1.2fr_1.2fr_1.1fr_1fr] items-center px-1 font-mono text-[10px] leading-4 tabular-nums">
          <div className="flex flex-col tracking-[0.08em]">
            <span className="text-[var(--muted)]">{verdict.fit ? "FIT" : "MIX"}</span>
            <span>→ {verdict.fit ? "EDIT" : "MASTER"}</span>
          </div>
          {cells.map(([label, from, to, title]) => (
            <div key={label} title={title} className="whitespace-nowrap">
              <div className="tracking-[0.06em] text-[var(--muted)]">{label}</div>
              <div className="text-[11px] @min-[500px]:text-[12px]">
                {from && <span className="text-[var(--muted)]">{from} → </span>}
                <strong className="font-semibold">{to}</strong>
              </div>
              <span className="sr-only">{title}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="col-span-4 px-2 text-[12px] leading-4 text-[var(--muted)]">
          {stage ? <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.08em]">
            {(Object.keys(stages) as FitStage[]).map(id => <span key={id} className={id === stage ? "font-semibold text-white" : ""}>{stages[id].toUpperCase()}</span>)}
          </div> : matching ? "The readings will update when the new settings settle."
            : phase === "listening" ? "Masterista will fit the unlocked stages to this section."
            : result ? "The settings are saved. A new capture lets you measure this song again."
            : "Masterista will fit the unlocked stages, then let you compare the mix and master at equal loudness."}
        </div>
      )}
    </div>
  );
}

function LiveReadings({ state }: { state: EngineState }) {
  const { compare, playing } = state;
  const { meters } = useEngine();
  const [values, setValues] = useState<Meters | null>(null);
  const last = useRef(-Infinity);
  useFeed(meters, m => {
    const now = performance.now();
    if (now - last.current < 250) return;
    last.current = now;
    setValues(m);
  });
  const live = liveValues(playing ? values : null);
  return (
    <div role="group" aria-label="While playing" className="analysis-checks flex items-center justify-between font-mono text-[10px] leading-4 tracking-[0.04em] whitespace-nowrap text-[var(--muted)] tabular-nums">
      <span className="font-semibold text-[var(--foreground)]">{live.playing ? "LIVE" : "IDLE"}</span>
      <span>{compare ? "MIX" : "OUT"} {live.loudness} LUFS</span>
      <span title="Side level relative to the centre below 150 Hz">LOW SIDE {live.low} dB</span>
      <span title="Left and right channel correlation">PHASE {live.phase}</span>
      <span title="Limiter gain reduction">LIMIT {compare || !state.params["limit.on"] ? "—" : live.reduction} dB</span>
    </div>
  );
}

function UndoReplacement({ onUndo }: { onUndo: () => void }) {
  const { dismissReplacement, state } = useEngine();
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold) return;
    const timer = setTimeout(dismissReplacement, 7000);
    return () => clearTimeout(timer);
  }, [hold, dismissReplacement]);
  return (
    <Button size="xs" className="font-mono tracking-[0.08em] focus-visible:outline-offset-[-2px]!"
      ariaLabel={`Undo ${state?.history.undoLabel ?? "change"}`} onClick={onUndo} onFocus={() => setHold(true)} onBlur={() => setHold(false)}
      onPointerEnter={() => setHold(true)} onPointerLeave={e => setHold(e.currentTarget === document.activeElement)}>UNDO</Button>
  );
}
