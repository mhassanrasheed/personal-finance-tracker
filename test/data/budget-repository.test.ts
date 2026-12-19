import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleBudgetRepository } from "../../src/data/budgets";
import type { Database } from "../../src/data/db/client";
import { budgets, categories } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DEFAULT_CATEGORIES, seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleBudgetRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleBudgetRepository;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleBudgetRepository(db);
  });

  const idOf = async (slug: string) => (await db.select().from(categories).where(eq(categories.slug, slug)))[0]!.id;
  const limitOf = async (id: string) => (await repo.categories()).find((c) => c.id === id)?.limitMinor;

  it("lists the top-level spending categories in order, without limits at first", async () => {
    const list = await repo.categories();
    expect(list.map((c) => c.name)).toEqual(DEFAULT_CATEGORIES.filter((c) => c.isSpending).map((c) => c.name));
    expect(list.every((c) => c.limitMinor === null)).toBe(true);
  });

  it("sets, changes and removes a limit, keeping one row per category", async () => {
    const groceries = await idOf("groceries");
    expect(await repo.setLimit(groceries, 20000)).toBe(true);
    expect(await repo.setLimit(groceries, 25000)).toBe(true);
    expect(await limitOf(groceries)).toBe(25000);
    expect(await db.select().from(budgets)).toHaveLength(1);
    await repo.removeLimit(groceries);
    expect(await limitOf(groceries)).toBeNull();
  });

  it("refuses children, categories that aren't spending, archived and unknown ones", async () => {
    const shopping = await idOf("shopping");
    await db.update(categories).set({ archivedAt: new Date() }).where(eq(categories.id, shopping));
    for (const id of [await idOf("eating-out.coffee"), await idOf("income"), shopping, "00000000-0000-4000-8000-000000000000"]) {
      expect(await repo.setLimit(id, 1000)).toBe(false);
    }
    expect(await db.select().from(budgets)).toHaveLength(0);
    expect((await repo.categories()).some((c) => c.id === shopping)).toBe(false);
  });

  it("leaves a limit set for one month alone", async () => {
    const groceries = await idOf("groceries");
    await db.insert(budgets).values({ categoryId: groceries, month: "2030-03-01", amountMinor: 99900 });
    expect(await limitOf(groceries)).toBeNull();
    await repo.setLimit(groceries, 20000);
    await repo.removeLimit(groceries);
    expect((await db.select().from(budgets)).map((b) => b.amountMinor)).toEqual([99900]);
  });
});
