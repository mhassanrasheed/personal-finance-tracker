import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCardRepository } from "../../src/data/cards";
import { DrizzleDashboardRepository } from "../../src/data/dashboard";
import type { Database } from "../../src/data/db/client";
import { accounts, balanceSnapshots, categories, connections, transactions } from "../../src/data/db/schema";
import { DrizzleNetWorthRepository } from "../../src/data/net-worth";
import { DrizzlePotRepository } from "../../src/data/pots";
import { DrizzleRecurringRepository } from "../../src/data/recurring";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleSafeToSpendRepository } from "../../src/data/safe-to-spend";
import { seedReferenceData } from "../../src/domain/reference-data";
import { loadSafeToSpend } from "../../src/domain/safe-to-spend";
import { createTestDb } from "../helpers/db";

describe("DrizzleSafeToSpendRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleSafeToSpendRepository;
  let bank: string;
  let salary: string;
  let n = 0;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleSafeToSpendRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    const insert = (displayName: string, x: Partial<typeof accounts.$inferInsert> = {}) => db.insert(accounts).values({ connectionId: c!.id, externalId: displayName, type: "current", displayName, ...x }).returning();
    bank = (await insert("Monzo"))[0]!.id;
    await insert("Flex", { type: "flex", isLiability: true });
    await insert("Savings", { type: "savings" });
    await insert("Hidden", { isHidden: true });
    await insert("Closed", { closedAt: new Date() });
    salary = (await db.select().from(categories).where(eq(categories.slug, "income.salary")))[0]!.id;
  });

  async function tx(localDate: string, amountMinor: number, x: Partial<typeof transactions.$inferInsert> = {}) {
    const id = `t${++n}`;
    await db.insert(transactions).values({ accountId: bank, externalId: id, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor, currency: "GBP", description: "EXAMPLE", descriptionRaw: "x", fingerprint: id, kind: "bank_transfer_out", ...x });
  }

  it("lists open current accounts with the day of their last live transaction", async () => {
    expect(await repo.accounts()).toEqual([{ id: bank, name: "Monzo", currency: "GBP", through: null }]);
    await tx("2030-01-05", -100);
    await tx("2030-01-09", -100, { status: "reversed" });
    expect((await repo.accounts())[0]!.through).toBe("2030-01-05");
  });

  it("reads pay filed as Salary, and repayments out", async () => {
    await tx("2030-01-25", 5000, { kind: "income", categoryId: salary });
    await tx("2029-01-25", 5000, { kind: "income", categoryId: salary });
    await tx("2030-01-26", 700, { kind: "income" });
    await tx("2030-01-27", -900, { kind: "flex_repayment" });
    await tx("2030-01-27", 900, { kind: "flex_repayment" });
    expect(await repo.pay("2030-01-01")).toEqual([{ accountId: bank, date: "2030-01-25", amountMinor: 5000 }]);
    expect(await repo.repayments("2030-01-01")).toEqual([{ accountId: bank, date: "2030-01-27", amountMinor: 900, kind: "flex_repayment" }]);
  });

  it("loads the whole page from the database", async () => {
    for (const m of ["03", "04", "05"]) {
      await tx(`2030-${m}-15`, -2500, { kind: "direct_debit", description: "EXAMPLE ENERGY" });
      await tx(`2030-${m}-${m === "05" ? "24" : "26"}`, 200_000, { kind: "income", categoryId: salary, description: "PAY" });
    }
    await tx("2030-06-01", -300);
    await db.insert(balanceSnapshots).values({ accountId: bank, asOf: new Date("2030-06-10T08:00:00Z"), currentMinor: 10_000, currency: "GBP", source: "monzo_api" });
    const from = { safe: repo, balances: new DrizzleNetWorthRepository(db), cards: new DrizzleCardRepository(db), recurring: new DrizzleRecurringRepository(db), pots: new DrizzlePotRepository(db), rows: new DrizzleDashboardRepository(db) };
    const r = await loadSafeToSpend(from, "2030-06-10", { until: null, cardsMode: "repayments" });
    expect(r.payday!.date).toBe("2030-06-26");
    expect(r.dues).toMatchObject([{ date: "2030-06-15", amountMinor: 2500 }]);
    expect([r.heldMinor, r.leftMinor, r.potsMinor]).toEqual([10_000, 7500, 0]);
  });
});
