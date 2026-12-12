import { useRef } from "react";
import { useEngine, useFeed } from "../../state/use-engine";
import { useCanvas } from "../canvas";

const SECONDS = 6;
const FPS = 30;

/** Gain reduction over the last six seconds, hanging from the top like a VU's needle trace. */
/** `rise`: the values grow up from the floor (a boost) instead of hanging from the top (a cut). */
export function GrHistory({ kind, max, label, rise = false }: { kind: "glue" | "limit" | "punch"; max: number; label: string; rise?: boolean }) {
  const { meters } = useEngine();
  // Empty until the meters speak: the trace grows in from the right, never a made-up flat line.
  const history = useRef<number[]>(Array.from({ length: SECONDS * FPS }, () => Number.NaN));
  const { ref, redraw } = useCanvas((ctx, w, h) => {
    ctx.strokeStyle = "#16161a";
    ctx.lineWidth = 1;
    ctx.font = "10px 'Geist Mono', ui-monospace, monospace";
    ctx.fillStyle = "#8b8b93";
    ctx.textBaseline = "middle";
    const ticks = max <= 6 ? [1, 2, 4, 6] : [2, 4, 6, 8];
    // Hanging from the top for a cut; growing from the floor for a boost.
    // At rest the line sits 1 px inside the edge, in grey; it lights up only where something moves.
    const yOf = (v: number) => {
      const d = Math.min(h - 4, (v / max) * (h - 4));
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
      const labelY = Math.max(7, Math.min(h - 7, yOf(t)));
      ctx.fillText(`${rise ? "+" : "\u2212"}${t}`, w - 20, labelY);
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
    // Each segment in its own colour: grey where nothing moves, white where the reduction is real.
    ctx.lineWidth = 1.5;
    for (let i = first + 1; i < values.length; i++) {
      const a = values[i - 1] ?? 0;
      const b = values[i] ?? 0;
      ctx.beginPath();
      ctx.moveTo((i - 1) * step, yOf(a));
      ctx.lineTo(i * step, yOf(b));
      ctx.strokeStyle = Math.max(a, b) > 0.05 ? "#e6e6ea" : "#3a3a42";
      ctx.stroke();
    }
  });
  useFeed(meters, (m) => {
    history.current.push(m.gr[kind]);
    history.current.shift();
    redraw();
  });
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-[var(--stp-radius)]" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      <span className="absolute bottom-2 left-3 font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]">{label}</span>
    </div>
  );
}
