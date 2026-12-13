import { LOUDNESS_TARGETS, type EngineState } from "@shared/contract";
import { useRef } from "react";
import { manualOffset, peakRoomDb, quietInput, stoppedShort } from "../../domain/checks";
import { level, signed } from "../../domain/format";
import { useEngine, useFeed } from "../../state/use-engine";
import { useParam } from "../../state/use-param";
import { Knob } from "../controls/knob";
import { Segmented } from "../controls/segmented";
import { Toggle } from "../controls/toggle";
import { choiceIndex } from "../overlay/listbox-keys";
import { GrHistory } from "./history";

const LO = -15;
const HI = -5;
const pos = (lufs: number) => ((Math.min(HI, Math.max(LO, lufs)) - LO) / (HI - LO)) * 100;

/** LIMIT: how loud (the goal), how high the peaks may go (the ceiling) and how hard it drives. */
export function LimitEditor({ state }: { state: EngineState }) {
  const { send } = useEngine();
  const target = useParam("limit.target");
  const ceiling = useParam("limit.ceiling");
  const tp = useParam("limit.tp");
  const drive = useParam("limit.drive");
  const gain = useParam("limit.gain");
  const enabled = (state.params["limit.on"] ?? 1) >= 0.5;
  const inactive = enabled ? undefined : "LIMIT is off";
  const { phase, result, matching, verdict } = state.analysis;
  const manual = state.gainManual;
  const status = !enabled ? "OFF" : phase === "listening" ? "LISTENING" : phase === "solving" ? "FITTING"
    : matching ? (manual ? "CHECKING" : "MATCHING") : manual ? "MANUAL" : !result ? "AUTO"
    : !verdict ? "SAVED" : result.master.reached ? "REACHED" : "MISSED";
  const offset = manual && enabled && verdict ? verdict.master.maxShortTerm - verdict.master.target : null;
  const help = !enabled ? ["GAIN and DRIVE are bypassed. Peaks are uncapped.", manual ? "Switch LIMIT on to hear your manual gain." : "Switch LIMIT on to match the goal."]
    : manual ? [verdict ? manualOffset(verdict.master) : "Manual gain stays where you set it.",
        !result || (!matching && !verdict) ? "Press ANALYZE to fit the goal in AUTO." : "AUTO matches the goal. Other edits keep your gain."]
    : status === "SAVED" ? ["Your settings are saved.", "Analyze again to measure the loudest part."]
    : status === "MISSED" ? [stoppedShort(state) ? "AUTO stopped where more gain only adds limiting." : "AUTO couldn’t reach this goal on the capture.", "See the advice above."]
    : quietInput(state) ? [`Floating-point audio has headroom for ${signed(gain.value)} dB.`, "Check the master fader or Utility before Masterista."]
    : ["AUTO follows the goal. Move GAIN to use MANUAL.", "A quieter goal leaves more room for hits."];
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <LoudnessGoal selected={Math.round(target.value)} onPick={(i) => target.set(i)} enabled={enabled}
        source={state.compare ? "MIX" : result ? "MASTER" : "OUT"} />
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="flex w-[332px] shrink-0 flex-col gap-2">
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
              hint="Sets the peak ceiling in dB. TRUE PEAK also accounts for peaks between samples"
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
              defaultValue={0}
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
              hint={manual ? "Manual gain stays set through edits and LIMIT switching. Select AUTO to match the goal." : "AUTO follows the loudness goal after ANALYZE. Move GAIN to switch to MANUAL."}
              inactive={inactive}
              onChange={gain.onChange}
              onGestureEnd={gain.onGestureEnd}
              param="limit.gain"
            />
            <div className="flex flex-col gap-1.5 pt-1">
              <Segmented
                ariaLabel="Gain mode"
                value={manual}
                segmentWidth={54}
                options={[
                  { value: false, label: "AUTO", title: "Match gain to the captured loudness goal. Without a capture, press ANALYZE first." },
                  { value: true, label: "MANUAL", title: "Keep this gain through edits. AUTO, choosing a goal, REAPPLY or a new analysis returns to automatic gain." },
                ]}
                onChange={next => {
                  if (next === manual) return;
                  if (next) gain.set(gain.value);
                  else void send({ type: "gain.auto" });
                }}
              />
              <Toggle on={tp.value >= 0.5} onChange={(v) => tp.set(v ? 1 : 0)} label="TRUE PEAK" height={28} title="Limit the peaks between samples too, as a DAC or an encoder will see them" param="limit.tp" />
            </div>
          </div>
          <MasterReadings status={status} offset={offset} room={peakRoomDb(state, ceiling.value)}
            ceiling={enabled && !state.compare && !state.params.bypass ? ceiling.value : null} />
          <p className="m-0 text-[12px] leading-[16px] text-[var(--muted)]">
            {help[0]}<br />{help[1]}
          </p>
        </div>
        <GrHistory kind="limit" enabled={enabled} max={8} label="REDUCTION" />
      </div>
    </div>
  );
}

/** What the limiter is doing for the goal, now. */
function MasterReadings({ status, room, ceiling, offset }: { status: string; room: number; ceiling: number | null; offset: number | null }) {
  const { meters } = useEngine();
  const loudest = useRef<HTMLSpanElement>(null);
  const peak = useRef<HTMLSpanElement>(null);
  const peakLabel = useRef<HTMLSpanElement>(null);
  useFeed(meters, (m) => {
    if (loudest.current) loudest.current.textContent = level(m.output.maxShortTerm);
    if (peak.current) peak.current.textContent = level(m.output.truePeak, 1, -95);
    if (peakLabel.current) {
      const over = ceiling !== null && m.output.truePeak > ceiling + 0.1;
      peakLabel.current.textContent = over ? "PEAK OVER" : "OUT PEAK";
      peakLabel.current.style.color = over ? "var(--mst-bad)" : "";
    }
  });
  const cell = "flex flex-col gap-0.5 px-1 whitespace-nowrap leading-[16px]";
  const label = "font-mono text-[10px] tracking-[0.1em] text-[var(--muted)]";
  const value = "font-mono text-[13px] font-semibold tabular-nums text-[var(--foreground)]";
  return (
    <div className="grid shrink-0 grid-cols-4 rounded-[var(--stp-radius-sm)] px-1 py-1.5" style={{ background: "var(--display)", boxShadow: "var(--stp-relief-down)" }}>
      <div className={cell} title="Loudest 3 seconds at the output since the last reset">
        <span className={label}>OUT MAX</span>
        <span className={value}>
          <span ref={loudest}>{"\u2014"}</span> <span className="text-[10px] font-normal text-[var(--muted)]">LUFS</span>
        </span>
      </div>
      <div className={cell} title="Highest output true peak since the last settings change or meter reset">
        <span ref={peakLabel} className={label}>OUT PEAK</span>
        <span className={value}>
          <span ref={peak}>{"\u2014"}</span> <span className="text-[10px] font-normal text-[var(--muted)]">dBTP</span>
        </span>
      </div>
      <div className={cell} title="Ceiling minus loudness goal. This is the most the peaks can rise above the goal.">
        <span className={label}>PEAK ROOM</span>
        <span className={value}>{room.toFixed(1)} <span className="text-[10px] font-normal text-[var(--muted)]">dB</span></span>
      </div>
      <div className={cell} title="Loudest 3 seconds of the capture compared with the goal">
        <span className={label}>{offset === null ? "GOAL" : "VS GOAL"}</span>
        <span className={`${value} ${status === "MISSED" ? "text-[var(--mst-bad)]!" : ""}`}>
          {offset === null ? status : <>{signed(offset)} <span className="text-[10px] font-normal text-[var(--muted)]">dB</span></>}
        </span>
      </div>
    </div>
  );
}

/** The markers follow the output meter. The goal stops stay in a separate row below them. */
function LoudnessGoal({ selected, onPick, enabled, source }: {
  selected: number; onPick: (i: number) => void; enabled: boolean; source: string;
}) {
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
      <div className="flex h-3 items-center gap-4 font-mono text-[10px] tracking-[0.1em] whitespace-nowrap text-[var(--muted)]">
        <span className="mr-auto">
          LOUDNESS GOAL <span className="text-[var(--muted-foreground)]">· LOUDEST 3 s, LUFS</span>
        </span>
        <span className="flex items-center gap-1.5" title="Output loudness over the last 3 seconds">
          <span aria-hidden="true" className="size-2 rotate-45 bg-[var(--mst-out)]" /> {source} NOW
        </span>
        <span className="flex items-center gap-1.5" title="Loudest 3 seconds at the output since the last meter reset">
          <span aria-hidden="true" className="h-2.5 w-0.5 bg-[var(--mst-out-body)]" /> OUT MAX SINCE RESET
        </span>
      </div>
      <div role="radiogroup" aria-label="Loudness goal" className="relative mx-7 h-9 font-mono text-[10px] text-[var(--muted-foreground)]" data-param="limit.target">
        <span className="absolute -left-7 top-6 tracking-[0.06em]">STREAMING</span>
        <span className="absolute -right-7 top-6 tracking-[0.06em]">CLUB</span>
        <span className="absolute top-[17px] right-0 left-0 h-px bg-[var(--border)]" />
        <span ref={now} className="absolute top-px size-2 -translate-x-1/2 rotate-45 bg-[var(--mst-out)]" title="Output over the last 3 seconds" style={{ display: "none" }} />
        <span ref={max} data-marker="output-max" className="absolute top-0 h-2.5 w-0.5 -translate-x-1/2 bg-[var(--mst-out-body)]" title="Loudest output since reset" style={{ display: "none" }} />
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
              title={`Select AUTO and aim the loudest part at ${t} LUFS short-term`}
              onClick={() => onPick(i)}
              className="absolute top-2 flex min-w-6 -translate-x-1/2 cursor-pointer flex-col items-center gap-0.5 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[#F59E0B]"
              style={{ left: `${pos(t)}%` }}
            >
              <span
                className="block h-[11px] w-[11px] rounded-full"
                style={{
                  marginTop: 4,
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
