import { and, desc, eq, exists, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { LinkSummary, ManualLeg, ManualLink, ManualTransferRepository } from "@/domain/transfers";
import type { Database } from "../db/client";
import { accounts, transactionLinks, transactions } from "../db/schema";

export class DrizzleManualTransferRepository implements ManualTransferRepository {
  constructor(private readonly db: Database) {}

  private select() {
    const linked = exists(
      this.db
        .select({ one: sql`1` })
        .from(transactionLinks)
        .where(or(eq(transactionLinks.fromTransactionId, transactions.id), eq(transactionLinks.toTransactionId, transactions.id))),
    );
    return this.db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        accountType: accounts.type,
        isLiability: accounts.isLiability,
        accountName: accounts.displayName,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        localDate: transactions.localDate,
        kind: transactions.kind,
        description: transactions.description,
        linked: sql<boolean>`${linked}`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId));
  }

  private readonly live = and(isNull(transactions.supersededById), ne(transactions.status, "reversed"));

  async unlinkedRows(): Promise<ManualLeg[]> {
    const rows = await this.select().where(this.live).orderBy(transactions.localDate, transactions.id);
    return rows.filter((r) => !r.linked);
  }

  legs(ids: string[]): Promise<ManualLeg[]> {
    return this.select().where(and(this.live, inArray(transactions.id, ids)));
  }

  async saveManualLink(link: ManualLink): Promise<void> {
    const ids = link.inId ? [link.outId, link.inId] : [link.outId];
    await this.db.transaction(async (tx) => {
      await tx.insert(transactionLinks).values({
        fromTransactionId: link.outId,
        toTransactionId: link.inId,
        linkType: link.linkType,
        confidence: "1.00",
        source: "user",
      });
      await tx.update(transactions).set({ kind: link.kind, kindSource: "user", updatedAt: new Date() }).where(inArray(transactions.id, ids));
      // The kind may have changed, so an automatic category may be wrong now: clear it to be worked out again.
      await tx
        .update(transactions)
        .set({ categoryId: null, categorySource: "default", categoryRuleId: null })
        .where(and(inArray(transactions.id, ids), inArray(transactions.categorySource, ["rule", "provider", "default"])));
    });
  }

  async recentManualLinks(limit: number): Promise<LinkSummary[]> {
    const to = alias(transactions, "to_tx");
    const toAccount = alias(accounts, "to_account");
    return this.db
      .select({
        linkId: transactionLinks.id,
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        fromAccount: accounts.displayName,
        toAccount: toAccount.displayName,
        description: transactions.description,
      })
      .from(transactionLinks)
      .innerJoin(transactions, eq(transactions.id, transactionLinks.fromTransactionId))
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(to, eq(to.id, transactionLinks.toTransactionId))
      .leftJoin(toAccount, eq(toAccount.id, to.accountId))
      .where(eq(transactionLinks.source, "user"))
      .orderBy(desc(transactionLinks.createdAt), desc(transactionLinks.id))
      .limit(limit);
  }

  async removeManualLink(linkId: string): Promise<boolean> {
    const rows = await this.db
      .delete(transactionLinks)
      .where(and(eq(transactionLinks.id, linkId), eq(transactionLinks.source, "user")))
      .returning({ id: transactionLinks.id });
    return rows.length === 1;
  }
}
