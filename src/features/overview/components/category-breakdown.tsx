import Link from "next/link";
import { formatMoney } from "@/components/ui";
import type { CategorySpend } from "@/domain/dashboard";

/** Categories biggest first, each with a bar sized against the biggest, linking to its transactions. */
export function CategoryBreakdown({ rows, month }: { rows: CategorySpend[]; month: string }) {
  if (rows.length === 0) return <p className="text-sm text-zinc-500">No spending in this period.</p>;
  const max = rows[0]!.spentMinor;
  return (
    <ul className="space-y-2.5 text-sm">
      {rows.map((c) => {
        const label = (
          <>
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate">{c.name}</span>
              <span className="shrink-0 tabular-nums">
                {formatMoney(c.spentMinor)} <span className="text-xs text-zinc-500">{Math.round(c.share * 100)}%</span>
              </span>
            </span>
            <span className="mt-1 block h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800">
              <span className="block h-full rounded-full bg-brand-500" style={{ width: `${Math.max(2, (c.spentMinor / max) * 100)}%` }} />
            </span>
          </>
        );
        return (
          <li key={c.categoryId ?? "none"}>
            {c.categoryId ? (
              <Link href={`/transactions?month=${month}&type=spending&category=${c.categoryId}`} className="block rounded-md hover:text-brand-600">
                {label}
              </Link>
            ) : (
              <div>{label}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
