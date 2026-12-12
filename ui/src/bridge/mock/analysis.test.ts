import { describe, expect, it, vi } from "vitest";
import type { AnalysisPhase } from "@shared/contract";
import { createMockEngine, mockOptionsFromSearch } from "./index";

describe("analysis with a frozen screenshot signal", () => {
  it("can finish tailoring and rank the goals after a cancelled capture", async () => {
    vi.useFakeTimers();
    const engine = createMockEngine(mockOptionsFromSearch("?t=4"));
    try {
      const phases = new Set<AnalysisPhase>();
      let ranked = 0;
      engine.on("state", (state) => {
        phases.add(state.analysis.phase);
        ranked = state.smart.length;
      });

      await engine.send({ type: "analysis.start" });
      await engine.send({ type: "analysis.cancel" });
      await engine.send({ type: "analysis.start" });
      vi.advanceTimersByTime(4500);

      expect([...phases]).toContain("idle");
      expect([...phases]).toContain("solving");
      expect([...phases]).toContain("ready");
      expect(ranked).toBe(10);
    } finally {
      engine.dispose();
      vi.useRealTimers();
    }
  });
});
