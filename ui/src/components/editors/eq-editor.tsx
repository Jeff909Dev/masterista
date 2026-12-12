import { BAND_DEFAULT_FREQ, BAND_TYPES, DISPLAY_FREQS, THIRDS, type BandType, type EngineState, type SpectrumFrame } from "@shared/contract";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { bandsOf, curveAt, eqResponseDb, freqOfX, referenceLevel, xOfFreq } from "../../domain/eq";
import { freq as freqText, freqWithUnit, percent, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { useParam } from "../../state/use-param";
import { useCanvas } from "../canvas";
import { Knob } from "../controls/knob";
import { Segmented } from "../controls/segmented";
import { Toggle } from "../controls/toggle";

/** The display's vertical range either side of its centre, in dB (EQ gain and spectrum alike). */
const RANGE_DB = 15;
const PAD = 10;
const TYPE_LABEL: Record<BandType, string> = { lowCut: "LOW CUT", lowShelf: "LOW SHELF", bell: "BELL", highShelf: "HIGH SHELF" };
const GRID_FREQS = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
const LABEL_FREQS = [50, 100, 200, 500, 1000, 2000, 5000, 10000];

const yOfDb = (db: number, h: number) => h / 2 - (db / RANGE_DB) * (h / 2 - PAD);
const dbOfY = (y: number, h: number) => ((h / 2 - y) / (h / 2 - PAD)) * RANGE_DB;

/** EQ: seven bands over the live spectrum, the mix as it came in and the goal's tonal range. */
export function EqEditor({ state }: { state: EngineState }) {
  const [selected, setSelected] = useState(3);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 260 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const bands = bandsOf(state.params);
  const eqOn = (state.params["eq.on"] ?? 1) >= 0.5;
  const mix = state.params["eq.mix"] ?? 1;

  // The EQ's own curve, from the parameters.
  const points: string[] = [];
  const fill: string[] = [];
  for (let x = 0; x <= size.w; x += 2) {
    const y = yOfDb(eqResponseDb(bands, mix, eqOn, freqOfX(x, size.w)), size.h);
    points.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  fill.push(`0,${size.h / 2}`, ...points, `${size.w},${size.h / 2}`);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden rounded-[var(--stp-radius)]" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
        <SpectrumCanvas state={state} />
        <svg className="absolute inset-0" width={size.w} height={size.h} aria-label="EQ curve">
          <polygon points={fill.join(" ")} fill={eqOn ? "#ffffff12" : "transparent"} />
          <polyline points={points.join(" ")} fill="none" stroke={eqOn ? "#ffffff" : "var(--dfx-disabled)"} strokeWidth={2} strokeLinejoin="round" />
          {bands.map((b, i) => (
            <BandNode key={i} index={i} band={b} width={size.w} height={size.h} selected={selected === i + 1} onSelect={() => setSelected(i + 1)} eqOn={eqOn} mix={mix} />
          ))}
        </svg>
        <Legend comparing={state.compare} />
        {/* The dB scale above the curve, on chips of the display's black, so no line ever covers it. */}
        {[12, 6, 0, -6, -12].map((db) => (
          <span
            key={db}
            aria-hidden="true"
            className="pointer-events-none absolute right-1 rounded-[2px] px-1 font-mono text-[10px] leading-[14px] tabular-nums text-[var(--muted)]"
            style={{ top: Math.max(2, yOfDb(db, size.h) - 7), background: "var(--display)", boxShadow: "inset 0 0 0 1px #000" }}
          >
            {db === 0 ? "0" : signed(db, 0)}
          </span>
        ))}
      </div>
      <div className="flex h-[62px] shrink-0 items-center gap-4 px-1">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]">BAND</span>
          <Segmented
            ariaLabel="Band"
            value={selected}
            onChange={setSelected}
            segmentWidth={24}
            options={BAND_TYPES.map((t, i) => ({ value: i + 1, label: String(i + 1), title: `Band ${i + 1}: ${TYPE_LABEL[t].toLowerCase()}` }))}
          />
        </div>
        <BandControls key={selected} band={selected} />
      </div>
    </div>
  );
}

function Legend({ comparing }: { comparing: boolean }) {
  const item = (color: string, label: string, title: string, swatch: "line" | "band" = "line") => (
    <span className="flex items-center gap-1.5" title={title}>
      <span aria-hidden="true" className="inline-block" style={swatch === "line" ? { width: 12, height: 2, background: color } : { width: 12, height: 8, background: "#1a1e25", boxShadow: `inset 0 0 0 1px ${color}` }} />
      {label}
    </span>
  );
  return (
    <div
      className="pointer-events-auto absolute top-2 right-12 flex items-center gap-3 rounded-[var(--stp-radius-sm)] px-2 py-1 font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]"
      style={{ background: "var(--display)", boxShadow: "inset 0 0 0 1px #000" }}
    >
      {item("var(--mst-out)", comparing ? "MATCHED MIX" : "MASTER", comparing ? "Your mix at matched loudness, live and averaged" : "The master's spectrum, live and averaged")}
      {item("var(--mst-in)", "MIX", "Your mix as it comes in, averaged")}
      {item("#3d4658", "GOAL", "The goal's tonal range: where a master of this kind sits", "band")}
      {item("#ffffff", "EQ", "What the EQ does")}
    </div>
  );
}

/** The grid, the goal's range and the spectra: redrawn on every spectrum frame, never by React. */
function SpectrumCanvas({ state }: { state: EngineState }) {
  const { spectrum } = useEngine();
  const frame = useRef<SpectrumFrame | null>(null);
  const target = useRef(state.target);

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
    const t = target.current;
    const upper: [number, number][] = [];
    const lower: [number, number][] = [];
    for (let x = 0; x <= w; x += 4) {
      const fr = freqOfX(x, w);
      const centre = curveAt(THIRDS, t.tone, fr);
      const tol = curveAt(THIRDS, t.tolerance, fr);
      upper.push([x, yOfDb((centre + tol) * squeeze + shift, h)]);
      lower.push([x, yOfDb((centre - tol) * squeeze + shift, h)]);
    }
    ctx.beginPath();
    upper.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    [...lower].reverse().forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.closePath();
    ctx.fillStyle = "#1a1e25";
    ctx.fill();
    ctx.strokeStyle = "#3d4658";
    ctx.lineWidth = 1;
    ctx.beginPath();
    upper.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.beginPath();
    lower.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();

    if (f && sounding) {
      // The master now: a filled area from the floor, one path, bright at its edge and dark below.
      // Smoothed over a third of an octave (1-2-1 on the sixth-octave bins): a song's single notes
      // would otherwise make it a comb.
      const live = f.output.map((v, i) => 0.25 * (f.output[i - 1] ?? v) + 0.5 * v + 0.25 * (f.output[i + 1] ?? v));
      ctx.beginPath();
      ctx.moveTo(0, h);
      live.forEach((v, i) => ctx.lineTo(xs[i] ?? 0, Math.max(0, yOf(v))));
      ctx.lineTo(w, h);
      ctx.closePath();
      const fill = ctx.createLinearGradient(0, 0, 0, h);
      fill.addColorStop(0, "#1f6f66");
      fill.addColorStop(0.55, "#123a36");
      fill.addColorStop(1, "#0b1514");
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
      line(f.outputAvg, "#5fe0cf", 2);
    }

    // The axes last, over the music, in the muted grey (5.3:1 on the display).
    ctx.font = "10px 'Geist Mono', ui-monospace, monospace";
    ctx.fillStyle = "#8b8b93";
    ctx.textBaseline = "bottom";
    LABEL_FREQS.forEach((fr) => ctx.fillText(freqText(fr), xOfFreq(fr, w) + 3, h - 3));
  });

  useFeed(spectrum, (s) => {
    frame.current = s;
    redraw();
  });
  // A new goal redraws its range at once, playing or not.
  useEffect(() => {
    target.current = state.target;
    redraw();
  }, [state.target, redraw]);
  return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}

/** One draggable band: left and right is its frequency, up and down its gain, the wheel its Q. */
function BandNode({ index, band, width, height, selected, onSelect, eqOn, mix }: {
  index: number;
  band: { on: boolean; freq: number; gain: number; q: number };
  width: number;
  height: number;
  selected: boolean;
  onSelect: () => void;
  eqOn: boolean;
  mix: number;
}) {
  const n = index + 1;
  const type = BAND_TYPES[index] ?? "bell";
  const freqP = useParam(`eq.${n}.freq`);
  const gainP = useParam(`eq.${n}.gain`);
  const qP = useParam(`eq.${n}.q`);
  const drag = useRef<{ x: number; y: number; plotX: number; gain: number } | null>(null);
  const [held, setHeld] = useState(false);
  const wheelEnd = useRef(0);
  useEffect(() => () => window.clearTimeout(wheelEnd.current), []);
  const shaped = type !== "lowCut";
  // Inside the display even at 20 Hz and 20 kHz, so every node can be grabbed.
  const x = Math.min(width - 14, Math.max(14, xOfFreq(freqP.value, width)));
  const y = Math.max(14, Math.min(height - 14, yOfDb(shaped ? gainP.value * mix : 0, height)));
  const readout = `${freqWithUnit(freqP.value)}${shaped ? ` · ${signed(gainP.value)} dB` : ""}`;
  const chipWidth = readout.length * 7 + 16;

  const move = (e: ReactPointerEvent<SVGGElement>) => {
    const last = drag.current;
    if (!last) return;
    const scale = e.shiftKey ? 0.25 : 1;
    const dx = (e.clientX - last.x) * scale;
    const dy = (e.clientY - last.y) * scale;
    last.x = e.clientX;
    last.y = e.clientY;
    if (dx) {
      last.plotX = Math.max(0, Math.min(width, last.plotX + dx));
      freqP.onChange(Math.round(freqOfX(last.plotX, width)));
    }
    if (dy && shaped && mix > 0) {
      last.gain = Math.min(12, Math.max(-12, last.gain + dbOfY(height / 2 + dy, height) / mix));
      gainP.onChange(Math.round(last.gain * 10) / 10);
    }
  };
  const end = (e: ReactPointerEvent<SVGGElement>) => {
    if (!drag.current) return;
    drag.current = null;
    setHeld(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    freqP.onGestureEnd();
    if (shaped) gainP.onGestureEnd();
  };
  const key = (e: KeyboardEvent<SVGGElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const direction = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (direction) {
      const ratio = 2 ** (direction / (e.shiftKey ? 120 : 12));
      const step = Math.max(1, Math.round(freqP.value * Math.abs(ratio - 1)));
      void freqP.set(Math.min(20000, Math.max(20, freqP.value + direction * step)));
    } else if (e.key === "Home" || e.key === "End") {
      void freqP.set(e.key === "Home" ? 20 : 20000);
    } else if (shaped && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      const delta = (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 0.1 : 0.5);
      void gainP.set(Math.round(Math.min(12, Math.max(-12, gainP.value + delta)) * 10) / 10);
    } else return;
    e.preventDefault();
  };
  const wheel = (e: ReactWheelEvent<SVGGElement>) => {
    onSelect();
    const next = Math.min(6, Math.max(0.3, qP.value * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
    qP.onChange(Math.round(next * 100) / 100);
    window.clearTimeout(wheelEnd.current);
    wheelEnd.current = window.setTimeout(() => qP.onGestureEnd(), 300);
  };
  const ink = !band.on || !eqOn ? "var(--dfx-disabled)" : "#ffffff";

  return (
    <g
      role="slider"
      tabIndex={0}
      aria-label={`Band ${n}, ${TYPE_LABEL[type].toLowerCase()}`}
      aria-valuemin={20}
      aria-valuemax={20000}
      aria-valuenow={freqP.value}
      aria-valuetext={readout}
      aria-describedby="eq-gesture-hint"
      data-band={n}
      className="eq-node cursor-grab touch-none outline-none active:cursor-grabbing"
      data-held={held || undefined}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        onSelect();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, plotX: xOfFreq(freqP.value, width), gain: gainP.value };
        setHeld(true);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onWheel={wheel}
      onDoubleClick={() => {
        if (!shaped) return;
        gainP.onChange(0);
        gainP.onGestureEnd();
      }}
      onFocus={onSelect}
    >
      <title>{`Band ${n} · ${TYPE_LABEL[type]} · ${freqWithUnit(freqP.value)}${shaped ? ` · ${signed(gainP.value)} dB · Q ${qP.value.toFixed(2)}` : ""}. Drag to move, wheel for Q${shaped ? ", double-click for 0 dB" : ""}`}</title>
      <circle cx={x} cy={y} r={14} fill="transparent" />
      <circle cx={x} cy={y} r={8.5} fill={selected ? "#F59E0B" : "#0e0e10"} stroke={selected ? "#F59E0B" : ink} strokeWidth={1.5} strokeDasharray={band.on ? undefined : "2 2"} />
      <text x={x} y={y + 3.5} textAnchor="middle" fontSize={10} fontFamily="'Geist Mono', monospace" fontWeight={600} fill={selected ? "#1a0f00" : ink} style={{ pointerEvents: "none" }}>
        {n}
      </text>
      <circle className="eq-focus" cx={x} cy={y} r={12.5} fill="none" stroke="var(--accent)" strokeWidth={2} pointerEvents="none" />
      <g className="eq-readout" pointerEvents="none" aria-hidden="true"
        transform={`translate(${Math.min(width - chipWidth - 3, Math.max(3, x - chipWidth / 2))},${y < 40 ? y + 15 : y - 34})`}>
        <rect width={chipWidth} height={20} rx={2} fill="var(--display)" stroke="var(--muted-foreground)" />
        <text x={chipWidth / 2} y={14} textAnchor="middle" fill="var(--foreground)" fontSize={11} fontFamily="Geist Mono, monospace">{readout}</text>
      </g>
    </g>
  );
}

/** The selected band's numbers, and the EQ's amount. */
function BandControls({ band }: { band: number }) {
  const type = BAND_TYPES[band - 1] ?? "bell";
  const shaped = type !== "lowCut";
  const on = useParam(`eq.${band}.on`);
  const freq = useParam(`eq.${band}.freq`);
  const gain = useParam(`eq.${band}.gain`);
  const q = useParam(`eq.${band}.q`);
  const amount = useParam("eq.mix");
  const logF = Math.log10(freq.value);
  const moveHint = shaped
    ? "Drag the node or use Left and Right for frequency and Up and Down for gain. Double-click to reset gain to 0 dB."
    : "Drag the node horizontally or use Left and Right to set the cutoff.";
  const gestureHint = `${moveHint} Wheel adjusts Q. Hold Shift for fine moves.`;
  return (
    <>
      <div className="flex w-[92px] flex-col gap-1">
        <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]">{TYPE_LABEL[type]}</span>
        <Toggle on={on.value >= 0.5} onChange={(v) => on.set(v ? 1 : 0)} label="ON" ariaLabel={`Band ${band} on`} param={`eq.${band}.on`} height={28} />
      </div>
      <Knob
        size={40}
        label="FREQ"
        ariaLabel={`Band ${band} frequency`}
        value={logF}
        min={Math.log10(20)}
        max={Math.log10(20000)}
        step={0.001}
        defaultValue={Math.log10(BAND_DEFAULT_FREQ[band - 1] ?? 1000)}
        format={() => freqText(freq.value)}
        hint="Drag the node in the display, or turn this"
        valueText={() => freqWithUnit(freq.value)}
        onChange={(v) => freq.onChange(Math.round(10 ** v))}
        onGestureEnd={freq.onGestureEnd}
        param={`eq.${band}.freq`}
      />
      <Knob
        size={40}
        label="GAIN"
        ariaLabel={`Band ${band} gain`}
        value={shaped ? gain.value : 0}
        min={-12}
        max={12}
        step={0.1}
        bipolar
        defaultValue={0}
        format={(v) => signed(v)}
        valueText={(v) => `${signed(v)} dB`}
        onChange={gain.onChange}
        onGestureEnd={gain.onGestureEnd}
        inactive={shaped ? undefined : "The low cut has no gain"}
        param={`eq.${band}.gain`}
      />
      <Knob
        size={40}
        label="Q"
        ariaLabel={`Band ${band} Q`}
        value={q.value}
        min={0.3}
        max={6}
        step={0.01}
        defaultValue={type === "bell" ? 1 : 0.7}
        format={(v) => v.toFixed(2)}
        onChange={q.onChange}
        onGestureEnd={q.onGestureEnd}
        param={`eq.${band}.q`}
      />
      <p id="eq-gesture-hint" className="m-0 min-w-max flex-1 font-mono text-[10px] leading-[14px] whitespace-nowrap text-[var(--muted)]" title={gestureHint}>
        <span className="block" aria-hidden="true">DRAG · ARROWS</span>
        <span className="block" aria-hidden="true">WHEEL Q</span>
        <span className="block" aria-hidden="true">{shaped ? "DBL-CLICK 0 dB" : "SHIFT · FINE"}</span>
        <span className="sr-only">{gestureHint}</span>
      </p>
      <div>
        <Knob
          size={40}
          label="AMOUNT"
          ariaLabel="EQ amount"
          hint="How much of every boost and cut plays: 100% is what the assistant set"
          value={amount.value}
          min={0}
          max={1.5}
          step={0.01}
          defaultValue={1}
          format={(v) => `${Math.round(v * 100)}`}
          valueText={percent}
          onChange={amount.onChange}
          onGestureEnd={amount.onGestureEnd}
          param="eq.mix"
        />
      </div>
    </>
  );
}
