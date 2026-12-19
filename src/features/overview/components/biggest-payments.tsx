import { formatMoney } from "@/components/ui";
import type { Dashboard } from "@/domain/dashboard";
import { shortDay } from "./labels";

/** The period's biggest payments. */
export function BiggestPayments({ rows }: { rows: Dashboard["biggest"] }) {
  if (rows.length === 0) return <p className="text-sm text-muted">No payments in this period</p>;
  return (
    <ul className="divide-y divide-line text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex items-baseline justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <div className="min-w-0">
            <p className="truncate">{r.description}</p>
            <p className="mt-0.5 truncate text-xs text-muted">
              {shortDay(r.localDate)} · {r.account}
              {r.category ? ` · ${r.category}` : ""}
            </p>
          </div>
          <span className="shrink-0 tabular-nums">{formatMoney(r.spentMinor)}</span>
        </li>
      ))}
    </ul>
  );
}
