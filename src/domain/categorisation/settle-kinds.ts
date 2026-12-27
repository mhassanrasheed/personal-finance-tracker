import type { CategorySource, TxKind } from "../model/values";
import { type FiledRow, kindFromCategory } from "../transactions/kind-from-category";

/** A row with a category, whose kind only the category can tell. */
export interface UnsettledRow extends FiledRow {
  id: string;
  kind: TxKind;
  categorySource: CategorySource;
  needsReview: boolean;
}

/** Port: part of the categoriser's storage. Implemented in src/data/categorisation. */
export interface KindSettlingRepository {
  /**
   * Categorised rows whose kind is still "other", or was worked out from their category before. Never a kind you
   * chose (on the row or in your rule for it), nor one side of a linked transfer.
   */
  unsettledKinds(): Promise<UnsettledRow[]>;
  /** Saves kinds worked out from the category, marked as such so they follow it when it changes. */
  saveSettledKinds(updates: { id: string; kind: TxKind }[]): Promise<void>;
}

/** "Other" waiting for review isn't an answer yet, so it says nothing about the kind. */
const isUndecided = (r: UnsettledRow) => r.categorySource === "default" || (r.categorySlug === "other" && r.needsReview);

/** Gives rows the bank had no type for the kind their category implies. Safe to run any number of times. */
export async function settleKinds(repo: KindSettlingRepository): Promise<number> {
  const updates = (await repo.unsettledKinds())
    .map((r) => ({ id: r.id, before: r.kind, kind: isUndecided(r) ? ("other" as const) : kindFromCategory(r) }))
    .filter((u) => u.kind !== u.before)
    .map(({ id, kind }) => ({ id, kind }));
  if (updates.length) await repo.saveSettledKinds(updates);
  return updates.length;
}
