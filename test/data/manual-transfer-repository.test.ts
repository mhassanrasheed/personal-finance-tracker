import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, transactionLinks, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleManualTransferRepository, DrizzleTransferRepository } from "../../src/data/transfers";
import { seedReferenceData } from "../../src/domain/reference-data";
import { linkByHand, linkTransfers, listUnmatchedTransfers, markOtherSideUntracked } from "../../src/domain/transfers";
import { createTestDb } from "../helpers/db";

describe("DrizzleManualTransferRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleManualTransferRepository;
  let current: string;
  let amex: string;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleManualTransferRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    current = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "c", type: "current", displayName: "Current" }).returning())[0]!.id;
    amex = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "a", type: "credit_card", isLiability: true, displayName: "Card" }).returning())[0]!.id;
  });

  let n = 0;
  async function tx(p: Partial<typeof transactions.$inferInsert> = {}) {
    n += 1;
    const other = (await db.select().from(categories).where(eq(categories.slug, "other")))[0]!.id;
    const [t] = await db
      .insert(transactions)
      .values({
        accountId: current,
        externalId: `t${n}`,
        status: "booked",
        occurredAt: new Date("2030-01-01T12:00:00Z"),
        localDate: "2030-01-01",
        amountMinor: -10000,
        currency: "GBP",
        description: `EXAMPLE ${n}`,
        descriptionRaw: `EXAMPLE ${n}`,
        fingerprint: `f${n}`,
        kind: "card_repayment",
        categoryId: other,
        categorySource: "default",
        ...p,
      })
      .returning();
    return t!;
  }
  const row = async (id: string) => (await db.select().from(transactions).where(eq(transactions.id, id)))[0]!;

  it("links two rows by hand, as yours, and the automatic matcher leaves them alone", async () => {
    // 6 days apart: too far for the automatic matcher.
    const out = await tx({ localDate: "2030-01-01" });
    const inn = await tx({ accountId: amex, amountMinor: 10000, localDate: "2030-01-07", kind: "other" });
    expect((await linkTransfers(new DrizzleTransferRepository(db))).linked).toBe(0);

    const [u] = await listUnmatchedTransfers(repo);
    expect(u!.row.id).toBe(out.id);
    expect(u!.suggestions.map((s) => s.id)).toEqual([inn.id]);

    await linkByHand(repo, out.id, inn.id);
    const [link] = await db.select().from(transactionLinks);
    expect(link).toMatchObject({ fromTransactionId: out.id, toTransactionId: inn.id, linkType: "card_repayment", source: "user" });
    expect(await row(inn.id)).toMatchObject({ kind: "card_repayment", kindSource: "user", categoryId: null });
    expect(await listUnmatchedTransfers(repo)).toEqual([]);

    const [recent] = await repo.recentManualLinks(10);
    expect(recent).toMatchObject({ linkId: link!.id, fromAccount: "Current", toAccount: "Card", amountMinor: -10000 });

    expect(await repo.removeManualLink(link!.id)).toBe(true);
    // Both sides are now repayments with no other side, so both come back to be linked again.
    expect((await listUnmatchedTransfers(repo)).map((x) => x.row.id)).toEqual([inn.id, out.id]);
    expect((await linkTransfers(new DrizzleTransferRepository(db))).linked).toBe(0);
  });

  it("marks a transfer whose other side isn't tracked, and won't remove automatic links", async () => {
    const lone = await tx();
    await markOtherSideUntracked(repo, lone.id);
    const [link] = await db.select().from(transactionLinks);
    expect(link).toMatchObject({ fromTransactionId: lone.id, toTransactionId: null, source: "user" });
    expect((await repo.recentManualLinks(10))[0]).toMatchObject({ toAccount: null });
    expect(await listUnmatchedTransfers(repo)).toEqual([]);

    await db.update(transactionLinks).set({ source: "rule" });
    expect(await repo.removeManualLink(link!.id)).toBe(false);
  });
});
