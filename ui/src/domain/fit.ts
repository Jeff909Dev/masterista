import { BAND_TYPES, GLUE_MODES, LOUDNESS_TARGETS, MODULES, PARAM_BY_ID, SIDE_MONO_DB, STEREO_BANDS, type FitChange, type LastFit, type ModuleId } from "@shared/contract";
import { TYPE_LABEL } from "./eq";
import { freqWithUnit, percent, signed } from "./format";

export const fitName = { analysis: "Analysis", goal: "Goal applied", reapply: "Goal reapplied", reference: "Reference loaded" };

export function fitValue(id: string, value: number) {
  if (id === "limit.target") return `${signed(LOUDNESS_TARGETS[value] ?? -9, 0)} LUFS`;
  if (id === "glue.mode") return GLUE_MODES[value]?.toUpperCase() ?? "—";
  if (id === "punch.amount") return signed(value * 100, 0);
  if (id === "glue.amount" || id === "eq.mix" || id === "eq.warmth" || id === "limit.drive") return percent(value);
  if (id.endsWith(".freq")) return freqWithUnit(value);
  if (id.endsWith(".q")) return value.toFixed(2);
  if (PARAM_BY_ID.get(id)?.kind === "bool") return value ? "ON" : "OFF";
  if (id.startsWith("stereo.") && value <= SIDE_MONO_DB) return "MONO";
  return `${signed(value)} dB`;
}

// Five hundredths at the editor's two-decimal Q precision.
const movedQ = (c: FitChange) => Math.abs(Math.round(c.after * 100) - Math.round(c.before * 100)) >= 5;

type Side = "before" | "after";
type FitRow = { label: string; before: string; after: string };
type FitGroup = { stage: ModuleId; rows: FitRow[] };

/** Pair controls as heard. Never read a live knob to complete a historical row. */
export function fitGroups(fit: LastFit): FitGroup[] {
  const groups: FitGroup[] = [];
  for (const stage of MODULES) {
    const changes = fit.changes[stage];
    if (!changes.length) continue;
    const rows: FitRow[] = [];
    const change = (id: string) => changes.find(c => c.id === id);
    const value = (id: string, side: Side, fallback = fit.context?.[id]) => {
      const n = change(id)?.[side] ?? fallback;
      return n === undefined ? "" : fitValue(id, n);
    };
    const pair = (label: string, describe: (side: Side) => string) => {
      const before = describe("before");
      const after = describe("after");
      if (before !== after) rows.push({ label, before, after });
    };
    const single = (field: string, label: string) => {
      const id = `${stage}.${field}`;
      if (change(id)) pair(label, side => value(id, side));
    };
    single("on", "Enabled");
    switch (stage) {
      case "eq":
        BAND_TYPES.forEach((type, i) => {
          const prefix = `eq.${i + 1}.`;
          const band = changes.find(c => c.id.startsWith(prefix));
          if (!band) return;
          const q = change(prefix + "q");
          const showQ = q && movedQ(q);
          pair(`Band ${i + 1} · ${TYPE_LABEL[type].toLowerCase()}`, side => {
            const hz = value(prefix + "freq", side, band.hz);
            const gain = type === "lowCut" ? "" : value(prefix + "gain", side);
            const details = [value(prefix + "on", side), showQ && `Q ${value(prefix + "q", side)}`].filter(Boolean).join(" · ");
            return [[hz, gain].filter(Boolean).join(" "), details].filter(Boolean).join("\n");
          });
        });
        single("mix", "Amount");
        single("warmth", "Warmth");
        break;
      case "punch":
        single("amount", "Attack");
        break;
      case "glue":
        if (change("glue.mode") || change("glue.amount"))
          pair("Compression", side => [value("glue.mode", side), value("glue.amount", side)].filter(Boolean).join(" "));
        single("schp", "SC 250 Hz");
        break;
      case "stereo":
        STEREO_BANDS.forEach((name, i) => single(String(i + 1), name));
        break;
      case "limit":
        single("gain", "Gain");
        single("drive", "Drive");
        single("ceiling", "Ceiling");
        single("tp", "True peak");
        single("target", "Loudness goal");
        break;
    }
    if (rows.length) groups.push({ stage, rows });
  }
  return groups;
}

function biggest(changes: FitChange[]) {
  return [...changes].sort((a, b) => Math.abs(b.after - b.before) - Math.abs(a.after - a.before));
}

function transition(c: FitChange) {
  if (c.id.endsWith(".q") && !movedQ(c)) return "";
  const before = fitValue(c.id, c.before);
  const after = fitValue(c.id, c.after);
  if (before === after) return "";
  const start = after === "MONO" ? before : before.replace(/ dB$| LUFS$/, "").replace(/^0\.0$/, "0");
  return `${start} → ${after.replace(/^0\.0 dB$/, "0 dB")}`;
}

/** Keep complete moves in the 56 mono characters available at the narrowest breakpoint. */
export function fitSummary(fit: LastFit) {
  const { eq, punch, glue, stereo, limit } = fit.changes;
  const bands = biggest(eq.filter(c => c.id.endsWith(".gain") && c.hz && transition(c)));
  const parts: string[] = [];
  const gain = fit.gainDb === null ? "" : `LIMIT GAIN ${signed(fit.gainDb)} dB`;
  const line = (items: string[]) => {
    const text = [...items, gain].filter(Boolean).join(" · ");
    return text.length <= 56 ? text : text.replaceAll(" → ", "→");
  };
  const add = (label: string, c?: FitChange) => {
    if (!c) return;
    const move = transition(c);
    if (!move) return;
    const part = `${label} ${move}`;
    if (line([...parts, part]).length <= 56) parts.push(part);
  };
  if (bands[0]) add(`EQ ${freqWithUnit(bands[0].hz!)}`, bands[0]);
  // A fit only ever brings WARMTH back to 0: say so before PUNCH, since the producer turned it up.
  add("WARMTH", eq.find(c => c.id === "eq.warmth"));
  add("PUNCH", punch.find(c => c.id === "punch.amount"));
  add("GLUE", glue.find(c => c.id === "glue.amount") ?? glue.find(c => c.id === "glue.mode"));
  const width = biggest(stereo.filter(c => c.id !== "stereo.on"))[0];
  if (width) add(`STEREO ${STEREO_BANDS[Number(width.id.split(".")[1]) - 1]}`, width);
  if (!gain) add("GOAL", limit.find(c => c.id === "limit.target"));
  add("DRIVE", limit.find(c => c.id === "limit.drive"));
  if (parts.length) return line(parts);
  for (const stage of MODULES) {
    const c = fit.changes[stage].find(c => transition(c) && !(gain && c.id === "limit.gain"));
    if (!c) continue;
    const [, band, field] = /^eq\.(\d)\.(.+)$/.exec(c.id) ?? [];
    const label = band ? `EQ BAND ${band}${field === "q" ? " Q" : ""}` : PARAM_BY_ID.get(c.id)?.name.toUpperCase();
    add(label ?? stage.toUpperCase(), c);
    break;
  }
  if (!parts.length && !limit.some(c => c.id === "limit.gain" && transition(c)))
    parts.push("No settings changed");
  return line(parts);
}
