import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { TxKind } from "@/domain/model/values";
import { type CategoryOption, type GroupKey, type ReviewRepository, type ReviewRow, USER_RULE_PRIORITY } from "@/domain/review";
import type { Database } from "../db/client";
import { accounts, categories, categoryRules, merchants, transactions } from "../db/schema";

const CHUNK = 500;

export class DrizzleReviewRepository implements ReviewRepository {
  constructor(private readonly db: Database) {}

  private readonly open = and(
    eq(transactions.needsReview, true),
    isNull(transactions.supersededById),
    ne(transactions.status, "reversed"),
  );

  async listReviewRows(limit: number): Promise<ReviewRow[]> {
    return this.db
      .select({
        id: transactions.id,
        merchantId: transactions.merchantId,
        merchantName: merchants.displayName,
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        description: transactions.description,
        account: accounts.displayName,
        kind: transactions.kind,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(merchants, eq(merchants.id, transactions.merchantId))
      .where(this.open)
      .orderBy(desc(transactions.localDate), asc(transactions.id))
      .limit(limit);
  }

  async reviewIdsFor(group: GroupKey): Promise<string[]> {
    const match = "merchantId" in group ? eq(transactions.merchantId, group.merchantId) : eq(transactions.id, group.transactionId);
    const rows = await this.db.select({ id: transactions.id }).from(transactions).where(and(this.open, match));
    return rows.map((r) => r.id);
  }

  async categoryExists(categoryId: string): Promise<boolean> {
    const rows = await this.db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.id, categoryId), isNull(categories.archivedAt)))
      .limit(1);
    return rows.length === 1;
  }

  async setByHand(ids: string[], categoryId: string, kind: TxKind | null): Promise<void> {
    const now = new Date();
    for (let i = 0; i < ids.length; i += CHUNK) {
      await this.db
        .update(transactions)
        .set({
          categoryId,
          categorySource: "user",
          categoryRuleId: null,
          needsReview: false,
          ...(kind && { kind, kindSource: "user" as const }),
          updatedAt: now,
        })
        .where(inArray(transactions.id, ids.slice(i, i + CHUNK)));
    }
  }

  async upsertMerchantRule(merchantId: string, categoryId: string, setKind: TxKind | null): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Rows filed by the old rule are re-filed when the categoriser next runs with redo.
      const old = await tx
        .select({ id: categoryRules.id })
        .from(categoryRules)
        .where(and(eq(categoryRules.matchType, "merchant"), eq(categoryRules.merchantId, merchantId), eq(categoryRules.source, "user")));
      if (old.length) {
        const oldIds = old.map((r) => r.id);
        await tx.update(transactions).set({ categoryRuleId: null }).where(inArray(transactions.categoryRuleId, oldIds));
        await tx.delete(categoryRules).where(inArray(categoryRules.id, oldIds));
      }
      await tx.insert(categoryRules).values({
        matchType: "merchant",
        pattern: merchantId,
        merchantId,
        categoryId,
        setKind,
        priority: USER_RULE_PRIORITY,
        source: "user",
      });
      await tx.update(merchants).set({ defaultCategoryId: categoryId, updatedAt: new Date() }).where(eq(merchants.id, merchantId));
    });
  }

  async merchantOfTransaction(transactionId: string): Promise<{ merchantId: string | null } | null> {
    const [row] = await this.db
      .select({ merchantId: transactions.merchantId })
      .from(transactions)
      .where(eq(transactions.id, transactionId))
      .limit(1);
    return row ?? null;
  }

  /** Categories for the picker, children labelled with their parent. */
  async categoryOptions(): Promise<CategoryOption[]> {
    const parent = alias(categories, "parent");
    const rows = await this.db
      .select({ id: categories.id, slug: categories.slug, name: categories.name, parentName: parent.name, sort: categories.sortOrder, parentSort: parent.sortOrder })
      .from(categories)
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(isNull(categories.archivedAt));
    return rows
      .sort((a, b) =>
        (a.parentName ?? a.name).localeCompare(b.parentName ?? b.name) ||
        Number(a.parentName !== null) - Number(b.parentName !== null) ||
        a.sort - b.sort ||
        a.name.localeCompare(b.name),
      )
      .map(({ id, slug, name, parentName }) => ({ id, slug, name, parentName }));
  }
}
