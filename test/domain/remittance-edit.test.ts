import { describe, expect, it } from "vitest";
import {
  editRemittance,
  FillError,
  fillRemittances,
  missingRupees,
  type Remittance,
  type RemittanceEdit,
  type RemittanceEditRepository,
  type RemittanceFill,
  RemittanceInputError,
  typedRate,
  type WaitingPayment,
} from "../../src/domain/remittances";

const TODAY = "2030-12-31";

const sent = (id: string, p: Partial<Remittance> = {}): Remittance => ({
  id,
  sentOn: "2030-03-10",
  sendAmountMinor: 50000,
  feeMinor: 0,
  receiveAmountMinor: null,
  receiveCurrency: "PKR",
  recipientName: "Example Person",
  purpose: "home",
  reference: null,
  notes: null,
  fundingTransactionId: null,
  fundingAccount: null,
  refunded: false,
  ...p,
});

class FakeRepo implements RemittanceEditRepository {
  edits: RemittanceEdit[] = [];
  filled: RemittanceFill[] = [];
  constructor(
    private readonly rows: Remittance[],
    private readonly waiting: WaitingPayment[] = [],
  ) {}
  async list() {
    return this.rows;
  }
  async waitingPayments() {
    return this.waiting;
  }
  async update(_: string, edit: RemittanceEdit) {
    this.edits.push(edit);
    return true;
  }
  async fill(rows: readonly RemittanceFill[]) {
    this.filled.push(...rows);
    return rows.length;
  }
}

const form = (p: Record<string, unknown> = {}) => ({ sentOn: "2030-04-01", paid: "400", fee: "1.99", received: "185,000", recipient: "New Name", reference: "NEW", ...p });

describe("editRemittance", () => {
  it("keeps what LemFi's statement says and takes the fee out of what you paid", async () => {
    const repo = new FakeRepo([sent("a", { reference: "statement:2030-03-10T10:01:50000", fundingTransactionId: "bank" })]);
    expect(await editRemittance(repo, "a", form(), TODAY)).toEqual({ linkedNow: false });
    expect(repo.edits).toEqual([
      {
        sentOn: "2030-03-10",
        sendAmountMinor: 49801,
        feeMinor: 199,
        receiveAmountMinor: 18_500_000,
        recipientName: "Example Person",
        reference: "statement:2030-03-10T10:01:50000",
        fundingTransactionId: "bank",
      },
    ]);
  });

  it("changes everything but the amount on one added by hand with a bank payment", async () => {
    const repo = new FakeRepo([sent("a", { fundingTransactionId: "bank" })]);
    await editRemittance(repo, "a", form(), TODAY);
    expect(repo.edits[0]).toMatchObject({ sentOn: "2030-04-01", sendAmountMinor: 49801, feeMinor: 199, recipientName: "New Name", reference: "NEW", fundingTransactionId: "bank" });
  });

  it("looks for the bank payment again when the amount is put right", async () => {
    const payment: WaitingPayment = { transactionId: "bank", localDate: "2030-04-02", paidMinor: 40000, account: "Current", description: "x" };
    const repo = new FakeRepo([sent("a")], [payment]);
    expect(await editRemittance(repo, "a", form({ received: "148000" }), TODAY)).toEqual({ linkedNow: true });
    expect(repo.edits[0]).toMatchObject({ sendAmountMinor: 39801, fundingTransactionId: "bank" });
  });

  it("can clear the rupees, and refuses a slip or a transfer that's gone", async () => {
    const repo = new FakeRepo([sent("a", { receiveAmountMinor: 18_500_000 })]);
    await editRemittance(repo, "a", form({ received: "" }), TODAY);
    expect(repo.edits[0]?.receiveAmountMinor).toBeNull();
    for (const received of ["14800", "1480000", "lots"]) await expect(editRemittance(repo, "a", form({ received }), TODAY)).rejects.toThrow(RemittanceInputError);
    await expect(editRemittance(repo, "gone", form(), TODAY)).rejects.toThrow("no longer exists");
    expect(repo.edits).toHaveLength(1);
  });
});

describe("fillRemittances", () => {
  const rows = [sent("a"), sent("b", { feeMinor: 100, sendAmountMinor: 9900 }), sent("c", { receiveAmountMinor: 18_000_000 }), sent("d", { refunded: true }), sent("e")];

  it("lists transfers that arrived without rupees entered", () => {
    expect(missingRupees(rows).map((r) => r.id)).toEqual(["a", "b", "e"]);
  });

  it("saves the rows you filled in and skips the rest", async () => {
    const repo = new FakeRepo(rows);
    const entries = [
      { id: "a", received: "185000", fee: "" },
      { id: "b", received: "", fee: "1.00" }, // as it was
      { id: "c", received: "185000", fee: "" }, // filled in elsewhere
      { id: "e", received: "", fee: "1.99" }, // only the fee
      { id: "gone", received: "185000", fee: "" },
    ];
    expect(await fillRemittances(repo, entries, TODAY)).toBe(2);
    expect(repo.filled).toEqual([
      { id: "a", sendAmountMinor: 50000, feeMinor: 0, receiveAmountMinor: 18_500_000 },
      { id: "e", sendAmountMinor: 49801, feeMinor: 199, receiveAmountMinor: null },
    ]);
  });

  it("saves nothing when a row is wrong, and says which", async () => {
    const repo = new FakeRepo(rows);
    const e = await fillRemittances(repo, [{ id: "a", received: "185000", fee: "" }, { id: "b", received: "370", fee: "1" }, { id: "e", received: "185000", fee: "600" }], TODAY).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(FillError);
    expect((e as FillError).rows).toEqual({ b: "That makes Rs 3.70 to £1. Check the rupees received.", e: "The fee must be less than what you paid." });
    expect(repo.filled).toEqual([]);
  });
});

describe("typedRate", () => {
  it("gives the rate once the amount reads as one", () => {
    expect(typedRate(50000, "185,000")).toBe(370);
    for (const unfinished of ["", "0", "18x"]) expect(typedRate(50000, unfinished)).toBeNull();
  });
});
