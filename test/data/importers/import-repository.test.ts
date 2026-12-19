import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../../src/data/db/client";
import { accounts, rawTransactions, transactions } from "../../../src/data/db/schema";
import { readCsvStatement } from "../../../src/data/importers/csv-statement-reader";
import { DrizzleImportRepository } from "../../../src/data/importers/drizzle-import-repository";
import { DrizzleReferenceDataRepository } from "../../../src/data/repositories/drizzle-reference-data-repository";
import { applyAccountChoice, importStatement } from "../../../src/domain/importing";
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

  it("fills in the shop's country on rows imported without one when the same file comes again", async () => {
    const [acc] = await db.select().from(accounts).where(eq(accounts.displayName, "American Express"));
    await db.update(transactions).set({ merchantCountry: null }).where(eq(transactions.accountId, acc!.id));
    const summary = await importStatement(readCsvStatement("amex.csv", fixture("amex.csv")), repo);
    expect(summary).toMatchObject({ status: "already_imported", countriesAdded: 1 });
    const countries = (await db.select().from(transactions).where(eq(transactions.accountId, acc!.id))).map((t) => t.merchantCountry);
    expect(countries.sort()).toEqual(["GB", null, null]);
    expect(await importStatement(readCsvStatement("amex.csv", fixture("amex.csv")), repo)).toMatchObject({ countriesAdded: 0 });
  });

  it("stores amounts in pence, marks rows for review, and never stores the account column", async () => {
    const rows = await db.select().from(transactions);
    expect(rows.every((r) => Number.isInteger(r.amountMinor) && r.needsReview && r.status === "booked")).toBe(true);
    const raws = await db.select().from(rawTransactions);
    expect(JSON.stringify(raws.map((r) => r.payload))).not.toContain("SYNTHETIC-ACCOUNT");
  });

  it("keeps Monzo Flex in its own account, apart from the Monzo current account", async () => {
    const header = fixture("monzo.csv").toString("utf8").split("\n")[0];
    const flexCsv = Buffer.from(
      `${header}\ntx_synthetic_flex_0001,05/03/2030,14:00:00,Card payment,Example Store,,Shopping,-60.00,GBP,-60.00,GBP,,,,EXAMPLE STORE,,-60.00,\n`,
    );
    const statement = applyAccountChoice(readCsvStatement("flex.csv", flexCsv), "monzo:flex");
    const summary = await importStatement(statement, repo);
    expect(summary).toMatchObject({ status: "imported", account: "Monzo Flex", inserted: 1 });

    const [flex] = await db.select().from(accounts).where(eq(accounts.externalId, "file:monzo:flex"));
    expect(flex).toMatchObject({ type: "flex", isLiability: true, displayName: "Monzo Flex" });
    const [current] = await db.select().from(accounts).where(eq(accounts.externalId, "file:monzo"));
    expect(current!.id).not.toBe(flex!.id);
    expect(await db.select().from(transactions).where(eq(transactions.accountId, flex!.id))).toHaveLength(1);
  });
});
