import { BAND_DEFAULT_FREQ, BAND_TYPES, type EngineState } from "@shared/contract";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { TYPE_LABEL, bandsOf, eqResponseDb, freqOfX, nudgeLogFrequency, xOfFreq } from "../../domain/eq";
import { freq as freqText, freqWithUnit, percent, signed } from "../../domain/format";
import { useParam } from "../../state/use-param";
import { dbOfY, Spectrum, yOfDb } from "./spectrum";
import { Knob } from "../controls/knob";
import { Segmented } from "../controls/segmented";
import { Toggle } from "../controls/toggle";
import { useDragCapture } from "../controls/use-drag-capture";

/** EQ: seven bands over the live spectrum, the mix as it came in and the goal's tonal range. */
export function EqEditor({ state, selected, onSelect, zone }: {
  state: EngineState; selected: number; onSelect: (band: number) => void; zone?: number;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <Spectrum state={state}>
        {size => <EqCurve state={state} size={size} selected={selected} onSelect={onSelect} zone={zone} />}
      </Spectrum>
      <div className="flex h-[62px] shrink-0 items-center gap-4 px-1">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]">BAND</span>
          <Segmented
            ariaLabel="Band"
            value={selected}
            onChange={onSelect}
            segmentWidth={24}
            options={BAND_TYPES.map((t, i) => ({ value: i + 1, label: String(i + 1), title: `Band ${i + 1}: ${TYPE_LABEL[t].toLowerCase()}` }))}
          />
        </div>
        <BandControls key={selected} band={selected} />
      </div>
    </div>
  );
}

function EqCurve({ state, size, selected, onSelect, zone }: {
  zone?: number;
  state: EngineState;
  size: { w: number; h: number };
  selected: number;
  onSelect: (band: number) => void;
}) {
  const bands = useMemo(() => bandsOf(state.params), [state.params]);
  const eqOn = (state.params["eq.on"] ?? 1) >= 0.5;
  const mix = state.params["eq.mix"] ?? 1;

  // The EQ's own curve, from the parameters.
  const points = useMemo(() => {
    const path: string[] = [];
    for (let x = 0; x <= size.w; x += 2) {
      const y = yOfDb(eqResponseDb(bands, mix, eqOn, freqOfX(x, size.w), state.sampleRate || 48000), size.h);
      path.push(`${x},${y.toFixed(1)}`);
    }
    return path.join(" ");
  }, [bands, mix, eqOn, size, state.sampleRate]);

  return (
    <svg className="absolute inset-0" width={size.w} height={size.h} aria-label="EQ curve">
      {zone && (
        <g pointerEvents="none" data-zone={zone}>
          <rect x={xOfFreq(zone / 2 ** (1 / 6), size.w)} width={size.w / 30} height={size.h}
            fill="none" stroke="var(--accent)" strokeDasharray="3 3" />
          <text x={xOfFreq(zone, size.w)} y={size.h - 6} textAnchor="middle" className="font-mono text-[11px]"
            fill="var(--foreground)" stroke="var(--display)" strokeWidth={4} paintOrder="stroke">{freqWithUnit(zone)}</text>
        </g>
      )}
      <polygon points={`0,${size.h / 2} ${points} ${size.w},${size.h / 2}`} fill={eqOn ? "#ffffff12" : "transparent"} />
      <polyline points={points} fill="none" stroke={eqOn ? "#ffffff" : "var(--dfx-disabled)"} strokeWidth={2} strokeLinejoin="round" />
      {bands.map((b, i) => (
        <BandNode key={i} index={i} band={b} width={size.w} height={size.h} selected={selected === i + 1} onSelect={() => onSelect(i + 1)} eqOn={eqOn} mix={mix} />
      ))}
    </svg>
  );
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
    if (!last || !capture.owns(e)) return;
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
  const capture = useDragCapture(() => {
    drag.current = null;
    setHeld(false);
    freqP.onGestureEnd();
    if (shaped) gainP.onGestureEnd();
  });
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
      aria-valuetext={`${readout}, Q ${qP.value.toFixed(2)}${band.on ? "" : ", band off"}${eqOn ? "" : ", EQ off"}`}
      aria-describedby="eq-gesture-hint"
      data-band={n}
      className="eq-node cursor-grab touch-none outline-none active:cursor-grabbing"
      data-held={held || undefined}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (!capture.begin(e)) return;
        e.preventDefault();
        onSelect();
        drag.current = { x: e.clientX, y: e.clientY, plotX: xOfFreq(freqP.value, width), gain: gainP.value };
        setHeld(true);
      }}
      onPointerMove={move}
      {...capture.handlers}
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
        <Toggle on={on.value >= 0.5} onChange={(v) => on.set(v ? 1 : 0)} label={on.value >= 0.5 ? "ON" : "OFF"} ariaLabel={`Band ${band} enabled`} param={`eq.${band}.on`} height={28} />
      </div>
      <Knob
        size={40}
        label="FREQ"
        ariaLabel={`Band ${band} frequency`}
        value={logF}
        min={Math.log10(20)}
        max={Math.log10(20000)}
        step={0.001}
        nudge={nudgeLogFrequency}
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
        disabled={!shaped}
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
          hint="Scales bells and shelves. The dynamic cut reaches full strength at 100%. The low cut stays unchanged."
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
