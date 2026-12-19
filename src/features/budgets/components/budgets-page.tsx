import { PageHeader } from "@/components/ui";
import { loadBudgetsPage } from "../server/queries";
import { BudgetsOverview } from "./budgets-overview";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Budgets: a monthly limit per category, and how close each one is in the month shown. */
export async function BudgetsPage({ searchParams }: { searchParams: SearchParams }) {
  const budgets = await loadBudgetsPage(await searchParams);
  return (
    <>
      <PageHeader title="Budgets" description="A monthly limit for each category, and how close you are to it. A limit applies to every month." />
      <BudgetsOverview budgets={budgets} />
    </>
  );
}
