import type { Meters } from "@shared/contract";
import { useRef } from "react";
import { level } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { arcFor, describeArc, polarToCartesian } from "../controls/knob-geometry";

const MIN = -24;
const MAX = -3;
const SIZE = 176;
const C = SIZE / 2;
const OUTER = 80;
const INNER = 70;

/** A level on the dial's 270 degree sweep. */
const angleOf = (lufs: number) => arcFor(Math.min(MAX, Math.max(MIN, lufs)), MIN, MAX).pointerDeg;
const START = arcFor(MIN, MIN, MAX).pointerDeg;

/**
 * The master's loudness against the goal, the way a loudness meter reads: short-term LUFS (the
 * last 3 s). The outer ring is the master (output teal), the inner one the mix as it comes in
 * (input grey-blue), the white mark the goal and the small notch the loudest moment so far.
 * Drawn from the 30 Hz meters straight into the SVG: no React render per frame.
 */
export function LoudnessDial({ goal, source }: { goal: number; source: string }) {
  const { meters } = useEngine();
  const outArc = useRef<SVGPathElement>(null);
  const inArc = useRef<SVGPathElement>(null);
  const maxMark = useRef<SVGLineElement>(null);
  const value = useRef<HTMLSpanElement>(null);
  const peak = useRef<HTMLSpanElement>(null);

  useFeed(meters, (m: Meters) => {
    const out = m.output.shortTerm;
    const input = m.input.shortTerm;
    outArc.current?.setAttribute("d", out > MIN ? describeArc(C, C, OUTER, START, angleOf(out)) : "");
    inArc.current?.setAttribute("d", input > MIN ? describeArc(C, C, INNER, START, angleOf(input)) : "");
    if (maxMark.current) {
      const show = m.output.maxShortTerm > MIN;
      const a = polarToCartesian(C, C, OUTER - 6, angleOf(m.output.maxShortTerm));
      const b = polarToCartesian(C, C, OUTER + 6, angleOf(m.output.maxShortTerm));
      maxMark.current.setAttribute("x1", String(a.x));
      maxMark.current.setAttribute("y1", String(a.y));
      maxMark.current.setAttribute("x2", String(b.x));
      maxMark.current.setAttribute("y2", String(b.y));
      maxMark.current.style.display = show ? "" : "none";
    }
    const loudness = level(out);
    const truePeak = level(m.output.truePeak, 1, -95);
    if (value.current && value.current.textContent !== loudness) value.current.textContent = loudness;
    if (peak.current && peak.current.textContent !== truePeak) peak.current.textContent = truePeak;
  });

  const g0 = polarToCartesian(C, C, OUTER - 9, angleOf(goal));
  const g1 = polarToCartesian(C, C, OUTER + 9, angleOf(goal));
  const ticks = [-24, -21, -18, -15, -12, -9, -6, -3];

  return (
    <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }} role="group" aria-label="Live output" title={`Outer ring shows the ${source.toLowerCase()} over the last 3 seconds. Inner ring shows the input. White mark shows the goal.`}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" className="absolute inset-0">
        <circle cx={C} cy={C} r={C - 1} fill="var(--display)" stroke="#000" strokeWidth={1} />
        <circle cx={C} cy={C} r={C - 2} fill="none" stroke="rgba(255,255,255,.05)" strokeWidth={1} />
        <path d={describeArc(C, C, OUTER, START, angleOf(MAX))} fill="none" stroke="var(--border)" strokeWidth={6} />
        <path d={describeArc(C, C, INNER, START, angleOf(MAX))} fill="none" stroke="#1d1d22" strokeWidth={3} />
        {ticks.map((t) => {
          const a = polarToCartesian(C, C, OUTER + 6, angleOf(t));
          const b = polarToCartesian(C, C, OUTER + 9, angleOf(t));
          return <line key={t} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--muted-foreground)" strokeWidth={1} />;
        })}
        <path ref={inArc} fill="none" stroke="var(--mst-in)" strokeWidth={3} />
        <path ref={outArc} fill="none" stroke="var(--mst-out)" strokeWidth={6} />
        <line ref={maxMark} stroke="var(--mst-out-body)" strokeWidth={1.5} />
        <line x1={g0.x} y1={g0.y} x2={g1.x} y2={g1.y} stroke="#ffffff" strokeWidth={2.5} strokeLinecap="round" />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-[11px] font-semibold tracking-[0.12em]">{source}</span>
        <span ref={value} className="text-[40px] leading-none font-semibold tabular-nums tracking-[-0.02em] text-[var(--foreground)]">
          {"—"}
        </span>
        <span className="mt-1 font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]">LUFS · LAST 3 s</span>
        <span className="mt-1 font-mono text-[11px] tabular-nums tracking-[0.06em] text-[var(--foreground)]">
          GOAL {level(goal, 0)}
        </span>
        <span className="font-mono text-[10px] tabular-nums tracking-[0.06em] text-[var(--muted)]">
          <span title="Highest true peak since the last settings change or meter reset">PEAK</span> <span ref={peak}>{"—"}</span> TP
        </span>
      </div>
      <span className="absolute bottom-[6px] left-[22px] font-mono text-[10px] text-[var(--muted-foreground)]">{level(MIN, 0)}</span>
      <span className="absolute right-[26px] bottom-[6px] font-mono text-[10px] text-[var(--muted-foreground)]">{level(MAX, 0)}</span>
    </div>
  );
}
