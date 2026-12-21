import { and, eq, inArray, isNull, lt, min, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { TxKind } from "@/domain/model/values";
import { categoryForSplitwise, SHARED_CATEGORY, type SharedBill, type SharedLink, type SharedPayment, type SharedSpendingRepository, type SpendingCategory } from "@/domain/shared-spending";
import type { Database } from "../db/client";
import { accounts, categories, sharedBillLinks, splitwiseBills, transactions } from "../db/schema";

/** Ways of paying a bill for everyone. Cash is counted when it is taken out, so a bill paid in cash can't be matched. */
const KINDS: TxKind[] = ["card_purchase", "direct_debit", "standing_order", "bank_transfer_out"];

export class DrizzleSharedSpendingRepository implements SharedSpendingRepository {
  constructor(private readonly db: Database) {}

  /** Each category slug's top-level category, as spending totals use them. */
  private async topCategories(): Promise<Map<string, SpendingCategory>> {
    const parent = alias(categories, "parent");
    const rows = await this.db
      .select({ slug: categories.slug, id: categories.id, name: categories.name, parentId: parent.id, parentName: parent.name, parentSlug: parent.slug })
      .from(categories)
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(isNull(categories.archivedAt));
    return new Map(rows.map((r) => [r.slug, r.parentId ? { id: r.parentId, name: r.parentName!, slug: r.parentSlug! } : { id: r.id, name: r.name, slug: r.slug }]));
  }

  async bills(): Promise<SharedBill[]> {
    const [rows, tops] = await Promise.all([this.db.select().from(splitwiseBills), this.topCategories()]);
    return rows.map((r) => ({
      id: r.expenseId,
      date: r.date,
      costMinor: r.costMinor,
      currency: r.currency,
      paidMinor: r.paidMinor,
      owedMinor: r.owedMinor,
      description: r.description,
      category: tops.get(categoryForSplitwise(r.category)) ?? tops.get(SHARED_CATEGORY) ?? null,
    }));
  }

  async payments(): Promise<SharedPayment[]> {
    const rows = await this.db
      .select({
        id: transactions.id,
        date: transactions.localDate,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        originalAmountMinor: transactions.originalAmountMinor,
        originalCurrency: transactions.originalCurrency,
        description: transactions.description,
        account: accounts.displayName,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(
        and(
          inArray(transactions.kind, KINDS),
          lt(transactions.amountMinor, 0),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          eq(accounts.isHidden, false),
          // Money filed as a loan is in the loans ledger, not spending.
          or(isNull(categories.id), eq(categories.isSpending, true)),
        ),
      );
    return rows.map((r) => ({
      ...r,
      amountMinor: -r.amountMinor,
      originalAmountMinor: r.originalAmountMinor === null ? null : Math.abs(r.originalAmountMinor),
    }));
  }

  links(): Promise<SharedLink[]> {
    return this.db.select({ transactionId: sharedBillLinks.transactionId, expenseId: sharedBillLinks.expenseId }).from(sharedBillLinks);
  }

  async firstDay(): Promise<string | null> {
    const [row] = await this.db.select({ first: min(transactions.localDate) }).from(transactions);
    return row?.first ?? null;
  }

  async saveLink({ transactionId, expenseId }: SharedLink): Promise<void> {
    await this.db
      .insert(sharedBillLinks)
      .values({ transactionId, expenseId })
      .onConflictDoUpdate({ target: sharedBillLinks.transactionId, set: { expenseId, updatedAt: new Date() } });
  }

  async removeLink(transactionId: string): Promise<void> {
    await this.db.delete(sharedBillLinks).where(eq(sharedBillLinks.transactionId, transactionId));
  }
}
