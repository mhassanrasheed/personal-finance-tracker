import { formatMoney } from "@/components/ui";
import type { NetWorthLine } from "@/domain/net-worth";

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

/** A change, with its sign: "+£120.00". */
export const signed = (minor: number) => `${minor > 0 ? "+" : ""}${formatMoney(minor)}`;

/** Money for a chart axis: whole pounds. */
export const axisMoney = (minor: number) => formatMoney(minor).replace(/\.00$/, "");

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a row is called: pots by how many and where, the rest by name. */
export const lineName = (l: NetWorthLine) => (l.kind === "pots" ? `${plural(l.count ?? 0, "pot")} in ${l.name}` : l.name);

/** Where a row's figure comes from. */
export function lineSource(l: NetWorthLine): string {
  const day = l.readOn ? dayName(l.readOn) : "";
  if (l.kind === "loans") return `${plural(l.count ?? 0, "person", "people")}, from Loans`;
  if (l.kind === "card") return l.source === "added-up" ? "Added up from transactions. A statement balance on Cards would check it" : `Owed on ${day}`;
  if (l.kind === "investment") return `Your value from ${day}, plus anything paid in since`;
  return l.source === "entered" ? `Your balance from ${day}, with payments since` : `From the bank on ${day}`;
}

/** The page that explains a row, if there is one. */
export const lineHref = (l: NetWorthLine): string | null => ({ pots: "/savings", card: "/cards", loans: "/loans", account: null, investment: null })[l.kind];
