import { describe, expect, it } from "vitest";
import { kindFromCategory } from "../../src/domain/transactions";

const kind = (amountMinor: number, slug: string, isSpending = false) => kindFromCategory({ amountMinor, categorySlug: slug, categoryIsSpending: isSpending });

describe("kindFromCategory", () => {
  it("makes money out under a spending category a payment, and money in a refund", () => {
    expect([kind(-65000, "housing", true), kind(-500, "eating-out.coffee", true)]).toEqual(["bank_transfer_out", "bank_transfer_out"]);
    expect(kind(2000, "shopping", true)).toBe("refund");
  });

  it("makes money in under income income, and never money out", () => {
    expect([kind(100, "income"), kind(100, "income.salary")]).toEqual(["income", "income"]);
    expect(kind(-100, "income")).toBe("other");
  });

  it("gives moves between your own pockets their neutral kind", () => {
    expect([kind(-1, "transfers"), kind(1, "transfers"), kind(-1, "debt-repayments"), kind(-1, "savings-investments")]).toEqual([
      "internal_transfer",
      "internal_transfer",
      "card_repayment",
      "savings_transfer",
    ]);
    expect(kind(-1, "international-transfers.home")).toBe("remittance");
    expect(kind(1, "international-transfers.home")).toBe("remittance"); // money back
  });

  it("leaves loans and investing unsorted: their category already keeps them out of spending", () => {
    expect([kind(-1, "loans.lent"), kind(1, "loans"), kind(-1, "savings-investments.investing")]).toEqual(["other", "other", "other"]);
  });
});
