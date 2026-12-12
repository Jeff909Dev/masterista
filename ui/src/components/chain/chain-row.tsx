import { BAND_DEFAULT_FREQ, BAND_TYPES, GLUE_MODE_LABELS, GLUE_MODES, MODULE_LABELS, MODULES, PARAM_BY_ID, SIDE_MONO_DB, type EngineState, type ModuleId } from "@shared/contract";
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
  stereo: "Width in four bands, with the low end in mono",
  limit: "Loudness: the goal, the ceiling and the drive into the limiter",
};

/**
 * The chain as the navigation: the five stages in the order the sound goes through them. Each tile
 * says what its stage does right now and opens its editor; its LED switches it, its lock keeps it
 * when a goal is applied.
 */
export function ChainRow({ state, selected, onSelect }: { state: EngineState; selected: ModuleId; onSelect: (m: ModuleId) => void }) {
  return (
    <div role="tablist" aria-label="The chain" className="grid shrink-0 grid-cols-5 gap-2 px-3"
      onKeyDown={(e) => {
        if (!(e.target instanceof HTMLElement) || e.target.getAttribute("role") !== "tab") return;
        const next = choiceIndex(e.key, MODULES.indexOf(selected), MODULES.length);
        const stage = next === undefined ? undefined : MODULES[next];
        if (!stage) return;
        e.preventDefault();
        onSelect(stage);
        e.currentTarget.querySelector<HTMLButtonElement>(`#tab-${stage}`)?.focus();
      }}>
      {MODULES.map((m) => (
        <Tile key={m} module={m} state={state} selected={selected === m} onSelect={() => onSelect(m)} />
      ))}
    </div>
  );
}

function Tile({ module, state, selected, onSelect }: { module: ModuleId; state: EngineState; selected: boolean; onSelect: () => void }) {
  const { send } = useEngine();
  const on = useParam(ON_PARAM[module]);
  const enabled = on.value >= 0.5;
  const locked = state.locks[module];
  return (
    <div
      className="relative flex h-[76px] min-w-0 flex-col rounded-[var(--stp-radius-lg)]"
      style={{
        backgroundImage: selected ? "linear-gradient(180deg,#1c1c20,#17171a)" : "var(--stp-panel-grad)",
        boxShadow: selected ? "inset 0 0 0 1px var(--accent), 0 1px 0 rgba(0,0,0,.9)" : "var(--stp-relief-up)",
      }}
    >
      <div className="flex h-7 items-center gap-1 pr-1 pl-1">
        <button
          type="button"
          aria-pressed={enabled}
          aria-label={`${MODULE_LABELS[module]} ${enabled ? "on" : "off"}`}
          title={`${enabled ? "Switch off" : "Switch on"} ${MODULE_LABELS[module]}`}
          data-param={ON_PARAM[module]}
          onClick={() => on.set(enabled ? 0 : 1)}
          className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--stp-radius-sm)] outline-none hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B]"
        >
          <span aria-hidden="true" className={`inline-block h-[6px] w-[6px] rounded-full ${enabled ? "bg-[var(--foreground)]" : "bg-[#2c2c31]"}`} />
        </button>
        <button
          type="button"
          role="tab"
          id={`tab-${module}`}
          tabIndex={selected ? 0 : -1}
          aria-controls="stage-editor"
          aria-selected={selected}
          title={TILE_HINT[module]}
          onClick={onSelect}
          className={`h-6 min-w-0 flex-1 cursor-pointer truncate text-left font-mono text-[11px] font-semibold tracking-[0.16em] outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B] ${
            enabled ? "text-[var(--foreground)]" : "text-[var(--dfx-disabled)]"
          }`}
        >
          {MODULE_LABELS[module]}
        </button>
        <button
          type="button"
          aria-pressed={locked}
          aria-label={`${locked ? "Unlock" : "Lock"} ${MODULE_LABELS[module]}`}
          title={locked ? `${MODULE_LABELS[module]} is locked: goals and ANALYZE leave it as it is` : `Lock ${MODULE_LABELS[module]}: goals and ANALYZE leave it as it is`}
          onClick={() => void send({ type: "lock.set", module, locked: !locked })}
          className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--stp-radius-sm)] outline-none hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B] ${
            locked ? "text-[var(--foreground)]" : "text-[var(--muted-foreground)]"
          }`}
        >
          {locked ? <IconLock size={13} /> : <IconUnlock size={13} />}
        </button>
      </div>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={onSelect}
        className="mx-2 mb-2 flex min-h-0 flex-1 cursor-pointer flex-col justify-end gap-1 overflow-hidden text-left"
      >
        <Readout module={module} state={state} enabled={enabled} />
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
      const db = eqResponseDb(bands, mix, enabled, f);
      const shaped = eqResponseDb(shapedOnly, mix, enabled, f);
      if (Math.abs(shaped) > Math.abs(peak)) peak = shaped;
      points.push(`${x},${(h / 2 - (db / 8) * (h / 2)).toFixed(1)}`);
    }
    const shaped = bands.filter((b, i) => b.on && BAND_TYPES[i] !== "lowCut" && Math.abs(b.gain * mix) >= 0.1).length;
    const cut = bands[0];
    const defaultQ = PARAM_BY_ID.get("eq.1.q")!.default;
    const lowCut = cut?.on && (Math.abs(cut.freq - BAND_DEFAULT_FREQ[0]) > 0.01 || Math.abs(cut.q - defaultQ) > 0.001) ? cut : undefined;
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
        <LivePunch amount={enabled ? v : 0} ink={ink} />
        <Caption ink={ink} left={Math.abs(v) < 0.005 ? "NEUTRAL" : v > 0 ? "MORE" : "SOFTER"} right={Math.abs(v) < 0.005 ? "0" : `${v > 0 ? "+" : "\u2212"}${Math.round(Math.abs(v) * 100)}`} />
      </>
    );
  }
  if (module === "glue") {
    const mode = GLUE_MODES[Math.round(p["glue.mode"] ?? 0)] ?? "light";
    return (
      <>
        <LiveBar kind="glue" max={6} ink={ink} />
        <Caption ink={ink} left={GLUE_MODE_LABELS[mode]} right={`${Math.round((p["glue.amount"] ?? 0) * 100)}`} />
      </>
    );
  }
  if (module === "stereo") {
    const sides = [1, 2, 3, 4].map((b) => p[`stereo.${b}`] ?? 0);
    const monoLow = (sides[0] ?? 0) <= SIDE_MONO_DB + 0.01;
    // Each band's side from the unity line: up wider, down narrower, a mono band a short grey bar at the floor.
    return (
      <>
        <div className="relative flex h-[22px] gap-1">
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
        </div>
        <Caption ink={ink} left={monoLow ? "MONO LOWS" : "4 BANDS"} right={signed(Math.max(...sides.slice(1)), 0)} />
      </>
    );
  }
  return (
    <>
      <LiveBar kind="limit" max={8} ink={ink} />
      <Caption ink={ink} left={`${level(goalLufs(state), 0)} LUFS`} right={`${level(p["limit.ceiling"] ?? -1)} TP`} />
    </>
  );
}

function Caption({ left, right, ink }: { left: string; right: string; ink: string }) {
  return (
    <span className="flex justify-between gap-2 font-mono text-[10px] tracking-[0.1em] tabular-nums" style={{ color: ink === "var(--foreground)" ? "var(--muted)" : ink }}>
      <span className="truncate">{left}</span>
      <span className="shrink-0 text-[var(--foreground)]" style={ink === "var(--foreground)" ? undefined : { color: ink }}>
        {right}
      </span>
    </span>
  );
}

/** What PUNCH does to a hit: a miniature of the editor's envelope (grey in, white out), and the live
    transient gain beside it. */
function LivePunch({ amount, ink }: { amount: number; ink: string }) {
  const { meters } = useEngine();
  const text = useRef<HTMLSpanElement>(null);
  useFeed(meters, (m) => {
    if (text.current) text.current.textContent = `${m.gr.punch < 0.05 ? "" : amount >= 0 ? "+" : "\u2212"}${m.gr.punch.toFixed(1)} dB`;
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
    <div className="flex h-[22px] items-center gap-2">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-[22px] min-w-0 flex-1" aria-hidden="true">
        <polyline points={before.join(" ")} fill="none" stroke="#6b7386" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
        <polyline points={after.join(" ")} fill="none" stroke={ink} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <span ref={text} className="w-[52px] text-right font-mono text-[10px] tabular-nums" style={{ color: ink }}>
        0.0 dB
      </span>
    </div>
  );
}

/** Gain reduction now, drawn from the meters by ref. */
function LiveBar({ kind, max, ink }: { kind: "glue" | "limit"; max: number; ink: string }) {
  const { meters } = useEngine();
  const bar = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useFeed(meters, (m) => {
    const gr = m.gr[kind];
    if (bar.current) bar.current.style.width = `${Math.min(100, (gr / max) * 100)}%`;
    if (text.current) text.current.textContent = `${gr > 0.05 ? "−" : ""}${gr.toFixed(1)} dB`;
  });
  return (
    <div className="flex h-[22px] items-center gap-2">
      <div className="relative h-2 flex-1 overflow-hidden rounded-[1px] bg-[var(--display)]" style={{ boxShadow: "inset 0 0 0 1px #000" }}>
        <span ref={bar} className="absolute inset-y-0 right-0" style={{ width: 0, background: ink }} />
      </div>
      <span ref={text} className="w-[52px] text-right font-mono text-[10px] tabular-nums" style={{ color: ink }}>
        0.0 dB
      </span>
    </div>
  );
}
