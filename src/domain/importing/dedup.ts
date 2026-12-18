/** Lower-case, single-spaced description used for matching (banks pad and re-case freely). */
export function normaliseDescription(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Tidy description for display: collapse runs of spaces and tabs (Barclays pads with tabs). */
export function cleanDescription(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export interface DedupFields {
  localDate: string;
  amountMinor: number;
  description: string;
  /** Running balance after the transaction, if the file has one: makes the key far more specific. */
  balanceMinor?: number | null;
}

/**
 * Builds identity keys for rows from files that carry no transaction id.
 *
 * Two genuinely separate purchases can look identical (two £3.00 coffees on the same day), so
 * identical rows are numbered in file order: "...|#0", "...|#1". Re-importing the same period,
 * or an overlapping export that covers whole days, produces the same keys, so nothing is counted
 * twice. The data layer hashes these keys into external ids.
 */
export function dedupKeys(rows: DedupFields[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const base = [r.localDate, r.amountMinor, normaliseDescription(r.description), r.balanceMinor ?? ""].join("|");
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}|#${n}`;
  });
}
