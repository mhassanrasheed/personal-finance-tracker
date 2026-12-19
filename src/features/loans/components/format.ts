import { formatMoney } from "@/components/ui";
import type { LedgerEntry } from "@/domain/loans";
import type { LoanType } from "@/domain/model/values";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));

/** "1 person", "3 people" */
export const people = (n: number) => `${n.toLocaleString("en-GB")} ${n === 1 ? "person" : "people"}`;

export const TYPE_LABELS: Record<LoanType, string> = {
  lent: "You lent",
  paid_back: "They paid you back",
  borrowed: "You borrowed",
  repaying: "You paid them back",
};

/** What an entry was, in words. On Splitwise, lending is mostly paying for something. */
export function whatHappened(e: LedgerEntry): string {
  if (e.source === "splitwise" && e.type === "lent") return "You paid for them";
  if (e.source === "splitwise" && e.type === "borrowed") return "They paid for you";
  return TYPE_LABELS[e.type];
}

/** Where an entry came from. */
export function sourceOf(e: LedgerEntry): string {
  if (e.source === "manual") return "Added by hand";
  if (e.source === "splitwise") return "Splitwise";
  const from = e.source === "remittance" ? "LemFi" : null;
  return [from, e.account, e.splitwise && "matched with Splitwise"].filter(Boolean).join(", ");
}

/** "they owe you £5.00", "you owe PKR 200.00" or "settled". */
export function standing(minor: number, currency: string): string {
  if (minor === 0) return "settled";
  return `${minor > 0 ? "they owe you" : "you owe"} ${formatMoney(Math.abs(minor), currency)}`;
}
