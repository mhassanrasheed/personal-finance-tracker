import { describe, expect, it } from "vitest";
import {
  type AiAnswer,
  AiReviewError,
  type AiReviewRepository,
  type AiReviewTarget,
  applyReviewResult,
  buildReviewRequest,
  ReviewRequestFile,
} from "../../src/domain/categorisation";

const BATCH = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const T1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab1";
const T2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab2";
const T3 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab3";
const T4 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab4";
const T5 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab5";
const SHOP = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

class FakeRepo implements AiReviewRepository {
  targetsById = new Map<string, AiReviewTarget>();
  answers: AiAnswer[] = [];
  rules: [string, string][] = [];
  userRuleShops = new Set<string>();
  async rowsToReview() {
    return [
      { id: T1, localDate: "2030-12-01", amountMinor: -1250, currency: "GBP", account: "Monzo", description: "EXAMPLE SHOP", counterparty: null, providerCategory: "general", kind: "card_purchase" as const },
      { id: T2, localDate: "2030-12-02", amountMinor: 5, currency: "GBP", account: "Amex", description: "REFUND", counterparty: "Example", providerCategory: null, kind: "refund" as const },
    ];
  }
  async categories() {
    return [
      { id: "c-groc", slug: "food.groceries", name: "Groceries", parentSlug: "food" },
      { id: "c-other", slug: "other", name: "Other", parentSlug: null },
    ];
  }
  async targets(ids: string[]) {
    return ids.flatMap((id) => (this.targetsById.has(id) ? [this.targetsById.get(id)!] : []));
  }
  async applyAnswers(a: AiAnswer[]) {
    this.answers.push(...a);
  }
  async saveShopRule(merchantId: string, categoryId: string) {
    if (this.userRuleShops.has(merchantId)) return false;
    this.rules.push([merchantId, categoryId]);
    return true;
  }
}

const result = (results: object[], extra: object = {}) =>
  JSON.stringify({ format: "finance-tracker/review-result", version: 1, batchId: BATCH, results, ...extra });

describe("buildReviewRequest", () => {
  it("builds a valid request with readable amounts, categories and instructions", async () => {
    const { file, count } = await buildReviewRequest(new FakeRepo(), BATCH);
    expect(count).toBe(2);
    expect(ReviewRequestFile.parse(file)).toBeTruthy();
    expect(file.transactions.map((t) => t.amount)).toEqual(["-12.50 GBP", "0.05 GBP"]);
    expect(file.transactions[0]).toMatchObject({ kind: "card_purchase", providerCategory: "general" });
    expect(file.categories).toContainEqual({ slug: "food.groceries", name: "Groceries", parent: "food" });
    expect(file.instructions).toContain("finance-tracker/review-result");
  });
});

describe("applyReviewResult", () => {
  it("applies answers, flags unsure ones, skips hand-filed or unknown, and saves shop rules", async () => {
    const repo = new FakeRepo();
    repo.targetsById.set(T1, { id: T1, merchantId: SHOP, setByHand: false });
    repo.targetsById.set(T2, { id: T2, merchantId: null, setByHand: false });
    repo.targetsById.set(T3, { id: T3, merchantId: null, setByHand: true });
    repo.targetsById.set(T4, { id: T4, merchantId: null, setByHand: false });
    const s = await applyReviewResult(
      repo,
      result(
        [
          { id: T1, category: "food.groceries", confidence: 0.95, kind: "card_purchase" },
          { id: T2, category: "other", confidence: 0.5, kind: "not-a-kind" },
          { id: T3, category: "food.groceries", confidence: 0.99 }, // filed by you
          { id: T4, category: "made.up", confidence: 0.99 }, // unknown category
          { id: T5, category: "other", confidence: 0.99 }, // not found
        ],
        { insights: ["Most spending is groceries."] },
      ),
    );
    expect(s).toEqual({ applied: 2, flagged: 1, skipped: 3, rulesSaved: 1, insights: ["Most spending is groceries."] });
    expect(repo.answers).toEqual([
      { id: T1, categoryId: "c-groc", kind: "card_purchase", needsReview: false },
      { id: T2, categoryId: "c-other", kind: null, needsReview: true },
    ]);
    expect(repo.rules).toEqual([[SHOP, "c-groc"]]);
  });

  it("saves no rule for a shop answered two ways, unsure answers, or createRule false", async () => {
    const repo = new FakeRepo();
    for (const id of [T1, T2, T3]) repo.targetsById.set(id, { id, merchantId: SHOP, setByHand: false });
    repo.targetsById.set(T4, { id: T4, merchantId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", setByHand: false });
    const s = await applyReviewResult(
      repo,
      result([
        { id: T1, category: "food.groceries", confidence: 0.9 },
        { id: T2, category: "other", confidence: 0.9 },
        { id: T3, category: "other", confidence: 0.6 },
        { id: T4, category: "other", confidence: 0.9, createRule: false },
      ]),
    );
    expect(s.rulesSaved).toBe(0);
    expect(repo.rules).toEqual([]);
  });

  it("accepts an answer wrapped in a code fence", async () => {
    const repo = new FakeRepo();
    repo.targetsById.set(T1, { id: T1, merchantId: null, setByHand: false });
    const s = await applyReviewResult(repo, "```json\n" + result([{ id: T1, category: "other", confidence: 0.9 }]) + "\n```");
    expect(s.applied).toBe(1);
  });

  it("explains files it can't read", async () => {
    const repo = new FakeRepo();
    await expect(applyReviewResult(repo, "not json")).rejects.toThrow(AiReviewError);
    const { file } = await buildReviewRequest(repo, BATCH);
    await expect(applyReviewResult(repo, JSON.stringify(file))).rejects.toThrow(/not the file you downloaded/);
  });
});
