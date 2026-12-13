// The mock's copy of plugin/src/analysis/Profiles.cpp: the same goals from shared/profiles.json,
// so the browser shows the targets the plug-in would.
import profiles from "@shared/profiles.json";
import { LOUDNESS_TARGETS, THIRDS, type PresetInfo } from "@shared/contract";
import { referenceLevel } from "../../domain/eq";

type Shape = { sub?: number; low?: number; lowMid?: number; presence?: number; air?: number };
type Character = { id: string; name: string; tone: Shape; punch?: number; glue?: number; glueMode?: string; drive?: number; loudness?: number; psr?: number; width?: number[] };
type Family = { id: string; name: string; bands: number[]; curve?: string; shape?: Shape; side: (number | string | null)[]; psr: number; punch: number; glueMode: string; glueGr: number; clip: number; loudness: number; goal?: number; ceiling: number; characters: string[] };

export type MockPreset = PresetInfo & {
  tone: number[];
  side: (number | null)[];
  punch: number;
  glueMode: number;
  glueGr: number;
  drive: number;
  loudness: number;
  goal: number;
  ceiling: number;
};

const normalised = (curve: number[]) => {
  const ref = referenceLevel(THIRDS, curve);
  return curve.map((v) => v - ref);
};

function toneFromBands(b: number[]): number[] {
  const freq = [20, 35, 122, 354, 1000, 3464, 10954, 20000];
  const level = [(b[0] ?? 0) - 3, b[0] ?? 0, b[1] ?? 0, b[2] ?? 0, b[3] ?? 0, b[4] ?? 0, b[5] ?? 0, (b[5] ?? 0) - 9];
  return normalised(
    THIRDS.map((f0) => {
      const f = Math.min(Math.max(f0, 20), 20000);
      let i = 0;
      while (i + 2 < freq.length && f > (freq[i + 1] ?? 0)) i++;
      const x = Math.log(f / (freq[i] ?? 1)) / Math.log((freq[i + 1] ?? 1) / (freq[i] ?? 1));
      return (level[i] ?? 0) + ((level[i + 1] ?? 0) - (level[i] ?? 0)) * Math.min(1, Math.max(0, x));
    }),
  );
}

const ramp = (f: number, from: number, to: number) => {
  const x = Math.min(1, Math.max(0, Math.log(f / from) / Math.log(to / from)));
  return x * x * (3 - 2 * x);
};
const bump = (f: number, centre: number, octaves: number) => Math.exp(-2.77 * (Math.log2(f / centre) / octaves) ** 2);

function bend(tone: number[], s: Shape): number[] {
  return normalised(
    tone.map((v, t) => {
      const f = THIRDS[t] ?? 1000;
      return (
        v +
        (s.sub ?? 0) * bump(f, 45, 1.2) +
        (s.low ?? 0) * (1 - ramp(f, 90, 250)) +
        (s.lowMid ?? 0) * bump(f, 320, 1.5) +
        (s.presence ?? 0) * bump(f, 3200, 1.6) +
        (s.air ?? 0) * ramp(f, 5000, 12000)
      );
    }),
  );
}

const GLUE_MODE: Record<string, number> = { light: 0, dynamic: 1, tight: 2 };

const CURVES = (profiles as unknown as { curves: Record<string, number[]> }).curves;

export const MOCK_PRESETS: MockPreset[] = (profiles.families as Family[]).flatMap((f) => {
  const measured = f.curve ? CURVES[f.curve] : undefined;
  const base = bend(measured ? normalised(measured) : toneFromBands(f.bands), f.shape ?? {});
  return f.characters.map((cid) => {
    const c = (profiles.characters as Character[]).find((x) => x.id === cid);
    if (!c) throw new Error(`unknown character ${cid}`);
    const side = f.side.map((s, i) => (s === "mono" ? -100 : s === null ? null : (s as number) + (c.width?.[i] ?? 0)));
    return {
      id: `${f.id}/${c.id}`,
      family: f.id,
      familyName: f.name,
      name: c.name,
      tone: bend(base, c.tone),
      side,
      punch: Math.min(1, Math.max(-1, f.punch + (c.punch ?? 0))),
      glueMode: GLUE_MODE[c.glueMode ?? f.glueMode] ?? 0,
      glueGr: Math.max(0, f.glueGr + (c.glue ?? 0)),
      drive: Math.min(1, Math.max(0, f.clip + (c.drive ?? 0))),
      loudness: f.loudness + (c.loudness ?? 0),
      goal: (f.goal ?? f.loudness) + (c.loudness ?? 0),
      ceiling: f.ceiling,
    };
  });
});

export const nearestLoudness = (lufs: number) =>
  LOUDNESS_TARGETS.reduce((best, t, i) => (Math.abs(t - lufs) < Math.abs((LOUDNESS_TARGETS[best] ?? 0) - lufs) ? i : best), 0);

export const tolerance = (third: number) => {
  const f = THIRDS[third] ?? 1000;
  return f < 40 || f > 14000 ? 4 : f < 80 || f > 9000 ? 3 : 2;
};
