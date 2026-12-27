import { describe, expect, it } from "vitest";
import {
  type ClassificationCandidate,
  type ClassificationRepository,
  classifyKind,
  classifyTransactions,
  type KindSignals,
} from "../../src/domain/classification";

const current: KindSignals = {
  amountMinor: -1000,
  integration: "monzo_api",
  institutionId: "monzo",
  accountType: "current",
  isLiability: false,
  channel: null,
  providerCategory: null,
  description: "Example Shop",
  counterparty: null,
};
const flex: KindSignals = { ...current, accountType: "flex", isLiability: true };
const amex: KindSignals = { ...current, integration: "file_import", institutionId: "amex_uk", accountType: "credit_card", isLiability: true };
const barclays: KindSignals = { ...current, integration: "file_import", institutionId: "barclays" };
const starling: KindSignals = { ...current, integration: "starling_pat", institutionId: "starling" };

const kindOf = (s: Partial<KindSignals>, base = current) => classifyKind({ ...base, ...s }).kind;

describe("classifyKind", () => {
  it("treats pots and spaces as savings, both ways", () => {
    expect(kindOf({ channel: "own_savings" })).toBe("savings_transfer");
    expect(kindOf({ channel: "own_savings", amountMinor: 500 })).toBe("savings_transfer");
    expect(kindOf({ channel: "own_savings" }, starling)).toBe("savings_transfer");
  });

  it("recognises Monzo Flex repayments on both accounts", () => {
    expect(kindOf({ channel: "flex" })).toBe("flex_repayment");
    expect(kindOf({ channel: "flex", amountMinor: 1000 }, flex)).toBe("flex_repayment");
  });

  it("counts Flex and credit card spending as purchases and money in as repayments or refunds", () => {
    expect(kindOf({ channel: "card" }, flex)).toBe("card_purchase");
    expect(kindOf({ channel: "card", amountMinor: 300 }, flex)).toBe("refund");
    expect(kindOf({}, amex)).toBe("card_purchase");
    expect(kindOf({ amountMinor: 5000, description: "PAYMENT RECEIVED - THANK YOU" }, amex)).toBe("card_repayment");
    expect(kindOf({ amountMinor: 700, description: "Example Shop" }, amex)).toBe("refund");
  });

  it("marks paying the Amex bill from a current account as a card repayment", () => {
    expect(kindOf({ channel: "direct_debit", description: "AMERICAN EXPRESS" }, barclays)).toBe("card_repayment");
  });

  it("sorts current account spending by how it was paid", () => {
    expect(kindOf({ channel: "card" })).toBe("card_purchase");
    expect(kindOf({ channel: "card", providerCategory: "cash" })).toBe("cash_withdrawal");
    expect(kindOf({ channel: "direct_debit" })).toBe("direct_debit");
    expect(kindOf({ channel: "standing_order" }, barclays)).toBe("standing_order");
    expect(kindOf({ channel: "bank_transfer", description: "A Friend" })).toBe("bank_transfer_out");
  });

  it("spots transfers to your own banks", () => {
    expect(kindOf({ channel: "bank_transfer", description: "MONZO" }, barclays)).toBe("internal_transfer");
    expect(kindOf({ channel: "standing_order", description: "TO MONZO" }, barclays)).toBe("internal_transfer");
    expect(kindOf({ channel: "bank_transfer", counterparty: "BARCLAYS" }, starling)).toBe("internal_transfer");
    expect(kindOf({ channel: "bank_transfer", amountMinor: 2000, providerCategory: "transfers" })).toBe("internal_transfer");
    expect(kindOf({ channel: "bank_credit", amountMinor: 2000, description: "STARLING" }, barclays)).toBe("internal_transfer");
  });

  it("finds income and refunds", () => {
    expect(kindOf({ channel: "bank_credit", amountMinor: 200000, description: "EMPLOYER SALARY" }, barclays)).toBe("income");
    expect(kindOf({ channel: "bank_transfer", amountMinor: 1000, providerCategory: "income" })).toBe("income");
    expect(kindOf({ channel: "bank_credit", amountMinor: 1000 }, barclays)).toBe("income");
    expect(kindOf({ channel: "card", amountMinor: 1000 })).toBe("refund");
  });

  it("marks LemFi payments as remittances", () => {
    expect(kindOf({ channel: "bank_transfer", counterparty: "LemFi" })).toBe("remittance");
    // Money back from LemFi takes off what was sent; it isn't income or a shop refund.
    for (const channel of ["bank_transfer", "bank_credit", "card"] as const) expect(kindOf({ channel, amountMinor: 20000, counterparty: "LemFi" })).toBe("remittance");
  });

  it("leaves what it can't tell as unsorted", () => {
    expect(kindOf({ amountMinor: 1000 })).toBe("other");
    expect(kindOf({})).toBe("other");
  });

  it("sets the payment method", () => {
    expect(classifyKind({ ...current, channel: "card" }).paymentMethod).toBe("debit_card");
    expect(classifyKind({ ...flex, channel: "card" }).paymentMethod).toBe("flex");
    expect(classifyKind(amex).paymentMethod).toBe("credit_card");
    expect(classifyKind({ ...barclays, channel: "direct_debit" }).paymentMethod).toBe("direct_debit");
    expect(classifyKind({ ...current, channel: "card", providerCategory: "cash" }).paymentMethod).toBe("cash");
  });
});

describe("classifyTransactions", () => {
  function fakeRepo(rows: ClassificationCandidate[]) {
    const saved = new Map<string, string>();
    const repo: ClassificationRepository = {
      listCandidates: async ({ limit, afterId }) =>
        rows.filter((r) => !saved.has(r.id) && (!afterId || r.id > afterId)).slice(0, limit),
      saveKinds: async (u) => u.forEach((x) => saved.set(x.id, x.kind)),
    };
    return { repo, saved };
  }

  it("classifies every undecided row and reports counts, and finds nothing the second time", async () => {
    const rows = Array.from({ length: 1203 }, (_, i) => ({
      ...current,
      id: String(i).padStart(5, "0"),
      kind: "other" as const,
      paymentMethod: "other" as const,
      channel: i % 2 ? ("card" as const) : ("own_savings" as const),
    }));
    const { repo, saved } = fakeRepo(rows);
    const report = await classifyTransactions(repo);
    expect(report.checked).toBe(1203);
    expect(report.byKind).toEqual({ savings_transfer: 602, card_purchase: 601 });
    expect(saved.size).toBe(1203);
    expect((await classifyTransactions(repo)).checked).toBe(0);
  });
});
