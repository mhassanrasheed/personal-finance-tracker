import { and, asc, eq, inArray, isNull, lt, max, ne, or, sql } from "drizzle-orm";
import { merchantKey } from "@/domain/categorisation";
import type { TxKind } from "@/domain/model/values";
import type { RecurringChoice, RecurringPayment, RecurringRepository } from "@/domain/recurring";
import type { Database } from "../db/client";
import { accounts, categories, merchants, recurringChoices, transactions } from "../db/schema";

/** Transfers between your accounts, repayments and remittances have kinds of their own, so they never get in. */
const KINDS: TxKind[] = ["card_purchase", "direct_debit", "standing_order", "bank_transfer_out", "fee"];

export class DrizzleRecurringRepository implements RecurringRepository {
  constructor(private readonly db: Database) {}

  async payments(): Promise<RecurringPayment[]> {
    const rows = await this.db
      .select({
        id: transactions.id,
        date: transactions.localDate,
        amountMinor: transactions.amountMinor,
        originalAmountMinor: transactions.originalAmountMinor,
        originalCurrency: transactions.originalCurrency,
        merchantKey: merchants.normalisedKey,
        merchant: merchants.displayName,
        description: transactions.description,
        accountId: transactions.accountId,
        account: accounts.displayName,
        kind: transactions.kind,
        categorySlug: categories.slug,
        category: categories.name,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(merchants, eq(merchants.id, transactions.merchantId))
      .where(
        and(
          inArray(transactions.kind, KINDS),
          lt(transactions.amountMinor, 0),
          eq(transactions.currency, "GBP"),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          // Loans and money sent abroad aren't spending, whatever kind of payment they were.
          or(isNull(categories.id), eq(categories.isSpending, true)),
        ),
      );
    return rows.map(({ merchantKey: key, merchant, ...r }) => ({
      ...r,
      amountMinor: -r.amountMinor,
      payeeKey: key ?? merchantKey(r.description) ?? r.description.toLowerCase(),
      payee: merchant ?? r.description,
    }));
  }

  async accountsThrough(): Promise<Map<string, string>> {
    const rows = await this.db.select({ id: transactions.accountId, last: max(transactions.localDate) }).from(transactions).groupBy(transactions.accountId);
    return new Map(rows.flatMap((r) => (r.last ? [[r.id, r.last] as const] : [])));
  }

  choices(): Promise<RecurringChoice[]> {
    return this.db
      .select({ paymentId: recurringChoices.transactionId, kind: recurringChoices.kind, name: recurringChoices.name })
      .from(recurringChoices)
      .orderBy(asc(recurringChoices.updatedAt), asc(recurringChoices.transactionId));
  }

  async saveChoice(paymentIds: string[], { paymentId, kind, name }: RecurringChoice): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(recurringChoices).where(inArray(recurringChoices.transactionId, paymentIds));
      if (kind !== null || name !== null) await tx.insert(recurringChoices).values({ transactionId: paymentId, kind, name, updatedAt: sql`now()` });
    });
  }
}
