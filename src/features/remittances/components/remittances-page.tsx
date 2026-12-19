import { EmptyState, Notice, PageHeader } from "@/components/ui";
import { parseRemittanceView } from "@/domain/remittances";
import { loadRemittances } from "../server/queries";
import { AddTransfers } from "./add-transfers";
import { TotalsTable } from "./totals-table";
import { TransferHistory } from "./transfer-history";
import { YearSummary } from "./year-summary";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Remittances: this year's total, totals split three ways, every transfer, then the ways to add more. */
export async function RemittancesPage({ searchParams }: { searchParams: SearchParams }) {
  const view = parseRemittanceView(await searchParams);
  const { list, waiting, year, totals } = await loadRemittances();

  return (
    <>
      <PageHeader title="Remittances" description="Money you send home through LemFi. It never counts as spending." />
      {waiting.length > 0 && (
        <Notice tone="warning" className="mb-4">
          {waiting.length === 1 ? "1 LemFi payment isn't" : `${waiting.length} LemFi payments aren't`} in these figures yet.{" "}
          <a href="#waiting" className="font-medium underline">
            Add the details
          </a>
        </Notice>
      )}
      {list.length === 0 ? (
        <EmptyState>No transfers recorded yet. Import a LemFi statement below to add them all at once.</EmptyState>
      ) : (
        <>
          <YearSummary year={year} />
          <div className="mt-4 mb-10">
            <TotalsTable totals={totals} view={view} />
          </div>
          <TransferHistory list={list} byYear={totals.byYear} view={view} />
        </>
      )}
      <div className="mt-10">
        <AddTransfers waiting={waiting} />
      </div>
    </>
  );
}
