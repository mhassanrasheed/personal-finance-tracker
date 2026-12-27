import { fileSettleUps, type SettleUpRepository } from "../loans/settle-ups";
import type { CategorySource, TxKind } from "../model/values";
import { type CategoriseInput, type CategoriseResult, type CategoryRule, categorise } from "./categorise";
import { merchantKey } from "./merchant-key";
import { type RefundRepository, tieRefunds } from "../remittances/refunds";
import { type KindSettlingRepository, settleKinds } from "./settle-kinds";

export interface CategoriseCandidate extends Omit<CategoriseInput, "merchantId"> {
  id: string;
  merchantId: string | null;
  categoryId: string | null;
}

/** Port: storage for the categoriser. Implemented in src/data/categorisation. */
export interface CategorisationRepository extends KindSettlingRepository, Pick<SettleUpRepository, "loanRecords" | "openPayments" | "fileAsLoans"> {
  /**
   * Rows with no category yet. With `redo`, also rows categorised automatically before
   * (source rule, provider or default). Rows set by hand or by AI review are never returned.
   */
  listCandidates(opts: { redo: boolean; limit: number; afterId?: string }): Promise<CategoriseCandidate[]>;
  enabledRules(): Promise<CategoryRule[]>;
  categoryIdsBySlug(): Promise<Map<string, string>>;
  /** Finds or creates merchants by key. Returns key -> merchant id. */
  ensureMerchants(merchants: { key: string; displayName: string }[]): Promise<Map<string, string>>;
  /** Merchant -> category used at least `minUses` times by you or AI review, when it is the clear majority. */
  merchantDefaults(minUses: number): Promise<Map<string, string>>;
  saveCategories(
    updates: { id: string; merchantId: string | null; categoryId: string; source: CategorySource; ruleId: string | null; needsReview: boolean; kind?: TxKind }[],
  ): Promise<void>;
  /** For tying money back from the transfer service to the transfer it returned. */
  readonly remittances: RefundRepository;
  recordRuleHits(hits: Map<string, number>, at: Date): Promise<void>;
}

export interface CategoriseReport {
  checked: number;
  /** Left as "Other" and flagged for review. */
  needsReview: number;
}

const PAGE = 500;
/** A merchant needs this many categorised uses before its usual category is trusted. */
export const MERCHANT_MIN_USES = 3;

/**
 * Categorises every row that has no category yet (or, with `redo`, every automatic one), files payments behind
 * Splitwise settle-ups under Loans, settles kinds that only the category can tell, then ties returned transfers.
 * Idempotent. Run it after filing anything by hand too, so kinds follow.
 */
export async function categoriseTransactions(
  repo: CategorisationRepository,
  opts: { redo?: boolean; now?: () => Date } = {},
): Promise<CategoriseReport> {
  const [rules, categoryIdBySlug, merchantDefaults] = await Promise.all([
    repo.enabledRules(),
    repo.categoryIdsBySlug(),
    repo.merchantDefaults(MERCHANT_MIN_USES),
  ]);
  const ctx = { rules: [...rules].sort((a, b) => a.priority - b.priority), categoryIdBySlug, merchantDefaults };
  const report: CategoriseReport = { checked: 0, needsReview: 0 };
  const hits = new Map<string, number>();
  let afterId: string | undefined;

  for (;;) {
    const page = await repo.listCandidates({ redo: Boolean(opts.redo), limit: PAGE, ...(afterId && { afterId }) });
    if (page.length === 0) break;

    // Give rows a merchant first, so merchant rules and learned defaults can apply.
    const wanted = new Map<string, string>();
    for (const c of page) {
      const key = c.merchantId ? null : merchantKey(c.description);
      if (key && !wanted.has(key)) wanted.set(key, c.description);
    }
    const merchantIds = wanted.size ? await repo.ensureMerchants([...wanted].map(([key, displayName]) => ({ key, displayName }))) : new Map();

    const updates = page.map((c) => {
      const merchantId = c.merchantId ?? merchantIds.get(merchantKey(c.description) ?? "") ?? null;
      const r: CategoriseResult = categorise({ ...c, merchantId }, ctx);
      if (r.ruleId) hits.set(r.ruleId, (hits.get(r.ruleId) ?? 0) + 1);
      if (r.needsReview) report.needsReview += 1;
      return { id: c.id, merchantId, ...r };
    });
    await repo.saveCategories(updates);
    report.checked += page.length;
    afterId = page[page.length - 1]!.id;
    if (page.length < PAGE) break;
  }
  await fileSettleUps(repo);
  await settleKinds(repo);
  await tieRefunds(repo.remittances);
  if (hits.size) await repo.recordRuleHits(hits, (opts.now ?? (() => new Date()))());
  return report;
}
