import type { EngineState } from "@shared/contract";
import { useRef } from "react";
import { signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";

export function Presence({ state, mini = false }: { state: EngineState; mini?: boolean }) {
  const { meters } = useEngine();
  const reading = useRef<HTMLSpanElement>(null);
  const active = state.params["eq.on"] && state.params["limit.on"] && state.params["eq.mix"] && state.sampleRate >= 16000;
  useFeed(meters, m => {
    if (!active || !reading.current) return;
    const value = `${signed(-m.presenceDb)} dB`;
    if (reading.current.textContent !== value) reading.current.textContent = value;
  });
  return (
    <span title="The assistant softens sharp hits at 4.2 kHz after DRIVE. EQ and LIMIT must be on. EQ AMOUNT scales the cut up to 1.5 dB."
      className={`inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tracking-[0.06em] whitespace-nowrap tabular-nums ${active ? "text-[var(--muted)]" : "text-[var(--dfx-disabled)]"}`}>
      {mini ? "DYN" : "DYNAMIC 4.2 kHz"}
      {active ? <span ref={reading} className="w-[46px] text-right tracking-normal text-[var(--foreground)]">0.0 dB</span> : <span>PAUSED</span>}
    </span>
  );
}
