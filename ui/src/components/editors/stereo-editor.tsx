import { SIDE_MAX_DB, SIDE_MONO_DB, STEREO_BANDS, STEREO_SPLITS, type EngineState } from "@shared/contract";
import { useEffect, useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { freq } from "../../domain/format";
import { signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { useParam } from "../../state/use-param";
import { useCanvas } from "../canvas";
import { useDragCapture } from "../controls/use-drag-capture";

const RANGES = [`20–${STEREO_SPLITS[0]}`, `${STEREO_SPLITS[0]}–${STEREO_SPLITS[1]}`, `${STEREO_SPLITS[1]}–${freq(STEREO_SPLITS[2])}`, `${freq(STEREO_SPLITS[2])}–20k`];

/** STEREO: the side of each band up or down, the lowest folded to MONO; the scope shows the image. */
export function StereoEditor({ state }: { state: EngineState }) {
  const enabled = (state.params["stereo.on"] ?? 1) >= 0.5;
  return (
    <div className="flex h-full min-h-0 gap-3">
      <div className="grid min-w-0 flex-1 grid-cols-4 gap-2">
        {STEREO_BANDS.map((name, i) => (
          <BandColumn key={name} index={i} name={name} range={RANGES[i] ?? ""} goal={state.target.side[i] ?? null} enabled={enabled} />
        ))}
      </div>
      <Scope compare={state.compare} />
    </div>
  );
}

const valueText = (v: number) => (v <= SIDE_MONO_DB + 0.01 ? "MONO" : `${signed(v)} dB`);

function BandColumn({ index, name, range, goal, enabled }: { index: number; name: string; range: string; goal: number | null; enabled: boolean }) {
  const { meters } = useEngine();
  const side = useParam(`stereo.${index + 1}`);
  const track = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLSpanElement>(null);
  const capture = useDragCapture(side.onGestureEnd);
  useFeed(meters, (m) => {
    const v = m.side[index] ?? -60;
    const text = m.output.shortTerm <= -60 ? "—" : v <= -40 ? "MONO" : `${signed(v, 0)} dB`;
    if (live.current && live.current.textContent !== text) live.current.textContent = text;
  });
  const frac = (side.value - SIDE_MONO_DB) / (SIDE_MAX_DB - SIDE_MONO_DB);
  const unity = (0 - SIDE_MONO_DB) / (SIDE_MAX_DB - SIDE_MONO_DB);
  const set = (clientY: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect) return;
    const f = 1 - Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    side.onChange(Math.round((SIDE_MONO_DB + f * (SIDE_MAX_DB - SIDE_MONO_DB)) * 2) / 2);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 0.5 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -0.5 : 0;
    if (!d && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    side.onChange(e.key === "Home" ? SIDE_MONO_DB : e.key === "End" ? SIDE_MAX_DB : Math.min(SIDE_MAX_DB, Math.max(SIDE_MONO_DB, side.value + d)));
    side.onGestureEnd();
  };
  const ink = enabled ? "#ffffff" : "var(--dfx-disabled)";
  const goalText = goal === null ? "AS IT IS" : goal <= -50 ? "MONO" : `${signed(goal, 0)} dB`;
  return (
    <div className="flex min-h-0 flex-col items-center gap-1.5 rounded-[var(--stp-radius)] px-2 py-2" style={{ backgroundImage: "var(--stp-panel-grad)", boxShadow: "var(--stp-relief-up)" }}>
      <span className="font-mono text-[11px] font-semibold tracking-[0.14em] text-[var(--foreground)]">{name}</span>
      <span className="font-mono text-[10px] tabular-nums text-[var(--muted)]">{range} Hz</span>
      <div
        ref={track}
        role="slider"
        aria-orientation="vertical"
        aria-description={`${range} Hz. Up widens, Home folds to mono. Goal ${goalText}.${enabled ? "" : " STEREO is off."}`}
        tabIndex={0}
        aria-label={`Width ${name.toLowerCase()}`}
        aria-valuemin={SIDE_MONO_DB}
        aria-valuemax={SIDE_MAX_DB}
        aria-valuenow={side.value}
        aria-valuetext={valueText(side.value)}
        title={`Side of the ${name.toLowerCase()} band: down narrows, the bottom is MONO, up widens. Double-click for unity`}
        data-param={`stereo.${index + 1}`}
        className="relative my-1 min-h-0 w-9 flex-1 cursor-ns-resize rounded-[var(--stp-radius-sm)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B]"
        style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)", touchAction: "none" }}
        onPointerDown={(e: ReactPointerEvent<HTMLDivElement>) => {
          if (capture.begin(e)) set(e.clientY);
        }}
        onPointerMove={(e) => { if (capture.owns(e)) set(e.clientY); }}
        {...capture.handlers}
        onDoubleClick={() => {
          side.onChange(0);
          side.onGestureEnd();
        }}
        onKeyDown={onKey}
      >
        <span className="absolute right-1 left-1 h-px bg-[var(--muted-foreground)]" style={{ bottom: `${unity * 100}%` }} />
        <span
          className="absolute right-1 left-1 rounded-[1px]"
          style={{
            bottom: `${Math.min(frac, unity) * 100}%`,
            height: `${Math.abs(frac - unity) * 100}%`,
            background: enabled ? "#3a3a42" : "#222226",
          }}
        />
        <span className="absolute right-[-3px] left-[-3px] h-2.5 rounded-[2px]" style={{ bottom: `calc(${frac * 100}% - 5px)`, background: ink, boxShadow: "0 1px 0 rgba(0,0,0,.9)" }} />
      </div>
      <span className="font-mono text-[13px] font-semibold tabular-nums" style={{ color: ink }} title="Width adjustment. Zero keeps the original width.">
        {valueText(side.value)}
      </span>
      <span className="font-mono text-[11px] tracking-[0.04em] whitespace-nowrap text-[var(--muted)]" title="Output side level relative to the centre in this band">
        NOW <span ref={live} className="text-[var(--mst-out)] tabular-nums">{"—"}</span>
      </span>
      <span className="font-mono text-[11px] tracking-[0.04em] whitespace-nowrap text-[var(--muted)]" title="Goal for the sides relative to the centre">
        GOAL <span className="text-[var(--foreground)] tabular-nums">{goalText}</span>
      </span>
    </div>
  );
}

/** The image: mid up, side across, and the correlation under it. */
function Scope({ compare }: { compare: boolean }) {
  const { spectrum, meters } = useEngine();
  const corrBar = useRef<HTMLSpanElement>(null);
  const corrText = useRef<HTMLSpanElement>(null);
  const points = useRef<number[]>([]);
  const { ref, redraw } = useCanvas((ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) / 2 - 6;
    ctx.strokeStyle = "#1c1c21";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx - r * 0.7, cy - r * 0.7);
    ctx.lineTo(cx + r * 0.7, cy + r * 0.7);
    ctx.moveTo(cx + r * 0.7, cy - r * 0.7);
    ctx.lineTo(cx - r * 0.7, cy + r * 0.7);
    ctx.stroke();
    ctx.fillStyle = "#9e9ea7";
    ctx.font = "10px 'Geist Mono', ui-monospace, monospace";
    ctx.fillText("M", cx + 4, cy - r + 8);
    ctx.fillText("L", cx - r * 0.7 - 2, cy - r * 0.7 - 4);
    ctx.fillText("R", cx + r * 0.7 - 4, cy - r * 0.7 - 4);
    const p = points.current;
    ctx.fillStyle = compare ? "#8e97ab" : "#2fc6b4";
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = cx + (p[i + 1] ?? 0) * r * 1.4;
      const y = cy - (p[i] ?? 0) * r * 1.4;
      if (p[i] || p[i + 1]) ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  });
  useEffect(() => { redraw(); }, [compare, redraw]);
  useFeed(spectrum, (s) => {
    points.current = s.scope;
    redraw();
  });
  useFeed(meters, (m) => {
    const silent = m.output.shortTerm <= -60;
    const c = silent ? 0 : Math.max(-1, Math.min(1, m.correlation));
    if (corrBar.current) {
      corrBar.current.style.left = c >= 0 ? "50%" : `${50 + c * 50}%`;
      corrBar.current.style.width = `${Math.abs(c) * 50}%`;
      corrBar.current.style.background = c < 0 ? "var(--mst-bad)" : "var(--mst-out)";
    }
    if (corrText.current) corrText.current.textContent = silent ? "—" : (c >= 0 ? "+" : "−") + Math.abs(c).toFixed(2);
  });
  return (
    <div className="flex w-[176px] shrink-0 flex-col gap-2">
      <div className="relative aspect-square max-h-[calc(100%-120px)] w-full overflow-hidden rounded-[var(--stp-radius)]" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }} title="Output stereo image. The centre is vertical and the sides spread across.">
        <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1" title="Left/right correlation. Negative values can mean cancellation in mono.">
        <div className="flex justify-between font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]">
          <span>CORRELATION</span>
          <span ref={corrText} className="tabular-nums text-[var(--foreground)]">
            {"—"}
          </span>
        </div>
        <div className="relative h-2 overflow-hidden rounded-[1px] bg-[var(--display)]" style={{ boxShadow: "inset 0 0 0 1px #000" }}>
          <span className="absolute inset-y-0 left-1/2 w-px bg-[var(--muted-foreground)]" />
          <span ref={corrBar} className="absolute inset-y-0" style={{ left: "50%", width: 0 }} />
        </div>
        <div className="flex justify-between font-mono text-[10px] text-[var(--muted-foreground)]">
          <span>{"−"}1</span>
          <span>0</span>
          <span>+1</span>
        </div>
      </div>
      <p className="m-0 text-[12px] leading-[16px] text-[var(--muted)]">
        Raise a fader to widen. NOW and GOAL compare the sides with the centre.
      </p>
    </div>
  );
}
