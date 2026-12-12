import type { EngineState, Meters } from "@shared/contract";
import { useRef } from "react";
import { level } from "../domain/format";
import { useEngine, useFeed } from "../state/use-engine";

const FLOOR = -36;
const frac = (db: number) => Math.max(0, Math.min(1, (db - FLOOR) / -FLOOR));

/** IN and OUT: peak bars per channel with their integrated loudness, and what the chain costs. */
export function Footer({ state }: { state: EngineState }) {
  const { send } = useEngine();
  return (
    <footer className="flex h-11 shrink-0 items-center gap-4 border-t border-[var(--border)] px-3" style={{ backgroundImage: "var(--dfx-header-grad)" }}>
      <MeterPair side="input" label="IN" />
      <MeterPair side="output" label="OUT" />
      <button
        type="button"
        onClick={() => void send({ type: "meters.reset" })}
        title="Start the loudness readings over: IN, OUT and the loudest moment"
        className="cursor-pointer rounded-[var(--stp-radius-sm)] px-2 py-1 font-mono text-[10px] tracking-[0.14em] text-[var(--muted)] outline-none hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B]"
      >
        RESET
      </button>
      <span className="ml-auto font-mono text-[10px] whitespace-nowrap tracking-[0.1em] text-[var(--muted)]" title="Latency: the delay the master adds, which the DAW compensates. Then the sample rate">
        LAT {state.latencyMs.toFixed(1)} <span className="normal-case">ms</span> · {Number((state.sampleRate / 1000).toFixed(1))} <span className="normal-case">kHz</span>
      </span>
    </footer>
  );
}

/**
 * A loudness bar: the short-term LUFS as the bar, the true peak as a white tick on the same scale
 * (-36 to 0), the integrated loudness as the number. The mix and the master read apart at a glance.
 */
function MeterPair({ side, label }: { side: "input" | "output"; label: string }) {
  const { meters } = useEngine();
  const bar = useRef<HTMLSpanElement>(null);
  const tick = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const held = useRef(FLOOR);
  useFeed(meters, (m: Meters) => {
    const reading = m[side];
    if (bar.current) bar.current.style.width = `${frac(reading.shortTerm) * 100}%`;
    // The peak tick falls 20 dB a second, as a peak meter does.
    const peak = Math.max(...m.peaks[side]);
    held.current = Math.max(peak, held.current - 20 / 30);
    if (tick.current) {
      tick.current.style.left = `calc(${frac(held.current) * 100}% - 1px)`;
      tick.current.style.background = held.current > -0.1 ? "var(--mst-bad)" : "#ffffff";
      tick.current.style.display = held.current > FLOOR ? "" : "none";
    }
    if (text.current) text.current.textContent = `${level(reading.integrated)} INT`;
  });
  return (
    <div className="flex items-center gap-2" title={`${label}: short-term loudness (bar), true peak (tick) and integrated LUFS (INT) since the last reset or analysis`}>
      <span className="w-7 font-mono text-[10px] font-semibold tracking-[0.14em] text-[var(--muted)]">{label}</span>
      <div className="relative h-[10px] w-[84px] overflow-hidden rounded-[1px] bg-[var(--display)]" style={{ boxShadow: "inset 0 0 0 1px #000" }}>
        <span ref={bar} className="absolute inset-y-[2px] left-0" style={{ width: 0, background: side === "output" ? "var(--mst-out)" : "var(--mst-in)" }} />
        <span ref={tick} className="absolute inset-y-0 w-[2px]" style={{ display: "none" }} />
      </div>
      <span ref={text} className="w-[78px] font-mono text-[11px] whitespace-nowrap tabular-nums text-[var(--foreground)]">
        {"\u2014"}
      </span>
    </div>
  );
}
