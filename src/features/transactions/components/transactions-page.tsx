import { ChevronLeft, ChevronRight, Upload } from "lucide-react";
import Link from "next/link";
import { buttonClass, EmptyState, formatMoney, Money, PageHeader } from "@/components/ui";
import { taxYearOf } from "@/domain/tax-year";
import { filterToQuery, isFiltered, parseTransactionFilter } from "@/domain/transactions";
import { loadTransactions } from "../server/queries";
import { TransactionFilters } from "./transaction-filters";
import { TransactionList } from "./transaction-list";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const day = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`));

/** "2026/27" for a whole tax year, "2026/27 so far" for one up to a day in it, else the days. */
function period(from: string | null, to: string | null): string {
  if (from && to) {
    const y = taxYearOf(from);
    if (from === y.from && to === y.to) return y.label;
    if (from === y.from && to < y.to && to >= from) return `${y.label} up to ${day(to)}`;
    return `${day(from)} to ${day(to)}`;
  }
  if (from) return `from ${day(from)}`;
  if (to) return `up to ${day(to)}`;
  return "all time";
}

export async function TransactionsPage({ searchParams }: { searchParams: SearchParams }) {
  const filter = parseTransactionFilter(await searchParams);
  const data = await loadTransactions(filter);
  const filtered = isFiltered(filter);
  const filing = filter.ruleId ? data.items[0]?.filedBy : undefined;

  return (
    <>
      <PageHeader title="Transactions" description="Every transaction from every account in one place." />
      {data.accounts.length === 0 ? (
        <EmptyState>
          <p className="font-medium text-ink">No transactions yet</p>
          <p className="mt-1">Import a CSV export from your bank to get started.</p>
          <Link href="/import" className={buttonClass({ className: "mt-4" })}>
            <Upload className="size-4" /> Import a statement
          </Link>
        </EmptyState>
      ) : (
        <>
          <TransactionFilters filter={filter} accounts={data.accounts} categories={data.categories} />
          {data.figure && (
            <div className="mb-4 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <p>
                <span className="text-muted">Filtered:</span> {data.figure.label}, {period(data.figure.from, data.figure.to)} · total{" "}
                <span className="font-medium tabular-nums">{formatMoney(data.figure.totalMinor)}</span>
              </p>
              <p className="mt-1 text-xs text-muted">
                Counted as on the page you came from
                {filter.figure?.startsWith("spending") ? ": shared bills count at your share, shown on each payment" : ""}.
                {data.figure.othersPaidMinor !== 0 && (
                  <>
                    {" "}
                    <span className="tabular-nums">{formatMoney(data.figure.othersPaidMinor)}</span> of it is your share of bills others paid, listed on{" "}
                    <Link href="/shared-bills" className="text-accent hover:underline">
                      Shared bills
                    </Link>{" "}
                    rather than here.
                  </>
                )}
                {(filter.search || filter.accountId || filter.direction || filter.type || filter.categoryId) && " Other filters narrow the list below further."}
              </p>
            </div>
          )}
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
            <span>
              {data.total.toLocaleString("en-GB")} transaction{data.total === 1 ? "" : "s"}
              {filtered ? " match" : ""}
            </span>
            {filing?.by === "rule" && <span>Filed by the rule for {filing.name}</span>}
            <span>
              In <Money minor={data.totalInMinor} />
            </span>
            <span>
              Out <Money minor={data.totalOutMinor} />
            </span>
            {(filtered || filter.sort) && (
              // A plain link, so the form's fields are reset too.
              <a href="/transactions" className="text-accent hover:underline">
                Clear filters
              </a>
            )}
          </div>
          {data.items.length === 0 ? (
            <EmptyState>Nothing matches these filters</EmptyState>
          ) : (
            <TransactionList items={data.items} days={data.days} categories={data.categories} />
          )}
          {data.pageCount > 1 && (
            <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pages">
              {filter.page > 1 ? (
                <Link href={`/transactions${filterToQuery(filter, { page: filter.page - 1 })}`} className="flex items-center gap-1 text-accent hover:underline">
                  <ChevronLeft className="size-4" aria-hidden /> Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="text-muted">
                Page {filter.page} of {data.pageCount}
              </span>
              {filter.page < data.pageCount ? (
                <Link href={`/transactions${filterToQuery(filter, { page: filter.page + 1 })}`} className="flex items-center gap-1 text-accent hover:underline">
                  Older <ChevronRight className="size-4" aria-hidden />
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}
    </>
  );
}
