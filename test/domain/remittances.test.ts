import { describe, expect, it } from "vitest";
import {
  effectiveRateOf,
  findFunding,
  groupHistory,
  parseRemittanceView,
  parseRemittanceInput,
  rateOf,
  remittanceHref,
  recordRemittance,
  type Remittance,
  type RemittanceInput,
  RemittanceInputError,
  type RemittanceRepository,
  summariseRemittances,
  type WaitingPayment,
  yearToDate,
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
  refunded: false,
});

describe("summariseRemittances", () => {
  it("totals by year and month, newest first, with the rate after fees", () => {
    const s = summariseRemittances([r("2030-11-02", 19900, 100, 7_400_000), r("2030-12-01", 29900, 100, 11_100_000), r("2029-12-01", 10000, 0, 3_500_000)]);
    expect(s.byYear.map((y) => [y.key, y.count, y.paidMinor, y.feeMinor, y.receivedMinor, y.effectiveRate])).toEqual([
      ["2030", 2, 50000, 200, 18_500_000, 370],
      ["2029", 1, 10000, 0, 3_500_000, 350],
    ]);
    expect(s.byMonth.map((m) => m.key)).toEqual(["2030-12", "2030-11", "2029-12"]);
    expect(s.byPurpose.map((p) => [p.key, p.count, p.paidMinor])).toEqual([["home", 3, 60000]]);
    expect(s.all).toMatchObject({ count: 3, paidMinor: 60000, feeMinor: 200, receivedMinor: 22_000_000 });
    expect(summariseRemittances([]).all).toBeNull();
  });

  it("works out the rate only over transfers with rupees entered", () => {
    const s = summariseRemittances([r("2030-11-02", 19900, 100, 7_400_000), r("2030-12-01", 30000, 0, null), r("2029-12-01", 10000, 0, null)]);
    expect(s.byYear.map((y) => [y.receivedCount, y.count])).toEqual([[1, 2], [0, 1]]);
    expect(s.byYear.map((y) => [y.key, y.paidMinor, y.receivedMinor, y.effectiveRate])).toEqual([
      ["2030", 50000, 7_400_000, 370],
      ["2029", 10000, 0, null],
    ]);
  });
});

describe("yearToDate", () => {
  it("compares this year with last year up to the same day", () => {
    const rows = [r("2030-06-15", 20000, 100, null), r("2030-01-02", 10000, 0, null), r("2029-12-01", 5000, 0, null), r("2029-06-15", 7000, 50, null), r("2028-06-01", 9999, 0, null)];
    expect(yearToDate(rows, "2030-06-15")).toMatchObject({ year: "2030", current: { count: 2, paidMinor: 30100, feeMinor: 100 }, previousSoFarMinor: 7050, previousMinor: 12050 });
  });
  it("has no totals before the first transfer of the year", () => {
    expect(yearToDate([r("2029-06-15", 7000, 0, null)], "2030-01-01")).toEqual({ year: "2030", current: null, previousSoFarMinor: 0, previousMinor: 7000 });
  });
});

describe("remittance page view", () => {
  it("reads the address and leaves defaults out of it", () => {
    expect(parseRemittanceView({})).toEqual({ insights: false, homeYear: null, by: "purpose", all: false });
    expect(parseRemittanceView({ by: "month", history: "all" })).toEqual({ insights: false, homeYear: null, by: "month", all: true });
    expect(parseRemittanceView({ view: "insights", home: "2029" }).homeYear).toBe("2029");
    expect(parseRemittanceView({ home: "x" }).homeYear).toBeNull();
    expect(parseRemittanceView({ view: "insights" }).insights).toBe(true);
    expect(parseRemittanceView({ by: "toString" }).by).toBe("purpose");
    expect(remittanceHref({ insights: false, homeYear: null, by: "purpose", all: false })).toBe("/remittances");
    expect(remittanceHref({ insights: false, homeYear: "2029", by: "year", all: true })).toBe("/remittances?by=year&history=all");
    expect(remittanceHref({ insights: true, homeYear: null, by: "year", all: true })).toBe("/remittances?view=insights");
    expect(remittanceHref({ insights: true, homeYear: "2029", by: "year", all: true })).toBe("/remittances?view=insights&home=2029");
  });
  it("groups the latest transfers by year, with each year's whole total", () => {
    const rows = [r("2030-03-01", 300, 0, null), r("2029-12-01", 200, 0, null), r("2029-11-01", 100, 0, null)];
    const { byYear } = summariseRemittances(rows);
    expect(groupHistory(rows, byYear, 2).map((y) => [y.total.key, y.total.paidMinor, y.items.map((i) => i.id)])).toEqual([
      ["2030", 300, ["2030-03-01"]],
      ["2029", 300, ["2029-12-01"]],
    ]);
    expect(groupHistory(rows, byYear, 1)).toHaveLength(1);
  });
});
