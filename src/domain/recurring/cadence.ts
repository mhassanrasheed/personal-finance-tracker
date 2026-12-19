import type { Cadence } from "../model/values";

interface CadenceRule {
  /** Days between payments, allowing for weekends and bank holidays. */
  gap: [min: number, max: number];
  /** Payments needed before it counts as a pattern. */
  payments: number;
  /** Days past the expected date before a payment is late. */
  grace: number;
  perYear: number;
}

/** A shop you happen to visit weekly is common, so short gaps need more proof; two yearly ones take a year already. */
export const CADENCE_RULES: Record<Cadence, CadenceRule> = {
  weekly: { gap: [6, 8], payments: 4, grace: 3, perYear: 52 },
  fortnightly: { gap: [12, 16], payments: 4, grace: 4, perYear: 26 },
  monthly: { gap: [25, 36], payments: 3, grace: 7, perYear: 12 },
  quarterly: { gap: [83, 99], payments: 3, grace: 14, perYear: 4 },
  yearly: { gap: [350, 380], payments: 2, grace: 21, perYear: 1 },
};

const DAY_MS = 86_400_000;
const toNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / DAY_MS;
export const addDays = (d: string, n: number) => new Date((toNum(d) + n) * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => toNum(to) - toNum(from);

/** `day` of the month `n` months after the one `d` is in, or that month's last day when it is shorter. */
function dayInMonth(d: string, n: number, day: number): string {
  const [y, m] = d.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10);
}

const MONTHS: Partial<Record<Cadence, number>> = { monthly: 1, quarterly: 3, yearly: 12 };

/** When the payment after the one on `last` is due. `day` is the day of the month it usually falls on. */
export function nextDate(last: string, cadence: Cadence, day = Number(last.slice(8))): string {
  const months = MONTHS[cadence];
  if (!months) return addDays(last, cadence === "weekly" ? 7 : 14);
  // Around the turn of a month, the usual day can belong to the month before or after.
  const ideal = daysBetween(last, dayInMonth(last, months, Number(last.slice(8))));
  const options = [months - 1, months, months + 1].map((n) => dayInMonth(last, n, day));
  return options.sort((a, b) => Math.abs(daysBetween(last, a) - ideal) - Math.abs(daysBetween(last, b) - ideal))[0]!;
}

/**
 * How often payments on these days (oldest first) repeat, or null without a clear pattern. Most gaps must
 * fit; the rest may only be payments that were skipped. `enough` lowers the number of payments needed.
 */
export function cadenceOf(dates: readonly string[], enough = Infinity): Cadence | null {
  const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i]!, d));
  if (gaps.length === 0) return null;
  for (const [cadence, { gap, payments }] of Object.entries(CADENCE_RULES) as [Cadence, CadenceRule][]) {
    if (dates.length < Math.min(payments, enough)) continue;
    const fits = (n: number) => (g: number) => g >= gap[0] * n && g <= gap[1] * n;
    const regular = gaps.filter(fits(1)).length;
    if (regular >= gaps.length * 0.75 && gaps.every((g) => fits(1)(g) || fits(2)(g) || fits(3)(g))) return cadence;
  }
  return null;
}
