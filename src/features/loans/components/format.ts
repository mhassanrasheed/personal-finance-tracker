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

/** Where an entry came from. */
export function sourceOf(e: LedgerEntry): string {
  if (e.source === "manual") return "Added by hand";
  const from = e.source === "remittance" ? "LemFi" : null;
  return [from, e.account].filter(Boolean).join(", ");
}
