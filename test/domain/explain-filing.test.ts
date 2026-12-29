import { describe, expect, it } from "vitest";
import { explainFiling, type FiledPayment } from "../../src/domain/categorisation";

const by = (p: Partial<FiledPayment>) =>
  explainFiling({
    categorySlug: "shopping",
    categorySource: "rule",
    rule: null,
    kind: "card_purchase",
    kindFromCategory: false,
    hasMerchant: true,
    description: "EXAMPLE SHOP",
    counterparty: null,
    ...p,
  });

describe("what filed a payment", () => {
  it("names the rule and who made it", () => {
    const rule = { id: "r1", name: "Example Shop" };
    expect(by({ rule: { ...rule, source: "user" } })).toEqual({ by: "rule", ruleId: "r1", name: "Example Shop", maker: "you" });
    expect(by({ rule: { ...rule, source: "ai_review" } })).toMatchObject({ maker: "ai" });
    expect(by({ rule: { ...rule, source: "rule" } })).toMatchObject({ maker: "learned" });
  });

  it("goes by who chose the category when it wasn't the categoriser", () => {
    expect(by({ categorySource: "user" }).by).toBe("you");
    expect(by({ categorySource: "ai_review" }).by).toBe("ai");
    expect(by({ categorySource: "provider" }).by).toBe("bank");
    expect(by({ categorySource: "provider", categorySlug: "international-transfers" }).by).toBe("lemfi");
    expect(by({ categorySource: "default", categorySlug: "other" }).by).toBe("nothing");
    expect(by({ categorySlug: null }).by).toBe("nothing");
  });

  it("works out the categoriser's other steps from the category they give", () => {
    expect(by({ categorySlug: "cash", kind: "cash_withdrawal" }).by).toBe("type");
    expect(by({ categorySlug: "income.salary", kind: "income" }).by).toBe("type");
    expect(by({ categorySlug: "savings-investments.investing", description: "Trading 212" }).by).toBe("platform");
    expect(by({ categorySlug: "loans.lent" }).by).toBe("settle-up");
    expect(by({ categorySlug: "groceries", description: "TESCO STORES 1" }).by).toBe("known-shop");
    expect(by({ categorySlug: "shopping", description: "TESCO STORES 1" }).by).toBe("usual");
    expect(by({ hasMerchant: false }).by).toBe("automatic");
  });

  it("doesn't give the type as the reason when the type came from the category", () => {
    expect(by({ categorySlug: "transfers", kind: "internal_transfer", kindFromCategory: true }).by).toBe("usual");
  });
});
