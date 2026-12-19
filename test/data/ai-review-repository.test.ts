import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCategorisationRepository } from "../../src/data/categorisation";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, categoryRules, connections, merchants, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleAiReviewRepository, DrizzleReviewRepository } from "../../src/data/review";
import { AI_RULE_PRIORITY, categoriseTransactions } from "../../src/domain/categorisation";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleAiReviewRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleAiReviewRepository;
  let acc: string;
  let slugId: (slug: string) => Promise<string>;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleAiReviewRepository(db);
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
        description: `EXAMPLE ${n}`,
        descriptionRaw: `EXAMPLE ${n}`,
        fingerprint: `f${n}`,
        kind: "card_purchase",
        categoryId: await slugId("other"),
        categorySource: "default",
        needsReview: true,
        ...p,
      })
      .returning();
    return t!;
  }
  const row = async (id: string) => (await db.select().from(transactions).where(eq(transactions.id, id)))[0]!;

  it("exports open review rows only, not ones the assistant already answered", async () => {
    const open = await tx();
    await tx({ needsReview: false });
    await tx({ categorySource: "ai_review" });
    await tx({ status: "reversed" });
    const rows = await repo.rowsToReview(100);
    expect(rows.map((r) => r.id)).toEqual([open.id]);
    expect(rows[0]).toMatchObject({ account: "Monzo", currency: "GBP", kind: "card_purchase" });
    const cats = await repo.categories();
    expect(cats.find((c) => c.slug === "subscriptions")).toMatchObject({ parentSlug: null });
    expect(cats.some((c) => c.parentSlug !== null)).toBe(true);
  });

  it("applies answers as AI review, never over a row you filed", async () => {
    const a = await tx();
    const mine = await tx({ categorySource: "user", kindSource: "user", needsReview: false });
    const subs = await slugId("subscriptions");
    await repo.applyAnswers([
      { id: a.id, categoryId: subs, kind: "direct_debit", needsReview: false },
      { id: mine.id, categoryId: subs, kind: "direct_debit", needsReview: false },
    ]);
    expect(await row(a.id)).toMatchObject({ categoryId: subs, categorySource: "ai_review", needsReview: false, kind: "direct_debit", kindSource: "ai_review" });
    expect(await row(mine.id)).toMatchObject({ categorySource: "user", kind: "card_purchase" });
    expect((await repo.targets([a.id, mine.id])).find((t) => t.id === mine.id)?.setByHand).toBe(true);
  });

  it("saves one AI rule per shop, keeps your own rule, and the categoriser uses it", async () => {
    const [m] = await db.insert(merchants).values({ normalisedKey: "example shop", displayName: "Example Shop" }).returning();
    const subs = await slugId("subscriptions");
    expect(await repo.saveShopRule(m!.id, await slugId("other"))).toBe(true);
    expect(await repo.saveShopRule(m!.id, subs)).toBe(true);
    const rules = await db.select().from(categoryRules).where(eq(categoryRules.merchantId, m!.id));
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({ categoryId: subs, source: "ai_review", priority: AI_RULE_PRIORITY });

    const later = await tx({ merchantId: m!.id, categoryId: null, categorySource: "default" });
    await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: true });
    expect(await row(later.id)).toMatchObject({ categoryId: subs, categorySource: "rule" });

    await new DrizzleReviewRepository(db).upsertMerchantRule(m!.id, await slugId("other"), null);
    expect(await repo.saveShopRule(m!.id, subs)).toBe(false);
  });
});
