import { PageHeader } from "@/components/ui";
import { MAX_ROWS_PER_FILE } from "@/domain/categorisation";
import { UnmatchedTransfers } from "@/features/transfers";
import { loadReview } from "../server/queries";
import { AiReviewPanel } from "./ai-review-panel";
import { ReviewGroupCard } from "./review-group-card";

/** Shows this many groups at a time; saving one brings in the next. */
const GROUPS_SHOWN = 50;

export async function ReviewPage() {
  const { groups, total, categories } = await loadReview();
  const shown = groups.slice(0, GROUPS_SHOWN);

  return (
    <>
      <PageHeader
        title="Review"
        description="Transactions the app couldn't file on its own, grouped by shop. One choice files the whole group."
      />
      <UnmatchedTransfers />
      {total === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Nothing to review. Every transaction has a category.
        </p>
      ) : (
        <>
          <p className="mb-4 text-sm text-zinc-500">
            {total.toLocaleString("en-GB")} transaction{total === 1 ? "" : "s"} in {groups.length.toLocaleString("en-GB")} group
            {groups.length === 1 ? "" : "s"}
            {groups.length > shown.length ? `. Showing the ${shown.length} biggest.` : "."}
          </p>
          <AiReviewPanel perFile={MAX_ROWS_PER_FILE} total={total} />
          <ul className="space-y-3">
            {shown.map((g) => (
              <ReviewGroupCard key={g.key} group={g} categories={categories} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
