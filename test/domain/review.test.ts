import { describe, expect, it } from "vitest";
import {
  type GroupKey,
  groupForReview,
  parseGroupKey,
  recategoriseTransaction,
  resolveReviewGroup,
  ReviewError,
  type ReviewRepository,
  type ReviewRow,
} from "../../src/domain/review";

const M1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const M2 = "22222222-2222-4222-8222-222222222222";
const T9 = "99999999-9999-4999-8999-999999999999";
const CAT = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let n = 0;
function row(p: Partial<ReviewRow> = {}): ReviewRow {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    merchantId: null,
    merchantName: null,
    localDate: "2030-01-01",
    amountMinor: -500,
    currency: "GBP",
    description: "Example shop",
    account: "Monzo",
    kind: "card_purchase",
    ...p,
  };
}

describe("groupForReview", () => {
  it("groups by shop, biggest first, with totals, dates and samples", () => {
    const groups = groupForReview([
      row({ merchantId: M1, merchantName: "Corner Shop", localDate: "2030-01-03", amountMinor: -100 }),
      row({ merchantId: M1, merchantName: "Corner Shop", localDate: "2030-01-01", amountMinor: -250, account: "Amex" }),
      row({ merchantId: M2, merchantName: "Cafe", localDate: "2030-02-01" }),
      row({ description: "Payment to a friend", kind: "bank_transfer_out", localDate: "2030-03-01" }),
    ]);
    expect(groups.map((g) => g.name)).toEqual(["Corner Shop", "Payment to a friend", "Cafe"]);
    const shop = groups[0]!;
    expect(shop).toMatchObject({
      key: `m:${M1}`,
      count: 2,
      totals: { GBP: -350 },
      firstDate: "2030-01-01",
      lastDate: "2030-01-03",
      accounts: ["Amex", "Monzo"],
      kind: "card_purchase",
    });
    expect(shop.samples.map((s) => s.localDate)).toEqual(["2030-01-03", "2030-01-01"]);
    // Same size groups: most recent first.
    expect(groups[1]!.name).toBe("Payment to a friend");
    expect(groups[1]!.key.startsWith("t:")).toBe(true);
  });

  it("keeps at most 5 samples and picks the most common kind", () => {
    const rows = Array.from({ length: 7 }, (_, i) => row({ merchantId: M1, kind: i < 4 ? "direct_debit" : "card_purchase" }));
    const [g] = groupForReview(rows);
    expect(g!.samples).toHaveLength(5);
    expect(g!.kind).toBe("direct_debit");
  });
});

describe("parseGroupKey", () => {
  it("accepts shop and single-transaction keys only", () => {
    expect(parseGroupKey(`m:${M1}`)).toEqual({ merchantId: M1 });
    expect(parseGroupKey(`t:${T9}`)).toEqual({ transactionId: T9 });
    for (const bad of [null, 3, "", `x:${M1}`, "m:not-a-uuid", `m:${M1}; drop`]) expect(parseGroupKey(bad)).toBeNull();
  });
});

class FakeRepo implements ReviewRepository {
  ids = new Map<string, string[]>();
  saved: { ids: string[]; categoryId: string; kind: string | null }[] = [];
  rules: { merchantId: string; categoryId: string; setKind: string | null }[] = [];
  categories = new Set([CAT]);
  async listReviewRows() {
    return [];
  }
  async reviewIdsFor(g: GroupKey) {
    return this.ids.get("merchantId" in g ? g.merchantId : g.transactionId) ?? [];
  }
  async categoryExists(id: string) {
    return this.categories.has(id);
  }
  async setByHand(ids: string[], categoryId: string, kind: string | null) {
    this.saved.push({ ids, categoryId, kind });
  }
  async upsertMerchantRule(merchantId: string, categoryId: string, setKind: string | null) {
    this.rules.push({ merchantId, categoryId, setKind });
  }
  txMerchants = new Map<string, string | null>();
  async merchantOfTransaction(id: string) {
    return this.txMerchants.has(id) ? { merchantId: this.txMerchants.get(id)! } : null;
  }
}

describe("recategoriseTransaction", () => {
  it("files one transaction by hand and can remember its shop", async () => {
    const repo = new FakeRepo();
    repo.txMerchants.set("t1", M1);
    const r = await recategoriseTransaction(repo, { transactionId: "t1", categoryId: CAT, remember: true });
    expect(r).toEqual({ updated: 1, ruleSaved: true });
    expect(repo.saved).toEqual([{ ids: ["t1"], categoryId: CAT, kind: null }]);
    expect(repo.rules).toEqual([{ merchantId: M1, categoryId: CAT, setKind: null }]);
  });

  it("saves no rule without a shop or when not asked", async () => {
    const repo = new FakeRepo();
    repo.txMerchants.set("t1", null);
    repo.txMerchants.set("t2", M1);
    expect((await recategoriseTransaction(repo, { transactionId: "t1", categoryId: CAT, remember: true })).ruleSaved).toBe(false);
    expect((await recategoriseTransaction(repo, { transactionId: "t2", categoryId: CAT, remember: false })).ruleSaved).toBe(false);
    expect(repo.rules).toEqual([]);
  });

  it("refuses an unknown transaction or category", async () => {
    const repo = new FakeRepo();
    await expect(recategoriseTransaction(repo, { transactionId: "nope", categoryId: CAT, remember: false })).rejects.toThrow(ReviewError);
    repo.txMerchants.set("t1", null);
    await expect(recategoriseTransaction(repo, { transactionId: "t1", categoryId: "other", remember: false })).rejects.toThrow(ReviewError);
  });
});

describe("resolveReviewGroup", () => {
  it("files every row in a shop group and remembers the shop", async () => {
    const repo = new FakeRepo();
    repo.ids.set(M1, ["a", "b"]);
    const r = await resolveReviewGroup(repo, { group: { merchantId: M1 }, categoryId: CAT, kind: "direct_debit", remember: true });
    expect(r).toEqual({ updated: 2, ruleSaved: true });
    expect(repo.saved).toEqual([{ ids: ["a", "b"], categoryId: CAT, kind: "direct_debit" }]);
    expect(repo.rules).toEqual([{ merchantId: M1, categoryId: CAT, setKind: "direct_debit" }]);
  });

  it("makes no rule when not asked to, or for a single transaction", async () => {
    const repo = new FakeRepo();
    repo.ids.set(M1, ["a"]);
    repo.ids.set(T9, [T9]);
    expect(await resolveReviewGroup(repo, { group: { merchantId: M1 }, categoryId: CAT, kind: null, remember: false })).toEqual({ updated: 1, ruleSaved: false });
    expect(await resolveReviewGroup(repo, { group: { transactionId: T9 }, categoryId: CAT, kind: null, remember: true })).toEqual({ updated: 1, ruleSaved: false });
    expect(repo.rules).toEqual([]);
  });

  it("refuses an unknown category or an already reviewed group", async () => {
    const repo = new FakeRepo();
    repo.ids.set(M1, ["a"]);
    await expect(resolveReviewGroup(repo, { group: { merchantId: M1 }, categoryId: M2, kind: null, remember: true })).rejects.toThrow(ReviewError);
    await expect(resolveReviewGroup(repo, { group: { merchantId: M2 }, categoryId: CAT, kind: null, remember: true })).rejects.toThrow(
      "already reviewed",
    );
    expect(repo.saved).toEqual([]);
  });
});
