import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, rawTransactions, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTripRepository } from "../../src/data/trips";
import { seedReferenceData } from "../../src/domain/reference-data";
import { listTripOverviews, summariseTrip } from "../../src/domain/trips";
import { createTestDb } from "../helpers/db";

describe("DrizzleTripRepository (PGlite)", () => {
  let db: Database;
  let client: PGlite;
  let repo: DrizzleTripRepository;
  let acc: string;

  beforeEach(async () => {
    ({ db, client } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleTripRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    acc = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "f", type: "flex", displayName: "Monzo Flex", isLiability: true }).returning())[0]!.id;
  });

  let n = 0;
  async function tx(p: Partial<typeof transactions.$inferInsert> = {}) {
    n += 1;
    const [t] = await db.insert(transactions).values({
      accountId: acc,
      externalId: `t${n}`,
      status: "booked",
      occurredAt: new Date("2030-12-05T12:00:00Z"),
      localDate: "2030-12-05",
      amountMinor: -1000,
      currency: "GBP",
      descriptionRaw: "Example",
      description: "Example",
      fingerprint: `f${n}`,
      kind: "card_purchase",
      ...p,
    }).returning({ id: transactions.id });
    return t!.id;
  }

  it("creates, updates, lists and removes trips", async () => {
    const t = await repo.create({ name: "Pakistan 2030", startDate: "2030-12-01", endDate: "2030-12-20" });
    expect(await repo.get(t.id)).toEqual(t);
    expect(await repo.update(t.id, { name: "Pakistan winter 2030", startDate: "2030-12-01", endDate: "2030-12-21" })).toBe(true);
    expect((await repo.list()).map((x) => x.name)).toEqual(["Pakistan winter 2030"]);
    expect(await repo.remove(t.id)).toBe(true);
    expect(await repo.get(t.id)).toBeNull();
    expect(await repo.update(t.id, { name: "x", startDate: "2030-12-01", endDate: "2030-12-02" })).toBe(false);
  });

  it("refuses an end date before the start date", async () => {
    await expect(repo.create({ name: "Bad", startDate: "2030-12-10", endDate: "2030-12-01" })).rejects.toThrow();
  });

  it("totals spending abroad within the trip's dates", async () => {
    await tx({ originalCurrency: "PKR", originalAmountMinor: -350000 });
    await tx({ merchantCountry: "PK", amountMinor: -2000 });
    await tx({ merchantCountry: "PK", status: "reversed" });
    await tx({ kind: "direct_debit", amountMinor: -5000 }); // bill at home
    await tx({ localDate: "2031-01-05", merchantCountry: "PK" }); // after the trip
    const t = await repo.create({ name: "Pakistan 2030", startDate: "2030-12-01", endDate: "2030-12-20" });

    const rows = await repo.rowsBetween(t.startDate, t.endDate);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.account === "Monzo Flex")).toBe(true);
    const s = summariseTrip(t, rows);
    expect(s.spentMinor).toBe(3000);
    expect(s.byCountry.map((c) => c.label)).toEqual(["Pakistan"]);
    expect(s.notCounted.spentMinor).toBe(5000);
    expect((await listTripOverviews(repo))[0]).toMatchObject({ spentMinor: 3000, countries: ["Pakistan"] });
  });

  it("says when a payment's category isn't spending", async () => {
    const [lent] = await db.select().from(categories).where(eq(categories.slug, "loans.lent"));
    await tx({ merchantCountry: "PK", categoryId: lent!.id });
    const [r] = await repo.rowsBetween("2030-12-01", "2030-12-20");
    expect(r).toMatchObject({ categorySlug: "loans.lent", categoryIsSpending: false });
  });

  describe("added payments", () => {
    const dates = { startDate: "2030-12-01", endDate: "2030-12-20" };

    it("are added once, moved and removed, and the payment stays", async () => {
      const id = await tx({ localDate: "2030-08-10" });
      const t = await repo.create({ name: "Pakistan", ...dates });
      await repo.addPayment({ transactionId: id, tripId: null, day: "2030-11-01" });
      await repo.addPayment({ transactionId: id, tripId: t.id, day: "2030-12-05" });
      expect(await repo.addedPayments()).toEqual([{ transactionId: id, tripId: t.id, day: "2030-12-05" }]);
      await repo.removePayment(id);
      expect(await repo.addedPayments()).toEqual([]);
      expect(await db.select().from(transactions)).toHaveLength(1);
    });

    it("move to a found trip you save, follow its dates, and stay when you delete it", async () => {
      const inside = await tx({ localDate: "2030-08-10" });
      const outside = await tx({ localDate: "2030-08-11" });
      await repo.addPayment({ transactionId: inside, tripId: null, day: "2030-12-05" });
      await repo.addPayment({ transactionId: outside, tripId: null, day: "2031-04-05" });
      const t = await repo.create({ name: "Pakistan", ...dates });
      const find = async (id: string) => (await repo.addedPayments()).find((p) => p.transactionId === id);
      expect(await find(inside)).toMatchObject({ tripId: t.id, day: "2030-12-05" });
      expect(await find(outside)).toMatchObject({ tripId: null });
      await repo.update(t.id, { name: "Pakistan", startDate: "2030-12-08", endDate: "2030-12-20" });
      expect(await find(inside)).toMatchObject({ tripId: t.id, day: "2030-12-08" });
      await repo.remove(t.id);
      expect(await find(inside)).toMatchObject({ tripId: null, day: "2030-12-08" });
    });

    it("follow a pending payment to its booked row", async () => {
      const booked = await tx({ localDate: "2030-08-11" });
      const pending = await tx({ localDate: "2030-08-10", status: "pending", supersededById: booked });
      await repo.addPayment({ transactionId: pending, tripId: null, day: "2030-12-05" });
      expect((await repo.addedPayments()).map((p) => p.transactionId)).toEqual([booked]);
      await repo.removePayment(booked);
      expect(await repo.addedPayments()).toEqual([]);
    });
  });

  it("fills in the country of rows stored before, from Starling's kept feed items", async () => {
    const raw = async (payload: object) =>
      (await db.insert(rawTransactions).values({ accountId: acc, externalId: `r${++n}`, payload, payloadHash: `h${n}` }).returning())[0]!.id;
    await tx({ externalId: "a", rawTransactionId: await raw({ country: "tr" }) });
    await tx({ externalId: "b", rawTransactionId: await raw({ country: "Turkey" }) });
    await tx({ externalId: "c" });
    const sql = readFileSync(join(import.meta.dirname, "..", "..", "drizzle", "0004_trips_and_merchant_country.sql"), "utf8");
    await client.exec(sql.split("--> statement-breakpoint").at(-1)!);
    const country = async (id: string) => (await db.select().from(transactions).where(eq(transactions.externalId, id)))[0]!.merchantCountry;
    expect([await country("a"), await country("b"), await country("c")]).toEqual(["TR", null, null]);
  });
});
