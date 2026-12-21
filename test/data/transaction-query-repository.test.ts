import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { transactions } from "../../src/data/db/schema";
import { readCsvStatement } from "../../src/data/importers/csv-statement-reader";
import { DrizzleImportRepository } from "../../src/data/importers/drizzle-import-repository";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransactionQueryRepository } from "../../src/data/repositories/drizzle-transaction-query-repository";
import { importStatement } from "../../src/domain/importing";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "..", "fixtures", "synthetic", name));

describe("DrizzleTransactionQueryRepository (on real Postgres via PGlite)", () => {
  let db: Database;
  let repo: DrizzleTransactionQueryRepository;

  beforeAll(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    const importer = new DrizzleImportRepository(db);
    for (const f of ["monzo.csv", "starling.csv", "barclays.csv", "amex.csv"]) {
      await importStatement(readCsvStatement(f, fixture(f)), importer);
    }
    repo = new DrizzleTransactionQueryRepository(db);
  });

  it("lists everything newest first, with totals across all pages", async () => {
    const page = await repo.list({ page: 1 }, 5, 0);
    expect(page.total).toBe(15);
    expect(page.items).toHaveLength(5);
    const dates = page.items.map((t) => t.localDate);
    expect([...dates].sort().reverse()).toEqual(dates);
    const all = await repo.list({ page: 1 }, 100, 0);
    expect(page.totalInMinor).toBe(all.items.filter((t) => t.amountMinor > 0).reduce((s, t) => s + t.amountMinor, 0));
    expect(page.totalOutMinor).toBe(all.items.filter((t) => t.amountMinor < 0).reduce((s, t) => s + t.amountMinor, 0));
  });

  it("totals each day over every matching row, even when the day runs on to another page", async () => {
    const all = await repo.list({ page: 1 }, 100, 0);
    const busiest = [...all.days].sort((a, b) => b.count - a.count)[0]!;
    expect(busiest.count).toBeGreaterThan(1);
    const rows = all.items.filter((t) => t.localDate === busiest.day);
    expect(busiest).toEqual({ day: busiest.day, count: rows.length, totalMinor: rows.reduce((s, t) => s + t.amountMinor, 0) });

    const onePerPage = await repo.list({ page: 1 }, 1, all.items.indexOf(rows[0]!));
    expect(onePerPage.days).toEqual([busiest]);
    const filtered = await repo.list({ direction: "in", page: 1 }, 100, 0);
    expect(filtered.days.reduce((s, d) => s + d.totalMinor, 0)).toBe(filtered.totalInMinor);
    expect((await repo.list({ sort: "amount", page: 1 }, 100, 0)).days).toEqual([]);
  });

  it("searches description and counterparty, case-insensitively", async () => {
    const page = await repo.list({ search: "example coffee", page: 1 }, 50, 0);
    expect(page.total).toBe(3); // one Monzo, two Starling
  });

  it("treats % and _ in a search literally", async () => {
    expect((await repo.list({ search: "%", page: 1 }, 50, 0)).total).toBe(0);
    expect((await repo.list({ search: "_", page: 1 }, 50, 0)).total).toBe(0);
  });

  it("filters by category (a parent includes its children) and sorts by category or amount", async () => {
    const options = await repo.categories();
    const id = (label: string) => options.find((o) => o.label === label)!.id;
    expect(options.map((o) => o.label)).toContain("Restaurants and takeaways › Coffee and snacks");
    const all = await db.select().from(transactions).orderBy(transactions.id);
    await db.update(transactions).set({ categoryId: id("Restaurants and takeaways › Coffee and snacks") }).where(eq(transactions.id, all[0]!.id));
    await db.update(transactions).set({ categoryId: id("Groceries") }).where(eq(transactions.id, all[1]!.id));
    expect((await repo.list({ categoryId: id("Restaurants and takeaways"), page: 1 }, 50, 0)).items.map((t) => t.id)).toEqual([all[0]!.id]);
    expect((await repo.list({ categoryId: id("Groceries"), page: 1 }, 50, 0)).total).toBe(1);

    const byCategory = (await repo.list({ sort: "category", page: 1 }, 50, 0)).items;
    expect(byCategory.slice(0, 2).map((t) => t.categoryName)).toEqual(["Coffee and snacks", "Groceries"]);
    const byAmount = (await repo.list({ sort: "amount", page: 1 }, 50, 0)).items.map((t) => Math.abs(t.amountMinor));
    expect([...byAmount].sort((a, b) => b - a)).toEqual(byAmount);
    await db.update(transactions).set({ categoryId: null }).where(inArray(transactions.id, [all[0]!.id, all[1]!.id]));
  });

  it("filters by a range of days and by ids", async () => {
    const all = (await repo.list({ page: 1 }, 100, 0)).items;
    const days = [...new Set(all.map((t) => t.localDate))].sort();
    const [from, to] = [days[1]!, days.at(-2)!];
    const ranged = await repo.list({ from, to, page: 1 }, 100, 0);
    expect(ranged.total).toBe(all.filter((t) => t.localDate >= from && t.localDate <= to).length);
    const ids = all.slice(0, 3).map((t) => t.id);
    expect((await repo.list({ ids, page: 1 }, 100, 0)).items.map((t) => t.id).sort()).toEqual([...ids].sort());
    expect((await repo.list({ ids: [], page: 1 }, 100, 0)).total).toBe(0);
  });

  it("filters by account, month and direction", async () => {
    const accounts = await repo.accounts();
    expect(accounts.map((a) => a.name)).toEqual(["American Express", "Barclays", "Monzo", "Starling"]);
    const amex = accounts.find((a) => a.name === "American Express")!;
    expect((await repo.list({ accountId: amex.id, page: 1 }, 50, 0)).total).toBe(3);
    expect((await repo.list({ month: "2030-04", page: 1 }, 50, 0)).total).toBe(0);
    const moneyIn = await repo.list({ direction: "in", page: 1 }, 50, 0);
    expect(moneyIn.items.every((t) => t.amountMinor > 0)).toBe(true);
    expect(moneyIn.totalOutMinor).toBe(0);
  });

  it("hides pending rows that were replaced by their booked version", async () => {
    const [a, b] = await db.select().from(transactions).limit(2);
    await db.update(transactions).set({ supersededById: b!.id }).where(eq(transactions.id, a!.id));
    expect((await repo.list({ page: 1 }, 100, 0)).total).toBe(14);
  });
});
