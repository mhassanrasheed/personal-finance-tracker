import type { Period } from "@/domain/dashboard";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
const long = { day: fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" }), month: fmt({ month: "long", year: "numeric" }) };
const dayMonth = fmt({ day: "numeric", month: "short" });
const dayMonthYear = fmt({ day: "numeric", month: "short", year: "numeric" });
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

/** How the current and previous period are named in sentences: "this month" / "last month", "today" / "yesterday". */
export function periodName(period: Period): { current: string; previous: string } {
  if (period === "day") return { current: "today", previous: "yesterday" };
  return { current: `this ${period}`, previous: `last ${period}` };
}
