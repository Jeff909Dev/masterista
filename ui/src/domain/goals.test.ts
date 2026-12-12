import { expect, it } from "vitest";
import { MOCK_PRESETS } from "../bridge/mock/profiles";
import { character, matchesGoal } from "./goals";

it("offers a sound description for all 50 built-in goals", () => {
  expect(MOCK_PRESETS.filter(p => !character(p))).toEqual([]);
});

it("finds genres with and without punctuation, plus plain-language sound terms", () => {
  const search = (query: string) => MOCK_PRESETS.filter(p => matchesGoal(p, query)).map(p => p.id);
  expect(search("TECH-house")).toHaveLength(5);
  expect(search("techhouse")).toEqual(search(" Tech  House "));
  expect(search("bass house")).toContain("house/warm-deep");
  expect(search("tech-house bass")).toContain("tech-house/subby-heavy");
  expect(search("zzzz")).toEqual([]);
});
