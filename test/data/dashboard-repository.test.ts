import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleDashboardRepository } from "../../src/data/dashboard";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleDashboardRepository (PGlite)", () => {
  let db: Database;
  let shown: string;
  let hidden: string;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    shown = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "a", type: "current", displayName: "Current" }).returning())[0]!.id;
    hidden = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "h", type: "current", displayName: "Old", isHidden: true }).returning())[0]!.id;
  });

  let n = 0;
  async function tx(accountId: string, localDate: string, amountMinor: number, slug: string | null, extra: Partial<typeof transactions.$inferInsert> = {}) {
    n += 1;
    const categoryId = slug ? (await db.select().from(categories).where(eq(categories.slug, slug)))[0]!.id : null;
    const [t] = await db
      .insert(transactions)
      .values({ accountId, externalId: `t${n}`, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor, currency: "GBP", description: "EXAMPLE", descriptionRaw: "EXAMPLE", fingerprint: `f${n}`, kind: "card_purchase", categoryId, ...extra })
      .returning();
    return t!.id;
  }

  it("rolls children up to their top-level category and leaves out hidden, replaced and reversed rows", async () => {
    await tx(shown, "2030-03-01", -1200, "eating-out.coffee");
    await tx(shown, "2030-03-02", -800, null);
    await tx(shown, "2030-03-03", -500, "groceries", { status: "reversed" });
    const old = await tx(shown, "2030-03-04", -900, "groceries");
    const newer = await tx(shown, "2030-03-04", -900, "groceries");
    await db.update(transactions).set({ supersededById: newer }).where(eq(transactions.id, old));
    await tx(hidden, "2030-03-05", -100, "groceries");
    await tx(shown, "2030-04-01", -100, "groceries");

    const rows = await new DrizzleDashboardRepository(db).rowsBetween("2030-03-01", "2030-03-31");
    const [eatingOut] = await db.select().from(categories).where(eq(categories.slug, "eating-out"));
    expect(rows.map((r) => [r.localDate, r.amountMinor, r.categoryName, r.categoryIsSpending]).sort()).toEqual([
      ["2030-03-01", -1200, "Restaurants and takeaways", true],
      ["2030-03-02", -800, null, null],
      ["2030-03-04", -900, "Groceries", true],
    ]);
    expect(rows.find((r) => r.amountMinor === -1200)!.categoryId).toBe(eatingOut!.id);
    expect(rows.find((r) => r.amountMinor === -1200)).toMatchObject({ categorySlug: "eating-out", categoryLeafSlug: "eating-out.coffee" });
  });

  it("counts rows still to review", async () => {
    const repo = new DrizzleDashboardRepository(db);
    await tx(shown, "2030-03-01", -100, "other", { needsReview: true });
    await tx(shown, "2030-03-01", -100, "other", { needsReview: true, status: "reversed" });
    await tx(shown, "2030-03-01", -100, "groceries", { needsReview: false });
    expect(await repo.reviewCount()).toBe(1);
  });
});
