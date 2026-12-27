import { describe, expect, it } from "vitest";
import { type KnownNames, learnOwnWords, linkTransfers, matchTransfers, suggestTransfers, type TransferLeg, type TransferRepository, undoAutoPair, unpairRemittanceFunding } from "../../src/domain/transfers";

let n = 0;
function leg(p: Partial<TransferLeg> & Pick<TransferLeg, "accountId" | "amountMinor" | "localDate">): TransferLeg {
  n += 1;
  return { id: `t${String(n).padStart(3, "0")}`, accountType: "current", isLiability: false, currency: "GBP", kind: "other", description: "EXAMPLE", counterparty: null, filedByHandAs: null, usuallyFiledAs: null, ...p };
}

describe("matchTransfers", () => {
  it("pairs an outgoing payment with the same amount arriving in another account", () => {
    const out = leg({ accountId: "barclays", amountMinor: -10000, localDate: "2030-01-01", kind: "bank_transfer_out" });
    const inn = leg({ accountId: "monzo", amountMinor: 10000, localDate: "2030-01-01", kind: "internal_transfer" });
    expect(matchTransfers([out, inn])).toEqual([
      { outId: out.id, inId: inn.id, linkType: "internal_transfer", kind: "internal_transfer", confidence: 0.95 },
    ]);
  });

  it("names card and Flex repayments by the account the money went to", () => {
    const amexBill = leg({ accountId: "barclays", amountMinor: -5000, localDate: "2030-01-05", kind: "card_repayment" });
    const amexIn = leg({ accountId: "amex", accountType: "credit_card", isLiability: true, amountMinor: 5000, localDate: "2030-01-07", kind: "card_repayment" });
    const flexOut = leg({ accountId: "monzo", amountMinor: -2500, localDate: "2030-01-05", kind: "flex_repayment" });
    const flexIn = leg({ accountId: "flex", accountType: "flex", isLiability: true, amountMinor: 2500, localDate: "2030-01-05", kind: "flex_repayment" });
    const pairs = matchTransfers([amexBill, amexIn, flexOut, flexIn]);
    expect(pairs.map((p) => [p.outId, p.inId, p.linkType])).toEqual(
      expect.arrayContaining([
        [amexBill.id, amexIn.id, "card_repayment"],
        [flexOut.id, flexIn.id, "flex_repayment"],
      ]),
    );
  });

  it("never pairs within one account, across currencies, purchases, or more than 3 days apart", () => {
    const out = leg({ accountId: "a", amountMinor: -1000, localDate: "2030-01-01", kind: "bank_transfer_out" });
    expect(
      matchTransfers([
        out,
        leg({ accountId: "a", amountMinor: 1000, localDate: "2030-01-01" }),
        leg({ accountId: "b", amountMinor: 1000, localDate: "2030-01-01", currency: "EUR" }),
        leg({ accountId: "b", amountMinor: 1000, localDate: "2030-01-05" }),
        leg({ accountId: "c", amountMinor: 1000, localDate: "2030-01-01", kind: "refund" }),
      ]),
    ).toEqual([]);
    const purchase = leg({ accountId: "a", amountMinor: -1000, localDate: "2030-01-01", kind: "card_purchase" });
    expect(matchTransfers([purchase, leg({ accountId: "b", amountMinor: 1000, localDate: "2030-01-01" })])).toEqual([]);
  });

  it("needs a transfer hint when the dates are far apart", () => {
    const out = leg({ accountId: "a", amountMinor: -1000, localDate: "2030-01-01", kind: "bank_transfer_out" });
    const inn = leg({ accountId: "b", amountMinor: 1000, localDate: "2030-01-04", kind: "other" });
    expect(matchTransfers([out, inn])).toEqual([]);
    expect(matchTransfers([out, { ...inn, kind: "internal_transfer" }])).toHaveLength(1);
  });

  it("prefers the closest date and uses each row once", () => {
    const out = leg({ accountId: "a", amountMinor: -1000, localDate: "2030-01-02", kind: "internal_transfer" });
    const near = leg({ accountId: "b", amountMinor: 1000, localDate: "2030-01-02", kind: "internal_transfer" });
    const far = leg({ accountId: "c", amountMinor: 1000, localDate: "2030-01-03", kind: "internal_transfer" });
    expect(matchTransfers([out, near, far]).map((p) => p.inId)).toEqual([near.id]);
  });

  it("links nothing when two rows fit equally well", () => {
    const out = leg({ accountId: "a", amountMinor: -1000, localDate: "2030-01-02", kind: "internal_transfer" });
    const one = leg({ accountId: "b", amountMinor: 1000, localDate: "2030-01-02", kind: "internal_transfer" });
    const two = leg({ accountId: "c", amountMinor: 1000, localDate: "2030-01-02", kind: "internal_transfer" });
    expect(matchTransfers([out, one, two])).toEqual([]);
  });

  it("pairs repeated equal transfers one to one", () => {
    const legs = ["2030-01-01", "2030-02-01", "2030-03-01"].flatMap((d) => [
      leg({ accountId: "a", amountMinor: -5000, localDate: d, kind: "standing_order" }),
      leg({ accountId: "b", amountMinor: 5000, localDate: d, kind: "internal_transfer" }),
    ]);
    const pairs = matchTransfers(legs);
    expect(pairs).toHaveLength(3);
    for (const p of pairs) {
      const o = legs.find((l) => l.id === p.outId)!;
      const i = legs.find((l) => l.id === p.inId)!;
      expect(o.localDate).toBe(i.localDate);
    }
  });
});

describe("evidence that a payment stayed between your accounts", () => {
  // You are Robin Sample here; Alex Example is a friend from Loans.
  const names: KnownNames = { own: ["ROBIN SAMPLE", "Robin Sample", "R Sample", "Monzo Bank"], people: ["Alex Example", "Monzo"] };
  const D = "2030-01-01";
  const out = (p: Partial<TransferLeg> = {}) => leg({ accountId: "monzo", amountMinor: -5000, localDate: D, kind: "bank_transfer_out", ...p });
  const inn = (p: Partial<TransferLeg> = {}) => leg({ accountId: "barclays", amountMinor: 5000, localDate: D, kind: "income", ...p });
  const links = (a: TransferLeg, b: TransferLeg, n = names) => matchTransfers([a, b], { names: n }).length === 1;

  it("never pairs two payments when neither says it was yours, but suggests them", () => {
    const [a, b] = [out({ description: "Sam Other", counterparty: "Sam Other" }), inn({ localDate: "2030-01-03", description: "COUNTER CREDIT" })];
    for (const n of [names, { own: [], people: [] }]) {
      expect(links(a, b, n)).toBe(false);
      expect(suggestTransfers([a, b], { names: n })).toMatchObject([{ outId: a.id, inId: b.id }]);
    }
    expect(suggestTransfers([a, b], { names, rejected: [{ outId: a.id, inId: b.id }] })).toEqual([]);
  });

  it("pairs on your own name, a Flex account, or a category you chose", () => {
    expect(links(out({ counterparty: "Robin Sample" }), inn())).toBe(true);
    expect(links(out(), inn({ description: "MR ROBIN A SAMPLE FT" }))).toBe(true);
    expect(links(out({ counterparty: "Jo Sample" }), inn())).toBe(false);
    expect(links(out({ accountType: "flex", kind: "other" }), inn({ kind: "other" }))).toBe(true);
    expect(links(out({ filedByHandAs: "transfers" }), inn())).toBe(true);
  });

  it("doesn't trust one side when the other names a person or shop", () => {
    const mine = inn({ kind: "internal_transfer" });
    expect(links(out(), mine)).toBe(true);
    expect(links(out({ counterparty: "Alex Example" }), mine)).toBe(false);
    expect(links(out({ description: "ALEX EXAMPLE REF 12" }), mine)).toBe(false);
    expect(links(out({ counterparty: "Sam Other" }), mine)).toBe(false);
    // Without your name learned, an unknown payee might be you.
    expect(links(out({ counterparty: "Sam Other" }), mine, { own: [], people: [] })).toBe(true);
    expect(links(out({ description: "TRADING 212" }), mine)).toBe(false);
    expect(links(out({ description: "TESCO STORES 123" }), mine)).toBe(false);
    expect(links(out({ usuallyFiledAs: "housing" }), mine)).toBe(false);
    expect(links(out({ usuallyFiledAs: "transfers" }), mine)).toBe(true);
    // Evidence on both sides wins.
    expect(links(out({ kind: "internal_transfer", usuallyFiledAs: "housing" }), mine)).toBe(true);
    // A bank isn't a person, even when a loan was filed under its name.
    expect(links(out({ counterparty: "Monzo", kind: "internal_transfer" }), inn())).toBe(true);
  });

  it("never pairs against a category you chose, nor a pair you undid", () => {
    const mine = inn({ kind: "internal_transfer" });
    const rent = out({ kind: "internal_transfer", filedByHandAs: "housing" });
    expect(links(rent, mine)).toBe(false);
    expect(suggestTransfers([rent, mine], { names })).toEqual([]);
    const a = out({ kind: "internal_transfer" });
    expect(matchTransfers([a, mine], { names, rejected: [{ outId: a.id, inId: mine.id }] })).toEqual([]);
  });

  it("an unlikely partner doesn't get in the way of the real one", () => {
    const a = out({ kind: "internal_transfer" });
    const real = inn({ kind: "other" });
    const friend = inn({ accountId: "starling", counterparty: "Alex Example" });
    expect(matchTransfers([a, real, friend], { names }).map((p) => p.inId)).toEqual([real.id]);
  });

  it("learns your name only from names that come up often", () => {
    expect([...learnOwnWords(names.own)].sort()).toEqual(["robin", "sample"]);
    expect(learnOwnWords(["Alex Example", ...Array(20).fill("Robin Sample")]).has("example")).toBe(false);
    expect(learnOwnWords(["Robin Sample"]).size).toBe(0);
  });
});

describe("undoAutoPair", () => {
  it("says so when the pair is gone", async () => {
    await expect(undoAutoPair({ undoAutoPair: async () => false }, "x")).rejects.toThrow(/no longer/);
  });
});

describe("linkTransfers", () => {
  it("saves what it matched", async () => {
    const saved: unknown[] = [];
    const repo: TransferRepository = {
      listUnlinked: async () => [
        leg({ accountId: "a", amountMinor: -700, localDate: "2030-01-01", kind: "internal_transfer" }),
        leg({ accountId: "b", amountMinor: 700, localDate: "2030-01-01", kind: "internal_transfer" }),
      ],
      knownNames: async () => ({ own: [], people: [] }),
      rejectedPairs: async () => [],
      saveLinks: async (p) => void saved.push(...p),
      unpairRemittanceFunding: async () => 2,
      undoAutoPair: async () => true,
    };
    expect(await linkTransfers(repo)).toEqual({ linked: 1 });
    expect(saved).toHaveLength(1);
    expect(await unpairRemittanceFunding(repo)).toEqual({ unpaired: 2 });
  });
});
