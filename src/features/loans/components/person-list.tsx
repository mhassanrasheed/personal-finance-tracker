import Link from "next/link";
import { formatMoney } from "@/components/ui";
import type { PersonBalance, PersonLine } from "@/domain/loans";
import { formatDate } from "./format";

/** What has gone each way, e.g. "Lent £300.00, £100.00 paid back". */
function movements(b: PersonBalance): string {
  const money = (minor: number) => formatMoney(minor, b.currency);
  const lent = b.lentMinor || b.paidBackMinor ? `Lent ${money(b.lentMinor)}, ${money(b.paidBackMinor)} paid back` : "";
  const borrowed = b.borrowedMinor || b.repaidMinor ? `Borrowed ${money(b.borrowedMinor)}, ${money(b.repaidMinor)} repaid` : "";
  return [lent, borrowed].filter(Boolean).join(" · ");
}

/** One line per person, each opening their ledger. Goes inside a list. */
export function PersonRows({ lines }: { lines: PersonLine[] }) {
  return lines.map(({ person: p, balance: b }) => (
    <li key={p.id}>
      <Link
        href={`/loans/${p.id}`}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-sm transition-colors hover:bg-raised sm:px-5"
      >
        <span className="font-medium break-words">{p.name}</span>
        <span className="text-right font-medium tabular-nums">{b.balanceMinor === 0 ? "Settled" : formatMoney(Math.abs(b.balanceMinor), b.currency)}</span>
        <span className="text-xs text-muted tabular-nums">{movements(b)}</span>
        <span className="text-right text-xs text-muted">{formatDate(p.entries.find((e) => e.currency === b.currency)?.date ?? p.lastDate)}</span>
      </Link>
    </li>
  ));
}
