import type { Period } from "@/domain/dashboard";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
const long = { day: fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }), month: fmt({ month: "long", year: "numeric" }) };
const dayMonth = fmt({ day: "numeric", month: "short" });
const dayMonthYear = fmt({ day: "numeric", month: "short", year: "numeric" });
const monthYear = fmt({ month: "short", year: "numeric" });
const monthShort = fmt({ month: "short" });
const d = (s: string) => new Date(`${s}T00:00:00Z`);

/** "Saturday 19 December 2026", "14 Dec to 20 Dec 2026", "December 2026". */
export function periodTitle(period: Period, start: string, end: string): string {
  if (period === "day") return long.day.format(d(start));
  if (period === "month") return long.month.format(d(start));
  return `${dayMonth.format(d(start))} to ${dayMonthYear.format(d(end))}`;
}

/** Short label under a trend bar: "19", "14 Dec", "Dec". */
export function barLabel(period: Period, start: string): string {
  if (period === "day") return String(d(start).getUTCDate());
  if (period === "week") return dayMonth.format(d(start));
  return monthShort.format(d(start));
}

/** First column of the table under the chart: "19 Dec" (a day, or the Monday a week starts on), "Dec 2026". */
export const rowLabel = (period: Period, start: string) => (period === "month" ? monthYear : dayMonth).format(d(start));

/** "19 Dec". */
export const shortDay = (day: string) => dayMonth.format(d(day));

/** "19 Dec", with the year when it isn't this one: "19 Dec 2025". */
export const recentDay = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? dayMonth : dayMonthYear).format(d(day));

/** Money on a chart axis, in whole pounds; shortened ("£20K") when the axis reaches £10,000. */
export function axisLabel(minor: number, topMinor: number): string {
  const pounds = minor / 100;
  return topMinor >= 1_000_000 && pounds > 0 ? `£${(pounds / 1000).toLocaleString("en-GB")}K` : `£${pounds.toLocaleString("en-GB")}`;
}

/**
 * How a period and the one before are named in sentences: "this month" / "last month", "today" / "yesterday",
 * or nothing / "the month before" when looking back at a finished one.
 */
export function periodName(period: Period, running: boolean): { current: string; previous: string } {
  if (!running) return { current: "", previous: `the ${period} before` };
  if (period === "day") return { current: "today", previous: "yesterday" };
  return { current: `this ${period}`, previous: `last ${period}` };
}
