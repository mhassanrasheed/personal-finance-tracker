import { and, asc, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  AI_RULE_PRIORITY,
  type AiAnswer,
  type AiReviewCategory,
  type AiReviewRepository,
  type AiReviewRow,
  type AiReviewTarget,
} from "@/domain/categorisation";
import type { Database } from "../db/client";
import { accounts, categories, categoryRules, transactions } from "../db/schema";

const CHUNK = 500;

export class DrizzleAiReviewRepository implements AiReviewRepository {
  constructor(private readonly db: Database) {}

  rowsToReview(limit: number): Promise<AiReviewRow[]> {
    return this.db
      .select({
        id: transactions.id,
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        account: accounts.displayName,
        description: transactions.description,
        counterparty: transactions.counterparty,
        providerCategory: transactions.providerCategory,
        kind: transactions.kind,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          eq(transactions.needsReview, true),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          // Rows the assistant already answered (but wasn't sure about) are left for you, not sent again.
          ne(transactions.categorySource, "ai_review"),
        ),
      )
      .orderBy(desc(transactions.localDate), asc(transactions.id))
      .limit(limit);
  }

  async categories(): Promise<AiReviewCategory[]> {
    const parent = alias(categories, "parent");
    return this.db
      .select({ id: categories.id, slug: categories.slug, name: categories.name, parentSlug: parent.slug })
      .from(categories)
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(isNull(categories.archivedAt))
      .orderBy(asc(categories.slug));
  }

  async targets(ids: string[]): Promise<AiReviewTarget[]> {
    const out: AiReviewTarget[] = [];
    for (let i = 0; i < ids.length; i += CHUNK) {
      const rows = await this.db
        .select({ id: transactions.id, merchantId: transactions.merchantId, source: transactions.categorySource })
        .from(transactions)
        .where(inArray(transactions.id, ids.slice(i, i + CHUNK)));
      out.push(...rows.map((r) => ({ id: r.id, merchantId: r.merchantId, setByHand: r.source === "user" })));
    }
    return out;
  }

  async applyAnswers(answers: AiAnswer[]): Promise<void> {
    const now = new Date();
    await this.db.transaction(async (tx) => {
      for (const a of answers) {
        await tx
          .update(transactions)
          .set({
            categoryId: a.categoryId,
            categorySource: "ai_review",
            categoryRuleId: null,
            needsReview: a.needsReview,
            updatedAt: now,
          })
          .where(and(eq(transactions.id, a.id), ne(transactions.categorySource, "user")));
        if (a.kind) {
          await tx
            .update(transactions)
            .set({ kind: a.kind, kindSource: "ai_review" })
            .where(and(eq(transactions.id, a.id), ne(transactions.kindSource, "user")));
        }
      }
    });
  }

  async saveShopRule(merchantId: string, categoryId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: categoryRules.id, source: categoryRules.source })
        .from(categoryRules)
        .where(and(eq(categoryRules.matchType, "merchant"), eq(categoryRules.merchantId, merchantId)));
      if (existing.some((r) => r.source === "user")) return false;
      const old = existing.filter((r) => r.source === "ai_review").map((r) => r.id);
      if (old.length) {
        await tx.update(transactions).set({ categoryRuleId: null }).where(inArray(transactions.categoryRuleId, old));
        await tx.delete(categoryRules).where(inArray(categoryRules.id, old));
      }
      await tx.insert(categoryRules).values({
        matchType: "merchant",
        pattern: merchantId,
        merchantId,
        categoryId,
        priority: AI_RULE_PRIORITY,
        source: "ai_review",
      });
      return true;
    });
  }
}
