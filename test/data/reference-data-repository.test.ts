import { eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { categories, institutions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { countCategories, DEFAULT_CATEGORIES, seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

const expectedCategories = countCategories(DEFAULT_CATEGORIES);

describe("DrizzleReferenceDataRepository (on real Postgres via PGlite)", () => {
  let db: Database;
  let repo: DrizzleReferenceDataRepository;

  beforeAll(async () => {
    ({ db } = await createTestDb());
    repo = new DrizzleReferenceDataRepository(db);
  });

  it("creates the institutions and the full category tree", async () => {
    expect(await seedReferenceData(repo)).toEqual({ institutions: 5, categories: expectedCategories });
    expect(await db.select().from(institutions)).toHaveLength(5);
    expect(await db.select().from(categories)).toHaveLength(expectedCategories);
  });

  it("is safe to run again without duplicating anything", async () => {
    await seedReferenceData(repo);
    await seedReferenceData(repo);
    expect(await db.select().from(institutions)).toHaveLength(5);
    expect(await db.select().from(categories)).toHaveLength(expectedCategories);
  });

  it("links children to their parent and inherits the spending flag", async () => {
    const [parent] = await db.select().from(categories).where(eq(categories.slug, "international-transfers"));
    const [child] = await db.select().from(categories).where(eq(categories.slug, "international-transfers.family"));
    expect(child!.parentId).toBe(parent!.id);
    expect(parent!.isSpending).toBe(false);
    expect(child!.isSpending).toBe(false);
    expect(await db.select().from(categories).where(isNull(categories.parentId))).toHaveLength(DEFAULT_CATEGORIES.length);
  });

  it("keeps a category name the user changed", async () => {
    await db.update(categories).set({ name: "Food shop" }).where(eq(categories.slug, "groceries"));
    await seedReferenceData(repo);
    const [row] = await db.select().from(categories).where(eq(categories.slug, "groceries"));
    expect(row!.name).toBe("Food shop");
  });
});
