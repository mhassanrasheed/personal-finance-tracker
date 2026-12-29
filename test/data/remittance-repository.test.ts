import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, remittances, transactions } from "../../src/data/db/schema";
import { DrizzleLemfiImportRepository, DrizzleRemittanceRepository } from "../../src/data/remittances";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { seedReferenceData } from "../../src/domain/reference-data";
import { editRemittance, fillRemittances, importLemfiStatement, type LemfiStatementRow, recordRemittance, RemittanceInputError, type RemittanceInput } from "../../src/domain/remittances";
import { createTestDb } from "../helpers/db";

describe("DrizzleRemittanceRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleRemittanceRepository;
  let acc: string;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleRemittanceRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    acc = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "c", type: "current", displayName: "Current" }).returning())[0]!.id;
  });

  let n = 0;
  async function payment(localDate: string, amountMinor: number, kind: "remittance" | "card_purchase" = "remittance") {
    n += 1;
    const [t] = await db
      .insert(transactions)
      .values({
        accountId: acc,
        externalId: `t${n}`,
        status: "booked",
        occurredAt: new Date(`${localDate}T12:00:00Z`),
        localDate,
        amountMinor,
        currency: "GBP",
        description: "EXAMPLE TRANSFER SERVICE",
        descriptionRaw: "EXAMPLE TRANSFER SERVICE",
        fingerprint: `f${n}`,
        kind,
      })
      .returning();
    return t!.id;
  }

  const input = (p: Partial<RemittanceInput> = {}): RemittanceInput => ({
    sentOn: "2030-03-31",
    sendAmountMinor: 49801,
    feeMinor: 199,
    receiveAmountMinor: 18_500_000,
    receiveCurrency: "PKR",
    recipientName: "Example Person",
    purpose: "home",
    reference: null,
    notes: null,
    fundingTransactionId: null,
    ...p,
  });

  it("lists waiting LemFi payments, then ties a hand-entered remittance to its payment", async () => {
    const pay = await payment("2030-03-30", -50000);
    await payment("2030-03-30", -50000, "card_purchase");
    await payment("2030-03-30", 50000); // money in: not a payment
    expect((await repo.waitingPayments()).map((w) => [w.transactionId, w.paidMinor, w.account])).toEqual([[pay, 50000, "Current"]]);

    // 31 March 2030 is after the clock change: the day must not move.
    const { id, linked } = await recordRemittance(repo, input());
    expect(linked).toBe(true);
    expect(await repo.waitingPayments()).toEqual([]);
    const [r] = await repo.list();
    expect(r).toMatchObject({ id, sentOn: "2030-03-31", fundingTransactionId: pay, fundingAccount: "Current", receiveAmountMinor: 18_500_000 });

    expect(await repo.remove(id)).toBe(true);
    expect(await repo.waitingPayments()).toHaveLength(1);
  });

  it("refuses a second remittance with the same reference", async () => {
    await repo.create(input({ reference: "REF-1" }));
    await expect(repo.create(input({ reference: "REF-1" }))).rejects.toThrow(RemittanceInputError);
  });

  it("sets the purpose of one transfer or every transfer to the same person, and files their bank payments", async () => {
    const pay = await payment("2030-03-30", -50000);
    const first = (await recordRemittance(repo, input())).id;
    const second = await repo.create(input({ sentOn: "2030-04-30", recipientName: "EXAMPLE PERSON" }));
    const other = await repo.create(input({ sentOn: "2030-05-30", recipientName: "Someone Else" }));

    expect(await repo.setPurpose(first, "loan", false)).toBe(1);
    expect(await repo.setPurpose(second, "friends", true)).toBe(2);
    const purposes = Object.fromEntries((await repo.list()).map((r) => [r.id, r.purpose]));
    expect(purposes).toEqual({ [first]: "friends", [second]: "friends", [other]: "home" });

    const [t] = await db.select().from(transactions).where(eq(transactions.id, pay));
    const [friends] = await db.select().from(categories).where(eq(categories.slug, "international-transfers.friends"));
    expect(t).toMatchObject({ categoryId: friends!.id, categorySource: "user", needsReview: false });
    expect(await repo.setPurpose("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "home", true)).toBe(0);
  });

  it("keeps what you entered, the bank payment and the purpose when a statement is imported again", async () => {
    const pay = await payment("2030-03-10", -50000);
    const statement: LemfiStatementRow[] = [
      { type: "top_up", at: "2030-03-10T10:00", amountMinor: 50000, bank: null, last4: null },
      { type: "sent", at: "2030-03-10T10:01", amountMinor: 50000, recipient: "Example Person" },
      { type: "sent", at: "2030-03-20T10:01", amountMinor: 20000, recipient: "Example Person" },
    ];
    const imports = new DrizzleLemfiImportRepository(db);
    await importLemfiStatement(imports, statement);
    const [second, first] = await repo.list();
    await repo.setPurpose(first!.id, "loan", false);

    await editRemittance(repo, first!.id, { fee: "1.99", received: "185000" }, "2030-12-31");
    expect(await fillRemittances(repo, [{ id: first!.id, received: "1", fee: "" }, { id: second!.id, received: "74000", fee: "" }], "2030-12-31")).toBe(1);
    const after = await repo.list();
    expect(after).toEqual([
      { ...second!, receiveAmountMinor: 7_400_000 },
      { ...first!, sendAmountMinor: 49801, feeMinor: 199, receiveAmountMinor: 18_500_000, purpose: "loan", fundingTransactionId: pay },
    ]);
    expect((await db.select({ rate: remittances.fxRate }).from(remittances)).map((r) => r.rate).sort()).toEqual(["370.000000", "371.478484"]);

    expect(await importLemfiStatement(imports, statement)).toMatchObject({ added: 0, alreadyRecorded: 2 });
    expect(await repo.list()).toEqual(after);
  });

  it("won't overwrite rupees entered since, take another transfer's reference, or change one that's gone", async () => {
    const id = await repo.create(input());
    expect(await repo.fill([{ id, sendAmountMinor: 1, feeMinor: 0, receiveAmountMinor: 1 }])).toBe(0);
    const other = await repo.create(input({ reference: "REF-1", receiveAmountMinor: null }));
    await expect(repo.update(id, input({ reference: "REF-1" }))).rejects.toThrow(RemittanceInputError);
    expect(await repo.remove(other)).toBe(true);
    expect(await repo.update(other, input())).toBe(false);
  });
});
