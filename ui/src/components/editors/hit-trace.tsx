import { useMemo, useRef, useState } from "react";
import { exampleHit, hitPoints } from "../../domain/punch";
import { useEngine, useFeed } from "../../state/use-engine";

export function HitTrace({ amount, mini = false, ink = "#ffffff" }: { amount: number; mini?: boolean; ink?: string }) {
  const { meters } = useEngine();
  const [hit, setHit] = useState(() => meters.latest?.punchHit ?? null);
  const sequence = useRef(hit?.sequence);
  useFeed(meters, m => {
    if (m.punchHit?.sequence === sequence.current) return;
    sequence.current = m.punchHit?.sequence;
    setHit(m.punchHit);
  });
  const points = useMemo(() => hitPoints(hit ?? exampleHit(amount)), [hit, amount]);
  const trace = (
    <svg viewBox="0 0 400 100" preserveAspectRatio="none" className={mini ? "h-[22px] min-w-0 flex-1" : "min-h-0 w-full flex-1"}
      aria-hidden={mini} role="img" aria-label={`${hit ? "Last" : "Example"} hit before and after PUNCH, ${hit?.ms ?? 150} milliseconds`}>
      {!mini && <line x1={0} y1={96} x2={400} y2={96} stroke="var(--mst-grid-hi)" vectorEffect="non-scaling-stroke" />}
      <polygon points={points.difference} fill="var(--mst-goal-edge)" />
      <polyline points={points.input} fill="none" stroke="var(--mst-hit-in)" strokeWidth={mini ? 1.5 : 2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <polyline points={points.output} fill="none" stroke={ink} strokeWidth={mini ? 1.5 : 2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
  if (mini) return trace;
  return (
    <div className="flex h-[52%] min-h-0 flex-col rounded-[var(--stp-radius)] px-2 pb-1" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <div className="flex h-7 shrink-0 items-center gap-3 px-1 font-mono text-[10px] tracking-[0.1em] tabular-nums text-[var(--muted)]">
        <span className="mr-auto">{hit ? `LAST HIT · ${hit.ms} ms` : "EXAMPLE"}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 bg-[var(--mst-hit-in)]" />HIT IN</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 bg-white" />HIT OUT</span>
      </div>
      {trace}
    </div>
  );
}
