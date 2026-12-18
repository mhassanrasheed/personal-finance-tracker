import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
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

  it("searches description and counterparty, case-insensitively", async () => {
    const page = await repo.list({ search: "example coffee", page: 1 }, 50, 0);
    expect(page.total).toBe(3); // one Monzo, two Starling
  });

  it("treats % and _ in a search literally", async () => {
    expect((await repo.list({ search: "%", page: 1 }, 50, 0)).total).toBe(0);
    expect((await repo.list({ search: "_", page: 1 }, 50, 0)).total).toBe(0);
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
