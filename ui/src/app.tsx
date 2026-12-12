import { MODULES, type EngineState, type ModuleId } from "@shared/contract";
import { useEffect, useState } from "react";
import type { HostWindow } from "./bridge/connect";
import { ChainRow } from "./components/chain/chain-row";
import { EqEditor } from "./components/editors/eq-editor";
import { GlueEditor } from "./components/editors/glue-editor";
import { LimitEditor } from "./components/editors/limit-editor";
import { PunchEditor } from "./components/editors/punch-editor";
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
  useSpacePassthrough();
  if (!state) {
    return <div className="flex h-full items-center justify-center font-mono text-[11px] tracking-[0.14em] text-[var(--muted)]">CONNECTING</div>;
  }
  return (
    <div className="flex h-full flex-col" style={{ backgroundImage: "var(--dfx-window-grad)" }}>
      <Header state={state} build={appBuild} />
      <GoalBar state={state} />
      <section aria-label="Loudness and analysis" className="flex h-[200px] shrink-0 items-center gap-5 px-4">
        <LoudnessDial goal={goalLufs(state)} comparing={state.compare} />
        <AnalyzePanel state={state} />
      </section>
      <ChainRow state={state} selected={module} onSelect={setModule} />
      <main
        role="tabpanel"
        id="stage-editor"
        aria-labelledby={`tab-${module}`}
        className="m-3 mt-2 min-h-0 flex-1 rounded-[var(--stp-radius-lg)] p-3"
        style={{ backgroundImage: "var(--stp-panel-grad)", boxShadow: "var(--stp-relief-up)" }}
      >
        <Editor module={module} state={state} />
      </main>
      <Footer state={state} />
    </div>
  );
}

function Editor({ module, state }: { module: ModuleId; state: EngineState }) {
  switch (module) {
    case "eq":
      return <EqEditor state={state} />;
    case "punch":
      return <PunchEditor state={state} />;
    case "glue":
      return <GlueEditor state={state} />;
    case "stereo":
      return <StereoEditor state={state} />;
    case "limit":
      return <LimitEditor state={state} />;
  }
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
