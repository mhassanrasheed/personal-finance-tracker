import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCategorisationRepository } from "../../src/data/categorisation";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, categoryRules, connections, merchants, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransferRepository } from "../../src/data/transfers";
import { categoriseTransactions } from "../../src/domain/categorisation";
import { seedReferenceData } from "../../src/domain/reference-data";
import { linkTransfers } from "../../src/domain/transfers";
import { createTestDb } from "../helpers/db";

describe("DrizzleCategorisationRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleCategorisationRepository;
  let acc: string;
  let other: string;
  let slugId: (slug: string) => Promise<string>;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleCategorisationRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    acc = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "m", type: "current", displayName: "Monzo" }).returning())[0]!.id;
    const [c2] = await db.insert(connections).values({ institutionId: "barclays", integration: "file_import" }).returning();
    other = (await db.insert(accounts).values({ connectionId: c2!.id, externalId: "b", type: "current", displayName: "Barclays" }).returning())[0]!.id;
    slugId = async (slug) => (await db.select().from(categories).where(eq(categories.slug, slug)))[0]!.id;
  });

  let n = 0;
  async function tx(p: Partial<typeof transactions.$inferInsert> = {}) {
    n += 1;
    const [t] = await db
      .insert(transactions)
      .values({
        accountId: acc,
        externalId: `t${n}`,
        status: "booked",
        occurredAt: new Date("2030-01-01T12:00:00Z"),
        localDate: "2030-01-01",
        amountMinor: -450,
        currency: "GBP",
        descriptionRaw: "Example",
        description: "Example",
        fingerprint: `f${n}`,
        ...p,
      })
      .returning();
    return t!.id;
  }
  const get = async (id: string) => (await db.select().from(transactions).where(eq(transactions.id, id)))[0]!;

  it("categorises new rows, creates merchants, and leaves your own choices alone", async () => {
    const tesco = await tx({ description: "TESCO STORES 3291" });
    const mystery = await tx({ description: "Mystery Shop 12" });
    const mine = await tx({ description: "TESCO STORES 1", categoryId: await slugId("shopping"), categorySource: "user", needsReview: false });

    expect(await categoriseTransactions(repo)).toEqual({ checked: 2, needsReview: 1 });
    expect(await get(tesco)).toMatchObject({ categoryId: await slugId("groceries"), categorySource: "rule", needsReview: false });
    expect(await get(mystery)).toMatchObject({ categoryId: await slugId("other"), categorySource: "default", needsReview: true });
    expect((await get(mine)).categoryId).toBe(await slugId("shopping"));
    expect((await db.select().from(merchants)).map((m) => m.normalisedKey).sort()).toEqual(["mystery shop", "tesco"]);
    expect(await categoriseTransactions(repo)).toEqual({ checked: 0, needsReview: 0 });
  });

  it("learns a merchant's usual category from your choices", async () => {
    const shopping = await slugId("shopping");
    const [m] = await db.insert(merchants).values({ normalisedKey: "corner shop", displayName: "Corner Shop" }).returning();
    for (let i = 0; i < 3; i++) await tx({ description: "Corner Shop", merchantId: m!.id, categoryId: shopping, categorySource: "user" });
    const fresh = await tx({ description: "CORNER SHOP 9" });
    await categoriseTransactions(repo);
    expect(await get(fresh)).toMatchObject({ categoryId: shopping, merchantId: m!.id });
  });

  it("applies rules in priority order and counts their hits", async () => {
    const bills = await slugId("bills");
    const shopping = await slugId("shopping");
    const [r1] = await db.insert(categoryRules).values({ matchType: "description_contains", pattern: "gym", categoryId: bills, priority: 10, source: "user" }).returning();
    await db.insert(categoryRules).values({ matchType: "description_contains", pattern: "gym", categoryId: shopping, priority: 100, source: "rule" });
    const id = await tx({ description: "PureGym Monthly" });
    await categoriseTransactions(repo);
    expect(await get(id)).toMatchObject({ categoryId: bills, categoryRuleId: r1!.id });
    expect((await db.select().from(categoryRules).where(eq(categoryRules.id, r1!.id)))[0]!.hitCount).toBe(1);
  });

  it("works the category out again when pairing changes a transfer's kind", async () => {
    const out = await tx({ description: "A Payment", amountMinor: -5000, kind: "bank_transfer_out", kindSource: "rule" });
    await tx({ accountId: other, description: "From Monzo", amountMinor: 5000, kind: "internal_transfer", kindSource: "rule" });
    await categoriseTransactions(repo);
    expect((await get(out)).categoryId).toBe(await slugId("other"));
    await linkTransfers(new DrizzleTransferRepository(db));
    await categoriseTransactions(repo);
    expect(await get(out)).toMatchObject({ kind: "internal_transfer", categoryId: await slugId("transfers"), needsReview: false });
  });
});
