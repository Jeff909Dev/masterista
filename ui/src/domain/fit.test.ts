import { expect, it } from "vitest";
import type { LastFit } from "@shared/contract";
import { fitGroups, fitSummary, fitValue } from "./fit";

it("keeps the loudest tone move, attack and solved gain legible at minimum width", () => {
  const fit: LastFit = { action: "analysis", gainDb: 10.9, changes: {
    eq: [{ id: "eq.3.gain", before: 0, after: -1.2, hz: 3000 }, { id: "eq.2.gain", before: 0, after: 0.8, hz: 60 }],
    punch: [{ id: "punch.amount", before: 0.2, after: 0.28 }],
    glue: [], stereo: [], limit: [],
  } };
  expect(fitSummary(fit)).toBe("EQ 3 kHz 0→−1.2 dB · PUNCH +20→+28 · LIMIT GAIN +10.9 dB");
  expect(fitValue("stereo.1", -12)).toBe("MONO");
  expect(fitValue("limit.target", 5)).toBe("−7 LUFS");
  expect(fitValue("glue.mode", 1)).toBe("DYNAMIC");
});

it("reports one row per band and compressor, in chain order with the editor's band names", () => {
  const fit: LastFit = { action: "analysis", gainDb: 10.3, context: { "eq.3.gain": -0.5 }, changes: {
    eq: [
      { id: "eq.3.q", before: 1, after: 1.1, hz: 260 },
      { id: "eq.2.gain", before: 0, after: 2.1, hz: 80 },
      { id: "eq.2.q", before: 0.7, after: 0.71, hz: 80 },
      { id: "eq.2.freq", before: 100, after: 80, hz: 80 },
      { id: "eq.1.freq", before: 20, after: 30, hz: 30 },
    ],
    punch: [{ id: "punch.amount", before: 0, after: 0.2 }],
    glue: [{ id: "glue.mode", before: 0, after: 1 }, { id: "glue.amount", before: 0, after: 0.36 }],
    stereo: [{ id: "stereo.3", before: 0, after: 2 }, { id: "stereo.1", before: -2, after: -12 }],
    limit: [{ id: "limit.drive", before: 0, after: 0.35 }, { id: "limit.ceiling", before: -1, after: -0.5 },
      { id: "limit.gain", before: 0, after: 10.3 }],
  } };
  const groups = fitGroups(fit);
  expect(groups.map(g => g.stage)).toEqual(["eq", "punch", "glue", "stereo", "limit"]);
  expect(groups[0]?.rows).toEqual([
    { label: "Band 1 · low cut", before: "20 Hz", after: "30 Hz" },
    { label: "Band 2 · low shelf", before: "100 Hz 0.0 dB", after: "80 Hz +2.1 dB" },
    { label: "Band 3 · bell", before: "260 Hz −0.5 dB\nQ 1.00", after: "260 Hz −0.5 dB\nQ 1.10" },
  ]);
  expect(groups[2]?.rows).toEqual([{ label: "Compression", before: "LIGHT 0%", after: "DYNAMIC 36%" }]);
  expect(groups[3]?.rows).toEqual([
    { label: "LOW", before: "−2.0 dB", after: "MONO" },
    { label: "HIGH MID", before: "0.0 dB", after: "+2.0 dB" },
  ]);
  expect(groups[4]?.rows.map(r => r.label)).toEqual(["Gain", "Drive", "Ceiling"]);
});

it("keeps all summary moves paired before analysis, even for mode-only and width changes", () => {
  const fit: LastFit = { action: "goal", gainDb: null, context: { "glue.mode": 1, "glue.amount": 0.36 }, changes: {
    eq: [], punch: [{ id: "punch.amount", before: 0.15, after: 0.45 }],
    glue: [{ id: "glue.amount", before: 0.36, after: 0.3 }], stereo: [],
    limit: [{ id: "limit.drive", before: 0.35, after: 0.25 }],
  } };
  expect(fitSummary(fit)).toBe("PUNCH +15 → +45 · GLUE 36% → 30% · DRIVE 35% → 25%");
  expect(fitGroups(fit)[1]?.rows[0]).toMatchObject({ before: "DYNAMIC 36%", after: "DYNAMIC 30%" });
  fit.changes.glue = [{ id: "glue.mode", before: 1, after: 2 }];
  expect(fitGroups(fit)[1]?.rows[0]).toMatchObject({ before: "DYNAMIC 36%", after: "TIGHT 36%" });
  expect(fitSummary(fit)).toContain("GLUE DYNAMIC → TIGHT");
  fit.changes.punch = fit.changes.glue = fit.changes.limit = [];
  fit.changes.stereo = [{ id: "stereo.1", before: -3, after: -12 }];
  expect(fitSummary(fit)).toBe("STEREO LOW −3.0 dB → MONO");
});

it("does not present a sub-threshold Q adjustment as two identical settings", () => {
  const fit: LastFit = { action: "goal", gainDb: null, changes: {
    eq: [{ id: "eq.5.q", before: 1, after: 1.02, hz: 2500 }], punch: [], glue: [], stereo: [], limit: [],
  } };
  expect(fitGroups(fit)).toEqual([]);
  expect(fitSummary(fit)).toBe("No settings changed");
});

it("reports WARMTH as a percent in the EQ group and keeps its reset in the 56 characters", () => {
  const fit: LastFit = { action: "goal", gainDb: 8.3, changes: {
    eq: [{ id: "eq.2.gain", before: 0, after: 2.1, hz: 80 }, { id: "eq.warmth", before: 0.6, after: 0 }],
    punch: [{ id: "punch.amount", before: 0, after: 0.2 }], glue: [], stereo: [], limit: [],
  } };
  expect(fitGroups(fit)[0]?.rows).toEqual([
    { label: "Band 2 · low shelf", before: "80 Hz 0.0 dB", after: "80 Hz +2.1 dB" },
    { label: "Warmth", before: "60%", after: "0%" },
  ]);
  const summary = fitSummary(fit);
  expect(summary).toBe("EQ 80 Hz 0→+2.1 dB · WARMTH 60%→0% · LIMIT GAIN +8.3 dB");
  expect(summary.length).toBeLessThanOrEqual(56);
  fit.changes.eq = [{ id: "eq.warmth", before: 0.35, after: 0 }];
  fit.gainDb = null;
  expect(fitSummary(fit)).toBe("WARMTH 35% → 0% · PUNCH 0 → +20");
});
