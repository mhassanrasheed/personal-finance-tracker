import { cardClass, EmptyState, PageHeader } from "@/components/ui";
import { MAX_ROWS_PER_FILE } from "@/domain/categorisation";
import { PossibleRepayments } from "@/features/loans";
import { TransfersToCheck } from "@/features/transfers";
import { loadReview } from "../server/queries";
import { AiReviewPanel } from "./ai-review-panel";
import { ReviewGroupRow } from "./review-group-row";

/** Shows this many groups at a time; saving one brings in the next. */
const GROUPS_SHOWN = 50;

const n = (count: number, one: string) => `${count.toLocaleString("en-GB")} ${one}${count === 1 ? "" : "s"}`;

/** Review: first what needs a category, then the ways to do many at once, then repayments and transfers to confirm. */
export async function ReviewPage() {
  const { groups, total, categories } = await loadReview();
  const shown = groups.slice(0, GROUPS_SHOWN);

  return (
    <>
      <PageHeader title="Review" description="Transactions the app couldn't file on its own, grouped by shop. One choice files the whole group." />
      <div className="space-y-10">
        {total === 0 ? (
          <EmptyState>Nothing to review. Every transaction has a category.</EmptyState>
        ) : (
          <>
            <section aria-labelledby="to-file">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="to-file" className="text-base font-medium">
                  Needs a category
                </h2>
                <p className="text-sm text-muted tabular-nums">
                  {n(total, "transaction")} in {n(groups.length, "group")}
                  {groups.length > shown.length && `, the ${shown.length} biggest shown`}
                </p>
              </div>
              <ul className={`divide-y divide-line ${cardClass}`}>
                {shown.map((g) => (
                  <ReviewGroupRow key={g.key} group={g} categories={categories} />
                ))}
              </ul>
            </section>
            <AiReviewPanel perFile={MAX_ROWS_PER_FILE} total={total} />
          </>
        )}
        <PossibleRepayments />
        <TransfersToCheck />
      </div>
    </>
  );
}
