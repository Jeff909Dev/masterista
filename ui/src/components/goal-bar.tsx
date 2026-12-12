import type { EngineState, PresetInfo } from "@shared/contract";
import { useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { useEngine } from "../state/use-engine";
import { Button } from "./controls/button";
import { IconChevronDown, IconChevronLeft, IconChevronRight, IconClear, IconReapply, IconReference, IconSmart } from "./icons";
import { useListbox } from "./overlay/use-listbox";
import { Popover } from "./overlay/popover";

const DASH = "–";

/** The list the arrows walk: the smart presets when the current goal is one of them, else all. */
export function stepList(state: EngineState): string[] {
  if (state.smart.includes(state.preset.id)) return state.smart;
  return state.presets.map((p) => p.id);
}

export function presetLabel(p: PresetInfo | undefined): string {
  return p ? `${p.familyName} ${DASH} ${p.name}` : "No goal";
}

/** The goal: which researched target the assistant aims the song at. */
export function GoalBar({ state }: { state: EngineState }) {
  const { send } = useEngine();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const anchor = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const current = state.presets.find((p) => p.id === state.preset.id);
  const list = stepList(state);
  const index = list.indexOf(state.preset.id);
  const load = async (id: string) => {
    setError("");
    const reply = await send({ type: "preset.load", id });
    if (!reply.ok) setError("Couldn’t apply this goal. Select it again to retry.");
  };
  const closeAfterPick = () => {
    setOpen(false);
    anchor.current?.focus({ preventScroll: true });
  };
  const chooseReference = async () => {
    closeAfterPick();
    setError("");
    const reply = await send({ type: "reference.choose" });
    if (!reply.ok) setError("Couldn’t open the reference picker. Choose Load Reference again.");
  };
  const step = (delta: number) => {
    const next = list[(index + delta + list.length) % list.length];
    if (next) load(next);
  };
  const isSmart = state.smart.includes(state.preset.id);
  const notice = error || state.notice;

  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 px-3">
      <Button variant="icon" size="md" ariaLabel="Previous goal" onClick={() => step(-1)}>
        <IconChevronLeft size={14} />
      </Button>
      <div className="relative flex h-full min-w-0 flex-1 items-center">
        <button
          ref={anchor}
          type="button"
          aria-haspopup="dialog"
          aria-controls={open ? "goal-browser" : undefined}
          aria-expanded={open}
          aria-describedby={notice ? "goal-notice" : undefined}
          title={`Choose a mastering goal. Current goal: ${presetLabel(current)}`}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
            }
          }}
          onClick={() => setOpen((o) => !o)}
          className={`flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-[var(--stp-radius-sm)] px-3 text-left outline-none hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B] ${notice ? "mt-0.5 h-6 self-start" : "h-8"}`}
          style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}
        >
          <span className="font-mono text-[10px] font-medium tracking-[0.14em] text-[var(--muted)]">GOAL</span>
          <span className="min-w-0 truncate text-[14px]">
            <span className="text-[var(--muted)]">{current?.familyName}</span>
            <span className="text-[var(--muted-foreground)]"> {DASH} </span>
            <span className="font-semibold text-[var(--foreground)]">{current?.name}</span>
          </span>
          {isSmart && (
            <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]" title="One of the ten goals that suit your song best">
              <IconSmart size={12} /> SMART {state.smart.indexOf(state.preset.id) + 1}
            </span>
          )}
          {state.preset.modified && (
            <span className="shrink-0 font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]" title="You changed the settings since this goal was applied">
              EDITED
            </span>
          )}
          <IconChevronDown size={14} className="ml-auto shrink-0 text-[var(--muted)]" />
        </button>
        <span id="goal-notice" role="status" className="pointer-events-none absolute inset-x-0 top-[27px] z-10 rounded-[2px] bg-[var(--display)] px-3 text-[11px] leading-[14px] text-[var(--mst-bad)]">{notice}</span>
      </div>
      <Button variant="icon" size="md" ariaLabel="Next goal" onClick={() => step(1)}>
        <IconChevronRight size={14} />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={!state.preset.modified}
        title={state.preset.modified ? "Apply the goal again: your edits go, locked modules stay" : "Nothing to reapply: the settings are the goal's"}
        onClick={() => load(state.preset.id)}
        className="font-mono text-[10px] tracking-[0.14em]"
      >
        <IconReapply size={13} /> REAPPLY
      </Button>
      {open && (
        <Popover id="goal-browser" anchorRef={anchor} initialFocusRef={search} onClose={() => setOpen(false)} role="dialog" ariaLabel="Choose a mastering goal" matchWidth>
          <GoalBrowser state={state} input={search} onPick={(id) => { load(id); closeAfterPick(); }}
            onReference={() => void chooseReference()} />
        </Popover>
      )}
    </div>
  );
}

type GoalGroup = { label: string; presets: PresetInfo[]; ranked?: boolean };

function GoalBrowser({ state, input, onPick, onReference }: {
  state: EngineState;
  input: RefObject<HTMLInputElement | null>;
  onPick: (id: string) => void;
  onReference: () => void;
}) {
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const groups: GoalGroup[] = [];
  if (!words.length && state.smart.length) {
    const ranked = state.smart.flatMap((id) => state.presets.find((p) => p.id === id) ?? []);
    if (ranked.length) groups.push({ label: "Smart · best matches", presets: ranked, ranked: true });
  }
  const families = new Map<string, PresetInfo[]>();
  for (const p of state.presets) {
    const label = `${p.familyName} ${p.name}`.toLowerCase();
    if (!words.every((word) => label.includes(word))) continue;
    const family = p.id === "reference" ? "Reference track" : p.familyName;
    const familyGoals = families.get(family);
    if (familyGoals) familyGoals.push(p);
    else families.set(family, [p]);
  }
  for (const [label, presets] of families) {
    if (label === "Reference track") groups.unshift({ label, presets });
    else groups.push({ label, presets });
  }

  const enterList = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!["ArrowDown", "ArrowUp", "Enter"].includes(e.key) || e.nativeEvent.isComposing) return;
    const options = list.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    if (!options?.length) return;
    const item = !words.length && e.key !== "ArrowUp" ? list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]') : null;
    const target = item ?? options[e.key === "ArrowUp" ? options.length - 1 : 0];
    e.preventDefault();
    if (e.key === "Enter") target?.click();
    else target?.focus();
  };
  return (
    <div className="flex max-h-[440px] min-w-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border)] p-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-[2px] bg-[var(--display)] px-2 focus-within:outline-2 focus-within:outline-[var(--accent)]">
          <span className="font-mono text-[10px] tracking-[0.12em] text-[var(--muted)]">FIND</span>
          <input ref={input} type="search" aria-label="Find a goal by genre or character" aria-controls="goal-options"
            value={query} placeholder="Genre or character" onChange={(e) => setQuery(e.target.value)} onKeyDown={enterList}
            className="min-w-0 flex-1 bg-transparent text-[13px] caret-[var(--accent)] outline-none placeholder:text-[var(--muted)]" />
          {query && (
            <button type="button" aria-label="Clear the search" title="Clear the search"
              onClick={() => { setQuery(""); input.current?.focus(); }}
              className="-mr-1 flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[2px] text-[var(--muted)] outline-none hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]">
              <IconClear size={14} />
            </button>
          )}
        </label>
        <Button size="md" variant="ghost" ariaLabel="Load a reference track" title="Choose a WAV, AIFF, FLAC or MP3 at least 6 seconds long. Its tone, width and loudness become your goal."
          onClick={onReference} className="font-mono text-[10px] tracking-[0.08em]">
          <IconReference size={14} /> LOAD REFERENCE…
        </Button>
      </div>
      <div ref={list} className="min-h-0 overflow-y-auto p-1">
        <GoalOptions key={query} groups={groups} currentId={state.preset.id} onPick={onPick} />
        {!groups.length && <p role="status" className="m-2 text-[13px] text-[var(--muted)]">No matching goals. Try a genre or a different character.</p>}
      </div>
    </div>
  );
}

function GoalOptions({ groups, currentId, onPick }: { groups: GoalGroup[]; currentId: string; onPick: (id: string) => void }) {
  const all: PresetInfo[] = [];
  const indexedGroups: (GoalGroup & { start: number })[] = [];
  for (const group of groups) {
    indexedGroups.push({ ...group, start: all.length });
    all.push(...group.presets);
  }
  const currentIndex = all.findIndex((p) => p.id === currentId);
  const { onKeyDown, optionProps, active } = useListbox({
    layout: { columns: [all.length] }, labels: all.map(presetLabel),
    initialIndex: currentIndex, focusOnOpen: false,
  });
  const selectedIndex = all[active]?.id === currentId ? active : currentIndex;
  return (
    <div id="goal-options" role="listbox" aria-label="Goals" onKeyDown={onKeyDown}>
      {indexedGroups.map((group) => {
        return (
          <div key={group.label} role="group" aria-label={group.label} className="pb-1">
            <div className="px-2 pt-2 pb-1 font-mono text-[10px] font-medium tracking-[0.12em] text-[var(--muted)] uppercase">{group.label}</div>
            {group.presets.map((p, i) => {
              const selected = p.id === currentId;
              return (
                <button key={p.id} {...optionProps(group.start + i)} type="button" aria-selected={group.start + i === selectedIndex} aria-label={presetLabel(p)}
                  data-preset={p.id} onClick={() => onPick(p.id)} title={presetLabel(p)}
                  className={`flex h-7 w-full cursor-pointer items-center gap-2 rounded-[2px] px-2 text-left text-[13px] outline-none hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-[var(--accent)] ${selected ? "text-[var(--accent)]" : "text-[var(--foreground)]"}`}>
                  {group.ranked && <span className="w-4 shrink-0 text-right font-mono text-[10px] tabular-nums text-[var(--muted)]">{i + 1}</span>}
                  <span className="min-w-0 truncate">{group.ranked ? presetLabel(p) : p.name}</span>
                  {selected && <span className="ml-auto shrink-0 font-mono text-[10px] tracking-[0.08em]">CURRENT</span>}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
