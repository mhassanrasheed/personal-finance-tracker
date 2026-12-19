import { Upload } from "lucide-react";
import Link from "next/link";
import { Money, PageHeader } from "@/components/ui";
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
        <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center dark:border-zinc-700">
          <p className="text-sm font-medium">No transactions yet</p>
          <p className="mt-1 text-sm text-zinc-500">Import a CSV export from your bank to get started.</p>
          <Link
            href="/import"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
          >
            <Upload className="size-4" /> Import a statement
          </Link>
        </div>
      ) : (
        <>
          <TransactionFilters filter={filter} accounts={data.accounts} categories={data.categories} />
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-zinc-500">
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
            <p className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
              Nothing matches these filters.
            </p>
          ) : (
            <TransactionTable items={data.items} categories={data.categories} />
          )}
          {data.pageCount > 1 && (
            <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pages">
              {filter.page > 1 ? (
                <Link href={`/transactions${filterToQuery(filter, { page: filter.page - 1 })}`} className="text-brand-600 hover:underline">
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="text-zinc-500">
                Page {filter.page} of {data.pageCount}
              </span>
              {filter.page < data.pageCount ? (
                <Link href={`/transactions${filterToQuery(filter, { page: filter.page + 1 })}`} className="text-brand-600 hover:underline">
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
