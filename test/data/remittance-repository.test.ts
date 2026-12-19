import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, transactions } from "../../src/data/db/schema";
import { DrizzleRemittanceRepository } from "../../src/data/remittances";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { seedReferenceData } from "../../src/domain/reference-data";
import { recordRemittance, RemittanceInputError, type RemittanceInput } from "../../src/domain/remittances";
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
});
