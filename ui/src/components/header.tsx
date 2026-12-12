import { useEffect, useRef, useState } from "react";
import type { EngineState } from "@shared/contract";
import { signed } from "../domain/format";
import { PRODUCT_NAME } from "../domain/product";
import { useEngine } from "../state/use-engine";
import { Button } from "./controls/button";
import { Led } from "./controls/led";
import { Segmented } from "./controls/segmented";
import { IconCopy, IconPlay, IconRedo, IconStop, IconUndo } from "./icons";
import { Mark } from "./mark";
import { presetLabel } from "./goal-bar";

export type BuildId = { version: string; build: number; commit: string };

/** The window's top: the mark and name, A|B, and the level-matched BYPASS. */
export function Header({ state, build }: { state: EngineState; build: BuildId }) {
  const { send } = useEngine();
  const comparing = state.compare;
  const undo = state.history.undoLabel ? `Undo ${state.history.undoLabel}` : "Undo";
  const redo = state.history.redoLabel ? `Redo ${state.history.redoLabel}` : "Redo";
  const matched = !!state.analysis.result && !state.analysis.matching;
  const from = state.slot.toUpperCase();
  const to = state.slot === "a" ? "B" : "A";
  const [receipt, setReceipt] = useState<{ slot: string; ok: boolean } | null>(null);
  const target = state.slots[state.slot === "a" ? "b" : "a"];
  const showReceipt = receipt?.slot === from && (!receipt.ok || (target.hasSettings && !target.differs));
  const slotTitle = (slot: "a" | "b") => {
    const info = state.slots[slot];
    const label = slot.toUpperCase();
    if (!info.hasSettings) return `Slot ${label} is empty. Select it to start with the current settings.`;
    const goal = presetLabel(state.presets.find(p => p.id === info.presetId));
    return `Slot ${label} · ${goal} · ${slot === state.slot ? "Active" : info.differs ? "Different settings" : "Same settings"}`;
  };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    const result = await send({ type: "slot.copy" });
    setReceipt({ slot: from, ok: result.ok });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setReceipt(null), 2000);
  };
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b border-[var(--border)] px-3" style={{ backgroundImage: "var(--dfx-header-grad)" }}>
      {/* Effectista's rule: the build shows beside the name when it fits whole, and is the tooltip at any width. */}
      <div className="flex min-w-0 items-center gap-2.5" title={`${PRODUCT_NAME} ${build.version} (${build.build}) · ${build.commit}`}>
        <span aria-hidden="true" className="text-[var(--accent)]">
          <Mark size={22} />
        </span>
        <span className="text-[15px] font-bold uppercase tracking-[0.08em] text-[var(--foreground)]">{PRODUCT_NAME}</span>
        <span className={`whitespace-nowrap font-mono text-[10px] tracking-[0.04em] text-[var(--muted-foreground)] ${state.standalone ? "max-[779px]:hidden" : "max-[739px]:hidden"}`}>
          {build.version} ({build.build})
        </span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {state.standalone && (
          <Button
            variant="icon"
            size="md"
            ariaLabel={state.playing ? "Stop the demo loop" : "Play the demo loop"}
            onClick={() => void send({ type: "transport.setPlaying", playing: !state.playing })}
          >
            {state.playing ? <IconStop size={14} /> : <IconPlay size={14} />}
          </Button>
        )}
        <div className="flex items-center gap-1">
          <Button variant="icon" size="md" ariaLabel={undo} title={undo} disabled={!state.history.canUndo} onClick={() => void send({ type: "history.undo" })}>
            <IconUndo size={14} />
          </Button>
          <Button variant="icon" size="md" ariaLabel={redo} title={redo} disabled={!state.history.canRedo} onClick={() => void send({ type: "history.redo" })}>
            <IconRedo size={14} />
          </Button>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]">SLOT</span>
          <Segmented
            ariaLabel="Settings slot"
            title="Two sets of settings to compare: A and B"
            value={state.slot}
            onChange={(slot) => void send({ type: "slot.select", slot })}
            options={[
              { value: "a", label: "A", title: slotTitle("a") },
              { value: "b", label: "B", title: slotTitle("b") },
            ]}
          />
        </div>
        <Button variant="ghost" size="md" ariaLabel={`Copy ${from} into ${to}`}
          title={!target.hasSettings ? `Copy ${from} into empty slot ${to}` : target.differs ? `Replace ${to} with ${from}. UNDO restores ${to}.` : "Both slots have the same settings"}
          onClick={() => void copy()}
          className="w-[74px] px-1.5! font-mono">
          <IconCopy size={13} className="shrink-0" />
          <span role="status" className="text-[11px]">{showReceipt ? (receipt.ok ? "COPIED" : "RETRY") : `${from}→${to}`}</span>
        </Button>
        <button
          type="button"
          aria-pressed={comparing}
          aria-label={`Bypass, ${matched ? "matched mix" : state.analysis.result ? "mix" : "mix with live gain matching"}, ${signed(state.compareGainDb)} dB`}
          onClick={() => void send({ type: "compare.set", on: !comparing })}
          title={
            comparing
              ? "Return to the master"
              : matched ? "Hear the mix with the gain measured from your capture. BYPASS uses the LIMIT ceiling."
                : state.analysis.result ? "Hear the mix while the master level updates."
                  : "BYPASS uses the live loudness difference until ANALYZE measures a section."
          }
          className="inline-flex h-8 w-[204px] shrink-0 cursor-pointer items-center justify-between gap-1 rounded-[var(--stp-radius-sm)] px-2 font-mono text-[11px] font-semibold tracking-[0.04em] whitespace-nowrap outline-none hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[var(--accent)]"
          style={
            comparing
              ? { backgroundImage: "var(--dfx-on-grad)", boxShadow: "var(--stp-relief-up)", color: "#ffffff" }
              : { backgroundImage: "var(--stp-btn-grad)", boxShadow: "var(--stp-relief-up)", color: "var(--foreground)" }
          }
        >
          <Led on={comparing} />
          <span>BYPASS · {matched ? "MATCHED" : "MIX"}</span>
          <span className="tabular-nums">{signed(state.compareGainDb)} dB</span>
        </button>
      </div>
    </header>
  );
}
