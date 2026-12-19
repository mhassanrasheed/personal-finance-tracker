import { describe, expect, it } from "vitest";
import {
  effectiveRateOf,
  findFunding,
  parseRemittanceInput,
  rateOf,
  recordRemittance,
  type Remittance,
  type RemittanceInput,
  RemittanceInputError,
  type RemittanceRepository,
  summariseRemittances,
  type WaitingPayment,
} from "../../src/domain/remittances";

const TODAY = "2030-12-31";
const form = (p: Record<string, unknown> = {}) => ({ sentOn: "2030-12-01", paid: "500", fee: "1.99", received: "185000", purpose: "home", ...p });

describe("parseRemittanceInput", () => {
  it("splits what you paid into the converted amount and the fee", () => {
    const r = parseRemittanceInput(form({ recipient: "  Example Person ", reference: "" }), TODAY);
    expect(r).toMatchObject({ sentOn: "2030-12-01", sendAmountMinor: 49801, feeMinor: 199, receiveAmountMinor: 18_500_000, recipientName: "Example Person", reference: null, purpose: "home" });
    expect(parseRemittanceInput(form({ fee: "" }), TODAY).feeMinor).toBe(0);
    expect(parseRemittanceInput(form({ purpose: "nonsense" }), TODAY).purpose).toBe("home");
    expect(parseRemittanceInput(form({ received: " " }), TODAY).receiveAmountMinor).toBeNull();
  });

  it("explains bad input", () => {
    for (const bad of [{ sentOn: "" }, { sentOn: "2031-01-01" }, { paid: "abc" }, { paid: "0" }, { received: "lots" }, { fee: "600" }, { fee: "-1" }]) {
      expect(() => parseRemittanceInput(form(bad), TODAY)).toThrow(RemittanceInputError);
    }
  });
});

describe("rates", () => {
  it("gives the quoted rate and the rate after the fee", () => {
    const r = { sendAmountMinor: 49801, feeMinor: 199, receiveAmountMinor: 18_500_000 };
    expect(rateOf(r)).toBe(371.48);
    expect(effectiveRateOf(r)).toBe(370);
    expect(rateOf({ sendAmountMinor: 0, receiveAmountMinor: 1 })).toBeNull();
    expect(effectiveRateOf({ sendAmountMinor: 100, feeMinor: 0, receiveAmountMinor: null })).toBeNull();
  });
});

const wait = (id: string, localDate: string, paidMinor: number): WaitingPayment => ({ transactionId: id, localDate, paidMinor, account: "Current", description: "x" });

describe("findFunding", () => {
  const input = { sentOn: "2030-12-05", sendAmountMinor: 49801, feeMinor: 199 };
  it("picks the only payment of the same total within 3 days", () => {
    expect(findFunding(input, [wait("a", "2030-12-03", 50000), wait("b", "2030-12-05", 40000), wait("c", "2030-12-20", 50000)])).toBe("a");
  });
  it("picks nothing when two payments fit", () => {
    expect(findFunding(input, [wait("a", "2030-12-04", 50000), wait("b", "2030-12-06", 50000)])).toBeNull();
  });
});

class FakeRepo implements RemittanceRepository {
  created: RemittanceInput[] = [];
  constructor(private readonly waiting: WaitingPayment[]) {}
  async list() {
    return [];
  }
  async waitingPayments() {
    return this.waiting;
  }
  async create(i: RemittanceInput) {
    this.created.push(i);
    return "new";
  }
  async remove() {
    return true;
  }
  async setPurpose() {
    return 0;
  }
}

describe("recordRemittance", () => {
  const input = parseRemittanceInput(form(), TODAY);
  it("ties it to its payment when it finds one, or to the payment you picked", async () => {
    const repo = new FakeRepo([wait("a", "2030-12-02", 50000), wait("b", "2030-12-20", 1000)]);
    expect(await recordRemittance(repo, input)).toEqual({ id: "new", linked: true });
    expect(await recordRemittance(repo, { ...input, fundingTransactionId: "b" })).toEqual({ id: "new", linked: true });
    expect(repo.created.map((c) => c.fundingTransactionId)).toEqual(["a", "b"]);
  });
  it("records it unlinked when no payment fits, and refuses a payment that's taken", async () => {
    const repo = new FakeRepo([]);
    expect(await recordRemittance(repo, input)).toEqual({ id: "new", linked: false });
    await expect(recordRemittance(repo, { ...input, fundingTransactionId: "gone" })).rejects.toThrow(RemittanceInputError);
  });
});

describe("summariseRemittances", () => {
  const r = (sentOn: string, sendAmountMinor: number, feeMinor: number, receiveAmountMinor: number | null): Remittance => ({
    id: sentOn,
    sentOn,
    sendAmountMinor,
    feeMinor,
    receiveAmountMinor,
    receiveCurrency: "PKR",
    recipientName: null,
    purpose: "home",
    reference: null,
    notes: null,
    fundingTransactionId: null,
    fundingAccount: null,
  });
  it("totals by year and month, newest first, with the rate after fees", () => {
    const s = summariseRemittances([r("2030-11-02", 19900, 100, 7_400_000), r("2030-12-01", 29900, 100, 11_100_000), r("2029-12-01", 10000, 0, 3_500_000)]);
    expect(s.byYear.map((y) => [y.key, y.count, y.paidMinor, y.feeMinor, y.receivedMinor, y.effectiveRate])).toEqual([
      ["2030", 2, 50000, 200, 18_500_000, 370],
      ["2029", 1, 10000, 0, 3_500_000, 350],
    ]);
    expect(s.byMonth.map((m) => m.key)).toEqual(["2030-12", "2030-11", "2029-12"]);
    expect(s.byPurpose.map((p) => [p.key, p.count, p.paidMinor])).toEqual([["home", 3, 60000]]);
  });

  it("works out the rate only over transfers with rupees entered", () => {
    const s = summariseRemittances([r("2030-11-02", 19900, 100, 7_400_000), r("2030-12-01", 30000, 0, null), r("2029-12-01", 10000, 0, null)]);
    expect(s.byYear.map((y) => [y.key, y.paidMinor, y.receivedMinor, y.effectiveRate])).toEqual([
      ["2030", 50000, 7_400_000, 370],
      ["2029", 10000, 0, null],
    ]);
  });
});
