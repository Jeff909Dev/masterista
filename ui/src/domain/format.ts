/** Numbers as the panel prints them: a true minus sign, fixed decimals, tabular. */
const MINUS = "−";

export function signed(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return "—";
  const r = Number(value.toFixed(decimals));
  const text = Math.abs(r).toFixed(decimals);
  return r > 0 ? `+${text}` : r < 0 ? `${MINUS}${text}` : text;
}

/** A level that is never positive in practice (LUFS, dBTP): only its minus shows. */
export function level(value: number, decimals = 1, floor = -70): string {
  if (!Number.isFinite(value) || value <= floor) return "—";
  const r = Number(value.toFixed(decimals));
  return r < 0 ? `${MINUS}${Math.abs(r).toFixed(decimals)}` : r.toFixed(decimals);
}

export function freq(hz: number): string {
  if (hz >= 10000) return `${(hz / 1000).toFixed(hz >= 19950 ? 0 : 1).replace(/\.0$/, "")}k`;
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 9950 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `${Math.round(hz)}`;
}

export function freqWithUnit(hz: number): string {
  return hz >= 1000 ? `${freq(hz).slice(0, -1)} kHz` : `${freq(hz)} Hz`;
}

export function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}
