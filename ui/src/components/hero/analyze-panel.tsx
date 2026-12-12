import { ANALYSIS_SECONDS, type EngineState, type Meters, type SpectrumFrame } from "@shared/contract";
import { useEffect, useRef, useState } from "react";
import { goalLufs, runChecks, type Check } from "../../domain/checks";
import { level, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { Button } from "../controls/button";
import { FitSummary } from "./fit-summary";
import { IconAnalyze } from "../icons";

/** ANALYZE, what it found, and the six checks. */
export function AnalyzePanel({ state }: { state: EngineState }) {
  const { send, replacement, compareError } = useEngine();
  const [commandError, setCommandError] = useState("");
  const primary = useRef<HTMLButtonElement>(null);
  const a = state.analysis;
  const listening = a.phase === "listening";
  const solving = a.phase === "solving";
  const result = a.result;
  const busy = listening || solving;
  const heard = Math.min(ANALYSIS_SECONDS, Math.max(0, a.progress * ANALYSIS_SECONDS));
  const resultReady = !!result && !busy && !a.matching;
  const missed = resultReady && !result.master.reached;
  const fault = compareError || commandError;
  const undo = !busy && !a.matching && !fault && state.history.canUndo ? replacement : "";
  const action = listening ? (a.waiting ? "WAITING" : "LISTENING") : solving ? "TAILORING" : result ? "ANALYZE AGAIN" : "ANALYZE";
  let status = state.standalone && !state.playing ? "Press play on the demo loop, then press ANALYZE." : "Play the loudest part, then press ANALYZE.";
  if (listening) status = a.waiting || "Keep playing the loudest part. Silence pauses the count.";
  else if (solving) status = "Adjusting unlocked stages to fit your goal.";
  else if (a.matching) status = "Matching loudness after your edit.";
  else if (state.compare) status = result ? "Hearing the matched mix. Press HEAR MASTER to switch back." : "Mix with live gain matching. Press BYPASS to return to the chain.";
  else if (missed) status = `Measured ${level(result.master.maxShortTerm)} LUFS. Check the ${goalLufs(state)} LUFS goal in LIMIT.`;
  else if (result) status = "Use HEAR MATCHED MIX to compare, then pick a stage to edit.";

  const capture = async (type: "analysis.start" | "analysis.cancel") => {
    setCommandError("");
    const reply = await send({ type });
    if (!reply.ok) {
      setCommandError(type === "analysis.start" ? "Capture didn’t start. Press ANALYZE to retry." : "Couldn’t stop capture. Press CANCEL to retry.");
    }
  };

  const delta = Number(result?.louderDb.toFixed(1) ?? 0);
  const comparison = delta > 0 ? "LOUDER THAN YOUR MIX" : delta < 0 ? "QUIETER THAN YOUR MIX" : "SAME LEVEL AS YOUR MIX";
  const reading = listening ? heard.toFixed(1) : !busy && result ? signed(delta) : ANALYSIS_SECONDS;

  return (
    <div className="analysis-panel min-w-0 flex-1">
      <div className="analysis-action flex items-center gap-2">
        <Button
          ref={primary}
          variant={result && !busy ? "secondary" : "primary"}
          size="lg"
          aria-disabled={busy}
          style={busy ? { backgroundImage: "none", backgroundColor: "var(--display)", boxShadow: "var(--stp-relief-down)", color: "var(--foreground)", filter: "none", transition: "none" } : undefined}
          className="relative w-[176px] overflow-hidden px-2! font-mono text-[13px]! tracking-[0.12em] whitespace-nowrap aria-disabled:cursor-default"
          title={busy ? status : "Listen to 12 seconds of music and fit unlocked stages to the goal"}
          onClick={() => { if (!busy) void capture("analysis.start"); }}
        >
          {busy && (
            <span aria-hidden="true" className="absolute inset-0 origin-left bg-[var(--accent)]/25" style={{ transform: `scaleX(${solving ? 1 : heard / ANALYSIS_SECONDS})` }} />
          )}
          <span className="relative inline-flex items-center gap-2"><IconAnalyze size={16} />{action}</span>
        </Button>
        {result && !busy && (
          <Button size="lg" className="w-[156px] px-2! font-mono text-[12px]! tracking-[0.08em]"
            title={state.compare ? "Turn off BYPASS and hear the master" : a.matching ? "Hear the mix while the master level updates" : "Turn on BYPASS to compare at matched loudness"}
            onClick={() => void send({ type: "compare.set", on: !state.compare })}>
            {state.compare ? "HEAR MASTER" : a.matching ? "HEAR MIX" : "HEAR MATCHED MIX"}
          </Button>
        )}
        {listening && (
          <Button variant="ghost" size="sm" className="font-mono tracking-[0.1em]" onClick={() => {
            primary.current?.focus({ preventScroll: true });
            void capture("analysis.cancel");
          }}>
            CANCEL
          </Button>
        )}
      </div>
      <Feedback state={state} status={fault || undo || status}
        error={!!fault || (!undo && missed && !state.compare)}
        showAdvice={resultReady && !missed && !fault && !undo && !state.compare}
        onUndo={undo ? () => {
          primary.current?.focus({ preventScroll: true });
          void send({ type: "history.undo" });
        } : undefined} />
      <div className="analysis-delta flex items-baseline gap-2 tabular-nums" aria-label={listening ? "Audio captured" : undefined}
        role={listening ? "progressbar" : undefined} aria-valuenow={listening ? Number(heard.toFixed(1)) : undefined}
        aria-valuemin={listening ? 0 : undefined} aria-valuemax={listening ? ANALYSIS_SECONDS : undefined}
        aria-valuetext={listening ? `${heard.toFixed(1)} of ${ANALYSIS_SECONDS} seconds` : undefined}>
        {a.matching && !busy ? (
          <span className="font-mono text-[11px] tracking-[0.1em] text-[var(--muted)]">UPDATING MASTER LEVEL</span>
        ) : (
          <>
            <span className="text-[30px] leading-none font-semibold tracking-[-0.02em]">{reading}<span className="ml-1 text-[15px] font-medium text-[var(--muted)]">{busy || !result ? "s" : "dB"}</span></span>
            <span className="font-mono text-[11px] tracking-[0.06em] text-[var(--muted)]">{listening ? `OF ${ANALYSIS_SECONDS} s` : solving ? "CAPTURED" : result ? comparison : "OF MUSIC TO FIT THE CHAIN TO YOUR GOAL"}</span>
            {state.lastFit && resultReady && <span className="ml-auto shrink-0 text-[11px] text-[var(--muted)]">{Math.round(result.seconds)} s capture</span>}
          </>
        )}
      </div>
      <div className="analysis-readings @container">
        <Readings state={state} />
      </div>
    </div>
  );
}

function Readings({ state }: { state: EngineState }) {
  const r = state.analysis.result;
  const previous = state.analysis.phase === "listening" || state.analysis.phase === "solving" || state.analysis.matching;
  const fit = previous ? null : state.lastFit;
  const capture = r ? `${previous ? "Previous " : ""}${Math.round(r.seconds)} s capture` : "After analysis";
  const cells: [string, string, string, string][] = [
    [fit ? "MIX · 3 s" : "MIX", r ? level(r.input.maxShortTerm) : "—", "LUFS", "Your mix's loudest 3 s, as ANALYZE heard it"],
    [fit ? "MASTER · 3 s" : "MASTER", r ? level(r.master.maxShortTerm) : "—", "LUFS", "The master's loudest 3 s of the same part"],
    ["MIX PEAK", r ? level(r.input.truePeak, 1, -95) : "—", "dBTP", "Your mix's true peak"],
    ["MIX DYN", r ? r.input.psr.toFixed(1) : "—", "dB", "Mix dynamics (peak-to-loudness ratio, PSR) measures how far the peaks sit above the loudness."],
  ];
  return (
    <div aria-label="Captured section readings" role="group" className={`grid grid-cols-4 gap-y-1 rounded-[var(--stp-radius-sm)] px-1 ${fit ? "py-1" : "py-1.5"}`} style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      {fit ? <FitSummary fit={fit} /> : <div className="col-span-4 mx-2 flex items-baseline justify-between border-b border-[var(--border)] pb-1 font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]">
        <span>LOUDNESS · LOUDEST 3 s</span>
        <span className="font-sans text-[11px] tracking-normal">{capture}</span>
      </div>}
      {cells.map(([label, value, unit, title]) => (
        <div key={label} className="flex flex-col gap-0.5 px-2 whitespace-nowrap" title={title}>
          <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]">{label}</span>
          <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--foreground)]">
            {value} <span className="text-[10px] font-normal text-[var(--muted)]">{unit}</span>
          </span>
          <span className="sr-only">{title}</span>
        </div>
      ))}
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

function Feedback({ state, status, error, showAdvice, onUndo }: {
  state: EngineState; status: string; error: boolean; showAdvice: boolean; onUndo?: () => void;
}) {
  const { meters, spectrum } = useEngine();
  const [m, setM] = useState<Meters | null>(null);
  const [avg, setAvg] = useState<number[] | null>(null);
  const lastMeters = useRef(-Infinity);
  const lastSpectrum = useRef(-Infinity);
  // The lights move at most four times a second (the tone once a second): a light that flickers is no help.
  useFeed(meters, (v) => {
    if (state.compare) return;
    const now = performance.now();
    if (now - lastMeters.current < 250) return;
    lastMeters.current = now;
    setM(v);
  });
  useFeed(spectrum, (s: SpectrumFrame) => {
    if (state.compare) return;
    const now = performance.now();
    if (now - lastSpectrum.current < 1000) return;
    lastSpectrum.current = now;
    setAvg(s.outputAvg);
  });
  const checks: Check[] = runChecks(state, m, avg);
  const problem = showAdvice && (checks.find(c => c.id === "peaks" && c.ok === false) ?? checks.find(c => c.ok === false));
  const paused = checks.every(c => c.ok === null);
  return (
    <>
      <div className={`analysis-status flex items-center gap-2 text-[13px] leading-[18px] ${error || problem ? "text-[var(--mst-bad)]" : "text-[var(--foreground)]"}`}>
        {/* Only changes to the task are live announcements. The list exposes every meter detail. */}
        <span role="status" className={problem ? "sr-only" : onUndo ? "min-w-0 truncate" : undefined}>{status}</span>
        {onUndo && <UndoReplacement key={status} onUndo={onUndo} />}
        {problem && <span aria-hidden="true"><strong>{problem.label}</strong> · {problem.detail}</span>}
      </div>
      <ul className="analysis-checks m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0" aria-label="Live output checks">
        <li aria-hidden="true" className="font-mono text-[10px] font-semibold tracking-[0.08em] text-[var(--foreground)]">{paused ? "IDLE" : "LIVE"}</li>
        {checks.map((c) => (
          <li key={c.id} className="flex items-center gap-1" title={c.detail}>
            {/* Filled, hollow and dash marks stay distinguishable without colour. */}
            <span
              aria-hidden="true"
              className={`inline-block w-2 ${c.ok === null ? "h-px bg-[var(--muted-foreground)]" : "h-2 rounded-full"}`}
              style={c.ok === false ? { boxShadow: "inset 0 0 0 2px var(--mst-bad)" } : c.ok ? { background: "var(--mst-ok)" } : undefined}
            />
            <span className={`font-mono text-[10px] tracking-[0.08em] ${c.ok === false ? "font-semibold text-[var(--mst-bad)]" : "text-[var(--muted)]"}`}>{c.label}</span>
            <span className="sr-only">
              {c.ok === null ? "not checked" : c.ok ? "ok" : "problem"}: {c.detail}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
