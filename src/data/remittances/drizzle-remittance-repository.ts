import { and, desc, eq, inArray, isNull, ne, notExists, sql } from "drizzle-orm";
import { APP_TIME_ZONE } from "@/domain/importing";
import type { RemittancePurpose } from "@/domain/model/values";
import { PURPOSE_CATEGORY, type Remittance, type RemittanceInput, RemittanceInputError, type RemittanceRepository, type WaitingPayment } from "@/domain/remittances";
import type { Database } from "../db/client";
import { accounts, categories, remittances, transactions } from "../db/schema";
import { dropAutoPairsOnRemittanceFunding } from "../transfers/drizzle-transfer-repository";

/** Postgres "unique_violation"; the driver may wrap the error, so look at its cause too. */
function isUniqueViolation(e: unknown): boolean {
  for (let x = e, i = 0; typeof x === "object" && x !== null && i < 3; x = (x as { cause?: unknown }).cause, i++) {
    if ((x as { code?: string }).code === "23505") return true;
  }
  return false;
}

export class DrizzleRemittanceRepository implements RemittanceRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<Remittance[]> {
    const rows = await this.db
      .select({
        id: remittances.id,
        sentOn: sql<string>`to_char(${remittances.sentAt} at time zone ${APP_TIME_ZONE}, 'YYYY-MM-DD')`,
        sendAmountMinor: remittances.sendAmountMinor,
        feeMinor: remittances.feeMinor,
        receiveAmountMinor: remittances.receiveAmountMinor,
        receiveCurrency: remittances.receiveCurrency,
        recipientName: remittances.recipientName,
        purpose: remittances.purpose,
        reference: remittances.providerReference,
        notes: remittances.notes,
        fundingTransactionId: remittances.fundingTransactionId,
        fundingAccount: accounts.displayName,
      })
      .from(remittances)
      .leftJoin(transactions, eq(transactions.id, remittances.fundingTransactionId))
      .leftJoin(accounts, eq(accounts.id, transactions.accountId))
      .orderBy(desc(remittances.sentAt), desc(remittances.id));
    return rows;
  }

  async waitingPayments(): Promise<WaitingPayment[]> {
    const rows = await this.db
      .select({
        transactionId: transactions.id,
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        account: accounts.displayName,
        description: transactions.description,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          eq(transactions.kind, "remittance"),
          sql`${transactions.amountMinor} < 0`,
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          notExists(this.db.select({ one: sql`1` }).from(remittances).where(eq(remittances.fundingTransactionId, transactions.id))),
        ),
      )
      .orderBy(desc(transactions.localDate), desc(transactions.id));
    return rows.map(({ amountMinor, ...r }) => ({ ...r, paidMinor: -amountMinor }));
  }

  async create(input: RemittanceInput): Promise<string> {
    try {
      const [row] = await this.db
        .insert(remittances)
        .values({
          fundingTransactionId: input.fundingTransactionId,
          provider: "lemfi",
          providerReference: input.reference,
          // Noon UK time keeps the day the same whatever the clock change.
          sentAt: sql`(${input.sentOn}::date + time '12:00') at time zone ${APP_TIME_ZONE}` as unknown as Date,
          sendAmountMinor: input.sendAmountMinor,
          sendCurrency: "GBP",
          feeMinor: input.feeMinor,
          receiveAmountMinor: input.receiveAmountMinor,
          receiveCurrency: input.receiveCurrency,
          fxRate: input.receiveAmountMinor !== null && input.sendAmountMinor > 0 ? (input.receiveAmountMinor / input.sendAmountMinor).toFixed(6) : null,
          recipientName: input.recipientName,
          purpose: input.purpose,
          status: "completed",
          source: "manual",
          notes: input.notes,
        })
        .returning({ id: remittances.id });
      if (input.fundingTransactionId) await dropAutoPairsOnRemittanceFunding(this.db, [input.fundingTransactionId]);
      return row!.id;
    } catch (e) {
      if (isUniqueViolation(e)) throw new RemittanceInputError("A remittance with that reference or bank payment is already recorded.");
      throw e;
    }
  }

  async setPurpose(remittanceId: string, purpose: RemittancePurpose, sameRecipient: boolean): Promise<number> {
    const [target] = await this.db.select({ recipientName: remittances.recipientName }).from(remittances).where(eq(remittances.id, remittanceId)).limit(1);
    if (!target) return 0;
    const name = target.recipientName?.trim();
    const where = sameRecipient && name ? sql`lower(trim(${remittances.recipientName})) = ${name.toLowerCase()}` : eq(remittances.id, remittanceId);
    const [category] = await this.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, PURPOSE_CATEGORY[purpose])).limit(1);
    return this.db.transaction(async (tx) => {
      const changed = await tx
        .update(remittances)
        .set({ purpose, updatedAt: new Date() })
        .where(where)
        .returning({ fundingTransactionId: remittances.fundingTransactionId });
      const funded = changed.map((r) => r.fundingTransactionId).filter((id): id is string => id !== null);
      if (category && funded.length) {
        await tx
          .update(transactions)
          .set({ categoryId: category.id, categorySource: "user", categoryRuleId: null, needsReview: false, updatedAt: new Date() })
          .where(inArray(transactions.id, funded));
      }
      return changed.length;
    });
  }

  async remove(id: string): Promise<boolean> {
    const rows = await this.db.delete(remittances).where(eq(remittances.id, id)).returning({ id: remittances.id });
    return rows.length === 1;
  }
}
