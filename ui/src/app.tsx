import { MODULES, type EngineState, type ModuleId } from "@shared/contract";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { HostWindow } from "./bridge/connect";
import { ChainRow } from "./components/chain/chain-row";
import { EqEditor } from "./components/editors/eq-editor";
import { GlueEditor } from "./components/editors/glue-editor";
import { LimitEditor } from "./components/editors/limit-editor";
import { PunchEditor } from "./components/editors/punch-editor";
import { Spectrum } from "./components/editors/spectrum";
import { StereoEditor } from "./components/editors/stereo-editor";
import { Footer } from "./components/footer";
import { GoalBar } from "./components/goal-bar";
import { Header, type BuildId } from "./components/header";
import { AnalyzePanel } from "./components/hero/analyze-panel";
import { LoudnessDial } from "./components/hero/loudness-dial";
import { TooltipLayer } from "./components/overlay/tooltip-layer";
import { goalLufs } from "./domain/checks";
import { EngineContext, useEngine, useEngineConnection } from "./state/use-engine";

const host = window as unknown as HostWindow;

function buildFrom(data: Record<string, unknown> | undefined): BuildId {
  const version = typeof data?.pluginVersion === "string" ? data.pluginVersion : __MST_VERSION__;
  const build = Number(data?.pluginBuild ?? 0);
  const commit = typeof data?.pluginCommit === "string" ? data.pluginCommit : "browser";
  return { version, build: Number.isFinite(build) ? build : 0, commit };
}
const appBuild = buildFrom(host.__JUCE__?.initialisationData);

export function App() {
  const view = useEngineConnection(host);
  return (
    <EngineContext.Provider value={view}>
      <Shell />
      <TooltipLayer />
    </EngineContext.Provider>
  );
}

function Shell() {
  const { state } = useEngine();
  const [module, setModule] = useState<ModuleId>(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    return MODULES.find((m) => m === tab) ?? "eq";
  });
  const [band, setBand] = useState(3);
  const [zone, setZone] = useState<number>();
  const selectBand = (next: number) => {
    setBand(next);
    if (next !== band) setZone(undefined);
  };
  useSpacePassthrough();
  if (!state) {
    return <div className="flex h-full items-center justify-center font-mono text-[11px] tracking-[0.14em] text-[var(--muted)]">CONNECTING</div>;
  }
  return (
    <div data-monitor={state.compare ? "mix" : "master"} className="flex h-full flex-col" style={{ backgroundImage: "var(--dfx-window-grad)" }}>
      <Header state={state} build={appBuild} />
      <GoalBar state={state} />
      <section aria-label="Loudness and analysis" className="flex h-[200px] shrink-0 items-center gap-5 px-4">
        <LoudnessDial goal={goalLufs(state)} source={state.compare ? (state.analysis.result && !state.analysis.matching ? "MATCHED MIX" : "MIX") : state.analysis.result ? "MASTER" : "OUTPUT"} />
        <AnalyzePanel state={state} inspect={(stage, node) => {
          setModule(stage);
          if (node) {
            setBand(node.band);
            setZone(node.hz);
          }
          requestAnimationFrame(() => {
            const selector = node ? `[data-band="${node.band}"]` : "#tab-limit";
            document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
          });
        }} />
      </section>
      <ChainRow state={state} selected={module} onSelect={setModule} />
      <main
        role="tabpanel"
        id="stage-editor"
        aria-labelledby={`tab-${module}`}
        className="m-3 mt-2 min-h-0 flex-1 rounded-[var(--stp-radius-lg)] p-3"
        style={{ backgroundImage: "var(--stp-panel-grad)", boxShadow: "var(--stp-relief-up)" }}
      >
        {module === "eq"
          ? <EqEditor state={state} selected={band} onSelect={selectBand}
              zone={zone === state.analysis.verdict?.worst?.hz && band === state.analysis.verdict?.worst?.band ? zone : undefined} />
          : <Editor module={module} state={state} />}
      </main>
      <Footer state={state} />
    </div>
  );
}

const editors = { punch: PunchEditor, glue: GlueEditor, stereo: StereoEditor, limit: LimitEditor };
const tall = window.matchMedia("(min-height: 1000px)");
function watchHeight(update: () => void) {
  tall.addEventListener("change", update);
  return () => tall.removeEventListener("change", update);
}

function Editor({ module, state }: { module: Exclude<ModuleId, "eq">; state: EngineState }) {
  const showSpectrum = useSyncExternalStore(watchHeight, () => tall.matches);
  const Stage = editors[module];
  return (
    <div className="flex h-full flex-col gap-3">
      <div className={showSpectrum ? "h-[clamp(320px,30vh,384px)] shrink-0" : "h-full"}>
        <Stage state={state} />
      </div>
      {showSpectrum && <Spectrum state={state} />}
    </div>
  );
}

const isTextEntry = (el: Element | null) => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);

/** Space belongs to the DAW's transport: a control focused by a click gives it back. */
function useSpacePassthrough() {
  useEffect(() => {
    let lastInput: "pointer" | "keyboard" = "pointer";
    const onPointerDown = () => {
      lastInput = "pointer";
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab" || e.key.startsWith("Arrow")) {
        lastInput = "keyboard";
        return;
      }
      if (e.key !== " ") return;
      const el = document.activeElement;
      if (isTextEntry(el) || (lastInput === "keyboard" && el && el !== document.body)) return;
      if (el instanceof HTMLElement) el.blur();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);
}
