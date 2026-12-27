import { and, eq, inArray, isNotNull, isNull, like, ne, not, notExists, or, sql } from "drizzle-orm";
import { HOME_CURRENCY, LOAN_CATEGORY, LOAN_TYPE_CATEGORY, type OpenPayment, type SettleUpMatch, type SettleUpRepository } from "@/domain/loans";
import type { TxKind } from "@/domain/model/values";
import type { Database } from "../db/client";
import { accounts, categories, merchants, remittances, sharedBillLinks, transactionLinks, transactions } from "../db/schema";
import { bankPayeeName, DrizzleLoanRepository } from "./drizzle-loan-repository";

/** Ways money goes straight to or comes straight from a person. */
const OUT: TxKind[] = ["bank_transfer_out", "standing_order"];
const IN: TxKind[] = ["income"];
const AUTOMATIC = ["rule", "provider", "default"] as const;

export class DrizzleSettleUpRepository implements SettleUpRepository {
  private readonly loans: DrizzleLoanRepository;

  constructor(private readonly db: Database) {
    this.loans = new DrizzleLoanRepository(db);
  }

  async loanRecords() {
    const [entries, people, claimed] = await Promise.all([this.loans.entries(), this.loans.people(), this.loans.claimedNames()]);
    return { entries, people, claimed };
  }

  async openPayments(): Promise<OpenPayment[]> {
    const out = sql`${transactions.amountMinor} < 0`;
    const rows = await this.db
      .select({
        id: transactions.id,
        date: transactions.localDate,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        name: bankPayeeName,
        description: transactions.description,
        account: accounts.displayName,
        categoryId: transactions.categoryId,
        needsReview: transactions.needsReview,
        categorySource: transactions.categorySource,
        ruleId: transactions.categoryRuleId,
        kindSource: transactions.kindSource,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(merchants, eq(merchants.id, transactions.merchantId))
      .where(
        and(
          eq(transactions.currency, HOME_CURRENCY),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          ne(transactions.categorySource, "user"),
          or(isNull(categories.id), not(or(eq(categories.slug, LOAN_CATEGORY), like(categories.slug, `${LOAN_CATEGORY}.%`))!)),
          // Kinds worked out from the category ("default") only say the bank gave none.
          or(eq(transactions.kind, "other"), eq(transactions.kindSource, "default"), and(out, inArray(transactions.kind, OUT)), and(not(out), inArray(transactions.kind, IN))),
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(transactionLinks)
              .where(or(eq(transactionLinks.fromTransactionId, transactions.id), eq(transactionLinks.toTransactionId, transactions.id))),
          ),
          notExists(this.db.select({ one: sql`1` }).from(remittances).where(eq(remittances.fundingTransactionId, transactions.id))),
          // You said it paid a shared bill.
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(sharedBillLinks)
              .where(and(eq(sharedBillLinks.transactionId, transactions.id), isNotNull(sharedBillLinks.expenseId))),
          ),
        ),
      );
    return rows.map(({ categorySource, ruleId, kindSource, ...r }) => ({
      ...r,
      automatic: (AUTOMATIC as readonly string[]).includes(categorySource) && ruleId === null && kindSource !== "user",
    }));
  }

  async fileAsLoans(matches: SettleUpMatch[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const m of matches) {
        const [category] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.slug, LOAN_TYPE_CATEGORY[m.type]));
        if (!category) continue;
        await tx
          .update(transactions)
          .set({ categoryId: category.id, categorySource: "rule", categoryRuleId: null, needsReview: false, updatedAt: new Date() })
          .where(and(eq(transactions.id, m.paymentId), inArray(transactions.categorySource, [...AUTOMATIC])));
      }
    });
  }

  async categoryId(slug: string): Promise<string | null> {
    const [row] = await this.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug));
    return row?.id ?? null;
  }
}
