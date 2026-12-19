import Link from "next/link";
import { formatMoney } from "@/components/ui";
import type { LoanPerson } from "@/domain/loans";
import { formatDate } from "./format";

/** What has gone each way, e.g. "Lent £300.00, £100.00 paid back". */
function movements(p: LoanPerson): string {
  const lent = p.lentMinor || p.paidBackMinor ? `Lent ${formatMoney(p.lentMinor)}, ${formatMoney(p.paidBackMinor)} paid back` : "";
  const borrowed = p.borrowedMinor || p.repaidMinor ? `Borrowed ${formatMoney(p.borrowedMinor)}, ${formatMoney(p.repaidMinor)} repaid` : "";
  return [lent, borrowed].filter(Boolean).join(" · ");
}

/** One line per person, each opening their ledger. Goes inside a list. */
export function PersonRows({ people }: { people: LoanPerson[] }) {
  return people.map((p) => (
    <li key={p.id}>
      <Link
        href={`/loans/${p.id}`}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-sm transition-colors hover:bg-raised sm:px-5"
      >
        <span className="font-medium break-words">{p.name}</span>
        <span className="text-right font-medium tabular-nums">{p.balanceMinor === 0 ? "Settled" : formatMoney(Math.abs(p.balanceMinor))}</span>
        <span className="text-xs text-muted tabular-nums">{movements(p)}</span>
        <span className="text-right text-xs text-muted">{formatDate(p.lastDate)}</span>
      </Link>
    </li>
  ));
}
