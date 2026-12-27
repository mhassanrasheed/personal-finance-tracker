import { describe, expect, it } from "vitest";
import {
  type CategorisationRepository,
  type CategoriseCandidate,
  type CategoriseInput,
  type CategoryRule,
  categorise,
  categoriseTransactions,
  merchantKey,
} from "../../src/domain/categorisation";

const SLUGS = ["groceries", "eating-out", "eating-out.coffee", "transfers", "income", "income.salary", "debt-repayments", "savings-investments", "savings-investments.investing", "savings-investments.withdrawn", "shopping", "other", "bills"];
const categoryIdBySlug = new Map(SLUGS.map((s) => [s, `cat:${s}`]));
const ctx = (rules: CategoryRule[] = [], merchantDefaults = new Map<string, string>()) => ({ rules, categoryIdBySlug, merchantDefaults });

const base: CategoriseInput = {
  kind: "card_purchase",
  kindSetByHand: false,
  amountMinor: -450,
  accountId: "acc",
  description: "Example Shop",
  counterparty: null,
  providerCategory: null,
  merchantId: null,
};

const rule = (p: Partial<CategoryRule>): CategoryRule => ({
  id: "r1",
  matchType: "description_contains",
  pattern: "example",
  merchantId: null,
  accountId: null,
  minAmountMinor: null,
  maxAmountMinor: null,
  direction: null,
  categoryId: "cat:shopping",
  setKind: null,
  priority: 10,
  ...p,
});

describe("merchantKey", () => {
  it("groups the same merchant across store numbers and noise words", () => {
    expect(merchantKey("TESCO STORES 3291 LONDON")).toBe("tesco");
    expect(merchantKey("Tesco Stores 1182")).toBe("tesco");
    expect(merchantKey("PRET A MANGER LTD")).toBe("pret manger");
    expect(merchantKey("1234 5678")).toBeNull();
  });
});

describe("categorise", () => {
  it("files money to and from investment platforms as investing, whatever the kind, after your own rules", () => {
    expect(categorise({ ...base, description: "TRADING 212" }, ctx())).toMatchObject({ categoryId: "cat:savings-investments.investing", source: "rule" });
    expect(categorise({ ...base, kind: "standing_order", description: "SO", counterparty: "Vanguard Asset Services" }, ctx()).categoryId).toBe("cat:savings-investments.investing");
    expect(categorise({ ...base, kind: "income", amountMinor: 5000, description: "TRADING212 WITHDRAWAL" }, ctx()).categoryId).toBe("cat:savings-investments.withdrawn");
    expect(categorise({ ...base, description: "TRADING 212" }, ctx([rule({ pattern: "trading", categoryId: "cat:bills" })])).categoryId).toBe("cat:bills");
    // Words that only look like a platform stay where they were.
    expect(categorise({ ...base, description: "THE CHIP SHOP" }, ctx()).categoryId).toBe("cat:other");
  });

  it("lets the kind decide for transfers, repayments, savings and income", () => {
    expect(categorise({ ...base, kind: "internal_transfer" }, ctx()).categoryId).toBe("cat:transfers");
    expect(categorise({ ...base, kind: "card_repayment" }, ctx()).categoryId).toBe("cat:debt-repayments");
    expect(categorise({ ...base, kind: "savings_transfer" }, ctx()).categoryId).toBe("cat:savings-investments");
    expect(categorise({ ...base, kind: "income", amountMinor: 1000 }, ctx()).categoryId).toBe("cat:income");
    expect(categorise({ ...base, kind: "income", amountMinor: 1000, description: "ACME SALARY" }, ctx()).categoryId).toBe("cat:income.salary");
  });

  it("puts your rules first, with their conditions", () => {
    const r = rule({ direction: "out", maxAmountMinor: 1000 });
    expect(categorise(base, ctx([r]))).toMatchObject({ categoryId: "cat:shopping", source: "rule", ruleId: "r1", needsReview: false });
    expect(categorise({ ...base, amountMinor: -5000 }, ctx([r])).ruleId).toBeNull();
    expect(categorise({ ...base, kind: "internal_transfer" }, ctx([rule({ categoryId: "cat:bills" })])).categoryId).toBe("cat:bills");
    expect(categorise(base, ctx([rule({ matchType: "description_regex", pattern: "([" })])).ruleId).toBeNull();
  });

  it("lets a rule change the kind, unless you set the kind by hand", () => {
    const r = rule({ setKind: "remittance" });
    expect(categorise(base, ctx([r])).kind).toBe("remittance");
    expect(categorise({ ...base, kindSetByHand: true }, ctx([r])).kind).toBeUndefined();
  });

  it("uses the merchant's usual category, then well-known merchants, then the bank's category", () => {
    expect(categorise({ ...base, merchantId: "m1" }, ctx([], new Map([["m1", "cat:groceries"]]))).categoryId).toBe("cat:groceries");
    expect(categorise({ ...base, description: "COSTA COFFEE 123", providerCategory: "eating_out" }, ctx()).categoryId).toBe("cat:eating-out.coffee");
    expect(categorise({ ...base, providerCategory: "eating_out" }, ctx())).toMatchObject({ categoryId: "cat:eating-out", source: "provider" });
    expect(categorise({ ...base, providerCategory: "EATING_OUT" }, ctx()).categoryId).toBe("cat:eating-out");
  });

  it("falls back to Other, flagged for review", () => {
    expect(categorise({ ...base, providerCategory: "general" }, ctx())).toMatchObject({ categoryId: "cat:other", source: "default", needsReview: true });
  });
});

describe("categoriseTransactions", () => {
  it("assigns merchants, saves categories, counts rule hits and stops when nothing is left", async () => {
    const rows: CategoriseCandidate[] = [
      { ...base, id: "a", categoryId: null, description: "TESCO STORES 1" },
      { ...base, id: "b", categoryId: null, description: "Example Shop" },
      { ...base, id: "c", categoryId: null, description: "Mystery 42" },
    ];
    const saved = new Map<string, { categoryId: string; merchantId: string | null }>();
    const hits = new Map<string, number>();
    const repo: CategorisationRepository = {
      listCandidates: async ({ afterId }) => rows.filter((r) => !saved.has(r.id) && (!afterId || r.id > afterId)),
      enabledRules: async () => [rule({})],
      categoryIdsBySlug: async () => categoryIdBySlug,
      ensureMerchants: async (list) => new Map(list.map((m) => [m.key, `m:${m.key}`])),
      merchantDefaults: async () => new Map(),
      saveCategories: async (u) => u.forEach((x) => saved.set(x.id, x)),
      recordRuleHits: async (h) => h.forEach((n, id) => hits.set(id, n)),
      unsettledKinds: async () => [],
      saveSettledKinds: async () => {},
      loanRecords: async () => ({ entries: [], people: [], claimed: [] }),
      openPayments: async () => [],
      fileAsLoans: async () => {},
      remittances: { list: async () => [], refunds: async () => [], waitingPayments: async () => [], saveRefundTies: async () => {} },
    };
    const report = await categoriseTransactions(repo);
    expect(report).toEqual({ checked: 3, needsReview: 1 });
    expect(saved.get("a")).toMatchObject({ categoryId: "cat:groceries", merchantId: "m:tesco" });
    expect(saved.get("b")).toMatchObject({ categoryId: "cat:shopping" });
    expect(saved.get("c")).toMatchObject({ categoryId: "cat:other", merchantId: "m:mystery" });
    expect(hits.get("r1")).toBe(1);
    expect(await categoriseTransactions(repo)).toEqual({ checked: 0, needsReview: 0 });
  });
});
