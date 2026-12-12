import { REFERENCE_ID, type PresetInfo } from "@shared/contract";

// Relative to the family's base character in profiles.json. These describe targets,
// never a prediction of the changes the engine will make to a particular song.
const CHARACTERS: Record<string, string> = {
  balanced: "Genre baseline",
  "warm-deep": "More bass, softer highs",
  "bright-punchy": "Brighter, stronger hits",
  "loud-tight": "Denser, louder target",
  "dynamic-open": "Less compression",
  "subby-heavy": "More deep bass",
  "smooth-polished": "Softer hits and mids",
  "wide-airy": "Wider, brighter highs",
  "vintage-controlled": "Darker, narrower",
};

export function character(preset: PresetInfo) {
  return preset.id === REFERENCE_ID ? "From your track" : CHARACTERS[preset.id.split("/")[1] ?? ""] ?? "";
}

const normalize = (s: string) => s.toLowerCase().replace(/[-–—\s]+/g, " ").trim();

export function matchesGoal(preset: PresetInfo, query: string) {
  const terms = normalize(query).split(" ");
  const text = normalize(`${preset.familyName} ${preset.name} ${character(preset)}`);
  return terms.every(term => text.includes(term) || text.replaceAll(" ", "").includes(term));
}
