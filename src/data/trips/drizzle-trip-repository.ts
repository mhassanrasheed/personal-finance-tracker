import { and, asc, between, eq, isNull, ne } from "drizzle-orm";
import type { Trip, TripInput, TripRepository, TripRow } from "@/domain/trips";
import type { Database } from "../db/client";
import { accounts, categories, transactions, trips } from "../db/schema";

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

  async create(trip: TripInput): Promise<Trip> {
    const [t] = await this.db.insert(trips).values(trip).returning(columns);
    return t!;
  }

  async update(id: string, trip: TripInput): Promise<boolean> {
    const rows = await this.db.update(trips).set({ ...trip, updatedAt: new Date() }).where(eq(trips.id, id)).returning({ id: trips.id });
    return rows.length === 1;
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
}
