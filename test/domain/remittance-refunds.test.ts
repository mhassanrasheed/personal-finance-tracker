import { describe, expect, it } from "vitest";
import { type DashboardRow, isMoneyIn, loadDashboard, sentAbroadOf, spendOf } from "../../src/domain/dashboard";
import { amountFor } from "../../src/domain/figures";
import { homeExpenses, matchRefunds, type Remittance, type RemittanceRefund, remittanceInsights, summariseRemittances, yearToDate } from "../../src/domain/remittances";
import { monthlySavings, sentHomeOf } from "../../src/domain/savings";
import { summariseTaxYear, taxYear } from "../../src/domain/tax-year";

let n = 0;
const send = (sentOn: string, paidMinor: number, x: Partial<Remittance> = {}): Remittance => ({
  id: `s${++n}`,
  sentOn,
  sendAmountMinor: paidMinor,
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
  ...x,
});
const back = (localDate: string, amountMinor: number, x: Partial<RemittanceRefund> = {}): RemittanceRefund => ({ transactionId: `b${++n}`, localDate, amountMinor, purpose: "home", ...x });
const row = (localDate: string, amountMinor: number, x: Partial<DashboardRow> = {}): DashboardRow => ({
  id: `r${++n}`,
  localDate,
  amountMinor,
  kind: "remittance",
  categoryId: "c",
  categoryName: "International transfers",
  categorySlug: "international-transfers",
  categoryLeafSlug: "international-transfers.home",
  categoryIsSpending: false,
  description: "EXAMPLE TRANSFER SERVICE",
  account: "Current",
  ...x,
});

describe("money back from a transfer service", () => {
  it("takes off what was sent, and is never income or spending", () => {
    const r = row("2030-04-02", 20000);
    expect([sentAbroadOf(r), sentHomeOf(r), amountFor("sent-home.home", r)]).toEqual([-20000, -20000, -20000]);
    expect([isMoneyIn(r), spendOf(r)]).toEqual([false, 0]);
  });

  it("counts the same when the bank called it income and you filed it under money sent abroad", () => {
    const r = row("2030-04-02", 20000, { kind: "income" });
    expect([sentAbroadOf(r), sentHomeOf(r), isMoneyIn(r), spendOf(r)]).toEqual([-20000, -20000, false, 0]);
    // A move between your own accounts stays one.
    expect(sentAbroadOf(row("2030-04-02", 20000, { kind: "internal_transfer" }))).toBe(0);
  });

  it("comes off loans sent abroad, not money for home, when it was a loan", () => {
    const r = row("2030-04-02", 20000, { categoryLeafSlug: "international-transfers.loans" });
    expect([sentHomeOf(r), amountFor("loans-abroad", r)]).toEqual([0, -20000]);
  });

  it("gives the same total on the Overview, Savings, Tax year and Remittances, in the month it arrives", async () => {
    const rows = [row("2030-04-10", -50000), row("2030-05-03", 50000), row("2030-05-10", -30000)];
    const list = [send("2030-04-10", 50000, { refunded: true }), send("2030-05-10", 30000)];
    const refunds = [back("2030-05-03", 50000)];
    const repo = { rowsBetween: async (from: string, to: string) => rows.filter((r) => r.localDate >= from && r.localDate <= to), reviewCount: async () => 0 };
    const overview = await loadDashboard(repo, "month", "2030-05-31");
    expect([overview.previous.sentAbroadMinor, overview.current.sentAbroadMinor]).toEqual([50000, -20000]);
    expect(monthlySavings(rows, ["2030-04", "2030-05"], "2030-06").map((m) => m.sentHomeMinor)).toEqual([50000, -20000]);
    const tax = summariseTaxYear({ rows, remittances: list, loans: [], bankFrom: "2030-04-01" }, taxYear(2030), "2030-05-31");
    expect([tax.sentHome.totalMinor, tax.recordedTransfersMinor]).toEqual([30000, 30000]);
    const totals = summariseRemittances(list, refunds);
    expect(totals.byMonth.map((m) => [m.key, m.paidMinor, m.refundedMinor, m.count])).toEqual([["2030-05", -20000, 50000, 1], ["2030-04", 50000, 0, 1]]);
    expect([totals.byYear[0]!.paidMinor, totals.byPurpose[0]!.paidMinor, totals.all!.paidMinor]).toEqual([30000, 30000, 30000]);
    expect(yearToDate(list, "2030-05-31", refunds).current!.paidMinor).toBe(30000);
    const insights = remittanceInsights(list, { today: "2030-05-31", refunds });
    expect([insights.years[0]!.sentHomeMinor, insights.yearToDate.paidMinor, insights.months.at(-1)!.paidMinor]).toEqual([30000, 30000, -20000]);
    const home = homeExpenses(list, "2030-05-31", refunds);
    expect([home.years[0]!.paidMinor, home.monthsOf("2030")[4]!.paidMinor]).toEqual([30000, -20000]);
  });

  it("shows a month that only had money back", () => {
    expect(summariseRemittances([send("2030-04-10", 50000)], [back("2030-05-03", 10000)]).byMonth.map((m) => [m.key, m.paidMinor, m.count])).toEqual([
      ["2030-05", -10000, 0],
      ["2030-04", 50000, 1],
    ]);
  });

  it("leaves a returned transfer out of rates, people and rupees received: it never got there", () => {
    const list = [send("2030-04-10", 50000, { refunded: true, receiveAmountMinor: 18_000_000 }), send("2030-05-10", 30000, { receiveAmountMinor: 11_100_000, recipientName: "Other Example" })];
    const refunds = [back("2030-04-12", 50000)];
    const i = remittanceInsights(list, { today: "2030-05-31", refunds });
    expect(i.recipients.map((r) => r.name)).toEqual(["Other Example"]);
    expect(i.rates.points).toHaveLength(1);
    expect(i.biggest.map((r) => r.sendAmountMinor)).toEqual([30000]);
    expect(summariseRemittances(list, refunds).all).toMatchObject({ receivedMinor: 11_100_000, receivedCount: 1, effectiveRate: 370 });
  });
});

describe("matchRefunds", () => {
  const ties = (sends: Remittance[], refunds: RemittanceRefund[], waiting: { localDate: string; paidMinor: number }[] = []) =>
    matchRefunds(sends, refunds, waiting.map((w, i) => ({ transactionId: `w${i}`, account: "Current", description: "EXAMPLE", ...w }))).map((t) => [t.refundId, t.remittanceId]);

  it("ties money back to the one transfer of that amount sent before it", () => {
    const s = send("2030-04-10", 50199, { sendAmountMinor: 50000, feeMinor: 199 });
    const b = back("2030-04-13", 50199);
    expect(ties([s, send("2030-04-11", 30000), send("2030-04-20", 50199)], [b])).toEqual([[b.transactionId, s.id]]);
  });

  it("ties nothing for part of an amount, one sent afterwards, or one sent long before", () => {
    expect(ties([send("2030-04-10", 50000)], [back("2030-04-12", 25000)])).toEqual([]);
    expect(ties([send("2030-04-10", 50000)], [back("2030-04-09", 50000)])).toEqual([]);
    expect(ties([send("2030-04-10", 50000)], [back("2030-05-11", 50000)])).toEqual([]);
  });

  it("ties nothing when two transfers, or two refunds, fit", () => {
    expect(ties([send("2030-04-10", 50000), send("2030-04-11", 50000)], [back("2030-04-12", 50000)])).toEqual([]);
    expect(ties([send("2030-04-10", 50000)], [back("2030-04-12", 50000), back("2030-04-13", 50000)])).toEqual([]);
  });

  it("counts a payment with no transfer recorded as one that could fit, unless it is the same transfer", () => {
    const s = send("2030-04-10", 50000, { fundingTransactionId: "paid" });
    const b = back("2030-04-20", 50000);
    expect(ties([s], [b], [{ localDate: "2030-04-15", paidMinor: 50000 }])).toEqual([]);
    const unlinked = send("2030-04-10", 50000);
    expect(ties([unlinked], [b], [{ localDate: "2030-04-11", paidMinor: 50000 }])).toEqual([[b.transactionId, unlinked.id]]);
  });

  it("gives the same answer once a transfer is marked returned", () => {
    const s = send("2030-04-10", 50000, { refunded: true });
    const b = back("2030-04-12", 50000);
    expect(ties([s], [b])).toEqual([[b.transactionId, s.id]]);
  });
});
