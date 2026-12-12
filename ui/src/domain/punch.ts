import type { PunchHit } from "@shared/contract";

/** An illustration only, used until the first complete measured attack arrives. */
export function exampleHit(amount: number): PunchHit {
  const ms = 150;
  const inputDb = Array.from({ length: ms }, (_, i) => 20 * Math.log10(Math.max(0.000001, i < 2 ? i / 2 : Math.exp(-(i - 2) / 32))));
  const outputDb = inputDb.map((db, i) => db + amount * 9 * Math.exp(-Math.max(0, i - 6) / 14));
  return { inputDb, outputDb, ms, sequence: 0 };
}

/** The meter publishes sample peaks. Bridge the 10 ms between crests of a 50 Hz
 * kick, then average the held peaks forwards over the same interval. Capping the
 * average at the current hold keeps the leading edge at its measured time. */
export function hitEnvelope(levels: number[], ms: number) {
  const span = Math.max(1, Math.min(levels.length, Math.round(10 * levels.length / ms)));
  const held = levels.map((level, i) => {
    let peak = level;
    for (let j = Math.max(0, i - span); j < i; j++) peak = Math.max(peak, levels[j]!);
    return peak;
  });
  const envelope = held.map((peak, i) => {
    let sum = 0;
    for (let j = 0; j < span; j++) sum += held[Math.min(i + j, held.length - 1)]!;
    return Math.min(peak, sum / span);
  });
  // Round off single-bin corners without shifting the crest or mixing IN and OUT.
  return envelope.map((v, i) => i === 0 || i === envelope.length - 1
    ? v : (envelope[i - 1]! + 2 * v + envelope[i + 1]!) / 4);
}

/** Both envelopes use the same linear amplitude scale. The polygon covers only
 * the actual difference, including when PUNCH takes level away. */
export function hitPoints(hit: PunchHit) {
  const top = Math.max(-96, ...hit.inputDb, ...hit.outputDb);
  const points = (values: number[]) => {
    const levels = values.map(db => 10 ** ((db - top) / 20));
    return hitEnvelope(levels, hit.ms).map((level, i) => {
      const x = 2 + i * 396 / (values.length - 1);
      return `${x.toFixed(1)},${(96 - 90 * level).toFixed(1)}`;
    });
  };
  const input = points(hit.inputDb);
  const output = points(hit.outputDb);
  return {
    input: input.join(" "),
    output: output.join(" "),
    difference: [...input, ...output.slice().reverse()].join(" "),
  };
}
