import { ANALYSIS_SECONDS, type EngineState, type Meters, type SpectrumFrame } from "@shared/contract";
import { useRef, useState } from "react";
import { goalLufs, runChecks, type Check } from "../../domain/checks";
import { level, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { Button } from "../controls/button";
import { IconAnalyze } from "../icons";

/** ANALYZE, what it found, and the six checks. */
export function AnalyzePanel({ state }: { state: EngineState }) {
  const { send } = useEngine();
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
  const action = listening ? (a.waiting ? "WAITING" : "LISTENING") : solving ? "TAILORING" : result ? "ANALYZE AGAIN" : "ANALYZE";
  let status = `Choose a goal and play the loudest part. ANALYZE listens for ${ANALYSIS_SECONDS} s.`;
  if (listening) status = a.waiting || "Keep the loudest part playing.";
  else if (solving) status = "Fitting the chain to your goal.";
  else if (a.matching) status = "Matching loudness after your edit.";
  else if (missed) status = `Measured ${level(result.master.maxShortTerm)} LUFS against a goal of ${goalLufs(state)}. Adjust the goal in LIMIT.`;
  else if (state.compare) status = "Hearing your level-matched mix. Press BYPASS to hear the master.";
  else if (result) status = "Compare with BYPASS, or select a stage to refine the master.";

  const capture = async (type: "analysis.start" | "analysis.cancel") => {
    setCommandError("");
    const reply = await send({ type });
    if (!reply.ok) {
      setCommandError(type === "analysis.start" ? "Capture didn’t start. Press ANALYZE to retry." : "Couldn’t stop capture. Press CANCEL to retry.");
    }
  };

  const delta = Number(result?.louderDb.toFixed(1) ?? 0);
  const comparison = delta > 0 ? "LOUDER THAN YOUR MIX" : delta < 0 ? "QUIETER THAN YOUR MIX" : "SAME LEVEL AS YOUR MIX";
  const reading = listening ? heard.toFixed(1) : solving ? ANALYSIS_SECONDS : result ? signed(delta) : null;

  return (
    <div className="analysis-panel min-w-0 flex-1">
      <div className="analysis-action flex items-center gap-2">
        <Button
          ref={primary}
          variant="primary"
          size="lg"
          aria-disabled={busy}
          style={busy ? { backgroundImage: "none", backgroundColor: "var(--display)", boxShadow: "var(--stp-relief-down)", color: "var(--foreground)", filter: "none", transition: "none" } : undefined}
          className="relative w-[176px] overflow-hidden font-mono text-[13px] tracking-[0.12em] whitespace-nowrap aria-disabled:cursor-default"
          title={busy ? status : "Capture the loudest 12 seconds and fit the chain to your goal"}
          onClick={() => { if (!busy) void capture("analysis.start"); }}
        >
          {busy && (
            <span aria-hidden="true" className="absolute inset-0 origin-left bg-[var(--accent)]/25" style={{ transform: `scaleX(${solving ? 1 : heard / ANALYSIS_SECONDS})` }} />
          )}
          <span className="relative inline-flex items-center gap-2"><IconAnalyze size={16} />{action}</span>
        </Button>
        {listening && (
          <Button variant="ghost" size="sm" className="font-mono tracking-[0.1em]" onClick={() => {
            primary.current?.focus({ preventScroll: true });
            void capture("analysis.cancel");
          }}>
            CANCEL
          </Button>
        )}
      </div>
      <p className={`analysis-status m-0 text-[13px] leading-snug ${commandError || a.waiting || missed ? "text-[var(--mst-bad)]" : "text-[var(--foreground)]"}`} role="status">{commandError || status}</p>
      <div className="analysis-delta flex items-baseline gap-2 tabular-nums" aria-label={listening ? "Audio captured" : undefined}
        role={listening ? "progressbar" : undefined} aria-valuenow={listening ? Number(heard.toFixed(1)) : undefined}
        aria-valuemin={listening ? 0 : undefined} aria-valuemax={listening ? ANALYSIS_SECONDS : undefined}
        aria-valuetext={listening ? `${heard.toFixed(1)} of ${ANALYSIS_SECONDS} seconds` : undefined}>
        {reading === null ? (
          <span className="text-[18px] leading-none text-[var(--muted)]" title="Loudness difference after analysis">—</span>
        ) : (
          <>
            <span className="text-[30px] leading-none font-semibold tracking-[-0.02em]">{reading}<span className="ml-1 text-[15px] font-medium text-[var(--muted)]">{busy ? "s" : "dB"}</span></span>
            <span className="font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]">{listening ? `OF ${ANALYSIS_SECONDS} s` : solving ? "CAPTURED" : comparison}</span>
          </>
        )}
      </div>
      <div className="analysis-readings">
        <Readings state={state} />
      </div>
      <div className="analysis-checks"><Checklist state={state} /></div>
    </div>
  );
}

function Readings({ state }: { state: EngineState }) {
  const r = state.analysis.result;
  const previous = state.analysis.phase === "listening";
  const capture = r ? `${previous ? "Previous " : ""}${Math.round(r.seconds)} s capture` : "After analysis";
  const cells: [string, string, string, string][] = [
    ["MIX", r ? level(r.input.maxShortTerm) : "—", "LUFS", "Your mix's loudest 3 s, as ANALYZE heard it"],
    ["MASTER", r ? level(r.master.maxShortTerm) : "—", "LUFS", "The master's loudest 3 s of the same part"],
    ["MIX PEAK", r ? level(r.input.truePeak, 1, -95) : "—", "dBTP", "Your mix's true peak"],
    ["MIX DYN", r ? r.input.psr.toFixed(1) : "—", "dB", "Mix dynamics (peak-to-loudness ratio, PSR) measures how far the peaks sit above the loudness."],
  ];
  return (
    <div aria-label="Captured section readings" role="group" className="grid grid-cols-4 gap-y-1.5 rounded-[var(--stp-radius-sm)] px-1 py-2" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <div className="col-span-4 mx-2 flex items-baseline justify-between border-b border-[var(--border)] pb-1 font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]">
        <span>SECTION READINGS</span>
        <span className="font-sans text-[11px] tracking-normal">{capture}</span>
      </div>
      {cells.map(([label, value, unit, title]) => (
        <div key={label} className="flex flex-col gap-0.5 px-2" title={title}>
          <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]">{label}</span>
          <span className="font-mono text-[13px] font-semibold tabular-nums text-[var(--foreground)]">
            {value} <span className="text-[10px] font-normal text-[var(--muted)]">{unit}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function Checklist({ state }: { state: EngineState }) {
  const { meters, spectrum } = useEngine();
  const [m, setM] = useState<Meters | null>(null);
  const [avg, setAvg] = useState<number[] | null>(null);
  const lastMeters = useRef(-Infinity);
  const lastSpectrum = useRef(-Infinity);
  // The lights move at most four times a second (the tone once a second): a light that flickers is no help.
  useFeed(meters, (v) => {
    const now = performance.now();
    if (now - lastMeters.current < 250) return;
    lastMeters.current = now;
    setM(v);
  });
  useFeed(spectrum, (s: SpectrumFrame) => {
    const now = performance.now();
    if (now - lastSpectrum.current < 1000) return;
    lastSpectrum.current = now;
    setAvg(s.outputAvg);
  });
  const checks: Check[] = runChecks(state, m, avg);
  return (
    <ul className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0" aria-label="Live output checks">
      <li aria-hidden="true" className="mr-1 font-mono text-[10px] font-semibold tracking-[0.1em] text-[var(--foreground)]">LIVE</li>
      {checks.map((c) => (
        <li key={c.id} className="flex items-center gap-1" title={c.detail}>
          {/* Shape as well as colour: a filled dot passes, a hollow ring fails, a grey dot waits. */}
          <span
            aria-hidden="true"
            className="inline-block h-[8px] w-[8px] rounded-full"
            style={c.ok === false ? { boxShadow: "inset 0 0 0 1.5px var(--mst-bad)" } : { background: c.ok === null ? "#2c2c31" : "var(--mst-ok)" }}
          />
          <span className={`font-mono text-[10px] tracking-[0.12em] ${c.ok === false ? "text-[var(--mst-bad)]" : "text-[var(--muted)]"}`}>{c.label}</span>
          <span className="sr-only">
            {c.ok === null ? "not checked" : c.ok ? "ok" : "problem"}: {c.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}
