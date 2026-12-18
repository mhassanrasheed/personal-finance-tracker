import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../../src/data/db/client";
import { accounts, rawTransactions, transactions } from "../../../src/data/db/schema";
import { readCsvStatement } from "../../../src/data/importers/csv-statement-reader";
import { DrizzleImportRepository } from "../../../src/data/importers/drizzle-import-repository";
import { DrizzleReferenceDataRepository } from "../../../src/data/repositories/drizzle-reference-data-repository";
import { importStatement } from "../../../src/domain/importing";
import { seedReferenceData } from "../../../src/domain/reference-data";
import { createTestDb } from "../../helpers/db";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "..", "..", "fixtures", "synthetic", name));

describe("importStatement into Postgres (PGlite)", () => {
  let db: Database;
  let repo: DrizzleImportRepository;

  beforeAll(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleImportRepository(db);
  });

  it("imports every supported bank into its own account", async () => {
    for (const [file, expected] of [
      ["monzo.csv", 4],
      ["starling.csv", 4],
      ["barclays.csv", 4],
      ["amex.csv", 3],
    ] as const) {
      const summary = await importStatement(readCsvStatement(file, fixture(file)), repo);
      expect(summary, file).toMatchObject({ status: "imported", inserted: expected, duplicates: 0 });
    }
    expect(await db.select().from(accounts)).toHaveLength(4);
    expect(await db.select().from(transactions)).toHaveLength(15);
    expect(await db.select().from(rawTransactions)).toHaveLength(15);
  });

  it("ignores the exact same file a second time", async () => {
    const summary = await importStatement(readCsvStatement("monzo.csv", fixture("monzo.csv")), repo);
    expect(summary).toMatchObject({ status: "already_imported", inserted: 0 });
    expect(await db.select().from(transactions)).toHaveLength(15);
  });

  it("adds only the new rows from an overlapping export", async () => {
    const more = fixture("starling.csv").toString().trimEnd() + "\n05/03/2030,Sample Grocer,GROCER,CARD PAYMENT,-10.00,\"1,230.20\",GROCERIES,\n";
    const summary = await importStatement(readCsvStatement("starling-later.csv", Buffer.from(more)), repo);
    expect(summary).toMatchObject({ status: "imported", inserted: 1, duplicates: 4 });
    expect(await db.select().from(transactions)).toHaveLength(16);
  });

  it("stores amounts in pence, marks rows for review, and never stores the account column", async () => {
    const rows = await db.select().from(transactions);
    expect(rows.every((r) => Number.isInteger(r.amountMinor) && r.needsReview && r.status === "booked")).toBe(true);
    const raws = await db.select().from(rawTransactions);
    expect(JSON.stringify(raws.map((r) => r.payload))).not.toContain("SYNTHETIC-ACCOUNT");
  });
});
