import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, notExists, or, sql } from "drizzle-orm";
import type { CategorisationRepository, CategoriseCandidate, CategoryRule, UnsettledRow } from "@/domain/categorisation";
import type { CategorySource, TxKind } from "@/domain/model/values";
import type { SettleUpMatch } from "@/domain/loans";
import type { Database } from "../db/client";
import { categories, categoryRules, merchants, transactionLinks, transactions } from "../db/schema";
import { DrizzleSettleUpRepository } from "../loans";
import { DrizzleRemittanceRepository } from "../remittances";

export class DrizzleCategorisationRepository implements CategorisationRepository {
  private readonly settleUps: DrizzleSettleUpRepository;
  readonly remittances: DrizzleRemittanceRepository;

  constructor(private readonly db: Database) {
    this.settleUps = new DrizzleSettleUpRepository(db);
    this.remittances = new DrizzleRemittanceRepository(db);
  }

  loanRecords() {
    return this.settleUps.loanRecords();
  }

  openPayments() {
    return this.settleUps.openPayments();
  }

  fileAsLoans(matches: SettleUpMatch[]): Promise<void> {
    return this.settleUps.fileAsLoans(matches);
  }

  async listCandidates(opts: { redo: boolean; limit: number; afterId?: string }): Promise<CategoriseCandidate[]> {
    const rows = await this.db
      .select({
        id: transactions.id,
        kind: transactions.kind,
        kindSource: transactions.kindSource,
        amountMinor: transactions.amountMinor,
        accountId: transactions.accountId,
        description: transactions.description,
        counterparty: transactions.counterparty,
        providerCategory: transactions.providerCategory,
        merchantId: transactions.merchantId,
        categoryId: transactions.categoryId,
      })
      .from(transactions)
      .where(
        and(
          opts.redo
            ? or(isNull(transactions.categoryId), inArray(transactions.categorySource, ["rule", "provider", "default"]))
            : isNull(transactions.categoryId),
          opts.afterId ? gt(transactions.id, opts.afterId) : undefined,
        ),
      )
      .orderBy(asc(transactions.id))
      .limit(opts.limit);
    // A kind worked out from the old category says nothing about the new one.
    return rows.map(({ kindSource, kind, ...r }) => ({ ...r, kind: kindSource === "default" ? "other" : kind, kindSetByHand: kindSource === "user" }));
  }

  async enabledRules(): Promise<CategoryRule[]> {
    const rows = await this.db
      .select({
        id: categoryRules.id,
        matchType: categoryRules.matchType,
        pattern: categoryRules.pattern,
        merchantId: categoryRules.merchantId,
        accountId: categoryRules.accountId,
        minAmountMinor: categoryRules.minAmountMinor,
        maxAmountMinor: categoryRules.maxAmountMinor,
        direction: categoryRules.direction,
        categoryId: categoryRules.categoryId,
        setKind: categoryRules.setKind,
        priority: categoryRules.priority,
      })
      .from(categoryRules)
      .where(eq(categoryRules.isEnabled, true))
      .orderBy(asc(categoryRules.priority), asc(categoryRules.createdAt));
    return rows.map((r) => ({ ...r, direction: r.direction === "in" || r.direction === "out" ? r.direction : null }));
  }

  async categoryIdsBySlug(): Promise<Map<string, string>> {
    const rows = await this.db.select({ id: categories.id, slug: categories.slug }).from(categories).where(isNull(categories.archivedAt));
    return new Map(rows.map((r) => [r.slug, r.id]));
  }

  async ensureMerchants(list: { key: string; displayName: string }[]): Promise<Map<string, string>> {
    if (list.length === 0) return new Map();
    await this.db
      .insert(merchants)
      .values(list.map((m) => ({ normalisedKey: m.key, displayName: m.displayName.slice(0, 120) })))
      .onConflictDoNothing({ target: merchants.normalisedKey });
    const rows = await this.db
      .select({ id: merchants.id, key: merchants.normalisedKey })
      .from(merchants)
      .where(inArray(merchants.normalisedKey, list.map((m) => m.key)));
    return new Map(rows.map((r) => [r.key, r.id]));
  }

  async merchantDefaults(minUses: number): Promise<Map<string, string>> {
    // Your own choices and AI review answers, per merchant and category.
    const counts = await this.db
      .select({ merchantId: transactions.merchantId, categoryId: transactions.categoryId, n: sql<number>`count(*)::int` })
      .from(transactions)
      .where(
        and(isNotNull(transactions.merchantId), isNotNull(transactions.categoryId), inArray(transactions.categorySource, ["user", "ai_review"])),
      )
      .groupBy(transactions.merchantId, transactions.categoryId);
    const byMerchant = new Map<string, { categoryId: string; n: number }[]>();
    for (const c of counts) byMerchant.set(c.merchantId!, [...(byMerchant.get(c.merchantId!) ?? []), { categoryId: c.categoryId!, n: c.n }]);
    const result = new Map<string, string>();
    for (const [merchantId, list] of byMerchant) {
      const total = list.reduce((s, x) => s + x.n, 0);
      const top = list.reduce((a, b) => (b.n > a.n ? b : a));
      // Trusted only with enough uses and a clear majority (two thirds).
      if (top.n >= minUses && top.n * 3 >= total * 2) result.set(merchantId, top.categoryId);
    }
    // A default you set on the merchant itself wins.
    const set = await this.db
      .select({ id: merchants.id, categoryId: merchants.defaultCategoryId })
      .from(merchants)
      .where(isNotNull(merchants.defaultCategoryId));
    for (const m of set) result.set(m.id, m.categoryId!);
    return result;
  }

  async saveCategories(
    updates: { id: string; merchantId: string | null; categoryId: string; source: CategorySource; ruleId: string | null; needsReview: boolean; kind?: TxKind }[],
  ): Promise<void> {
    if (updates.length === 0) return;
    await this.db.transaction(async (tx) => {
      for (const u of updates) {
        await tx
          .update(transactions)
          .set({
            merchantId: u.merchantId,
            categoryId: u.categoryId,
            categorySource: u.source,
            categoryRuleId: u.ruleId,
            needsReview: u.needsReview,
            updatedAt: new Date(),
          })
          // Never overwrite a category set by hand or by AI review in between.
          .where(and(eq(transactions.id, u.id), sql`${transactions.categorySource} not in ('user', 'ai_review', 'ai_api')`));
        if (u.kind) {
          await tx
            .update(transactions)
            .set({ kind: u.kind, kindSource: "rule" })
            .where(and(eq(transactions.id, u.id), ne(transactions.kindSource, "user")));
        }
      }
    });
  }

  unsettledKinds(): Promise<UnsettledRow[]> {
    return this.db
      .select({
        id: transactions.id,
        kind: transactions.kind,
        amountMinor: transactions.amountMinor,
        categorySlug: categories.slug,
        categoryIsSpending: categories.isSpending,
        categorySource: transactions.categorySource,
        needsReview: transactions.needsReview,
      })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(categoryRules, eq(categoryRules.id, transactions.categoryRuleId))
      .where(
        and(
          ne(transactions.kindSource, "user"),
          or(eq(transactions.kind, "other"), eq(transactions.kindSource, "default")),
          // You told this shop's rule that its payments are unsorted.
          or(isNull(categoryRules.setKind), ne(categoryRules.setKind, "other")),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(transactionLinks)
              .where(or(eq(transactionLinks.fromTransactionId, transactions.id), eq(transactionLinks.toTransactionId, transactions.id))),
          ),
        ),
      );
  }

  async saveSettledKinds(updates: { id: string; kind: TxKind }[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const u of updates) {
        await tx
          .update(transactions)
          // "default" with a kind other than "other" means the kind came from the category.
          .set({ kind: u.kind, kindSource: "default", updatedAt: new Date() })
          .where(and(eq(transactions.id, u.id), ne(transactions.kindSource, "user")));
      }
    });
  }

  async recordRuleHits(hits: Map<string, number>, at: Date): Promise<void> {
    for (const [id, n] of hits) {
      await this.db
        .update(categoryRules)
        .set({ hitCount: sql`${categoryRules.hitCount} + ${n}`, lastHitAt: at })
        .where(eq(categoryRules.id, id));
    }
  }
}
