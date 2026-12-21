import { formatMoney } from "@/components/ui";
import type { Forecast } from "@/domain/cards";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
const longMonth = fmt({ month: "long", year: "numeric" });
const shortMonth = fmt({ month: "short" });
const shortMonthYear = fmt({ month: "short", year: "numeric" });
const dayMonthYear = fmt({ day: "numeric", month: "short", year: "numeric" });

const at = (month: string) => new Date(`${month}-01T00:00:00Z`);
/** "March 2027". */
export const monthName = (month: string) => longMonth.format(at(month));
/** "Mar". */
export const monthShort = (month: string) => shortMonth.format(at(month));
/** "Mar 2027". */
export const monthShortYear = (month: string) => shortMonthYear.format(at(month));
/** "8 Dec 2026". */
export const dayName = (day: string) => dayMonthYear.format(new Date(`${day}T00:00:00Z`));

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "Cleared by March 2027, in 4 months". */
export function forecastText(f: Forecast): string {
  switch (f.status) {
    case "cleared":
      return "Nothing owed";
    case "clearing":
      return `Cleared by ${monthName(f.by)}, in ${plural(f.months, "month")}`;
    case "not-clearing":
      return "Not clearing at this rate";
    case "no-history":
      return "Not enough history to tell yet";
  }
}

/** Money for a chart axis: whole pounds. */
export const axisMoney = (minor: number) => formatMoney(minor).replace(/\.00$/, "");
