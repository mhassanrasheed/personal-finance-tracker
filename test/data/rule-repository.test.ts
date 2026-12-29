import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCategorisationRepository, DrizzleRuleRepository } from "../../src/data/categorisation";
import { DrizzleClassificationRepository } from "../../src/data/classification";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, categoryRules, connections, merchants, remittances, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransactionQueryRepository } from "../../src/data/repositories/drizzle-transaction-query-repository";
import { DrizzleAiReviewRepository, DrizzleReviewRepository } from "../../src/data/review";
import { categoriseTransactions } from "../../src/domain/categorisation";
import { classifyTransactions } from "../../src/domain/classification";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleRuleRepository (PGlite)", () => {
  let db: Database;
  let rules: DrizzleRuleRepository;
  let acc: string;
  let shop: string;
  let n = 0;
  const slugId = async (slug: string) => (await db.select().from(categories).where(eq(categories.slug, slug)))[0]!.id;
  const get = async (id: string) => (await db.select().from(transactions).where(eq(transactions.id, id)))[0]!;
  const categorise = (redo = false) => categoriseTransactions(new DrizzleCategorisationRepository(db), { redo });

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    rules = new DrizzleRuleRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    acc = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "m", type: "current", displayName: "Monzo" }).returning())[0]!.id;
    shop = (await db.insert(merchants).values({ normalisedKey: "bean bar", displayName: "Bean Bar" }).returning())[0]!.id;
  });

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
        descriptionRaw: "BEAN BAR",
        description: "BEAN BAR",
        fingerprint: `f${n}`,
        merchantId: shop,
        kind: "card_purchase",
        kindSource: "rule",
        ...p,
      })
      .returning();
    return t!.id;
  }
  const yourRule = async (slug: string, kind: Parameters<DrizzleReviewRepository["upsertMerchantRule"]>[2] = null) => {
    await new DrizzleReviewRepository(db).upsertMerchantRule(shop, await slugId(slug), kind);
    return (await db.select().from(categoryRules).where(eq(categoryRules.source, "user")))[0]!.id;
  };

  it("lists each rule with its shop, category, maker and the payments it files now", async () => {
    const id = await yourRule("eating-out.coffee");
    await tx();
    await tx();
    await tx({ status: "reversed" });
    await categorise();
    expect(await rules.listRules()).toEqual([
      expect.objectContaining({ id, matchType: "merchant", matches: "Bean Bar", category: "Restaurants and takeaways › Coffee and snacks", maker: "you", isEnabled: true, payments: 2 }),
    ]);
    const query = new DrizzleTransactionQueryRepository(db);
    const page = await query.list({ ruleId: id, page: 1 }, 50, 0);
    expect(page.total).toBe(2);
    expect(page.items[0]!.filedBy).toEqual({ by: "rule", ruleId: id, name: "Bean Bar", maker: "you" });
  });

  it("deletes a rule, files its payments again and keeps what was chosen by hand", async () => {
    const id = await yourRule("eating-out.coffee");
    const auto = await tx();
    const mine = await tx({ categoryId: await slugId("shopping"), categorySource: "user", needsReview: false });
    await categorise();
    expect((await get(auto)).categoryRuleId).toBe(id);

    expect(await rules.deleteRule(id)).toEqual([auto]);
    await categorise();
    // The shop's default category went too, or it would be filed the same way again.
    expect(await get(auto)).toMatchObject({ categoryId: await slugId("other"), needsReview: true, categoryRuleId: null });
    expect(await get(mine)).toMatchObject({ categoryId: await slugId("shopping"), categorySource: "user" });
    expect(await rules.countInReview([auto, mine])).toBe(1);
    expect(await rules.listRules()).toEqual([]);
    expect(await rules.deleteRule(id)).toBeNull();
  });

  it("falls back to an AI review rule for the same shop", async () => {
    await new DrizzleAiReviewRepository(db).saveShopRule(shop, await slugId("shopping"));
    const id = await yourRule("eating-out.coffee");
    const t = await tx();
    await categorise();
    await rules.deleteRule(id);
    await categorise();
    expect((await get(t)).categoryId).toBe(await slugId("shopping"));
    expect(await rules.listRules()).toMatchObject([{ maker: "ai", payments: 1 }]);
  });

  it("takes back a type the rule set, but not one you or a LemFi record set", async () => {
    const id = await yourRule("international-transfers", "remittance");
    const auto = await tx();
    const typed = await tx({ kindSource: "user", kind: "direct_debit" });
    const recorded = await tx();
    await db.insert(remittances).values({ fundingTransactionId: recorded, sentAt: new Date("2030-01-01T12:00:00Z"), sendAmountMinor: 450, source: "manual" });
    await categorise();
    expect((await get(auto)).kind).toBe("remittance");
    await rules.deleteRule(id);
    expect(await get(auto)).toMatchObject({ kind: "other", kindSource: "default", categoryId: null });
    expect((await get(typed)).kind).toBe("direct_debit");
    expect((await get(recorded)).kind).toBe("remittance");
    await classifyTransactions(new DrizzleClassificationRepository(db));
    await categorise();
    expect((await get(auto)).kind).not.toBe("remittance");
  });

  it("turns a rule off and on, keeping it", async () => {
    const id = await yourRule("eating-out.coffee");
    await db.update(merchants).set({ defaultCategoryId: null });
    const t = await tx();
    await categorise();
    expect(await rules.turnOffRule(id)).toEqual([t]);
    await categorise();
    expect((await get(t)).categoryId).toBe(await slugId("other"));
    expect(await rules.listRules()).toMatchObject([{ isEnabled: false, payments: 0 }]);
    expect(await rules.turnOnRule(id)).toBe(true);
    await categorise(true);
    expect((await get(t)).categoryRuleId).toBe(id);
  });
});
