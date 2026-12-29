/** A balance or value known for the end of a day. */
export interface Reading {
  /** "YYYY-MM-DD" */
  day: string;
  valueMinor: number;
}

/** Money that went in (above zero) or out (below) on a day. */
export interface DayMove {
  day: string;
  amountMinor: number;
}

/**
 * What something was worth at the end of a day. Starts from the last reading up to that day and adds what
 * moved since; with none, works back from the first reading after it. Null without any reading.
 */
export function valueAt(day: string, readings: readonly Reading[], moves: readonly DayMove[]): { valueMinor: number; workedBack: boolean } | null {
  let before: Reading | null = null;
  let after: Reading | null = null;
  for (const r of readings) {
    if (r.day <= day) {
      if (!before || r.day > before.day) before = r;
    } else if (!after || r.day < after.day) after = r;
  }
  const between = (from: string, to: string) => moves.reduce((s, m) => (m.day > from && m.day <= to ? s + m.amountMinor : s), 0);
  if (before) return { valueMinor: before.valueMinor + between(before.day, day), workedBack: false };
  if (after) return { valueMinor: after.valueMinor - between(day, after.day), workedBack: true };
  return null;
}
