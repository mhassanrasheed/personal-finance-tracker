import { EmptyState, Notice, PageHeader, SwitchLinks } from "@/components/ui";
import { parseRemittanceView, remittanceHref } from "@/domain/remittances";
import { loadInsights, loadRemittances } from "../server/queries";
import { InsightsView } from "./insights/insights-view";
import { AddTransfers } from "./add-transfers";
import { TotalsTable } from "./totals-table";
import { TransferHistory } from "./transfer-history";
import { YearSummary } from "./year-summary";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Remittances: this year's total, totals split three ways, every transfer, then the ways to add more. */
export async function RemittancesPage({ searchParams }: { searchParams: SearchParams }) {
  const view = parseRemittanceView(await searchParams);
  const tabs = (
    <div className="mb-4">
      <SwitchLinks
        label="Remittances view"
        options={[
          { href: remittanceHref({ ...view, insights: false }), label: "Transfers", current: !view.insights },
          { href: remittanceHref({ ...view, insights: true }), label: "Insights", current: view.insights },
        ]}
      />
    </div>
  );
  if (view.insights) {
    const { insights, home } = await loadInsights();
    return (
      <>
        <PageHeader title="Remittances" description="Trends in the money you send home: by purpose, by year, to whom and at what rate." />
        {tabs}
        <InsightsView s={insights} home={home} view={view} />
      </>
    );
  }
  const { list, waiting, year, totals } = await loadRemittances();

  return (
    <>
      <PageHeader title="Remittances" description="Money you send home through LemFi. It never counts as spending." />
      {tabs}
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
