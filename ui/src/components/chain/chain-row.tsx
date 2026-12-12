import { BAND_TYPES, GLUE_MODE_LABELS, GLUE_MODES, MODULE_LABELS, MODULES, SIDE_MONO_DB, type EngineState, type ModuleId } from "@shared/contract";
import { useRef } from "react";
import { goalLufs } from "../../domain/checks";
import { bandsOf, eqResponseDb, freqOfX } from "../../domain/eq";
import { freqWithUnit, level, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { useParam } from "../../state/use-param";
import { choiceIndex } from "../overlay/listbox-keys";
import { IconLock, IconUnlock } from "../icons";

const ON_PARAM: Record<ModuleId, string> = { eq: "eq.on", punch: "punch.on", glue: "glue.on", stereo: "stereo.on", limit: "limit.on" };
const TILE_HINT: Record<ModuleId, string> = {
  eq: "The tone: seven bands over the spectrum and the goal's range",
  punch: "The attack of every hit: more punch or softer",
  glue: "Gentle bus compression that holds the mix together",
  stereo: "Width in four bands. The number is the widest setting above 150 Hz",
  limit: "Loudness: the goal, the ceiling and the drive into the limiter",
};

/**
 * The chain as the navigation: the five stages in the order the sound goes through them. Each tile
 * says what its stage does right now and opens its editor; its LED switches it, its lock keeps it
 * when a goal is applied.
 */
export function ChainRow({ state, selected, onSelect }: { state: EngineState; selected: ModuleId; onSelect: (m: ModuleId) => void }) {
  return (
    <div className="relative shrink-0 px-3">
      <div role="tablist" aria-label="The chain" className="grid grid-cols-5 gap-2"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            document.querySelector<HTMLElement>('#stage-editor [tabindex="0"], #stage-editor button:not(:disabled,[tabindex="-1"])')?.focus();
            return;
          }
          const next = choiceIndex(e.key, MODULES.indexOf(selected), MODULES.length);
          const stage = next === undefined ? undefined : MODULES[next];
          if (!stage) return;
          e.preventDefault();
          onSelect(stage);
          e.currentTarget.querySelector<HTMLButtonElement>(`#tab-${stage}`)?.focus();
        }}>
        {MODULES.map(m => {
          const enabled = (state.params[ON_PARAM[m]] ?? 1) >= 0.5;
          const active = selected === m;
          return (
            <button type="button" key={m} role="tab" id={`tab-${m}`} tabIndex={active ? 0 : -1}
              aria-label={MODULE_LABELS[m]} aria-selected={active} aria-controls="stage-editor" aria-describedby={`readout-${m}`}
              title={`${TILE_HINT[m]}. Press Enter to edit.`} onClick={() => onSelect(m)}
              className="flex h-[76px] min-w-0 cursor-pointer flex-col rounded-[var(--stp-radius-lg)] px-2 pb-2 text-left outline-none hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[var(--accent)]"
              style={{
                backgroundImage: active ? "linear-gradient(180deg,#1c1c20,#17171a)" : "var(--stp-panel-grad)",
                boxShadow: active ? "inset 0 0 0 1px var(--accent), 0 1px 0 rgba(0,0,0,.9)" : "var(--stp-relief-up)",
              }}>
              <span className={`flex h-7 shrink-0 items-center pl-6 font-mono text-[11px] font-semibold tracking-[0.14em] ${enabled ? "text-[var(--foreground)]" : "text-[var(--dfx-disabled)]"}`}>
                {MODULE_LABELS[m]}
              </span>
              <span id={`readout-${m}`} className="flex min-h-0 w-full flex-1 flex-col justify-end gap-1">
                <span className="sr-only">{TILE_HINT[m]}. Press Enter to edit.</span>
                <Readout module={m} state={state} enabled={enabled} />
              </span>
            </button>
          );
        })}
      </div>
      {/* Stage switches are independent buttons, outside the roving tablist. */}
      <div className="pointer-events-none absolute inset-x-3 top-0.5 grid grid-cols-5 gap-2">
        {MODULES.map(m => <Switches key={m} module={m} locked={state.locks[m]} />)}
      </div>
    </div>
  );
}

function Switches({ module, locked }: { module: ModuleId; locked: boolean }) {
  const { send } = useEngine();
  const on = useParam(ON_PARAM[module]);
  const enabled = on.value >= 0.5;
  return (
    <div role="group" aria-label={MODULE_LABELS[module]} className="flex justify-between px-1 [&>button]:pointer-events-auto">
      <button
        type="button"
        aria-pressed={enabled}
        aria-label={`Enable ${MODULE_LABELS[module]}`}
        title={`${enabled ? "Switch off" : "Switch on"} ${MODULE_LABELS[module]}`}
        data-param={ON_PARAM[module]}
        onClick={() => on.set(enabled ? 0 : 1)}
        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--stp-radius-sm)] outline-none hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B]"
      >
        <span aria-hidden="true" className={`inline-block h-[6px] w-[6px] rounded-full ${enabled ? "bg-[var(--foreground)]" : "bg-[#2c2c31]"}`} />
      </button>
      <button
        type="button"
        aria-pressed={locked}
        aria-label={`Lock ${MODULE_LABELS[module]}`}
        title={locked ? `${MODULE_LABELS[module]} is locked: goals and ANALYZE leave it as it is` : `Lock ${MODULE_LABELS[module]}: goals and ANALYZE leave it as it is`}
        onClick={() => void send({ type: "lock.set", module, locked: !locked })}
        className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--stp-radius-sm)] outline-none hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B] ${
          locked ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)]"
        }`}
      >
        {locked ? <IconLock size={13} /> : <IconUnlock size={13} />}
      </button>
    </div>
  );
}

/** Each stage's micro readout: what it is doing now, at a glance. */
function Readout({ module, state, enabled }: { module: ModuleId; state: EngineState; enabled: boolean }) {
  const p = state.params;
  const ink = enabled ? "var(--foreground)" : "var(--dfx-disabled)";
  if (module === "eq") {
    const bands = bandsOf(p);
    const mix = p["eq.mix"] ?? 1;
    const w = 120;
    const h = 22;
    const points: string[] = [];
    let peak = 0;
    // The caption's figure is the biggest boost or cut of the shaped bands, never the low cut's slope.
    const shapedOnly = bands.map((b, i) => (i === 0 ? { ...b, on: false } : b));
    for (let x = 0; x <= w; x += 3) {
      const f = freqOfX(x, w);
      const db = eqResponseDb(bands, mix, enabled, f, state.sampleRate || 48000);
      const shaped = eqResponseDb(shapedOnly, mix, enabled, f, state.sampleRate || 48000);
      if (Math.abs(shaped) > Math.abs(peak)) peak = shaped;
      points.push(`${x},${(h / 2 - (db / 8) * (h / 2)).toFixed(1)}`);
    }
    const shaped = bands.filter((b, i) => b.on && BAND_TYPES[i] !== "lowCut" && Math.abs(b.gain * mix) >= 0.1).length;
    const cut = bands[0];
    const lowCut = cut?.on ? cut : undefined;
    const label = shaped ? `${shaped} ${shaped === 1 ? "BAND" : "BANDS"}` : lowCut ? "LOW CUT" : "FLAT";
    const value = shaped ? `${signed(peak)} dB` : lowCut ? freqWithUnit(lowCut.freq) : "";
    return (
      <>
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-[22px] w-full">
          <line x1={0} y1={h / 2} x2={w} y2={h / 2} stroke="var(--mst-grid-hi)" strokeWidth={1} />
          <polyline points={points.join(" ")} fill="none" stroke={ink} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
        <Caption ink={ink} left={label} right={value} />
      </>
    );
  }
  if (module === "punch") {
    const v = p["punch.amount"] ?? 0;
    return (
      <>
        <LivePunch amount={enabled ? v : 0} enabled={enabled} ink={ink} />
        <Caption ink={ink} left={Math.abs(v) < 0.005 ? "NEUTRAL" : v > 0 ? "MORE" : "SOFTER"} right={Math.abs(v) < 0.005 ? "0" : `${v > 0 ? "+" : "\u2212"}${Math.round(Math.abs(v) * 100)}`} />
      </>
    );
  }
  if (module === "glue") {
    const mode = GLUE_MODES[Math.round(p["glue.mode"] ?? 0)] ?? "light";
    return (
      <>
        <LiveBar kind="glue" max={6} enabled={enabled} />
        <Caption ink={ink} left={GLUE_MODE_LABELS[mode]} right={`${Math.round((p["glue.amount"] ?? 0) * 100)}`} />
      </>
    );
  }
  if (module === "stereo") {
    const sides = [1, 2, 3, 4].map((b) => p[`stereo.${b}`] ?? 0);
    const widest = Math.max(...sides.slice(1));
    const monoLow = (sides[0] ?? 0) <= SIDE_MONO_DB + 0.01;
    // Each band's side from the unity line: up wider, down narrower, a mono band a short grey bar at the floor.
    return (
      <>
        <span className="relative flex h-[22px] gap-1">
          <span className="absolute top-[11px] right-0 left-0 h-px bg-[var(--mst-grid-hi)]" />
          {sides.map((s, i) => {
            const mono = s <= SIDE_MONO_DB + 0.01;
            const px = (Math.abs(s) / 12) * 10;
            return (
              <span key={i} className="relative flex-1">
                <span
                  className="absolute right-0 left-0 rounded-[1px]"
                  style={mono ? { bottom: 0, height: 3, background: "var(--muted)" } : { top: s >= 0 ? 11 - px : 11, height: Math.max(1.5, px), background: ink }}
                />
              </span>
            );
          })}
        </span>
        <Caption ink={ink} left={monoLow ? "MONO LOWS" : "4 BANDS"} right={widest <= SIDE_MONO_DB ? "MONO" : `${signed(widest, 0)} dB`} />
      </>
    );
  }
  return (
    <>
      <LiveBar kind="limit" max={8} enabled={enabled} />
      <Caption ink={ink} left={`${level(goalLufs(state), 0)} LUFS`} right={`${level(p["limit.ceiling"] ?? -1)} TP`} />
    </>
  );
}

function Caption({ left, right, ink }: { left: string; right: string; ink: string }) {
  return (
    <span className="flex justify-between gap-1 font-mono text-[10px] tracking-[0.04em] tabular-nums" style={{ color: ink === "var(--foreground)" ? "var(--muted)" : ink }}>
      <span className="truncate">{ink === "var(--foreground)" ? left : "OFF"}</span>
      <span className="shrink-0 text-[var(--foreground)]" style={ink === "var(--foreground)" ? undefined : { color: ink }}>
        {ink === "var(--foreground)" ? right : left}
      </span>
    </span>
  );
}

/** What PUNCH does to a hit: a miniature of the editor's envelope (grey in, white out), and the live
    transient gain beside it. */
function LivePunch({ amount, enabled, ink }: { amount: number; enabled: boolean; ink: string }) {
  const { meters } = useEngine();
  const text = useRef<HTMLSpanElement>(null);
  useFeed(meters, (m) => {
    const next = enabled ? `${signed(amount >= 0 ? m.gr.punch : -m.gr.punch)} dB` : "—";
    if (text.current && text.current.textContent !== next) text.current.textContent = next;
  });
  const w = 80;
  const h = 22;
  const before: string[] = [];
  const after: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const env = t < 0.012 ? t / 0.012 : Math.exp(-(t - 0.012) * 7);
    const gain = 10 ** ((amount * 0.75 * 12 * Math.max(0, Math.exp(-t * 22) - 0.05)) / 20);
    before.push(`${(t * w).toFixed(1)},${(h - 1 - env * (h - 8) * 0.8).toFixed(1)}`);
    after.push(`${(t * w).toFixed(1)},${(h - 1 - Math.min(1.25, env * gain) * (h - 8) * 0.8).toFixed(1)}`);
  }
  return (
    <span className="flex h-[22px] items-center gap-2">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-[22px] min-w-0 flex-1" aria-hidden="true">
        <polyline points={before.join(" ")} fill="none" stroke="#6b7386" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
        <polyline points={after.join(" ")} fill="none" stroke={ink} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <span ref={text} className="w-[56px] shrink-0 text-right font-mono text-[11px] whitespace-nowrap tabular-nums" style={{ color: ink }}>
        0.0 dB
      </span>
    </span>
  );
}

/** Gain reduction now, drawn from the meters by ref. */
function LiveBar({ kind, max, enabled }: { kind: "glue" | "limit"; max: number; enabled: boolean }) {
  const ink = enabled ? "var(--foreground)" : "var(--dfx-disabled)";
  const { meters } = useEngine();
  const bar = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useFeed(meters, (m) => {
    const gr = enabled ? m.gr[kind] : 0;
    if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, gr / max)})`;
    const next = enabled ? `${signed(-gr)} dB` : "—";
    if (text.current && text.current.textContent !== next) text.current.textContent = next;
  });
  return (
    <span className="flex h-[22px] items-center gap-2">
      <span className="relative h-2 flex-1 overflow-hidden rounded-[1px] bg-[var(--display)]" style={{ boxShadow: "inset 0 0 0 1px #000" }}>
        <span ref={bar} className="absolute inset-0 origin-right" style={{ transform: "scaleX(0)", background: ink }} />
      </span>
      <span ref={text} className="w-[56px] shrink-0 text-right font-mono text-[11px] whitespace-nowrap tabular-nums" style={{ color: ink }}>
        0.0 dB
      </span>
    </span>
  );
}
