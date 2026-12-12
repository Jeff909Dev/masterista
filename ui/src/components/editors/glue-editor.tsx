import { GLUE_MODE_LABELS, GLUE_MODES, type EngineState } from "@shared/contract";
import { level } from "../../domain/format";
import { useParam } from "../../state/use-param";
import { Knob } from "../controls/knob";
import { Segmented } from "../controls/segmented";
import { Toggle } from "../controls/toggle";
import { GrHistory } from "./history";

/** The modes' timing, as the engine runs them (plugin/src/dsp/MasterChain.cpp glueShape). */
const SHAPES = {
  light: { ratio: 1.5, attack: 50, release: 300, knee: 8 },
  dynamic: { ratio: 2, attack: 30, release: 150, knee: 6 },
  tight: { ratio: 3, attack: 10, release: 80, knee: 4 },
} as const;

const thresholdOf = (ref: number, amount: number) => ref + 3 - 12 * amount;

/** GLUE: a stereo bus compressor whose threshold sits on the song's own loud level. */
export function GlueEditor({ state }: { state: EngineState }) {
  const mode = useParam("glue.mode");
  const amount = useParam("glue.amount");
  const schp = useParam("glue.schp");
  const enabled = (state.params["glue.on"] ?? 1) >= 0.5;
  const modeId = GLUE_MODES[Math.round(mode.value)] ?? "light";
  const shape = SHAPES[modeId];
  const threshold = thresholdOf(state.glueRef, amount.value);
  const inactive = enabled ? undefined : "GLUE is off";
  return (
    <div className="flex h-full min-h-0 gap-4">
      <div className="flex w-[220px] shrink-0 flex-col gap-2">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]">MODE</span>
          <Segmented
            ariaLabel="Glue mode"
            value={modeId}
            onChange={(m) => mode.set(GLUE_MODES.indexOf(m))}
            segmentWidth={70}
            inactive={inactive}
            param="glue.mode"
            options={GLUE_MODES.map((m) => ({
              value: m,
              label: GLUE_MODE_LABELS[m],
              title: m === "light" ? "Slow and gentle: holds the mix together" : m === "dynamic" ? "Moves with the groove" : "Fast and dense: controlled, loud",
            }))}
          />
        </div>
        <div className="flex items-center gap-4">
          <Knob
            size={64}
            label="AMOUNT"
            value={amount.value}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0}
            format={(v) => `${Math.round(v * 100)}`}
            valueText={(v) => `${Math.round(v * 100)}%`}
            hint="How far under the song's loud level the threshold goes"
            inactive={inactive}
            onChange={amount.onChange}
            onGestureEnd={amount.onGestureEnd}
            param="glue.amount"
          />
          <Toggle
            on={schp.value >= 0.5}
            onChange={(v) => schp.set(v ? 1 : 0)}
            label={<>SC 250 <span className="normal-case">Hz</span></>}
            height={28}
            ariaLabel="SC 250 Hz, sidechain bass filter"
            title="Reduce the bass feeding the detector so the kick triggers less compression"
            param="glue.schp"
          />
        </div>
        <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[11px] leading-[16px] tracking-[0.06em]">
          {[
            ["THRESHOLD", `${level(threshold)} dB`],
            ["RATIO", `${shape.ratio}:1`],
            ["ATTACK", `${shape.attack} ms`],
            ["RELEASE", `${shape.release} ms`],
          ].map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-[var(--muted)]">{k}</dt>
              <dd className="m-0 text-right text-[var(--foreground)] tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-[12px] leading-snug text-[var(--muted)]">
          Higher AMOUNT compresses more. SC makes GLUE react less to bass.
        </p>
      </div>
      <div className="flex min-w-0 flex-1 gap-2">
        <GrHistory kind="glue" enabled={enabled} max={6} label="REDUCTION" />
        <Curve ratio={shape.ratio} knee={shape.knee} threshold={threshold} reference={state.glueRef} enabled={enabled} />
      </div>
    </div>
  );
}

/** The static curve: level in against level out, with the song's loud level marked. */
function Curve({ ratio, knee, threshold, reference, enabled }: { ratio: number; knee: number; threshold: number; reference: number; enabled: boolean }) {
  const lo = reference - 24;
  const hi = reference + 6;
  const size = 132;
  const pos = (db: number) => ((db - lo) / (hi - lo)) * size;
  const out = (x: number) => {
    const over = x - threshold;
    if (over <= -knee / 2) return x;
    if (over >= knee / 2) return threshold + over / ratio;
    const k = over + knee / 2;
    return x + ((1 / ratio - 1) * k * k) / (2 * knee);
  };
  const points: string[] = [];
  for (let x = lo; x <= hi; x += 0.5) points.push(`${pos(x).toFixed(1)},${(size - pos(out(x))).toFixed(1)}`);
  return (
    <div className="relative w-[152px] shrink-0 self-start rounded-[var(--stp-radius)] p-2.5 pb-6 min-[1000px]:w-[212px]" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }} title="Input level across, output level up. The vertical line marks the reference level.">
      <svg className="aspect-square w-full" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Glue compression curve">
        <line x1={0} y1={size} x2={size} y2={0} stroke="#26262c" strokeDasharray="3 3" />
        <line x1={pos(reference)} y1={0} x2={pos(reference)} y2={size} stroke="#2fc6b4" strokeWidth={1} />
        <circle cx={pos(threshold)} cy={size - pos(out(threshold))} r={3} fill="var(--display)" stroke="var(--foreground)" />
        <polyline points={points.join(" ")} fill="none" stroke={enabled ? "#ffffff" : "var(--dfx-disabled)"} strokeWidth={2} />
      </svg>
      <span className="absolute bottom-1.5 left-2.5 font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]">IN</span>
      <span className="absolute top-1.5 right-2.5 font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]">OUT</span>
    </div>
  );
}
