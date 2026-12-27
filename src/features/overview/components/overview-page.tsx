import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { loadOverview } from "../server/queries";
import { DataNotice } from "./data-notice";
import { OverviewDashboard } from "./overview-dashboard";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** The Overview: spending for a day, week or month, compared with the one before, over time and by category. */
export async function OverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const { dashboard, budgets, gaps, unsorted, today } = await loadOverview(await searchParams);
  const { toReview } = dashboard;

  return (
    <>
      <PageHeader title="Overview" description="Where your money goes. Moves between your own accounts and card repayments never count as spending." />
      <DataNotice gaps={gaps} unsorted={unsorted} today={today} />
      {toReview > 0 && (
        <Link href="/review" className="mb-6 flex items-center justify-between gap-4 rounded-lg bg-warning-soft px-4 py-3 text-sm text-warning hover:underline">
          <span>
            {toReview.toLocaleString("en-GB")} transaction{toReview === 1 ? " still needs" : "s still need"} a category, so some spending may be filed under Other
          </span>
          <span className="flex shrink-0 items-center gap-1 font-medium">
            Review <ChevronRight className="size-4" aria-hidden />
          </span>
        </Link>
      )}
      <OverviewDashboard dashboard={dashboard} budgets={budgets} incomplete={gaps.some((g) => g.incomplete)} />
    </>
  );
}
