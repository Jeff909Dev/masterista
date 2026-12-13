import { DISPLAY_FREQS, THIRDS, type EngineState, type SpectrumFrame } from "@shared/contract";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { curveAt, eqOf, freqOfX, referenceLevel, warmthSounds, xOfFreq } from "../../domain/eq";
import { freq, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { useCanvas } from "../canvas";
import { Presence } from "./presence";

/** The display's vertical range either side of its centre, in dB (EQ gain and spectrum alike). */
const RANGE_DB = 15;
const PAD = 10;
const GRID_FREQS = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
const MASTER = { line: "#5fe0cf", top: "#1f6f66", middle: "#123a36", floor: "#0b1514" };
const MIX = { line: "#c4cde0", top: "#515e78", middle: "#2b3447", floor: "#10141d" };

export const yOfDb = (db: number, h: number) => h / 2 - (db / RANGE_DB) * (h / 2 - PAD);
export const dbOfY = (y: number, h: number) => ((h / 2 - y) / (h / 2 - PAD)) * RANGE_DB;

/** The EQ overlay owns the gain scale. The read-only display only shows the music and the goal. */
export function Spectrum({ state, children }: {
  state: EngineState;
  children?: (size: { w: number; h: number }) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 260 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="relative min-h-0 flex-1 rounded-[var(--stp-radius)]" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <Legend state={state} enabled={children ? (state.params["eq.on"] ?? 1) >= 0.5 : undefined} />
      <div ref={box} className={`absolute top-6 bottom-4 left-0 ${children ? "right-8" : "right-0"}`}>
        <SpectrumCanvas target={state.target} width={size.w} tone={state.compare ? MIX : MASTER} />
        {children?.(size)}
        {GRID_FREQS.map(fr => (
          <span key={fr} aria-hidden="true" className="absolute top-full -translate-x-1/2 font-mono text-[10px] text-[var(--muted)]" style={{ left: `${xOfFreq(fr, 100)}%` }}>
            {freq(fr)}
          </span>
        ))}
        {children && [12, 6, 0, -6, -12].map((db) => (
          <span
            key={db}
            aria-hidden="true"
            className="pointer-events-none absolute -right-6 font-mono text-[10px] leading-[14px] tabular-nums text-[var(--muted)]"
            style={{ top: yOfDb(db, size.h) - 7 }}
          >
            {db === 0 ? "0" : signed(db, 0)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Legend({ state, enabled }: { state: EngineState; enabled?: boolean }) {
  const source = state.compare ? state.analysis.result && !state.analysis.matching ? "MATCHED MIX" : "BYPASS" : state.analysis.result ? "MASTER" : "OUTPUT";
  const swatches = {
    line: (color: string) => ({ width: 12, height: 2, background: color }),
    dash: (color: string) => ({ width: 12, height: 2, background: `repeating-linear-gradient(90deg, ${color} 0 4px, transparent 4px 7px)` }),
    band: (color: string) => ({ width: 12, height: 8, background: "#1a1e25", boxShadow: `inset 0 0 0 1px ${color}` }),
  };
  const item = (color: string, label: string, title: string, swatch: keyof typeof swatches = "line") => (
    <span className="flex items-center gap-1.5" title={title}>
      <span aria-hidden="true" className="inline-block" style={swatches[swatch](color)} />
      {label}
    </span>
  );
  // Only the EQ editor draws WARMTH's dashed curve, and only while it sounds.
  const warm = enabled && warmthSounds(eqOf(state.params, state.warmthBells));
  return (
    <div
      className="flex h-6 items-center gap-3 px-3 font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]"
    >
      <span className="mr-auto flex items-center gap-4">
        <span>{enabled === undefined ? "TONAL BALANCE" : enabled ? "EQ GAIN · dB" : "EQ OFF"}</span>
        {enabled !== undefined && state.presenceArmed && <Presence state={state} />}
      </span>
      {item(state.compare ? MIX.line : MASTER.line, source, "Output spectrum, live and averaged")}
      {item("var(--mst-in)", state.compare ? "INPUT" : "MIX", "Your mix as it comes in, averaged")}
      {item("#3d4658", "GOAL", "The goal's tonal range: where a master of this kind sits", "band")}
      {enabled !== undefined && item(enabled ? "#ffffff" : "var(--dfx-disabled)", "EQ", "EQ response in dB")}
      {warm && item("#ffffff", "WARMTH", "WARMTH's two bells alone, at the knob's amount", "dash")}
    </div>
  );
}

/** The grid, the goal's range and the spectra: redrawn on every spectrum frame, never by React. */
function SpectrumCanvas({ target, width, tone }: { target: EngineState["target"]; width: number; tone: typeof MASTER }) {
  const { spectrum } = useEngine();
  const frame = useRef<SpectrumFrame | null>(null);
  // The target follows the live display scale, but its dB values only change with the goal.
  const range = useMemo(() => Array.from({ length: Math.ceil(width / 4) + 1 }, (_, i) => {
    const x = Math.min(i * 4, width);
    const hz = freqOfX(x, width);
    const centre = curveAt(THIRDS, target.tone, hz);
    const spread = curveAt(THIRDS, target.tolerance, hz);
    return { x, high: centre + spread, low: centre - spread };
  }), [target, width]);

  const { ref, redraw } = useCanvas((ctx, w, h) => {
    // Grid.
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#16161a";
    ctx.beginPath();
    GRID_FREQS.forEach((f) => {
      const x = Math.round(xOfFreq(f, w)) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    });
    [-12, -6, 6, 12].forEach((db) => {
      const y = Math.round(yOfDb(db, h)) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    });
    ctx.stroke();
    ctx.strokeStyle = "#26262c";
    ctx.beginPath();
    ctx.moveTo(0, Math.round(h / 2) + 0.5);
    ctx.lineTo(w, Math.round(h / 2) + 0.5);
    ctx.stroke();

    const f = frame.current;
    const ref = f ? referenceLevel(DISPLAY_FREQS, f.outputAvg) : 0;
    const sounding = !!f && Math.max(...f.outputAvg) > -110;
    // The music and the goal move together to fit the plot: down when the loudest band would leave it at
    // the top, but never so far that the mids (200 Hz to 8 kHz) fall through the floor; they matter most.
    // When the music spreads wider than the plot (25 dB between its loudest band and its quietest from
    // 60 Hz to 10 kHz), the scale is squeezed for the music and the goal alike, never cut.
    let shift = 0;
    let squeeze = 1;
    if (sounding && f) {
      const rel = f.outputAvg.map((v) => v - ref);
      const inBand = rel.filter((_, i) => (DISPLAY_FREQS[i] ?? 0) >= 60 && (DISPLAY_FREQS[i] ?? 0) <= 10000);
      const top = Math.max(...rel);
      const bottom = Math.min(...inBand);
      squeeze = Math.min(1, 25 / Math.max(1e-3, top - bottom));
      shift = Math.min(0, 12 - top * squeeze);
      shift = Math.max(shift, -13 - bottom * squeeze);
    }
    const xs = DISPLAY_FREQS.map((fr) => xOfFreq(fr, w));
    const yOf = (v: number) => yOfDb((v - ref) * squeeze + shift, h);

    // The goal's range, centred on the master's own level so the two can be compared.
    const goalY = (db: number) => yOfDb(db * squeeze + shift, h);
    ctx.beginPath();
    range.forEach(({ x, high }) => ctx.lineTo(x, goalY(high)));
    for (let i = range.length - 1; i >= 0; i--) {
      const sample = range[i]!;
      ctx.lineTo(sample.x, goalY(sample.low));
    }
    ctx.closePath();
    ctx.fillStyle = "#1a1e25";
    ctx.fill();
    ctx.strokeStyle = "#3d4658";
    ctx.lineWidth = 1;
    ctx.beginPath();
    range.forEach(({ x, high }) => ctx.lineTo(x, goalY(high)));
    range.forEach(({ x, low }, i) => i ? ctx.lineTo(x, goalY(low)) : ctx.moveTo(x, goalY(low)));
    ctx.stroke();

    if (f && sounding) {
      // The monitored signal, bright at its edge and dark below.
      // Smoothed over a third of an octave (1-2-1 on the sixth-octave bins): a song's single notes
      // would otherwise make it a comb.
      const live = f.output.map((v, i) => 0.25 * (f.output[i - 1] ?? v) + 0.5 * v + 0.25 * (f.output[i + 1] ?? v));
      ctx.beginPath();
      ctx.moveTo(0, h);
      live.forEach((v, i) => ctx.lineTo(xs[i] ?? 0, Math.max(0, yOf(v))));
      ctx.lineTo(w, h);
      ctx.closePath();
      const fill = ctx.createLinearGradient(0, 0, 0, h);
      fill.addColorStop(0, tone.top);
      fill.addColorStop(0.55, tone.middle);
      fill.addColorStop(1, tone.floor);
      ctx.fillStyle = fill;
      ctx.fill();
    }

    function line(values: number[], color: string, width: number) {
      ctx.beginPath();
      values.forEach((v, i) => (i ? ctx.lineTo(xs[i] ?? 0, yOf(v)) : ctx.moveTo(xs[i] ?? 0, yOf(v))));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    if (f && sounding) {
      line(f.inputAvg, "#8e97ab", 1.25);
      line(f.outputAvg, tone.line, 2);
    }

  });

  useFeed(spectrum, (s) => {
    frame.current = s;
    redraw();
  });
  // A new goal redraws its range at once, playing or not.
  useEffect(() => { redraw(); }, [range, tone, redraw]);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}
