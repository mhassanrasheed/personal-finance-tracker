import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleBudgetRepository } from "../../src/data/budgets";
import { DrizzleCategoryRepository } from "../../src/data/categories";
import type { Database } from "../../src/data/db/client";
import { accounts, budgets, categories, categoryRules, connections, merchants, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransactionQueryRepository } from "../../src/data/repositories/drizzle-transaction-query-repository";
import { DrizzleReviewRepository } from "../../src/data/review";
import { addCategory, deleteCategory, renameCategory } from "../../src/domain/categories";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleCategoryRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleCategoryRepository;
  let acc: string;
  const named = async (name: string) => (await repo.list()).find((c) => c.name === name)!;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleCategoryRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    acc = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "m", type: "current", displayName: "Monzo" }).returning())[0]!.id;
  });

  const tx = async (p: Partial<typeof transactions.$inferInsert>) =>
    (
      await db
        .insert(transactions)
        .values({ accountId: acc, externalId: "t1", status: "booked", occurredAt: new Date("2030-01-01T12:00:00Z"), localDate: "2030-01-01", amountMinor: -450, currency: "GBP", descriptionRaw: "VET", description: "VET", fingerprint: "f1", ...p })
        .returning()
    )[0]!.id;

  it("adds one that budgets and pickers offer, and seeding again keeps it and any new name", async () => {
    await addCategory(repo, { name: "Pets", parentId: null });
    await renameCategory(repo, (await named("Groceries")).id, "Food shop");
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    expect(await named("Pets")).toMatchObject({ slug: "own-pets", isSystem: false, isSpending: true });
    expect(await named("Food shop")).toMatchObject({ slug: "groceries" });
    expect((await new DrizzleBudgetRepository(db).categories()).map((c) => c.name)).toContain("Pets");
    expect((await new DrizzleTransactionQueryRepository(db).categories()).map((c) => c.label)).toContain("Pets");
  });

  it("moves payments, rules and learned shops when one is deleted, and drops its budget", async () => {
    await addCategory(repo, { name: "Pets", parentId: null });
    const pets = await named("Pets");
    const health = await named("Healthcare");
    const [shop] = await db.insert(merchants).values({ normalisedKey: "vet", displayName: "Vet" }).returning();
    await new DrizzleReviewRepository(db).upsertMerchantRule(shop!.id, pets.id, null);
    const id = await tx({ categoryId: pets.id, categorySource: "user", needsReview: false });
    await new DrizzleBudgetRepository(db).setLimit(pets.id, 5000);
    expect(await named("Pets")).toMatchObject({ payments: 1, hasLimit: true });

    expect(await deleteCategory(repo, pets.id, health.id)).toMatchObject({ payments: 1, movedTo: "Healthcare" });
    expect((await db.select().from(transactions).where(eq(transactions.id, id)))[0]).toMatchObject({ categoryId: health.id, categorySource: "user" });
    expect((await db.select().from(categoryRules))[0]!.categoryId).toBe(health.id);
    expect((await db.select().from(merchants))[0]!.defaultCategoryId).toBe(health.id);
    expect(await db.select().from(budgets)).toEqual([]);
    expect(await db.select().from(categories).where(eq(categories.id, pets.id))).toEqual([]);
  });

  it("never deletes one of the app's own", async () => {
    expect(await repo.remove((await named("Travel")).id, (await named("Other")).id)).toBe(false);
    expect(await named("Travel")).toBeDefined();
  });

  it("saves, finds and removes a note on a payment", async () => {
    const query = new DrizzleTransactionQueryRepository(db);
    const id = await tx({});
    expect(await query.saveNote(id, "Booster for the cat")).toBe(true);
    const found = await query.list({ search: "booster", page: 1 }, 50, 0);
    expect(found.items).toMatchObject([{ id, note: "Booster for the cat", filedBy: { by: "nothing" } }]);
    await query.saveNote(id, null);
    expect((await query.list({ search: "booster", page: 1 }, 50, 0)).total).toBe(0);
    expect(await query.saveNote("00000000-0000-4000-8000-000000000000", "x")).toBe(false);
  });
});
