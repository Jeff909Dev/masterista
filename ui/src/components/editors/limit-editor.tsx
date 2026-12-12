import { LOUDNESS_TARGETS, type EngineState } from "@shared/contract";
import { useRef } from "react";
import { level, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { useParam } from "../../state/use-param";
import { Knob } from "../controls/knob";
import { Toggle } from "../controls/toggle";
import { choiceIndex } from "../overlay/listbox-keys";
import { GrHistory } from "./history";

const LO = -15;
const HI = -5;
const pos = (lufs: number) => ((Math.min(HI, Math.max(LO, lufs)) - LO) / (HI - LO)) * 100;

/** LIMIT: how loud (the goal), how high the peaks may go (the ceiling) and how hard it drives. */
export function LimitEditor({ state }: { state: EngineState }) {
  const target = useParam("limit.target");
  const ceiling = useParam("limit.ceiling");
  const tp = useParam("limit.tp");
  const drive = useParam("limit.drive");
  const gain = useParam("limit.gain");
  const enabled = (state.params["limit.on"] ?? 1) >= 0.5;
  const inactive = enabled ? undefined : "LIMIT is off";
  const solved = state.analysis.result !== null;
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <LoudnessGoal selected={Math.round(target.value)} onPick={(i) => target.set(i)} enabled={enabled} />
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="flex shrink-0 flex-col gap-3">
        <div className="flex items-start gap-4 pt-1">
          <Knob
            size={56}
            label="CEILING"
            value={ceiling.value}
            min={-3}
            max={0}
            step={0.1}
            defaultValue={-1}
            format={(v) => level(v)}
            valueText={(v) => `${level(v)} dB${tp.value >= 0.5 ? "TP" : ""}`}
            hint="The highest a peak may go. -1 dBTP for streaming, -0.3 for club"
            inactive={inactive}
            onChange={ceiling.onChange}
            onGestureEnd={ceiling.onGestureEnd}
            param="limit.ceiling"
          />
          <Knob
            size={56}
            label="DRIVE"
            value={drive.value}
            min={0}
            max={1}
            step={0.01}
            defaultValue={0.2}
            format={(v) => `${Math.round(v * 100)}`}
            valueText={(v) => `${Math.round(v * 100)}%`}
            hint="Soft saturation into the limiter: warmth, and peaks rounded before they are limited"
            inactive={inactive}
            onChange={drive.onChange}
            onGestureEnd={drive.onGestureEnd}
            param="limit.drive"
          />
          <Knob
            size={56}
            label="GAIN"
            value={gain.value}
            min={-12}
            max={30}
            step={0.1}
            defaultValue={0}
            format={(v) => signed(v)}
            valueText={(v) => `${signed(v)} dB`}
            hint={solved ? "Solved by ANALYZE to reach the goal; every edit solves it again" : "Analyze to have it solved for the goal, or set it by hand"}
            inactive={inactive}
            onChange={gain.onChange}
            onGestureEnd={gain.onGestureEnd}
            param="limit.gain"
          />
          <div className="flex flex-col gap-1.5 pt-1">
            <Toggle on={tp.value >= 0.5} onChange={(v) => tp.set(v ? 1 : 0)} label="TRUE PEAK" height={28} title="Limit the peaks between samples too, as a DAC or an encoder will see them" param="limit.tp" />
          </div>
        </div>
          <MasterReadings solved={solved} />
          <p className="m-0 max-w-[330px] text-[12px] leading-snug text-[var(--muted)]">
            The goal is how loud the loudest part plays. ANALYZE solves the GAIN that gets it there, and every change
            you make is solved again, so you always compare at the same loudness.
          </p>
        </div>
        <GrHistory kind="limit" max={8} label="LIMITER, dB" />
      </div>
    </div>
  );
}

/** What the limiter is doing for the goal, now. */
function MasterReadings({ solved }: { solved: boolean }) {
  const { meters } = useEngine();
  const loudest = useRef<HTMLSpanElement>(null);
  const peak = useRef<HTMLSpanElement>(null);
  useFeed(meters, (m) => {
    if (loudest.current) loudest.current.textContent = level(m.output.maxShortTerm);
    if (peak.current) peak.current.textContent = level(m.output.truePeak, 1, -95);
  });
  const cell = "flex flex-col gap-0.5 px-2";
  const label = "font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]";
  const value = "font-mono text-[13px] font-semibold tabular-nums text-[var(--foreground)]";
  return (
    <div className="grid shrink-0 grid-cols-3 rounded-[var(--stp-radius-sm)] px-1 py-1.5" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <div className={cell} title="The master's loudest 3 s since the last reset">
        <span className={label}>LOUDEST</span>
        <span className={value}>
          <span ref={loudest}>{"\u2014"}</span> <span className="text-[10px] font-normal text-[var(--muted)]">LUFS</span>
        </span>
      </div>
      <div className={cell} title="The master's highest true peak since the last reset">
        <span className={label}>PEAK</span>
        <span className={value}>
          <span ref={peak}>{"\u2014"}</span> <span className="text-[10px] font-normal text-[var(--muted)]">dBTP</span>
        </span>
      </div>
      <div className={cell} title={solved ? "ANALYZE solved the gain for the goal; every edit solves it again" : "No analysis yet: the gain is yours"}>
        <span className={label}>GAIN</span>
        <span className={`${value} text-[11px]`}>{solved ? "SOLVED" : "BY HAND"}</span>
      </div>
    </div>
  );
}

/** The loudness goals on one scale, with where the master is now (teal) and its loudest (tick). */
function LoudnessGoal({ selected, onPick, enabled }: { selected: number; onPick: (i: number) => void; enabled: boolean }) {
  const { meters } = useEngine();
  const stops = useRef<Array<HTMLButtonElement | null>>([]);
  const now = useRef<HTMLSpanElement>(null);
  const max = useRef<HTMLSpanElement>(null);
  useFeed(meters, (m) => {
    if (now.current) {
      now.current.style.left = `${pos(m.output.shortTerm)}%`;
      now.current.style.display = m.output.shortTerm > -60 ? "" : "none";
    }
    if (max.current) {
      max.current.style.left = `${pos(m.output.maxShortTerm)}%`;
      max.current.style.display = m.output.maxShortTerm > -60 ? "" : "none";
    }
  });
  return (
    <div className="flex shrink-0 flex-col gap-1.5 rounded-[var(--stp-radius)] px-4 pt-2.5 pb-2" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <div className="relative h-3 font-mono text-[10px] tracking-[0.14em] text-[var(--muted)]">
        <span className="absolute left-0">
          LOUDNESS GOAL <span className="text-[var(--muted-foreground)]">· LOUDEST 3 <span className="normal-case">s</span>, LUFS</span>
        </span>
        <span className="absolute -translate-x-1/2 text-[var(--muted-foreground)]" style={{ left: `${pos(-10)}%` }}>STREAMING</span>
        <span className="absolute -translate-x-1/2 text-[var(--muted-foreground)]" style={{ left: `${pos(-6.5)}%` }}>CLUB</span>
      </div>
      <div role="radiogroup" aria-label="Loudness goal" className="relative h-9" data-param="limit.target">
        <span className="absolute top-[13px] right-0 left-0 h-px bg-[var(--border)]" />
        <span ref={max} className="absolute top-[5px] h-4 w-px -translate-x-1/2 bg-[var(--mst-out-body)]" title="The master's loudest moment" />
        <span ref={now} className="absolute top-[9px] h-2 w-2 -translate-x-1/2 rotate-45 bg-[var(--mst-out)]" title="The master now" />
        {LOUDNESS_TARGETS.map((t, i) => {
          const on = i === selected;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={`${t} LUFS`}
              tabIndex={on ? 0 : -1}
              ref={(el) => { stops.current[i] = el; }}
              onKeyDown={(e) => {
                const next = choiceIndex(e.key, i, LOUDNESS_TARGETS.length);
                if (next === undefined) return;
                e.preventDefault();
                onPick(next);
                stops.current[next]?.focus();
              }}
              title={`Aim the loudest part at ${t} LUFS short-term`}
              onClick={() => onPick(i)}
              className="absolute top-0 flex min-w-6 -translate-x-1/2 cursor-pointer flex-col items-center gap-1 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B]"
              style={{ left: `${pos(t)}%` }}
            >
              <span
                className="block h-[11px] w-[11px] rounded-full"
                style={{
                  marginTop: 8,
                  background: on ? (enabled ? "#ffffff" : "var(--dfx-disabled)") : "var(--display)",
                  boxShadow: on ? "0 0 0 1px #000" : "inset 0 0 0 1.5px var(--muted-foreground)",
                }}
              />
              <span className={`font-mono text-[10px] tabular-nums ${on ? "font-semibold text-[var(--foreground)]" : "text-[var(--muted)]"}`}>{level(t, 0)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
