import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCardRepository } from "../../src/data/cards";
import type { Database } from "../../src/data/db/client";
import { accounts, balanceSnapshots, connections, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { loadCards, setStatement } from "../../src/domain/cards";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleCardRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleCardRepository;
  let amex: string;
  let flex: string;
  let n = 0;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleCardRepository(db);
    const [a] = await db.insert(connections).values({ institutionId: "amex_uk", integration: "file_import" }).returning();
    const [m] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    const insert = (connectionId: string, externalId: string, x: Partial<typeof accounts.$inferInsert>) =>
      db.insert(accounts).values({ connectionId, externalId, type: "current", displayName: externalId, ...x }).returning();
    amex = (await insert(a!.id, "Example card", { type: "credit_card", isLiability: true }))[0]!.id;
    flex = (await insert(m!.id, "Example Flex", { type: "flex", isLiability: true }))[0]!.id;
    await insert(m!.id, "Current", {});
    await insert(a!.id, "Old card", { type: "credit_card", isLiability: true, closedAt: new Date() });
    await insert(a!.id, "Hidden card", { type: "credit_card", isLiability: true, isHidden: true });
  });

  async function tx(accountId: string, localDate: string, amountMinor: number, x: Partial<typeof transactions.$inferInsert> = {}) {
    const id = `t${++n}`;
    await db.insert(transactions).values({ accountId, externalId: id, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor, currency: "GBP", description: "EXAMPLE", descriptionRaw: "x", fingerprint: id, kind: "card_purchase", ...x });
  }

  it("reads open cards, their live transactions, the bank's latest balance and statements", async () => {
    expect((await repo.cards()).map((c) => [c.name, c.type]).sort()).toEqual([
      ["Example Flex", "flex"],
      ["Example card", "credit_card"],
    ]);
    await tx(amex, "2030-01-05", -1000);
    await tx(amex, "2030-01-06", 1000, { kind: "card_repayment" });
    await tx(amex, "2030-01-07", -1000, { status: "reversed" });
    expect((await repo.transactions([amex])).map((t) => [t.date, t.amountMinor, t.kind])).toEqual(expect.arrayContaining([["2030-01-05", -1000, "card_purchase"], ["2030-01-06", 1000, "card_repayment"]]));
    expect(await repo.transactions([amex])).toHaveLength(2);

    // 23:30 UTC on 30 June is 1 July in the UK.
    for (const [asOf, currentMinor] of [["2030-06-01T10:00:00Z", -100], ["2030-06-30T23:30:00Z", -25000]] as const) {
      await db.insert(balanceSnapshots).values({ accountId: flex, asOf: new Date(asOf), currentMinor, currency: "GBP", source: "monzo_api" });
    }
    expect(await repo.bankBalances()).toEqual([{ accountId: flex, date: "2030-07-01", owedMinor: 25000, source: "bank" }]);

    await setStatement(repo, amex, { date: "2030-01-31", owed: "120.00" }, "2030-02-01");
    await setStatement(repo, amex, { date: "2030-01-31", owed: "150.00" }, "2030-02-01");
    expect(await repo.statements()).toEqual([{ accountId: amex, date: "2030-01-31", owedMinor: 15000, source: "statement" }]);
    const out = await loadCards(repo);
    expect(out.totalOwedMinor).toBe(40000);
    await repo.removeStatement(amex);
    expect(await repo.statements()).toEqual([]);
  });
});
