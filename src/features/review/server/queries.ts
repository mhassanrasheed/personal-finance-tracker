import "server-only";
import { DrizzleReviewRepository, getDb } from "@/data";
import { groupForReview } from "@/domain/review";
import { requireSession } from "@/features/auth";

/** More than this and the page shows the first groups only; the rest appear as you work through them. */
const MAX_ROWS = 5000;

export async function loadReview() {
  await requireSession();
  const repo = new DrizzleReviewRepository(getDb());
  const [rows, categories] = await Promise.all([repo.listReviewRows(MAX_ROWS), repo.categoryOptions()]);
  return { groups: groupForReview(rows), total: rows.length, categories };
}
