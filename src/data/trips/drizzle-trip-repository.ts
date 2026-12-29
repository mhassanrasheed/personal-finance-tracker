import { and, asc, between, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { AddedPayment, Trip, TripInput, TripRepository, TripRow } from "@/domain/trips";
import type { Database } from "../db/client";
import { accounts, categories, transactions, tripPayments, trips } from "../db/schema";

const columns = { id: trips.id, name: trips.name, startDate: trips.startDate, endDate: trips.endDate };

export class DrizzleTripRepository implements TripRepository {
  constructor(private readonly db: Database) {}

  list(): Promise<Trip[]> {
    return this.db.select(columns).from(trips).orderBy(asc(trips.startDate));
  }

  async get(id: string): Promise<Trip | null> {
    const [t] = await this.db.select(columns).from(trips).where(eq(trips.id, id)).limit(1);
    return t ?? null;
  }

  /** Payments added to a found trip in these dates move to the saved one. */
  async create(trip: TripInput): Promise<Trip> {
    return this.db.transaction(async (tx) => {
      const [t] = await tx.insert(trips).values(trip).returning(columns);
      await tx
        .update(tripPayments)
        .set({ tripId: t!.id, updatedAt: new Date() })
        .where(and(isNull(tripPayments.tripId), between(tripPayments.day, trip.startDate, trip.endDate)));
      return t!;
    });
  }

  /** Added payments keep a day inside the trip, so they find their way if you delete it later. */
  async update(id: string, trip: TripInput): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.update(trips).set({ ...trip, updatedAt: new Date() }).where(eq(trips.id, id)).returning({ id: trips.id });
      await tx
        .update(tripPayments)
        .set({ day: sql`least(greatest(${tripPayments.day}, ${trip.startDate}::date), ${trip.endDate}::date)` })
        .where(eq(tripPayments.tripId, id));
      return rows.length === 1;
    });
  }

  async remove(id: string): Promise<boolean> {
    const rows = await this.db.delete(trips).where(eq(trips.id, id)).returning({ id: trips.id });
    return rows.length === 1;
  }

  rowsBetween(startDate: string, endDate: string): Promise<TripRow[]> {
    return this.db
      .select({
        id: transactions.id,
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        currency: transactions.currency,
        originalAmountMinor: transactions.originalAmountMinor,
        originalCurrency: transactions.originalCurrency,
        merchantCountry: transactions.merchantCountry,
        kind: transactions.kind,
        description: transactions.description,
        account: accounts.displayName,
        category: categories.name,
        categoryId: transactions.categoryId,
        categorySlug: categories.slug,
        categoryIsSpending: categories.isSpending,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(
        and(
          between(transactions.localDate, startDate, endDate),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
        ),
      );
  }

  /** One added while pending counts as its booked row once that replaces it. */
  addedPayments(): Promise<AddedPayment[]> {
    return this.db
      .select({
        transactionId: sql<string>`coalesce(${transactions.supersededById}, ${transactions.id})`,
        tripId: tripPayments.tripId,
        day: tripPayments.day,
      })
      .from(tripPayments)
      .innerJoin(transactions, eq(transactions.id, tripPayments.transactionId));
  }

  async addPayment({ transactionId, tripId, day }: AddedPayment): Promise<void> {
    await this.db
      .insert(tripPayments)
      .values({ transactionId, tripId, day })
      .onConflictDoUpdate({ target: tripPayments.transactionId, set: { tripId, day, updatedAt: new Date() } });
  }

  async removePayment(transactionId: string): Promise<void> {
    const pending = this.db.select({ id: transactions.id }).from(transactions).where(eq(transactions.supersededById, transactionId));
    await this.db.delete(tripPayments).where(or(eq(tripPayments.transactionId, transactionId), inArray(tripPayments.transactionId, pending)));
  }
}
