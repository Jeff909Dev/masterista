import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MODULES, PARAMS, PARAM_BY_ID } from "@shared/contract";
import { MOCK_PRESETS } from "./bridge/mock/profiles";

const golden = fileURLToPath(new URL("../../shared/golden/params.json", import.meta.url));
const table = PARAMS.map(({ id, kind, min, max, default: d }) => ({ id, kind, min, max, default: d }));

describe("contract", () => {
  it("the host parameters match shared/golden/params.json, which the C++ tests read", () => {
    // UPDATE_GOLDEN=1 npm test rewrites it after an intended change (append only).
    if (process.env.UPDATE_GOLDEN) writeFileSync(golden, JSON.stringify(table, null, 1) + "\n");
    expect(JSON.parse(readFileSync(golden, "utf8"))).toEqual(table);
  });
  it("every id is unique and every module has its on switch", () => {
    expect(PARAM_BY_ID.size).toBe(PARAMS.length);
    for (const m of MODULES) expect(PARAM_BY_ID.get(`${m}.on`)?.kind).toBe("bool");
  });
  it("every default sits inside its range", () => {
    for (const p of PARAMS) {
      expect(p.default).toBeGreaterThanOrEqual(p.min);
      expect(p.default).toBeLessThanOrEqual(p.max);
    }
  });
  it("the mock offers the same fifty goals as the engine", () => {
    expect(MOCK_PRESETS).toHaveLength(50);
    expect(new Set(MOCK_PRESETS.map((p) => p.id)).size).toBe(50);
    expect(MOCK_PRESETS.find((p) => p.id === "house/balanced")?.familyName).toBe("House");
  });
});
