import { and, eq, inArray, isNull, ne, notExists, or, sql } from "drizzle-orm";
import type { TransferLeg, TransferPair, TransferRepository } from "@/domain/transfers";
import type { Database } from "../db/client";
import { accounts, transactionLinks, transactions } from "../db/schema";

export class DrizzleTransferRepository implements TransferRepository {
  constructor(private readonly db: Database) {}

  async listUnlinked(): Promise<TransferLeg[]> {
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
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          ne(transactions.kindSource, "user"),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(transactionLinks)
              .where(or(eq(transactionLinks.fromTransactionId, transactions.id), eq(transactionLinks.toTransactionId, transactions.id))),
          ),
        ),
      );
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
