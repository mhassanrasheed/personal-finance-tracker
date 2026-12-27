import { describe, expect, it } from "vitest";
import {
  type LinkSummary,
  linkByHand,
  listUnmatchedTransfers,
  type ManualLeg,
  type ManualLink,
  type ManualTransferRepository,
  markOtherSideUntracked,
  rejectPair,
  type RejectedPair,
  TransferLinkError,
} from "../../src/domain/transfers";

let n = 0;
function leg(p: Partial<ManualLeg> = {}): ManualLeg {
  n += 1;
  return {
    id: `id${n}`,
    accountId: "current",
    accountType: "current",
    isLiability: false,
    accountName: "Barclays",
    amountMinor: -10000,
    currency: "GBP",
    localDate: "2030-12-10",
    kind: "card_repayment",
    description: "Example payment",
    linked: false,
    ...p,
  };
}

class FakeRepo implements ManualTransferRepository {
  saved: ManualLink[] = [];
  constructor(public rows: ManualLeg[]) {}
  async unlinkedRows() {
    return this.rows.filter((r) => !r.linked);
  }
  async legs(ids: string[]) {
    return this.rows.filter((r) => ids.includes(r.id));
  }
  async saveManualLink(l: ManualLink) {
    this.saved.push(l);
  }
  async recentManualLinks(): Promise<LinkSummary[]> {
    return [];
  }
  async autoLinks(): Promise<LinkSummary[]> {
    return [];
  }
  async rejectedLinks() {
    return [];
  }
  rejected: RejectedPair[] = [];
  async rejectedPairs() {
    return this.rejected;
  }
  async saveRejection(p: RejectedPair) {
    this.rejected.push(p);
  }
  async removeManualLink() {
    return true;
  }
}

describe("listUnmatchedTransfers", () => {
  it("lists transfer rows with same-amount partners in other accounts, closest first", async () => {
    const out = leg({ localDate: "2030-12-10" });
    const near = leg({ accountId: "amex", accountType: "credit_card", isLiability: true, accountName: "Amex", amountMinor: 10000, localDate: "2030-12-12", kind: "other" });
    const far = leg({ accountId: "amex", accountName: "Amex", amountMinor: 10000, localDate: "2030-12-19", kind: "other" });
    const tooFar = leg({ accountId: "amex", amountMinor: 10000, localDate: "2030-12-25", kind: "other" });
    const sameAccount = leg({ amountMinor: 10000, kind: "other" });
    const otherAmount = leg({ accountId: "amex", amountMinor: 9999, kind: "other" });
    const purchase = leg({ kind: "card_purchase", amountMinor: -500 });
    const list = await listUnmatchedTransfers(new FakeRepo([out, near, far, tooFar, sameAccount, otherAmount, purchase]));
    expect(list.map((u) => u.row.id)).toEqual([out.id]);
    expect(list[0]!.suggestions.map((s) => s.id)).toEqual([near.id, far.id]);
  });
});

describe("rejectPair", () => {
  it("remembers out and in, whichever way round, and stops suggesting them", async () => {
    const out = leg();
    const inn = leg({ accountId: "amex", amountMinor: 10000, kind: "other" });
    const repo = new FakeRepo([out, inn]);
    await rejectPair(repo, inn.id, out.id);
    expect(repo.rejected).toEqual([{ outId: out.id, inId: inn.id }]);
    expect((await listUnmatchedTransfers(repo))[0]!.suggestions).toEqual([]);
    await expect(rejectPair(repo, out.id, "missing")).rejects.toThrow(TransferLinkError);
  });
});

describe("linkByHand", () => {
  it("links out to in and types it by the receiving account", async () => {
    const out = leg();
    const inn = leg({ accountId: "flex", accountType: "flex", isLiability: true, amountMinor: 10000, kind: "other" });
    const repo = new FakeRepo([out, inn]);
    // Order of the two ids doesn't matter.
    expect(await linkByHand(repo, inn.id, out.id)).toEqual({ outId: out.id, inId: inn.id, linkType: "flex_repayment", kind: "flex_repayment" });
    expect(repo.saved).toHaveLength(1);
  });

  it("refuses links that can't be one transfer", async () => {
    const out = leg();
    const cases: [ManualLeg, string][] = [
      [leg({ accountId: "amex", amountMinor: 9000 }), "same amount"],
      [leg({ amountMinor: 10000 }), "same account"],
      [leg({ accountId: "amex", amountMinor: 10000, linked: true }), "already linked"],
      [leg({ accountId: "amex", amountMinor: -10000 }), "same amount"],
    ];
    for (const [other, why] of cases) {
      await expect(linkByHand(new FakeRepo([out, other]), out.id, other.id)).rejects.toThrow(new RegExp(why));
    }
    await expect(linkByHand(new FakeRepo([out]), out.id, "missing")).rejects.toThrow(TransferLinkError);
    await expect(linkByHand(new FakeRepo([out]), out.id, out.id)).rejects.toThrow(TransferLinkError);
  });
});

describe("markOtherSideUntracked", () => {
  it("saves a one-sided link for transfer kinds only", async () => {
    const repay = leg();
    const repo = new FakeRepo([repay, leg({ id: "buy", kind: "card_purchase" })]);
    expect(await markOtherSideUntracked(repo, repay.id)).toEqual({ outId: repay.id, inId: null, linkType: "card_repayment", kind: "card_repayment" });
    await expect(markOtherSideUntracked(repo, "buy")).rejects.toThrow(TransferLinkError);
  });
});
