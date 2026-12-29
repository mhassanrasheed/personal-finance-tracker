import type { CardsMode, Due } from "@/domain/safe-to-spend";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
const short = fmt({ day: "numeric", month: "short" });
const withWeekday = fmt({ weekday: "short", day: "numeric", month: "short" });
const at = (day: string) => new Date(`${day}T00:00:00Z`);

/** "8 Dec". */
export const dayShort = (day: string) => short.format(at(day));
/** "Tue 8 Dec", without the comma some browsers add. */
export const dayName = (day: string) => withWeekday.format(at(day)).replace(",", "");

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const list = (names: readonly string[]) => new Intl.ListFormat("en-GB").format(names);

export function hrefFor(cards: CardsMode, until: string | null): string {
  const q = new URLSearchParams();
  if (cards === "owed") q.set("cards", "owed");
  if (until) q.set("until", until);
  return q.size ? `/safe-to-spend?${q}` : "/safe-to-spend";
}

/** The quiet words under a payment: where it leaves from, and how sure it is. */
export function dueNote(d: Due): string {
  if (d.kind === "owed") return "Everything owed on it";
  const parts = [d.account ?? "Account not known"];
  if (d.kind === "repayment") parts.push("your usual amount");
  else if (d.about) parts.push("changes each time");
  if (d.overdue) parts.push("not seen yet");
  return parts.join(" · ");
}
