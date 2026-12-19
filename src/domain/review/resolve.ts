import type { TxKind } from "../model/values";
import type { GroupKey, ReviewRow } from "./groups";

/** Port: storage for the Review page. Implemented in src/data/review. */
export interface ReviewRepository {
  /** Every transaction still flagged for review (excluding superseded and reversed rows). */
  listReviewRows(limit: number): Promise<ReviewRow[]>;
  /** Ids of the rows in one group that still need review. */
  reviewIdsFor(group: GroupKey): Promise<string[]>;
  categoryExists(categoryId: string): Promise<boolean>;
  /**
   * Sets the category (and optionally the kind) on these rows as your own choice:
   * category_source = user, needs_review = false, kind_source = user when a kind is given.
   */
  setByHand(ids: string[], categoryId: string, kind: TxKind | null): Promise<void>;
  /** Creates or replaces your rule for this merchant (one rule per merchant). */
  upsertMerchantRule(merchantId: string, categoryId: string, setKind: TxKind | null): Promise<void>;
  /** The shop a transaction belongs to; null when there's no such transaction. */
  merchantOfTransaction(transactionId: string): Promise<{ merchantId: string | null } | null>;
}

export interface ResolveInput {
  group: GroupKey;
  categoryId: string;
  /** Only when you changed it; null keeps each row's current kind. */
  kind: TxKind | null;
  /** Also file future (and other automatic) rows from this shop the same way. */
  remember: boolean;
}

export interface ResolveResult {
  updated: number;
  ruleSaved: boolean;
}

export class ReviewError extends Error {
  override name = "ReviewError";
}

/** Rules you make on the Review page run before learned and built-in rules. */
export const USER_RULE_PRIORITY = 10;

/** Settles one group on the Review page. */
export async function resolveReviewGroup(repo: ReviewRepository, input: ResolveInput): Promise<ResolveResult> {
  if (!(await repo.categoryExists(input.categoryId))) throw new ReviewError("That category no longer exists.");
  const ids = await repo.reviewIdsFor(input.group);
  if (ids.length === 0) throw new ReviewError("These transactions were already reviewed.");
  await repo.setByHand(ids, input.categoryId, input.kind);

  const ruleSaved = input.remember && "merchantId" in input.group;
  if (ruleSaved) await repo.upsertMerchantRule((input.group as { merchantId: string }).merchantId, input.categoryId, input.kind);
  return { updated: ids.length, ruleSaved };
}

export interface RecategoriseInput {
  transactionId: string;
  categoryId: string;
  /** Also file this shop's other automatic rows, and future ones, the same way. */
  remember: boolean;
}

/** Changes one transaction's category by hand, from anywhere in the app (e.g. a trip's list). */
export async function recategoriseTransaction(repo: ReviewRepository, input: RecategoriseInput): Promise<ResolveResult> {
  if (!(await repo.categoryExists(input.categoryId))) throw new ReviewError("That category no longer exists.");
  const tx = await repo.merchantOfTransaction(input.transactionId);
  if (!tx) throw new ReviewError("That transaction no longer exists.");
  await repo.setByHand([input.transactionId], input.categoryId, null);
  const ruleSaved = input.remember && tx.merchantId !== null;
  if (ruleSaved) await repo.upsertMerchantRule(tx.merchantId!, input.categoryId, null);
  return { updated: 1, ruleSaved };
}
