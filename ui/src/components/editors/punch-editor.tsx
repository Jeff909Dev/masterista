import type { EngineState } from "@shared/contract";
import { useParam } from "../../state/use-param";
import { Knob } from "../controls/knob";
import { GrHistory } from "./history";

/** PUNCH: a transient shaper. Up brings the attack of every hit forward, down softens it. */
export function PunchEditor({ state }: { state: EngineState }) {
  const punch = useParam("punch.amount");
  const enabled = (state.params["punch.on"] ?? 1) >= 0.5;
  return (
    <div className="flex h-full min-h-0 gap-4">
      <div className="flex w-[200px] shrink-0 flex-col items-center gap-3 pt-1">
        <Knob
          size={88}
          label="PUNCH"
          value={punch.value}
          min={-1}
          max={1}
          step={0.01}
          bipolar
          defaultValue={0}
          format={(v) => (Math.abs(v) < 0.005 ? "0" : `${v > 0 ? "+" : "−"}${Math.round(Math.abs(v) * 100)}`)}
          valueText={(v) => (Math.abs(v) < 0.005 ? "neutral" : `${v > 0 ? "more punch" : "softer"} ${Math.round(Math.abs(v) * 100)}%`)}
          hint="Up: the attack of every hit comes forward. Down: hits soften"
          inactive={enabled ? undefined : "PUNCH is off"}
          onChange={punch.onChange}
          onGestureEnd={punch.onGestureEnd}
          param="punch.amount"
        />
        <div className="flex w-full justify-between font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]">
          <span>SOFTER</span>
          <span>MORE PUNCH</span>
        </div>
        <p className="m-0 text-center text-[12px] leading-snug text-[var(--muted)]">
          Turn up for a sharper kick or snare. Turn down to soften the attack.
        </p>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Envelope amount={enabled ? punch.value : 0} />
        <GrHistory key={punch.value >= 0 ? "lift" : "soften"} kind="punch" enabled={enabled} max={6} rise={punch.value >= 0} label="ATTACK CHANGE" />
      </div>
    </div>
  );
}

/** One hit, before (grey) and after (white): what the knob does to its attack. */
function Envelope({ amount }: { amount: number }) {
  const w = 400;
  const h = 120;
  const before: string[] = [];
  const after: string[] = [];
  for (let i = 0; i <= 200; i++) {
    const t = i / 200; // 0..1 of 200 ms
    const env = t < 0.012 ? t / 0.012 : Math.exp(-(t - 0.012) * 7);
    // The attack is where a fast envelope runs ahead of a slow one: the first 30 ms or so.
    const attack = Math.max(0, Math.exp(-t * 22) - 0.05);
    const gain = 10 ** ((amount * 0.75 * 12 * attack) / 20);
    before.push(`${(t * w).toFixed(1)},${(h - 8 - env * (h - 24) * 0.62).toFixed(1)}`);
    after.push(`${(t * w).toFixed(1)},${(h - 8 - Math.min(1.55, env * gain) * (h - 24) * 0.62).toFixed(1)}`);
  }
  return (
    <div className="relative h-[52%] min-h-0 overflow-hidden rounded-[var(--stp-radius)]" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" role="img" aria-label="Example hit before and after PUNCH">
        <line x1={0} y1={h - 8} x2={w} y2={h - 8} stroke="#26262c" />
        <polyline points={before.join(" ")} fill="none" stroke="#6b7386" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        <polyline points={after.join(" ")} fill="none" stroke="#ffffff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute top-2 right-3 flex gap-3 font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]">
        <span>EXAMPLE</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 bg-[#6b7386]" />HIT IN</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 bg-white" />HIT OUT</span>
      </div>
    </div>
  );
}
