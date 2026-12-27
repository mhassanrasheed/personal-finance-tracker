import type { PaymentMethod, TxKind } from "../model/values";
import { classifyKind } from "./classify-kind";
import type { KindSignals } from "./signals";

export interface ClassificationCandidate extends KindSignals {
  id: string;
  kind: TxKind;
  paymentMethod: PaymentMethod;
}

/** Port: storage for the kind classifier. Implemented in src/data/classification. */
export interface ClassificationRepository {
  /**
   * Rows whose kind was never decided (`kind_source = default` and still "other"), oldest first.
   * With `redo`, also rows decided by an earlier version of the rules (`kind_source = rule`).
   * Rows set by hand (`kind_source = user`) are never returned.
   */
  listCandidates(opts: { redo: boolean; limit: number; afterId?: string }): Promise<ClassificationCandidate[]>;
  saveKinds(updates: { id: string; kind: TxKind; paymentMethod: PaymentMethod }[]): Promise<void>;
}

export interface ClassifyReport {
  checked: number;
  changed: number;
  byKind: Partial<Record<TxKind, number>>;
}

const PAGE = 500;

/**
 * Gives every undecided transaction a kind and payment method. Idempotent: running it again
 * finds nothing new. Pass `redo` after the rules change to re-run them over rule-decided rows.
 */
export async function classifyTransactions(repo: ClassificationRepository, opts: { redo?: boolean } = {}): Promise<ClassifyReport> {
  const report: ClassifyReport = { checked: 0, changed: 0, byKind: {} };
  let afterId: string | undefined;
  for (;;) {
    const page = await repo.listCandidates({ redo: Boolean(opts.redo), limit: PAGE, ...(afterId && { afterId }) });
    if (page.length === 0) break;
    const updates = page.map((c) => ({ id: c.id, ...classifyKind(c) }));
    await repo.saveKinds(updates);
    report.checked += page.length;
    for (const [i, u] of updates.entries()) {
      const before = page[i]!;
      if (before.kind !== u.kind || before.paymentMethod !== u.paymentMethod) report.changed += 1;
      report.byKind[u.kind] = (report.byKind[u.kind] ?? 0) + 1;
    }
    afterId = page[page.length - 1]!.id;
    if (page.length < PAGE) break;
  }
  return report;
}
