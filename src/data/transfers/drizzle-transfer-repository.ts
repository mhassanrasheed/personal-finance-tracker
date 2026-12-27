import { and, eq, inArray, isNotNull, isNull, ne, notExists, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { merchantKey } from "@/domain/categorisation";
import type { KnownNames, RejectedPair, TransferLeg, TransferPair, TransferRepository } from "@/domain/transfers";
import type { Database } from "../db/client";
import { accounts, categories, categoryRules, loanPeople, loanPersonNames, merchants, remittances, splitwiseShares, transactionLinks, transactions } from "../db/schema";
import { listRejectedPairs, saveRejectedPair } from "./rejections";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** Hands rows back to be classified and categorised again. Kinds and categories you set by hand stay. */
async function startOver(db: Database | Tx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const now = new Date();
  await db.update(transactions).set({ kind: "other", kindSource: "default", updatedAt: now }).where(and(inArray(transactions.id, ids), ne(transactions.kindSource, "user")));
  await db
    .update(transactions)
    .set({ categoryId: null, categorySource: "default", categoryRuleId: null, updatedAt: now })
    .where(and(inArray(transactions.id, ids), inArray(transactions.categorySource, ["rule", "provider", "default"])));
}

/**
 * Drops automatic transfer pairs on these bank payments (all remittance-funding payments when none are given)
 * and frees the other side: its kind is worked out again on the next run, and an automatic category cleared.
 * Kinds and categories you set by hand, and pairs you made, are left alone. Returns how many pairs went.
 */
export async function dropAutoPairsOnRemittanceFunding(db: Database | Tx, paymentIds?: readonly string[]): Promise<number> {
  const funding = db.select({ id: remittances.fundingTransactionId }).from(remittances).where(sql`${remittances.fundingTransactionId} is not null`);
  const onPayment = (col: typeof transactionLinks.fromTransactionId | typeof transactionLinks.toTransactionId) => (paymentIds ? inArray(col, [...paymentIds]) : inArray(col, funding));
  if (paymentIds && paymentIds.length === 0) return 0;
  const dropped = await db
    .delete(transactionLinks)
    .where(and(eq(transactionLinks.source, "rule"), or(onPayment(transactionLinks.fromTransactionId), onPayment(transactionLinks.toTransactionId))))
    .returning({ from: transactionLinks.fromTransactionId, to: transactionLinks.toTransactionId });
  if (dropped.length === 0) return 0;
  const fundingIds = new Set(
    (await db.select({ id: remittances.fundingTransactionId }).from(remittances).where(inArray(remittances.fundingTransactionId, dropped.flatMap((d) => [d.from, d.to]).filter((x): x is string => x !== null)))).map((r) => r.id),
  );
  const others = dropped.flatMap((d) => [d.from, d.to]).filter((id): id is string => id !== null && !fundingIds.has(id));
  await startOver(db, others);
  return dropped.length;
}

export class DrizzleTransferRepository implements TransferRepository {
  constructor(private readonly db: Database) {}

  async listUnlinked(): Promise<TransferLeg[]> {
    const parent = alias(categories, "parent");
    const [rows, payees] = await Promise.all([this.unlinkedRows(parent), this.payeeCategories()]);
    return rows.map(({ kindSource, kind, topCategory, categorySource, ...r }) => ({
      ...r,
      // A kind worked out from the category is no evidence of a transfer.
      kind: kindSource === "default" ? "other" : kind,
      filedByHandAs: categorySource === "user" ? topCategory : null,
      usuallyFiledAs: (categorySource === "ai_review" ? topCategory : null) ?? payees.get(merchantKey(r.description) ?? "") ?? null,
    }));
  }

  /** Top-level category of each payee you have a shop rule for, by merchant key. New rows have no merchant yet. */
  private async payeeCategories(): Promise<Map<string, string>> {
    const parent = alias(categories, "parent");
    const rows = await this.db
      .select({ key: merchants.normalisedKey, slug: sql<string>`coalesce(${parent.slug}, ${categories.slug})` })
      .from(categoryRules)
      .innerJoin(merchants, eq(merchants.id, categoryRules.merchantId))
      .innerJoin(categories, eq(categories.id, categoryRules.categoryId))
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(and(eq(categoryRules.isEnabled, true), eq(categoryRules.matchType, "merchant")));
    return new Map(rows.map((r) => [r.key, r.slug]));
  }

  private unlinkedRows(parent: ReturnType<typeof alias<typeof categories, "parent">>) {
    return this.db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        accountType: accounts.type,
        isLiability: accounts.isLiability,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        localDate: transactions.localDate,
        kind: transactions.kind,
        kindSource: transactions.kindSource,
        description: transactions.description,
        counterparty: transactions.counterparty,
        categorySource: transactions.categorySource,
        topCategory: sql<string | null>`coalesce(${parent.slug}, ${categories.slug})`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(
        and(
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          ne(transactions.kindSource, "user"),
          // A payment that paid for a remittance went to LemFi, not to another of your accounts.
          notExists(this.db.select({ one: sql`1` }).from(remittances).where(eq(remittances.fundingTransactionId, transactions.id))),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(transactionLinks)
              .where(or(eq(transactionLinks.fromTransactionId, transactions.id), eq(transactionLinks.toTransactionId, transactions.id))),
          ),
        ),
      );
  }

  async knownNames(): Promise<KnownNames> {
    const [own, saved, claimed, friends] = await Promise.all([
      this.db
        .select({ name: transactions.counterparty })
        .from(transactions)
        // Linked rows count too: that is where most of your own transfers end up.
        .where(and(eq(transactions.kind, "internal_transfer"), eq(transactions.kindSource, "rule"), isNotNull(transactions.counterparty), isNull(transactions.supersededById))),
      this.db.select({ name: loanPeople.name }).from(loanPeople),
      this.db.select({ name: loanPersonNames.nameKey }).from(loanPersonNames),
      this.db.selectDistinct({ name: splitwiseShares.friendName }).from(splitwiseShares),
    ]);
    return { own: own.map((r) => r.name!), people: [...saved, ...claimed, ...friends].map((r) => r.name) };
  }

  rejectedPairs(): Promise<RejectedPair[]> {
    return listRejectedPairs(this.db);
  }

  async undoAutoPair(linkId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [link] = await tx
        .delete(transactionLinks)
        .where(and(eq(transactionLinks.id, linkId), eq(transactionLinks.source, "rule"), isNotNull(transactionLinks.toTransactionId)))
        .returning({ outId: transactionLinks.fromTransactionId, inId: transactionLinks.toTransactionId });
      if (!link?.inId) return false;
      await saveRejectedPair(tx, { outId: link.outId, inId: link.inId });
      await startOver(tx, [link.outId, link.inId]);
      return true;
    });
  }

  async unpairRemittanceFunding(): Promise<number> {
    return this.db.transaction((tx) => dropAutoPairsOnRemittanceFunding(tx));
  }

  async saveLinks(pairs: TransferPair[]): Promise<void> {
    if (pairs.length === 0) return;
    await this.db.transaction(async (tx) => {
      for (const p of pairs) {
        await tx
          .insert(transactionLinks)
          .values({ fromTransactionId: p.outId, toTransactionId: p.inId, linkType: p.linkType, confidence: p.confidence.toFixed(2), source: "rule" })
          .onConflictDoNothing();
        await tx
          .update(transactions)
          .set({ kind: p.kind, kindSource: "rule", updatedAt: new Date() })
          .where(and(inArray(transactions.id, [p.outId, p.inId]), ne(transactions.kindSource, "user")));
        // The kind changed, so an automatic category may be wrong now: clear it to be worked out again.
        await tx
          .update(transactions)
          .set({ categoryId: null, categorySource: "default", categoryRuleId: null })
          .where(and(inArray(transactions.id, [p.outId, p.inId]), inArray(transactions.categorySource, ["rule", "provider", "default"])));
      }
    });
  }
}
