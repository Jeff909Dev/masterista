import { useRef } from "react";
import { signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { useCanvas } from "../canvas";

const SECONDS = 6;
const FPS = 30;

/** Gain reduction over the last six seconds, hanging from the top like a VU's needle trace. */
/** `rise`: the values grow up from the floor (a boost) instead of hanging from the top (a cut). */
export function GrHistory({ kind, max, label, rise = false, enabled }: { kind: "glue" | "limit" | "punch"; max: number; label: string; rise?: boolean; enabled: boolean }) {
  const { meters } = useEngine();
  const current = useRef<HTMLSpanElement>(null);
  // Empty until the meters speak: the trace grows in from the right, never a made-up flat line.
  const history = useRef<number[]>(Array.from({ length: SECONDS * FPS }, () => Number.NaN));
  const { ref, redraw } = useCanvas((ctx, w, h) => {
    ctx.strokeStyle = "#16161a";
    ctx.lineWidth = 1;
    ctx.font = "10px 'Geist Mono', ui-monospace, monospace";
    ctx.fillStyle = "#9e9ea7";
    ctx.textBaseline = "middle";
    const ticks = max === 6 ? [2, 4, 6] : [2, 4, 6, 8];
    // Hanging from the top for a cut; growing from the floor for a boost.
    // At rest the line sits 1 px inside the edge, in grey; it lights up only where something moves.
    const yOf = (v: number) => {
      // Leave half a label at the far end, keeping the final tick on the same scale.
      const d = Math.min(1, v / max) * (h - 7);
      return rise ? Math.min(h - 1, h - d) : Math.max(1, d);
    };
    ctx.beginPath();
    ticks.forEach((t) => {
      const y = Math.round(yOf(t)) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w - 24, y);
    });
    ctx.stroke();
    ticks.forEach((t) => {
      ctx.fillText(`${rise ? "+" : "\u2212"}${t}`, w - 20, yOf(t));
    });
    const values = history.current;
    const step = (w - 26) / (values.length - 1);
    const base = rise ? h : 0;
    const first = values.findIndex((v) => Number.isFinite(v));
    if (first < 0) return;
    ctx.beginPath();
    ctx.moveTo(first * step, base);
    for (let i = first; i < values.length; i++) ctx.lineTo(i * step, yOf(values[i] ?? 0));
    ctx.lineTo((values.length - 1) * step, base);
    ctx.closePath();
    ctx.fillStyle = "#2a2a30";
    ctx.fill();
    // Stroke by activity, not once per sample. Keep the two paths disconnected across gaps.
    ctx.lineWidth = 1.5;
    for (const active of [false, true]) {
      ctx.beginPath();
      let joined = false;
      for (let i = first + 1; i < values.length; i++) {
        const a = values[i - 1] ?? 0;
        const b = values[i] ?? 0;
        const draw = (Math.max(a, b) > 0.05) === active;
        if (draw && !joined) ctx.moveTo((i - 1) * step, yOf(a));
        if (draw) ctx.lineTo(i * step, yOf(b));
        joined = draw;
      }
      ctx.strokeStyle = active ? "#e6e6ea" : "#3a3a42";
      ctx.stroke();
    }
  });
  useFeed(meters, (m) => {
    const change = m.gr[kind];
    const text = enabled ? `${signed(rise ? change : -change)} dB` : "OFF";
    if (current.current && current.current.textContent !== text) current.current.textContent = text;
    history.current.push(enabled ? change : 0);
    history.current.shift();
    redraw();
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--stp-radius)]" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-[var(--border)] px-2 font-mono text-[10px] tracking-[0.08em] whitespace-nowrap text-[var(--muted)]">
        <span>{label} · {SECONDS} s</span>
        <span ref={current} className="ml-auto text-[12px] font-semibold tracking-normal text-[var(--foreground)] tabular-nums">—</span>
      </div>
      <div className="relative min-h-0 flex-1">
        <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      </div>
    </div>
  );
}
