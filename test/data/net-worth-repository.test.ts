import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCardRepository } from "../../src/data/cards";
import { DrizzleDashboardRepository } from "../../src/data/dashboard";
import type { Database } from "../../src/data/db/client";
import { accounts, balanceSnapshots, connections, transactions } from "../../src/data/db/schema";
import { DrizzleLoanRepository } from "../../src/data/loans";
import { DrizzleNetWorthRepository } from "../../src/data/net-worth";
import { DrizzlePotRepository } from "../../src/data/pots";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { loadNetWorth } from "../../src/domain/net-worth";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleNetWorthRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleNetWorthRepository;
  let monzo: string;
  let barclays: string;
  let n = 0;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleNetWorthRepository(db);
    const [m] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    const [b] = await db.insert(connections).values({ institutionId: "barclays", integration: "file_import" }).returning();
    const insert = (connectionId: string, displayName: string, x: Partial<typeof accounts.$inferInsert> = {}) =>
      db.insert(accounts).values({ connectionId, externalId: displayName, type: "current", displayName, ...x }).returning();
    monzo = (await insert(m!.id, "Monzo"))[0]!.id;
    barclays = (await insert(b!.id, "Barclays"))[0]!.id;
    await insert(m!.id, "Monzo Flex", { type: "flex", isLiability: true });
    await insert(b!.id, "Hidden", { isHidden: true });
    await insert(b!.id, "Closed", { closedAt: new Date() });
  });

  async function tx(accountId: string, localDate: string, amountMinor: number, x: Partial<typeof transactions.$inferInsert> = {}) {
    const id = `t${++n}`;
    await db.insert(transactions).values({ accountId, externalId: id, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor, currency: "GBP", description: "EXAMPLE", descriptionRaw: "x", fingerprint: id, kind: "bank_transfer_out", ...x });
  }
  const snapshot = (accountId: string, asOf: string, currentMinor: number) => db.insert(balanceSnapshots).values({ accountId, asOf: new Date(asOf), currentMinor, currency: "GBP", source: "monzo_api" });

  it("lists open accounts that hold money and totals live payments by day", async () => {
    expect((await repo.accounts()).map((a) => a.name)).toEqual(["Barclays", "Monzo"]);
    await tx(monzo, "2030-01-05", 1000);
    await tx(monzo, "2030-01-05", -300);
    await tx(monzo, "2030-01-05", -300, { status: "reversed" });
    expect(await repo.moves([monzo, barclays])).toEqual([{ accountId: monzo, day: "2030-01-05", amountMinor: 700 }]);
    expect(await repo.moves([])).toEqual([]);
  });

  it("keeps the last bank balance of each UK day", async () => {
    await snapshot(monzo, "2030-06-29T08:00:00Z", 1);
    await snapshot(monzo, "2030-06-29T20:00:00Z", 2);
    // 23:30 UTC on 30 June is 1 July in the UK.
    await snapshot(monzo, "2030-06-30T23:30:00Z", 3);
    expect(await repo.bankBalances()).toEqual([
      { accountId: monzo, day: "2030-06-29", valueMinor: 2 },
      { accountId: monzo, day: "2030-07-01", valueMinor: 3 },
    ]);
  });

  it("replaces a value entered for the same day, and removes one", async () => {
    await repo.saveBalance({ accountId: barclays, day: "2030-01-31", valueMinor: 1 });
    await repo.saveBalance({ accountId: barclays, day: "2030-01-31", valueMinor: 2 });
    expect(await repo.enteredBalances()).toEqual([{ accountId: barclays, day: "2030-01-31", valueMinor: 2 }]);
    await repo.removeBalance(barclays, "2030-01-31");
    expect(await repo.enteredBalances()).toEqual([]);

    await repo.saveInvestmentValue({ name: "Example Fund", day: "2030-01-31", valueMinor: 5 });
    await repo.saveInvestmentValue({ name: "Example Fund", day: "2030-01-31", valueMinor: 6 });
    const values = await repo.investmentValues();
    expect(values).toMatchObject([{ name: "Example Fund", day: "2030-01-31", valueMinor: 6 }]);
    await repo.removeInvestmentValue(values[0]!.id);
    expect(await repo.investmentValues()).toEqual([]);
  });

  it("loads the whole page from the database", async () => {
    await tx(monzo, "2030-01-05", 1000);
    await tx(barclays, "2030-01-06", 2000);
    await tx(barclays, "2030-02-06", 500);
    await snapshot(monzo, "2030-02-10T08:00:00Z", 1000);
    const from = { netWorth: repo, cards: new DrizzleCardRepository(db), pots: new DrizzlePotRepository(db), loans: new DrizzleLoanRepository(db), rows: new DrizzleDashboardRepository(db) };
    const before = await loadNetWorth(from, "2030-02-10");
    expect(before.missing.map((m) => m.name)).toEqual(["Barclays"]);
    expect(before.byHand.map((b) => b.account.name)).toEqual(["Barclays"]);
    await repo.saveBalance({ accountId: barclays, day: "2030-01-31", valueMinor: 7000 });
    const after = await loadNetWorth(from, "2030-02-10");
    expect(after.months.map((m) => [m.month, m.totalMinor])).toEqual([["2030-01", 8000], ["2030-02", 8500]]);
    expect(after.totalMinor).toBe(8500);
  });
});
