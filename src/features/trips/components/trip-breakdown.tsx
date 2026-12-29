import { Card, formatMoney, LedgerTotal, ShareRow } from "@/components/ui";
import { type Breakdown, type CountryBreakdown, shareOf } from "@/domain/trips";

/** One way of splitting the trip's total, biggest first, with the same bars as everywhere else and the total under it. */
export function TripBreakdown({
  title,
  items,
  totalMinor,
  totalLabel = "Trip total",
  hrefFor,
  current,
  className = "",
}: {
  title: string;
  items: (Breakdown | CountryBreakdown)[];
  totalMinor: number;
  totalLabel?: string;
  /** Makes each line a link, e.g. to filter the list below by that category. */
  hrefFor?: (key: string) => string;
  /** The line being looked at. */
  current?: string;
  className?: string;
}) {
  return (
    <Card className={`sm:p-6 ${className}`}>
      <h2 className="mb-2 text-sm font-medium">{title}</h2>
      <ul className="space-y-1 text-sm">
        {items.map((b) => {
          const local = "localMinor" in b ? Object.entries(b.localMinor) : [];
          return (
            <li key={b.key}>
              <ShareRow label={b.label} share={shareOf(b.spentMinor, totalMinor)} minor={b.spentMinor} href={hrefFor?.(b.key)} current={b.key === current}>
                {local.length > 0 && (
                  <span className="mt-1 block text-xs text-muted tabular-nums">Paid locally: {local.map(([currency, minor]) => formatMoney(minor, currency)).join(", ")}</span>
                )}
              </ShareRow>
            </li>
          );
        })}
      </ul>
      <dl className="mt-3 text-sm">
        <LedgerTotal label={totalLabel} value={formatMoney(totalMinor)} />
      </dl>
    </Card>
  );
}
