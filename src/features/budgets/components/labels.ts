const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
const monthYear = fmt({ month: "long", year: "numeric" });
const dayMonth = fmt({ day: "numeric", month: "short" });
const d = (s: string) => new Date(`${s}T00:00:00Z`);

/** "December 2026". */
export const monthTitle = (day: string) => monthYear.format(d(day));

/** "19 Dec". */
export const shortDay = (day: string) => dayMonth.format(d(day));

/** "82%". Never rounds to 100% unless the limit is used exactly. */
export function percentUsed(share: number): string {
  const rounded = Math.round(share * 100);
  return `${share < 1 ? Math.min(rounded, 99) : share > 1 ? Math.max(rounded, 101) : 100}%`;
}
