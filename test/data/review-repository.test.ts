import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCategorisationRepository } from "../../src/data/categorisation";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, categoryRules, connections, merchants, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleReviewRepository } from "../../src/data/review";
import { categoriseTransactions } from "../../src/domain/categorisation";
import { seedReferenceData } from "../../src/domain/reference-data";
import { groupForReview, resolveReviewGroup } from "../../src/domain/review";
import { createTestDb } from "../helpers/db";

describe("DrizzleReviewRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleReviewRepository;
  let acc: string;
  let slugId: (slug: string) => Promise<string>;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleReviewRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    acc = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "m", type: "current", displayName: "Monzo" }).returning())[0]!.id;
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

  it("lists open review rows with shop and account names", async () => {
    const [m] = await db.insert(merchants).values({ normalisedKey: "corner shop", displayName: "Corner Shop" }).returning();
    await tx({ merchantId: m!.id, description: "CORNER SHOP 1" });
    await tx({ merchantId: m!.id, description: "CORNER SHOP 2", status: "reversed" });
    await tx({ description: "Reviewed", needsReview: false });
    const rows = await repo.listReviewRows(100);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ merchantName: "Corner Shop", account: "Monzo", kind: "other" });
    expect(groupForReview(rows)[0]!.name).toBe("Corner Shop");
  });

  it("files a shop group by hand, saves a rule and re-files the shop's other rows", async () => {
    const other = await slugId("other");
    const coffee = await slugId("eating-out.coffee");
    const [m] = await db.insert(merchants).values({ normalisedKey: "bean bar", displayName: "Bean Bar" }).returning();
    const a = await tx({ merchantId: m!.id, description: "BEAN BAR", categoryId: other, categorySource: "default" });
    const b = await tx({ merchantId: m!.id, description: "BEAN BAR", categoryId: other, categorySource: "default" });
    // Filed automatically earlier (not flagged), so it isn't in the group, but the rule re-files it.
    const c = await tx({ merchantId: m!.id, description: "BEAN BAR", categoryId: other, categorySource: "provider", needsReview: false });
    const mine = await tx({ merchantId: m!.id, description: "BEAN BAR", categoryId: await slugId("shopping"), categorySource: "user", needsReview: false });

    const r = await resolveReviewGroup(repo, { group: { merchantId: m!.id }, categoryId: coffee, kind: null, remember: true });
    expect(r).toEqual({ updated: 2, ruleSaved: true });
    await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: true });

    for (const id of [a, b]) expect(await get(id)).toMatchObject({ categoryId: coffee, categorySource: "user", needsReview: false, kind: "bank_transfer_out" });
    expect(await get(c)).toMatchObject({ categoryId: coffee, categorySource: "rule", needsReview: false });
    expect((await get(mine)).categoryId).toBe(await slugId("shopping"));
    expect((await db.select().from(merchants).where(eq(merchants.id, m!.id)))[0]!.defaultCategoryId).toBe(coffee);
    expect(await repo.listReviewRows(100)).toEqual([]);
  });

  it("keeps one rule per shop and sets the kind when you change it", async () => {
    const [m] = await db.insert(merchants).values({ normalisedKey: "gym", displayName: "Gym" }).returning();
    const id = await tx({ merchantId: m!.id });
    await repo.upsertMerchantRule(m!.id, await slugId("shopping"), null);
    await repo.upsertMerchantRule(m!.id, await slugId("entertainment"), "direct_debit");
    const rules = await db.select().from(categoryRules).where(eq(categoryRules.merchantId, m!.id));
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ categoryId: await slugId("entertainment"), setKind: "direct_debit", source: "user", priority: 10 });

    await repo.setByHand([id], await slugId("entertainment"), "direct_debit");
    expect(await get(id)).toMatchObject({ kind: "direct_debit", kindSource: "user", categorySource: "user" });
    expect(await repo.categoryExists(await slugId("entertainment"))).toBe(true);
    expect(await repo.categoryExists("00000000-0000-4000-8000-000000000000")).toBe(false);
  });

  it("finds a transaction's shop, and null for an unknown transaction", async () => {
    const [m] = await db.insert(merchants).values({ normalisedKey: "example shop", displayName: "Example Shop" }).returning();
    const withShop = await tx({ merchantId: m!.id });
    const noShop = await tx();
    expect(await repo.merchantOfTransaction(withShop)).toEqual({ merchantId: m!.id });
    expect(await repo.merchantOfTransaction(noShop)).toEqual({ merchantId: null });
    expect(await repo.merchantOfTransaction("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab")).toBeNull();
  });

  it("offers categories with their parent names", async () => {
    const opts = await repo.categoryOptions();
    expect(opts.find((o) => o.slug === "eating-out.coffee")).toMatchObject({ parentName: "Restaurants and takeaways" });
    expect(opts.find((o) => o.slug === "groceries")?.parentName).toBeNull();
  });
});
