import { and, between, count, eq, gte, inArray, isNotNull, isNull, ne, notExists, notInArray, sql } from "drizzle-orm";
import { APP_TIME_ZONE } from "@/domain/importing";
import {
  type FundingCandidate,
  type ImportedRemittance,
  LEMFI_RULE_PRIORITY,
  type LemfiImportRepository,
  type MerchantStats,
} from "@/domain/remittances";
import type { Database } from "../db/client";
import { accounts, categories, categoryRules, remittances, transactions } from "../db/schema";

const REMITTANCE_CATEGORY = "international-transfers";

export class DrizzleLemfiImportRepository implements LemfiImportRepository {
  constructor(private readonly db: Database) {}

  async existing() {
    return this.db
      .select({
        sentOn: sql<string>`to_char(${remittances.sentAt} at time zone ${APP_TIME_ZONE}, 'YYYY-MM-DD')`,
        sendAmountMinor: remittances.sendAmountMinor,
        feeMinor: remittances.feeMinor,
        reference: remittances.providerReference,
        fundingTransactionId: remittances.fundingTransactionId,
      })
      .from(remittances);
  }

  async fundingCandidates(paidMinor: number, fromDay: string, toDay: string): Promise<FundingCandidate[]> {
    const rows = await this.db
      .select({
        transactionId: transactions.id,
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        accountName: accounts.displayName,
        accountLast4: accounts.accountNumberLast4,
        kind: transactions.kind,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          eq(transactions.amountMinor, -paidMinor),
          between(transactions.localDate, fromDay, toDay),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          notExists(this.db.select({ one: sql`1` }).from(remittances).where(eq(remittances.fundingTransactionId, transactions.id))),
        ),
      );
    return rows.map(({ amountMinor, ...r }) => ({ ...r, paidMinor: -amountMinor }));
  }

  async save(rows: readonly ImportedRemittance[]): Promise<number> {
    const [category] = await this.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, REMITTANCE_CATEGORY)).limit(1);
    return this.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(remittances)
        .values(
          rows.map((r) => ({
            fundingTransactionId: r.fundingTransactionId,
            provider: "lemfi",
            providerReference: r.reference,
            // Noon UK time keeps the day the same whatever the clock change.
            sentAt: sql`(${r.sentOn}::date + time '12:00') at time zone ${APP_TIME_ZONE}` as unknown as Date,
            sendAmountMinor: r.sendAmountMinor,
            sendCurrency: "GBP",
            feeMinor: 0,
            receiveAmountMinor: null,
            receiveCurrency: "PKR",
            recipientName: r.recipientName,
            status: "completed" as const,
            source: "lemfi_statement",
          })),
        )
        .onConflictDoNothing()
        .returning({ fundingTransactionId: remittances.fundingTransactionId });

      const funded = inserted.map((r) => r.fundingTransactionId).filter((id): id is string => id !== null);
      if (funded.length) {
        const now = new Date();
        // The statement is LemFi's own record, so it decides the kind; a kind you set by hand stays.
        await tx
          .update(transactions)
          .set({ kind: "remittance", kindSource: "provider", updatedAt: now })
          .where(and(inArray(transactions.id, funded), ne(transactions.kindSource, "user")));
        if (category) {
          await tx
            .update(transactions)
            .set({ categoryId: category.id, categorySource: "provider", categoryRuleId: null, needsReview: false, updatedAt: now })
            .where(and(inArray(transactions.id, funded), notInArray(transactions.categorySource, ["user", "ai_review", "ai_api"])));
        }
      }
      return inserted.length;
    });
  }

  async merchantStats(): Promise<MerchantStats[]> {
    const linked = await this.db
      .select({ merchantId: transactions.merchantId, linked: count(), since: sql<string>`min(${transactions.localDate})` })
      .from(remittances)
      .innerJoin(transactions, eq(transactions.id, remittances.fundingTransactionId))
      .where(isNotNull(transactions.merchantId))
      .groupBy(transactions.merchantId);
    const stats: MerchantStats[] = [];
    for (const m of linked) {
      const [row] = await this.db
        .select({ outgoing: count() })
        .from(transactions)
        .where(
          and(
            eq(transactions.merchantId, m.merchantId!),
            sql`${transactions.amountMinor} < 0`,
            gte(transactions.localDate, m.since),
            isNull(transactions.supersededById),
            ne(transactions.status, "reversed"),
          ),
        );
      stats.push({ merchantId: m.merchantId!, linked: m.linked, outgoing: row?.outgoing ?? 0 });
    }
    return stats;
  }

  async saveLemfiPayeeRule(merchantId: string): Promise<boolean> {
    const [category] = await this.db.select({ id: categories.id }).from(categories).where(eq(categories.slug, REMITTANCE_CATEGORY)).limit(1);
    if (!category) return false;
    // Any rule for this payee already (yours or one learned before) wins.
    const [existing] = await this.db
      .select({ id: categoryRules.id })
      .from(categoryRules)
      .where(and(eq(categoryRules.matchType, "merchant"), eq(categoryRules.merchantId, merchantId)))
      .limit(1);
    if (existing) return false;
    await this.db.insert(categoryRules).values({
      matchType: "merchant",
      pattern: merchantId,
      merchantId,
      direction: "out",
      categoryId: category.id,
      setKind: "remittance",
      priority: LEMFI_RULE_PRIORITY,
      source: "rule",
    });
    return true;
  }
}
