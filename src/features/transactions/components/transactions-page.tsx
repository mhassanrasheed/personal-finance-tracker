import { Upload } from "lucide-react";
import Link from "next/link";
import { buttonClass, EmptyState, Money, PageHeader } from "@/components/ui";
import { filterToQuery, parseTransactionFilter } from "@/domain/transactions";
import { loadTransactions } from "../server/queries";
import { TransactionFilters } from "./transaction-filters";
import { TransactionTable } from "./transaction-table";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function TransactionsPage({ searchParams }: { searchParams: SearchParams }) {
  const filter = parseTransactionFilter(await searchParams);
  const data = await loadTransactions(filter);
  const filtered = Boolean(filter.search || filter.accountId || filter.month || filter.direction || filter.type || filter.categoryId);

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
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
            <span>
              {data.total.toLocaleString("en-GB")} transaction{data.total === 1 ? "" : "s"}
              {filtered ? " match" : ""}
            </span>
            <span>
              In <Money minor={data.totalInMinor} />
            </span>
            <span>
              Out <Money minor={data.totalOutMinor} />
            </span>
          </div>
          {data.items.length === 0 ? (
            <EmptyState>
              Nothing matches these filters.
            </EmptyState>
          ) : (
            <TransactionTable items={data.items} categories={data.categories} />
          )}
          {data.pageCount > 1 && (
            <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pages">
              {filter.page > 1 ? (
                <Link href={`/transactions${filterToQuery(filter, { page: filter.page - 1 })}`} className="text-accent hover:underline">
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="text-muted">
                Page {filter.page} of {data.pageCount}
              </span>
              {filter.page < data.pageCount ? (
                <Link href={`/transactions${filterToQuery(filter, { page: filter.page + 1 })}`} className="text-accent hover:underline">
                  Older →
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
