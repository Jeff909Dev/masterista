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

export type BuildId = { version: string; build: number; commit: string };

/** The window's top: the mark and name, A|B, and the level-matched BYPASS. */
export function Header({ state, build }: { state: EngineState; build: BuildId }) {
  const { send } = useEngine();
  const comparing = state.compare;
  const from = state.slot.toUpperCase();
  const to = state.slot === "a" ? "B" : "A";
  const [receipt, setReceipt] = useState<{ slot: string; ok: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    const result = await send({ type: "slot.copy" });
    setReceipt({ slot: from, ok: result.ok });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setReceipt(null), 2000);
  };
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[var(--border)] px-3" style={{ backgroundImage: "var(--dfx-header-grad)" }}>
      {/* Effectista's rule: the build shows beside the name when it fits whole, and is the tooltip at any width. */}
      <div className="flex min-w-0 items-center gap-2.5" title={`${PRODUCT_NAME} ${build.version} (${build.build}) · ${build.commit}`}>
        <span aria-hidden="true" className="text-[var(--accent)]">
          <Mark size={22} />
        </span>
        <span className="text-[15px] font-bold uppercase tracking-[0.08em] text-[var(--foreground)]">{PRODUCT_NAME}</span>
        <span className="whitespace-nowrap font-mono text-[10px] tracking-[0.04em] text-[var(--muted-foreground)] max-[739px]:hidden">
          {build.version} ({build.build})
        </span>
      </div>
      <div className="ml-auto flex items-center gap-2">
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
          <Button variant="icon" size="md" ariaLabel="Undo" title="Undo the last change" disabled={!state.history.canUndo} onClick={() => void send({ type: "history.undo" })}>
            <IconUndo size={14} />
          </Button>
          <Button variant="icon" size="md" ariaLabel="Redo" title="Redo what UNDO took back" disabled={!state.history.canRedo} onClick={() => void send({ type: "history.redo" })}>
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
              { value: "a", label: "A", title: "Settings A" },
              { value: "b", label: "B", title: "Settings B" },
            ]}
          />
        </div>
        <Button variant="ghost" size="md" ariaLabel={`Copy ${from} into ${to}`} title={`Replace settings ${to} with a copy of ${from}`} onClick={() => void copy()}
          className="w-[74px] px-1.5! font-mono">
          <IconCopy size={13} className="shrink-0" />
          <span role="status" className="text-[11px]">{receipt?.slot === from ? (receipt.ok ? "COPIED" : "RETRY") : `${from}→${to}`}</span>
        </Button>
        <button
          type="button"
          aria-pressed={comparing}
          onClick={() => void send({ type: "compare.set", on: !comparing })}
          title={
            comparing
              ? "Back to the master"
              : "Hear your mix at the master's loudness, so you judge the master and not the volume"
          }
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--stp-radius-sm)] px-2 font-mono text-[11px] font-semibold tracking-[0.04em] whitespace-nowrap outline-none hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B]"
          style={
            comparing
              ? { backgroundImage: "var(--dfx-on-grad)", boxShadow: "var(--stp-relief-up)", color: "#ffffff" }
              : { backgroundImage: "var(--stp-btn-grad)", boxShadow: "var(--stp-relief-up)", color: "var(--muted)" }
          }
        >
          <Led on={comparing} />
          <span>BYPASS · MATCHED</span>
          <span className="tabular-nums">{signed(state.compareGainDb)} dB</span>
        </button>
      </div>
    </header>
  );
}
