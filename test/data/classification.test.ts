import { beforeEach, describe, expect, it } from "vitest";
import { channelOf, DrizzleClassificationRepository } from "../../src/data/classification";
import type { Database } from "../../src/data/db/client";
import { accounts, connections, rawTransactions, transactionLinks, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { classifyTransactions } from "../../src/domain/classification";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("channelOf", () => {
  it("reads Monzo schemes and pots", () => {
    expect(channelOf("monzo_api", { scheme: "mastercard" }, null)).toBe("card");
    expect(channelOf("monzo_api", { scheme: "mastercard", category: "cash" }, null)).toBe("cash_machine");
    expect(channelOf("monzo_api", { scheme: "uk_retail_pot", metadata: { pot_id: "pot_x" } }, null)).toBe("own_savings");
    expect(channelOf("monzo_api", { scheme: "bacs" }, null)).toBe("direct_debit");
    expect(channelOf("monzo_api", { scheme: "monzo_flex" }, null)).toBe("flex");
    expect(channelOf("monzo_api", { scheme: "something_new" }, null)).toBeNull();
  });

  it("reads Starling sources", () => {
    expect(channelOf("starling_pat", { source: "INTERNAL_TRANSFER" }, null)).toBe("own_savings");
    expect(channelOf("starling_pat", { source: "FASTER_PAYMENTS_OUT" }, null)).toBe("bank_transfer");
    expect(channelOf("starling_pat", { source: "MASTER_CARD" }, null)).toBe("card");
  });

  it("reads CSV type columns, also on accounts a live connection took over", () => {
    expect(channelOf("file_import", { Subcategory: "Direct Debit" }, "Direct Debit")).toBe("direct_debit");
    expect(channelOf("file_import", { Subcategory: "Counter Credit" }, null)).toBe("bank_credit");
    expect(channelOf("file_import", {}, "Standing Order")).toBe("standing_order");
    expect(channelOf("monzo_api", { Type: "Pot transfer" }, null)).toBe("own_savings");
    expect(channelOf("file_import", { Description: "x" }, null)).toBeNull();
    expect(channelOf("monzo_api", null, null)).toBeNull();
  });
});

describe("DrizzleClassificationRepository (PGlite)", () => {
  let db: Database;
  let accountId: string;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    const [c] = await db.insert(connections).values({ institutionId: "barclays", integration: "file_import" }).returning();
    const [a] = await db.insert(accounts).values({ connectionId: c!.id, externalId: "file:barclays", type: "current", displayName: "Barclays" }).returning();
    accountId = a!.id;
  });

  async function addTx(externalId: string, amountMinor: number, subcategory: string, extra: Partial<typeof transactions.$inferInsert> = {}) {
    const [raw] = await db
      .insert(rawTransactions)
      .values({ accountId, externalId, payload: { Subcategory: subcategory }, payloadHash: externalId })
      .returning();
    const [t] = await db
      .insert(transactions)
      .values({
        accountId,
        externalId,
        rawTransactionId: raw!.id,
        status: "booked",
        occurredAt: new Date("2030-01-01T12:00:00Z"),
        localDate: "2030-01-01",
        amountMinor,
        currency: "GBP",
        descriptionRaw: "Example",
        description: "Example",
        providerCategory: subcategory,
        fingerprint: externalId,
        ...extra,
      })
      .returning();
    return t!.id;
  }

  it("classifies new rows from stored type codes and never touches kinds set by hand", async () => {
    const dd = await addTx("a", -1500, "Direct Debit");
    const salary = await addTx("b", 200000, "Counter Credit");
    const mine = await addTx("c", -900, "Direct Debit", { kind: "fee", kindSource: "user" });

    const repo = new DrizzleClassificationRepository(db);
    const report = await classifyTransactions(repo);
    expect(report.checked).toBe(2);

    const rows = await db.select().from(transactions);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(dd)).toMatchObject({ kind: "direct_debit", paymentMethod: "direct_debit", kindSource: "rule" });
    expect(byId.get(salary)).toMatchObject({ kind: "income", kindSource: "rule" });
    expect(byId.get(mine)).toMatchObject({ kind: "fee", kindSource: "user" });

    expect((await classifyTransactions(repo)).checked).toBe(0);
    expect((await classifyTransactions(repo, { redo: true })).checked).toBe(2);

    // Once a row is linked to its other side, the pair decides its kind, not these rules.
    await db.insert(transactionLinks).values({ fromTransactionId: dd, toTransactionId: null, linkType: "internal_transfer", confidence: "0.90", source: "rule" });
    expect((await classifyTransactions(repo, { redo: true })).checked).toBe(1);
  });
});
