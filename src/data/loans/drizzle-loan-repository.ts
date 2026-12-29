import { and, eq, isNull, like, ne, notExists, notInArray, or, sql } from "drizzle-orm";
import { APP_TIME_ZONE } from "@/domain/importing";
import { bankLoanType, HOME_CURRENCY, type ClaimedName, LOAN_CATEGORY, type LoanEntry, type LoanInput, type LoanRepository, type SavedPerson, splitwiseType } from "@/domain/loans";
import type { Database } from "../db/client";
import { accounts, categories, loanEntries, loanPeople, loanPersonNames, merchants, remittances, splitwiseShares, transactions } from "../db/schema";

const entryValues = (personId: string, i: LoanInput) => ({ personId, type: i.type, entryDate: i.date, amountMinor: i.amountMinor, note: i.note });

/** Who a bank payment was with. */
export const bankPayeeName = sql<string>`coalesce(nullif(trim(${transactions.counterparty}), ''), ${merchants.displayName}, ${transactions.description})`;

export class DrizzleLoanRepository implements LoanRepository {
  constructor(private readonly db: Database) {}

  async entries(): Promise<LoanEntry[]> {
    const all = await Promise.all([this.bankEntries(), this.transferEntries(), this.manualEntries(), this.splitwiseEntries()]);
    return all.flat();
  }

  private async bankEntries(): Promise<LoanEntry[]> {
    const rows = await this.db
      .select({
        id: transactions.id,
        date: transactions.localDate,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        slug: categories.slug,
        name: bankPayeeName,
        account: accounts.displayName,
        note: transactions.notes,
        kind: transactions.kind,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(merchants, eq(merchants.id, transactions.merchantId))
      .where(
        and(
          or(eq(categories.slug, LOAN_CATEGORY), like(categories.slug, `${LOAN_CATEGORY}.%`)),
          eq(transactions.currency, HOME_CURRENCY),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          // A loan sent home is counted once, from the transfer, which knows who it went to.
          notExists(
            this.db
              .select({ one: sql`1` })
              .from(remittances)
              .where(and(eq(remittances.fundingTransactionId, transactions.id), eq(remittances.purpose, "loan"))),
          ),
        ),
      );
    return rows.map(({ slug, amountMinor, kind, ...r }) => ({
      ...r,
      source: "bank",
      type: bankLoanType(slug, amountMinor),
      amountMinor: Math.abs(amountMinor),
      personId: null,
      toTransferService: kind === "remittance",
    }));
  }

  private async transferEntries(): Promise<LoanEntry[]> {
    const rows = await this.db
      .select({
        id: remittances.id,
        date: sql<string>`to_char(${remittances.sentAt} at time zone ${APP_TIME_ZONE}, 'YYYY-MM-DD')`,
        // What reached them: the fee isn't part of the loan.
        amountMinor: remittances.sendAmountMinor,
        currency: remittances.sendCurrency,
        feeMinor: remittances.feeMinor,
        receivedMinor: remittances.receiveAmountMinor,
        receivedCurrency: remittances.receiveCurrency,
        fundingId: remittances.fundingTransactionId,
        repaying: remittances.loanRepaying,
        name: remittances.recipientName,
        account: accounts.displayName,
        note: remittances.notes,
      })
      .from(remittances)
      .leftJoin(transactions, eq(transactions.id, remittances.fundingTransactionId))
      .leftJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(and(eq(remittances.purpose, "loan"), notInArray(remittances.status, ["failed", "refunded"])));
    return rows.map(({ repaying, feeMinor, receivedMinor, receivedCurrency, fundingId, ...r }) => ({
      ...r,
      source: "remittance",
      type: repaying ? "repaying" : "lent",
      personId: null,
      received: { currency: receivedCurrency, amountMinor: receivedMinor },
      ...(fundingId === null && { unlinkedTotalMinor: r.amountMinor + feeMinor }),
      ...(feeMinor > 0 && { paidMinor: r.amountMinor + feeMinor }),
    }));
  }

  private async manualEntries(): Promise<LoanEntry[]> {
    const rows = await this.db
      .select({
        id: loanEntries.id,
        date: loanEntries.entryDate,
        type: loanEntries.type,
        amountMinor: loanEntries.amountMinor,
        personId: loanEntries.personId,
        note: loanEntries.note,
      })
      .from(loanEntries);
    return rows.map((r) => ({ ...r, source: "manual", currency: HOME_CURRENCY, name: null, account: null }));
  }

  private async splitwiseEntries(): Promise<LoanEntry[]> {
    const rows = await this.db.select().from(splitwiseShares);
    return rows.map((r) => ({
      id: `${r.expenseId}-${r.friendId}`,
      source: "splitwise",
      date: r.date,
      type: splitwiseType(r.amountMinor, r.isPayment),
      amountMinor: Math.abs(r.amountMinor),
      currency: r.currency,
      name: r.friendName,
      personId: null,
      account: null,
      note: r.description || null,
      mayBePayment: r.wholeCost,
    }));
  }

  people(): Promise<SavedPerson[]> {
    return this.db.select({ id: loanPeople.id, name: loanPeople.name }).from(loanPeople);
  }

  claimedNames(): Promise<ClaimedName[]> {
    return this.db.select({ key: loanPersonNames.nameKey, personId: loanPersonNames.personId }).from(loanPersonNames);
  }

  async savePerson({ id, name, nameKeys }: { id: string | null; name: string; nameKeys: string[] }): Promise<string> {
    return this.db.transaction(async (tx) => {
      const [row] = id
        ? await tx.update(loanPeople).set({ name, updatedAt: new Date() }).where(eq(loanPeople.id, id)).returning({ id: loanPeople.id })
        : await tx.insert(loanPeople).values({ name }).returning({ id: loanPeople.id });
      if (!row) throw new Error("No such person.");
      if (nameKeys.length) {
        await tx
          .insert(loanPersonNames)
          .values(nameKeys.map((nameKey) => ({ nameKey, personId: row.id })))
          .onConflictDoUpdate({ target: loanPersonNames.nameKey, set: { personId: row.id, updatedAt: new Date() } });
      }
      return row.id;
    });
  }

  async mergePeople(fromId: string, intoId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const set = { personId: intoId, updatedAt: new Date() };
      await tx.update(loanPersonNames).set(set).where(eq(loanPersonNames.personId, fromId));
      await tx.update(loanEntries).set(set).where(eq(loanEntries.personId, fromId));
      await tx.delete(loanPeople).where(eq(loanPeople.id, fromId));
    });
  }

  async releaseName(personId: string, nameKey: string): Promise<void> {
    await this.db.delete(loanPersonNames).where(and(eq(loanPersonNames.personId, personId), eq(loanPersonNames.nameKey, nameKey)));
  }

  async addEntry(personId: string, input: LoanInput): Promise<void> {
    await this.db.insert(loanEntries).values(entryValues(personId, input));
  }

  async updateEntry(id: string, personId: string, input: LoanInput): Promise<boolean> {
    const rows = await this.db
      .update(loanEntries)
      .set({ ...entryValues(personId, input), updatedAt: new Date() })
      .where(eq(loanEntries.id, id))
      .returning({ id: loanEntries.id });
    return rows.length === 1;
  }

  async removeEntry(id: string): Promise<boolean> {
    return (await this.db.delete(loanEntries).where(eq(loanEntries.id, id)).returning({ id: loanEntries.id })).length === 1;
  }

  async setTransferType(remittanceId: string, type: "lent" | "repaying"): Promise<boolean> {
    const rows = await this.db
      .update(remittances)
      .set({ loanRepaying: type === "repaying", updatedAt: new Date() })
      .where(and(eq(remittances.id, remittanceId), eq(remittances.purpose, "loan")))
      .returning({ id: remittances.id });
    return rows.length === 1;
  }
}
