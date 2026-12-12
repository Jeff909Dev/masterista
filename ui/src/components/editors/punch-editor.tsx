import type { EngineState } from "@shared/contract";
import { useParam } from "../../state/use-param";
import { Knob } from "../controls/knob";
import { HitTrace } from "./hit-trace";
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
        <HitTrace amount={enabled ? punch.value : 0} />
        <GrHistory key={punch.value >= 0 ? "lift" : "soften"} kind="punch" enabled={enabled} max={6} rise={punch.value >= 0} label="ATTACK CHANGE" />
      </div>
    </div>
  );
}
