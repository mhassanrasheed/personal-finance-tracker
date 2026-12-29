import { and, asc, count, eq, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type FilingRule, ruleMaker, type RuleRepository } from "@/domain/categorisation";
import type { TxKind } from "@/domain/model/values";
import type { Database } from "../db/client";
import { accounts, categories, categoryRules, merchants, remittances, transactionLinks, transactions } from "../db/schema";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const live = and(isNull(transactions.supersededById), ne(transactions.status, "reversed"));

/** A shop rule's pattern is only the shop's id, so its name is shown instead. */
export const ruleName = sql<string>`coalesce(${merchants.displayName}, ${categoryRules.pattern})`;

export class DrizzleRuleRepository implements RuleRepository {
  constructor(private readonly db: Database) {}

  async listRules(): Promise<FilingRule[]> {
    const parent = alias(categories, "parent");
    const [rules, counts] = await Promise.all([
      this.db
        .select({
          id: categoryRules.id,
          matchType: categoryRules.matchType,
          matches: ruleName,
          accountName: accounts.displayName,
          minAmountMinor: categoryRules.minAmountMinor,
          maxAmountMinor: categoryRules.maxAmountMinor,
          direction: categoryRules.direction,
          category: sql<string>`case when ${parent.name} is null then ${categories.name} else ${parent.name} || ' › ' || ${categories.name} end`,
          setKind: categoryRules.setKind,
          source: categoryRules.source,
          isEnabled: categoryRules.isEnabled,
        })
        .from(categoryRules)
        .innerJoin(categories, eq(categories.id, categoryRules.categoryId))
        .leftJoin(parent, eq(parent.id, categories.parentId))
        .leftJoin(merchants, eq(merchants.id, categoryRules.merchantId))
        .leftJoin(accounts, eq(accounts.id, categoryRules.accountId))
        .orderBy(asc(sql`lower(${ruleName})`), asc(categoryRules.id)),
      this.db.select({ ruleId: transactions.categoryRuleId, n: count() }).from(transactions).where(live).groupBy(transactions.categoryRuleId),
    ]);
    const paymentsOf = new Map(counts.map((c) => [c.ruleId, c.n]));
    return rules.map(({ source, direction, ...r }) => ({
      ...r,
      direction: direction === "in" || direction === "out" ? direction : null,
      maker: ruleMaker(source),
      payments: paymentsOf.get(r.id) ?? 0,
    }));
  }

  deleteRule(id: string): Promise<string[] | null> {
    return this.db.transaction(async (tx) => {
      const rule = await this.lock(tx, id);
      if (!rule) return null;
      const released = await this.release(tx, id, rule.setKind);
      await tx.update(transactions).set({ categoryRuleId: null }).where(eq(transactions.categoryRuleId, id));
      // Your shop rule also set the shop's default category, which would go on filing the same way.
      if (rule.source === "user" && rule.merchantId) {
        await tx.update(merchants).set({ defaultCategoryId: null, updatedAt: new Date() }).where(eq(merchants.id, rule.merchantId));
      }
      await tx.delete(categoryRules).where(eq(categoryRules.id, id));
      return released;
    });
  }

  turnOffRule(id: string): Promise<string[] | null> {
    return this.db.transaction(async (tx) => {
      const rule = await this.lock(tx, id);
      if (!rule) return null;
      await tx.update(categoryRules).set({ isEnabled: false, updatedAt: new Date() }).where(eq(categoryRules.id, id));
      return this.release(tx, id, rule.setKind);
    });
  }

  async turnOnRule(id: string): Promise<boolean> {
    const rows = await this.db.update(categoryRules).set({ isEnabled: true, updatedAt: new Date() }).where(eq(categoryRules.id, id)).returning({ id: categoryRules.id });
    return rows.length === 1;
  }

  async countInReview(ids: readonly string[]): Promise<number> {
    if (ids.length === 0) return 0;
    const [row] = await this.db
      .select({ n: count() })
      .from(transactions)
      .where(and(inArray(transactions.id, [...ids]), eq(transactions.needsReview, true), live));
    return row?.n ?? 0;
  }

  private async lock(tx: Tx, id: string) {
    const [rule] = await tx
      .select({ source: categoryRules.source, merchantId: categoryRules.merchantId, setKind: categoryRules.setKind })
      .from(categoryRules)
      .where(eq(categoryRules.id, id))
      .for("update");
    return rule;
  }

  private async release(tx: Tx, ruleId: string, setKind: TxKind | null): Promise<string[]> {
    const now = new Date();
    if (setKind) {
      await tx
        .update(transactions)
        .set({ kind: "other", kindSource: "default", updatedAt: now })
        .where(
          and(
            eq(transactions.categoryRuleId, ruleId),
            eq(transactions.kind, setKind),
            eq(transactions.kindSource, "rule"),
            // These get their kind from the other side of the transfer, or from LemFi, whatever the rule says.
            notExists(
              tx
                .select({ one: sql`1` })
                .from(transactionLinks)
                .where(or(eq(transactionLinks.fromTransactionId, transactions.id), eq(transactionLinks.toTransactionId, transactions.id))),
            ),
            notExists(tx.select({ one: sql`1` }).from(remittances).where(eq(remittances.fundingTransactionId, transactions.id))),
          ),
        );
    }
    const rows = await tx
      .update(transactions)
      .set({ categoryId: null, categorySource: "default", categoryRuleId: null, updatedAt: now })
      .where(and(eq(transactions.categoryRuleId, ruleId), eq(transactions.categorySource, "rule")))
      .returning({ id: transactions.id, supersededById: transactions.supersededById, status: transactions.status });
    return rows.filter((r) => r.supersededById === null && r.status !== "reversed").map((r) => r.id);
  }
}
