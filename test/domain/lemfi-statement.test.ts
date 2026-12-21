import { describe, expect, it } from "vitest";
import {
  chooseFunding,
  type FundingCandidate,
  type ImportedRemittance,
  importLemfiStatement,
  type LemfiImportRepository,
  type LemfiStatementRow,
  type MerchantStats,
  pairTopUps,
} from "../../src/domain/remittances";

const topUp = (at: string, amountMinor: number, bank: string | null = "BARCLAYS", last4: string | null = "0000"): LemfiStatementRow => ({ type: "top_up", at, amountMinor, bank, last4 });
const sent = (at: string, amountMinor: number, recipient: string | null = "Example Person"): LemfiStatementRow => ({ type: "sent", at, amountMinor, recipient });
const cand = (transactionId: string, localDate: string, p: Partial<FundingCandidate> = {}): FundingCandidate => ({
  transactionId,
  localDate,
  paidMinor: 50000,
  accountName: "Barclays Current",
  accountLast4: null,
  kind: "bank_transfer_out",
  ...p,
});

describe("pairTopUps", () => {
  it("pairs each transfer with the nearest top-up of the same amount within a day, once", () => {
    const a = topUp("2030-03-01T10:00", 50000);
    const b = topUp("2030-03-01T10:05", 50000);
    const far = topUp("2030-03-05T10:00", 20000);
    const s1 = sent("2030-03-01T10:06", 50000);
    const s2 = sent("2030-03-01T11:00", 50000);
    const s3 = sent("2030-03-03T10:00", 20000);
    const pairs = pairTopUps([a, b, far, s1, s2, s3]);
    expect(pairs.get(s1 as never)).toBe(b);
    expect(pairs.get(s2 as never)).toBe(a);
    expect(pairs.has(s3 as never)).toBe(false);
  });
});

describe("chooseFunding", () => {
  const t = topUp("2030-03-01T10:00", 50000) as Extract<LemfiStatementRow, { type: "top_up" }>;

  it("picks the payment from the bank LemFi names", () => {
    expect(chooseFunding("2030-03-01", t, [cand("monzo", "2030-03-01", { accountName: "Monzo Current" }), cand("barclays", "2030-03-01")])).toBe("barclays");
  });

  it("picks nothing when the named bank has no payment", () => {
    expect(chooseFunding("2030-03-01", t, [cand("starling", "2030-03-01", { accountName: "Starling Personal" })])).toBeNull();
  });

  it("prefers matching account digits when accounts have them", () => {
    const c = [cand("x", "2030-03-01", { accountLast4: "1111" }), cand("y", "2030-03-01", { accountLast4: "0000" })];
    expect(chooseFunding("2030-03-01", t, c)).toBe("y");
  });

  it("leaves moves between your own accounts as a last resort and refuses a tie", () => {
    expect(chooseFunding("2030-03-01", undefined, [cand("own", "2030-03-01", { kind: "internal_transfer" }), cand("pay", "2030-02-28")])).toBe("pay");
    expect(chooseFunding("2030-03-01", undefined, [cand("a", "2030-02-28"), cand("b", "2030-03-02")])).toBeNull();
    expect(chooseFunding("2030-03-01", undefined, [cand("a", "2030-02-28"), cand("b", "2030-03-01")])).toBe("b");
  });
});

class FakeRepo implements LemfiImportRepository {
  saved: ImportedRemittance[] = [];
  rules: string[] = [];
  hand: Awaited<ReturnType<LemfiImportRepository["existing"]>> = [];
  bank: FundingCandidate[] = [];
  stats: MerchantStats[] = [];
  async existing() {
    return [...this.hand, ...this.saved.map((s) => ({ sentOn: s.sentOn, sendAmountMinor: s.sendAmountMinor, feeMinor: 0, reference: s.reference, fundingTransactionId: s.fundingTransactionId, recipientName: s.recipientName, purpose: s.purpose }))];
  }
  async fundingCandidates(paid: number, from: string, to: string) {
    return this.bank.filter((b) => b.paidMinor === paid && b.localDate >= from && b.localDate <= to);
  }
  async save(rows: readonly ImportedRemittance[]) {
    this.saved.push(...rows);
    return rows.length;
  }
  links: { reference: string; fundingTransactionId: string }[] = [];
  async linkFunding(links: readonly { reference: string; fundingTransactionId: string }[]) {
    this.links.push(...links);
    for (const l of links) this.saved.find((s) => s.reference === l.reference)!.fundingTransactionId = l.fundingTransactionId;
    return links.length;
  }
  async merchantStats() {
    return this.stats;
  }
  async saveLemfiPayeeRule(id: string) {
    this.rules.push(id);
    return true;
  }
}

describe("importLemfiStatement", () => {
  const rows = [topUp("2030-03-01T10:00", 50000), sent("2030-03-01T10:02", 50000), sent("2030-04-01T09:00", 30000, null), { type: "other", at: "2030-04-02T09:00" } as const];

  it("records every transfer, matches bank payments, and adds nothing on a second import", async () => {
    const repo = new FakeRepo();
    repo.bank = [cand("pay1", "2030-02-27"), cand("pay2", "2030-04-01", { paidMinor: 30000 })];
    expect(await importLemfiStatement(repo, rows)).toEqual({ transfers: 2, added: 2, alreadyRecorded: 0, matched: 2, linkedLater: 0, payeesLearned: 0 });
    expect(repo.saved).toEqual([
      { reference: "statement:2030-03-01T10:02:50000", sentOn: "2030-03-01", sendAmountMinor: 50000, recipientName: "Example Person", purpose: "other", fundingTransactionId: "pay1" },
      { reference: "statement:2030-04-01T09:00:30000", sentOn: "2030-04-01", sendAmountMinor: 30000, recipientName: null, purpose: "other", fundingTransactionId: "pay2" },
    ]);
    expect(await importLemfiStatement(repo, rows)).toMatchObject({ added: 0, alreadyRecorded: 2 });
  });

  it("finds a bank payment dated up to three days after the transfer, and links it on a later import", async () => {
    const late = [sent("2030-05-10T09:00", 40000), sent("2030-06-10T09:00", 60000)];
    const repo = new FakeRepo();
    repo.bank = [cand("three-after", "2030-05-13", { paidMinor: 40000 }), cand("four-after", "2030-06-14", { paidMinor: 60000 })];
    expect(await importLemfiStatement(repo, late)).toMatchObject({ added: 2, matched: 1, linkedLater: 0 });
    expect(repo.saved.map((s) => s.fundingTransactionId)).toEqual(["three-after", null]);

    // The bank payment turns up later (a newer bank import): the next statement import ties it up.
    repo.bank.push(cand("arrived", "2030-06-12", { paidMinor: 60000 }));
    expect(await importLemfiStatement(repo, late)).toMatchObject({ added: 0, alreadyRecorded: 2, linkedLater: 1 });
    expect(repo.links).toEqual([{ reference: "statement:2030-06-10T09:00:60000", fundingTransactionId: "arrived" }]);
    expect(await importLemfiStatement(repo, late)).toMatchObject({ linkedLater: 0 });
  });

  it("skips transfers you already entered by hand", async () => {
    const repo = new FakeRepo();
    repo.hand = [{ sentOn: "2030-03-02", sendAmountMinor: 49801, feeMinor: 199, reference: null, fundingTransactionId: null, recipientName: null, purpose: "home" }];
    expect(await importLemfiStatement(repo, rows)).toMatchObject({ added: 1, alreadyRecorded: 1, matched: 0 });
  });

  it("learns a payee only when most of its payments are LemFi transfers", async () => {
    const repo = new FakeRepo();
    repo.stats = [
      { merchantId: "lemfi", linked: 5, outgoing: 6 },
      { merchantId: "rent", linked: 3, outgoing: 12 },
      { merchantId: "once", linked: 1, outgoing: 1 },
    ];
    expect((await importLemfiStatement(repo, rows)).payeesLearned).toBe(1);
    expect(repo.rules).toEqual(["lemfi"]);
  });

  it("gives a new transfer the purpose of your latest one to the same person", async () => {
    const repo = new FakeRepo();
    repo.hand = [
      { sentOn: "2029-01-01", sendAmountMinor: 1, feeMinor: 0, reference: null, fundingTransactionId: null, recipientName: "example person", purpose: "home" },
      { sentOn: "2029-06-01", sendAmountMinor: 2, feeMinor: 0, reference: null, fundingTransactionId: null, recipientName: "Example Person ", purpose: "loan" },
    ];
    await importLemfiStatement(repo, rows);
    expect(repo.saved.map((s) => [s.recipientName, s.purpose])).toEqual([
      ["Example Person", "loan"],
      [null, "other"],
    ]);
  });

  it("numbers two identical transfers in the same minute", async () => {
    const repo = new FakeRepo();
    await importLemfiStatement(repo, [sent("2030-03-01T10:02", 100), sent("2030-03-01T10:02", 100)]);
    expect(repo.saved.map((s) => s.reference)).toEqual(["statement:2030-03-01T10:02:100", "statement:2030-03-01T10:02:100#2"]);
  });
});
