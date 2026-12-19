import { formatMoney } from "@/components/ui";
import type { Cadence } from "@/domain/model/values";
import type { Price, RecurringItem } from "@/domain/recurring";

const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const at = (d: string) => new Date(`${d}T00:00:00Z`);

export const formatDate = (d: string) => long.format(at(d));
export const formatDay = (d: string) => short.format(at(d));
export const formatPrice = (p: Price) => formatMoney(p.amountMinor, p.currency);

export const CADENCE_LABELS: Record<Cadence, string> = {
  weekly: "Weekly",
  fortnightly: "Every 2 weeks",
  monthly: "Monthly",
  quarterly: "Every 3 months",
  yearly: "Yearly",
};

/** "Next 3 Jan", "Expected 2 Dec, not seen yet" or "Last paid 2 Aug 2030". */
export function whenNext(i: RecurringItem): string {
  if (i.status === "stopped") return `Last paid ${formatDate(i.lastDate)}`;
  if (i.status === "late") return `Expected ${formatDay(i.nextDate)}, not seen yet`;
  return `Next ${i.cadence === "yearly" ? formatDate(i.nextDate) : formatDay(i.nextDate)}`;
}

/** "Up from £9.99 to £10.99 on 3 Aug 2030", or null without a change. */
export function priceNote({ priceChange: c }: RecurringItem): string | null {
  if (!c) return null;
  return `${c.to.amountMinor > c.from.amountMinor ? "Up" : "Down"} from ${formatPrice(c.from)} to ${formatPrice(c.to)} on ${formatDate(c.date)}`;
}
