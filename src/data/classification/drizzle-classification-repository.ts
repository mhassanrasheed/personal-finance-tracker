import { and, asc, eq, gt, inArray, notExists, or, sql } from "drizzle-orm";
import type { ClassificationCandidate, ClassificationRepository } from "@/domain/classification";
import type { PaymentMethod, TxKind } from "@/domain/model/values";
import type { Database } from "../db/client";
import { accounts, connections, rawTransactions, transactionLinks, transactions } from "../db/schema";
import { channelOf } from "./channel";

export class DrizzleClassificationRepository implements ClassificationRepository {
  constructor(private readonly db: Database) {}

  async listCandidates(opts: { redo: boolean; limit: number; afterId?: string }): Promise<ClassificationCandidate[]> {
    const rows = await this.db
      .select({
        id: transactions.id,
        kind: transactions.kind,
        paymentMethod: transactions.paymentMethod,
        amountMinor: transactions.amountMinor,
        description: transactions.description,
        counterparty: transactions.counterparty,
        providerCategory: transactions.providerCategory,
        accountType: accounts.type,
        isLiability: accounts.isLiability,
        integration: connections.integration,
        institutionId: connections.institutionId,
        payload: rawTransactions.payload,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .leftJoin(rawTransactions, eq(rawTransactions.id, transactions.rawTransactionId))
      .where(
        and(
          // A kind worked out from the category is a decision too, so only `redo` looks at it again.
          opts.redo ? inArray(transactions.kindSource, ["default", "rule"]) : and(eq(transactions.kindSource, "default"), eq(transactions.kind, "other")),
          opts.afterId ? gt(transactions.id, opts.afterId) : undefined,
          // A linked transfer's kind comes from its pair, not from these rules.
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(transactionLinks)
              .where(or(eq(transactionLinks.fromTransactionId, transactions.id), eq(transactionLinks.toTransactionId, transactions.id))),
          ),
        ),
      )
      .orderBy(asc(transactions.id))
      .limit(opts.limit);
    return rows.map(({ payload, ...r }) => ({ ...r, channel: channelOf(r.integration, payload, r.providerCategory) }));
  }

  async saveKinds(updates: { id: string; kind: TxKind; paymentMethod: PaymentMethod }[]): Promise<void> {
    if (updates.length === 0) return;
    await this.db.transaction(async (tx) => {
      for (const u of updates) {
        await tx
          .update(transactions)
          .set({ kind: u.kind, paymentMethod: u.paymentMethod, kindSource: "rule", updatedAt: new Date() })
          // Never overwrite a kind someone set by hand in between.
          .where(and(eq(transactions.id, u.id), sql`${transactions.kindSource} <> 'user'`));
      }
    });
  }
}
