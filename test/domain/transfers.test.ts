import { describe, expect, it } from "vitest";
import { linkTransfers, matchTransfers, type TransferLeg, type TransferRepository, unpairRemittanceFunding } from "../../src/domain/transfers";

let n = 0;
function leg(p: Partial<TransferLeg> & Pick<TransferLeg, "accountId" | "amountMinor" | "localDate">): TransferLeg {
  n += 1;
  return { id: `t${String(n).padStart(3, "0")}`, accountType: "current", isLiability: false, currency: "GBP", kind: "other", ...p };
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

describe("linkTransfers", () => {
  it("saves what it matched", async () => {
    const saved: unknown[] = [];
    const repo: TransferRepository = {
      listUnlinked: async () => [
        leg({ accountId: "a", amountMinor: -700, localDate: "2030-01-01", kind: "internal_transfer" }),
        leg({ accountId: "b", amountMinor: 700, localDate: "2030-01-01", kind: "internal_transfer" }),
      ],
      saveLinks: async (p) => void saved.push(...p),
      unpairRemittanceFunding: async () => 2,
    };
    expect(await linkTransfers(repo)).toEqual({ linked: 1 });
    expect(saved).toHaveLength(1);
    expect(await unpairRemittanceFunding(repo)).toEqual({ unpaired: 2 });
  });
});
