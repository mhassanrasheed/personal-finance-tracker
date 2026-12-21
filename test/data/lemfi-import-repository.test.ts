import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, categoryRules, connections, merchants, remittances, transactionLinks, transactions } from "../../src/data/db/schema";
import { DrizzleLemfiImportRepository } from "../../src/data/remittances";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { seedReferenceData } from "../../src/domain/reference-data";
import { importLemfiStatement, type LemfiStatementRow } from "../../src/domain/remittances";
import { createTestDb } from "../helpers/db";

describe("DrizzleLemfiImportRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleLemfiImportRepository;
  let barclays: string;
  let starling: string;
  let payee: string;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleLemfiImportRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "barclays", integration: "file_import" }).returning();
    barclays = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "b", type: "current", displayName: "Barclays Current" }).returning())[0]!.id;
    starling = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "s", type: "current", displayName: "Starling Personal" }).returning())[0]!.id;
    payee = (await db.insert(merchants).values({ normalisedKey: "example transfer service", displayName: "Example Transfer Service" }).returning())[0]!.id;
  });

  let n = 0;
  async function payment(accountId: string, localDate: string, amountMinor: number, kind: "bank_transfer_out" | "internal_transfer" = "bank_transfer_out") {
    n += 1;
    const [t] = await db
      .insert(transactions)
      .values({
        accountId,
        externalId: `t${n}`,
        status: "booked",
        occurredAt: new Date(`${localDate}T12:00:00Z`),
        localDate,
        amountMinor,
        currency: "GBP",
        description: `EXAMPLE TRANSFER SERVICE REF${n}`,
        descriptionRaw: `EXAMPLE TRANSFER SERVICE REF${n}`,
        fingerprint: `f${n}`,
        kind,
        kindSource: "rule",
        merchantId: accountId === barclays ? payee : null,
      })
      .returning();
    return t!.id;
  }

  const month = (m: number): LemfiStatementRow[] => {
    const d = `2030-0${m}-10`;
    return [
      { type: "top_up", at: `${d}T10:00`, amountMinor: 10000 * m, bank: "BARCLAYS", last4: "0000" },
      { type: "sent", at: `${d}T10:01`, amountMinor: 10000 * m, recipient: "Example Person" },
    ];
  };

  it("saves transfers, marks their bank payments, learns the payee, and is safe to repeat", async () => {
    const pays = [await payment(barclays, "2030-01-09", -10000), await payment(barclays, "2030-02-10", -20000), await payment(barclays, "2030-03-11", -30000)];
    await payment(starling, "2030-03-10", -30000, "internal_transfer");
    const rows = [...month(1), ...month(2), ...month(3), { type: "sent", at: "2030-04-01T08:00", amountMinor: 999, recipient: null } as const];

    expect(await importLemfiStatement(repo, rows)).toEqual({ transfers: 4, added: 4, alreadyRecorded: 0, matched: 3, linkedLater: 0, payeesLearned: 1 });
    const saved = await db.select().from(remittances);
    expect(saved.map((r) => r.fundingTransactionId).filter(Boolean).sort()).toEqual([...pays].sort());
    expect(saved.every((r) => r.source === "lemfi_statement" && r.receiveAmountMinor === null)).toBe(true);

    const [cat] = await db.select().from(categories).where(eq(categories.slug, "international-transfers"));
    const marked = await db.select().from(transactions).where(eq(transactions.kind, "remittance"));
    expect(marked.map((t) => t.id).sort()).toEqual([...pays].sort());
    expect(marked.every((t) => t.categoryId === cat!.id && t.kindSource === "provider")).toBe(true);

    const rules = await db.select().from(categoryRules).where(eq(categoryRules.merchantId, payee));
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ setKind: "remittance", categoryId: cat!.id, priority: 40, direction: "out" });

    expect(await importLemfiStatement(repo, rows)).toMatchObject({ added: 0, alreadyRecorded: 4, payeesLearned: 0 });
  });

  it("ties a transfer recorded earlier to a bank payment found later, filed under its purpose", async () => {
    await importLemfiStatement(repo, month(1));
    await db.update(remittances).set({ purpose: "home" });
    const pay = await payment(barclays, "2030-01-12", -10000);
    const taken = await payment(barclays, "2030-01-12", -20000);
    expect(await importLemfiStatement(repo, month(1))).toMatchObject({ added: 0, linkedLater: 1 });
    const [home] = await db.select().from(categories).where(eq(categories.slug, "international-transfers.home"));
    expect((await db.select().from(remittances))[0]!.fundingTransactionId).toBe(pay);
    expect((await db.select().from(transactions).where(eq(transactions.id, pay)))[0]).toMatchObject({ kind: "remittance", categoryId: home!.id });
    // A payment another transfer already has is never taken twice.
    expect(await repo.linkFunding([{ reference: "statement:none", fundingTransactionId: taken }])).toBe(0);
    expect(await importLemfiStatement(repo, month(1))).toMatchObject({ linkedLater: 0 });
  });

  it("drops an automatic own-account pair on the payment it links", async () => {
    const pay = await payment(barclays, "2030-01-10", -10000, "internal_transfer");
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    const other = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "m", type: "current", displayName: "Monzo" }).returning())[0]!.id;
    const arrived = await payment(other, "2030-01-08", 10000, "internal_transfer");
    await db.insert(transactionLinks).values({ fromTransactionId: pay, toTransactionId: arrived, linkType: "internal_transfer", confidence: "0.90", source: "rule" });
    await importLemfiStatement(repo, month(1));
    expect((await db.select().from(remittances))[0]!.fundingTransactionId).toBe(pay);
    expect(await db.select().from(transactionLinks)).toHaveLength(0);
    expect((await db.select().from(transactions).where(eq(transactions.id, arrived)))[0]!.kindSource).toBe("default");
  });

  it("leaves a kind you set by hand alone", async () => {
    const pay = await payment(barclays, "2030-01-10", -10000);
    await db.update(transactions).set({ kindSource: "user", kind: "bank_transfer_out" }).where(eq(transactions.id, pay));
    await importLemfiStatement(repo, month(1));
    const [t] = await db.select().from(transactions).where(eq(transactions.id, pay));
    expect(t!.kind).toBe("bank_transfer_out");
    expect((await db.select().from(remittances))[0]!.fundingTransactionId).toBe(pay);
  });

  it("files the bank payment by the purpose you gave the same recipient before", async () => {
    await db.insert(remittances).values({ sentAt: new Date("2029-12-01T12:00:00Z"), sendAmountMinor: 1, recipientName: "Example Person", purpose: "loan", source: "manual" });
    const pay = await payment(barclays, "2030-01-10", -10000);
    await importLemfiStatement(repo, month(1));
    const [loans] = await db.select().from(categories).where(eq(categories.slug, "international-transfers.loans"));
    const [t] = await db.select().from(transactions).where(eq(transactions.id, pay));
    expect(t).toMatchObject({ categoryId: loans!.id, categorySource: "user" });
    expect((await db.select().from(remittances).where(eq(remittances.fundingTransactionId, pay)))[0]!.purpose).toBe("loan");
  });
});
