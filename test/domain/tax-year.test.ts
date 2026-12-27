import { describe, expect, it } from "vitest";
import type { DashboardRow } from "../../src/domain/dashboard";
import type { LedgerEntry } from "../../src/domain/loans";
import type { Remittance } from "../../src/domain/remittances";
import { monthlySavings } from "../../src/domain/savings";
import { loadTaxYears, summariseTaxYear, taxYear, taxYearCsv, taxYearOf, taxYearRows } from "../../src/domain/tax-year";

let n = 0;
const row = (localDate: string, amountMinor: number, kind: DashboardRow["kind"], x: Partial<DashboardRow> = {}): DashboardRow => ({
  id: `r${++n}`,
  localDate,
  amountMinor,
  kind,
  categoryId: null,
  categoryName: null,
  categorySlug: null,
  categoryIsSpending: null,
  description: "EXAMPLE",
  account: "Current",
  ...x,
});
const salary = (d: string, minor = 300000) => row(d, minor, "income", { categorySlug: "income", categoryLeafSlug: "income.salary", categoryName: "Income", categoryIsSpending: false });
const spend = (d: string, minor: number, slug = "groceries", name = "Groceries") => row(d, -minor, "card_purchase", { categorySlug: slug, categoryName: name, categoryIsSpending: true });
const home = (d: string, minor: number, leaf = "international-transfers.home") =>
  row(d, -minor, "remittance", { categorySlug: "international-transfers", categoryLeafSlug: leaf, categoryIsSpending: false });
const transfer = (sentOn: string, paid: number): Remittance => ({
  id: `t${++n}`,
  sentOn,
  sendAmountMinor: paid,
  feeMinor: 0,
  receiveAmountMinor: null,
  receiveCurrency: "PKR",
  recipientName: null,
  purpose: "home",
  reference: null,
  notes: null,
  fundingTransactionId: null,
  fundingAccount: null,
  refunded: false,
});
const loan = (date: string, type: LedgerEntry["type"], amountMinor: number, currency = "GBP"): LedgerEntry =>
  ({ id: `l${++n}`, source: "manual", date, type, amountMinor, currency, name: null, personId: null, account: null, note: null, splitwise: null, balanceMinor: 0 }) as LedgerEntry;

describe("tax years", () => {
  it("runs from 6 April to 5 April, named by both years", () => {
    expect(taxYearOf("2030-04-05")).toEqual({ start: 2029, label: "2029/30", from: "2029-04-06", to: "2030-04-05" });
    expect(taxYearOf("2030-04-06").label).toBe("2030/31");
    expect(taxYearOf("2030-01-15").start).toBe(2029);
    expect(taxYear(2099).label).toBe("2099/00");
  });
});

describe("summariseTaxYear", () => {
  const rows = [
    salary("2030-04-05"), // last tax year
    salary("2030-04-30"),
    row("2030-05-01", 1500, "interest_earned", { categorySlug: "income", categoryName: "Income", categoryIsSpending: false }),
    row("2030-05-02", 20000, "income", { categorySlug: "income", categoryLeafSlug: "income", categoryName: "Income", categoryIsSpending: false }),
    spend("2030-04-10", 50000),
    spend("2030-05-10", 30000, "eating-out", "Eating out"),
    { ...spend("2030-05-11", 9000, "eating-out", "Eating out"), shareMinor: 4500 },
    home("2030-04-20", 40000),
    home("2030-05-20", 10000, "international-transfers.charity"),
    home("2030-05-21", 25000, "international-transfers.loans"),
    row("2030-05-22", -60000, "standing_order", { categorySlug: "savings-investments", categoryLeafSlug: "savings-investments.investing", categoryIsSpending: false }),
    row("2030-05-23", -70000, "internal_transfer", { categorySlug: "transfers", categoryIsSpending: false }),
  ];
  const input = {
    rows,
    remittances: [transfer("2030-01-01", 1), transfer("2030-04-20", 40000), transfer("2030-05-21", 25000)],
    loans: [loan("2030-05-01", "lent", 10000), loan("2030-05-02", "paid_back", 4000), loan("2030-05-03", "lent", 99999, "PKR"), loan("2029-05-01", "lent", 1)],
    bankFrom: "2030-04-20",
  };
  const s = summariseTaxYear(input, taxYear(2030), "2030-05-31");

  it("counts income by kind, spending by category at your share, and sent home by purpose with loans apart", () => {
    expect(s.income).toEqual({
      totalMinor: 321500,
      lines: [
        { key: "salary", figure: "income.salary", label: "Salary", minor: 300000 },
        { key: "other", figure: "income.other", label: "Other income", minor: 20000 },
        { key: "interest", figure: "income.interest", label: "Interest", minor: 1500 },
      ],
    });
    expect(s.interestMinor).toBe(1500);
    expect(s.spending).toEqual({
      totalMinor: 84500,
      byCategory: [
        { key: "groceries", figure: "spending.groceries", label: "Groceries", minor: 50000 },
        { key: "eating-out", figure: "spending.eating-out", label: "Eating out", minor: 34500 },
      ],
    });
    expect(s.sentHome).toEqual({
      totalMinor: 50000,
      byPurpose: [
        { key: "home", figure: "sent-home.home", label: "Home expenses", minor: 40000 },
        { key: "charity", figure: "sent-home.charity", label: "Charity", minor: 10000 },
      ],
      loansAbroadMinor: 25000,
    });
    expect([s.investedMinor, s.keptMinor, s.rate]).toEqual([60000, 321500 - 84500 - 50000, (321500 - 84500 - 50000) / 321500]);
    expect([s.recordedTransfers, s.recordedTransfersMinor]).toEqual([2, 65000]);
    expect(s.loans).toEqual({ outMinor: 10000, inMinor: 4000, netMinor: 6000 });
  });

  it("agrees with Savings month by month, months running from the 6th", () => {
    expect(s.months.map((m) => [m.month, m.finished])).toEqual([
      ["2030-04", true],
      ["2030-05", false],
    ]);
    const april = monthlySavings(rows.filter((r) => r.localDate >= "2030-04-06" && r.localDate <= "2030-05-05"), ["2030-04", "2030-05"], "2031-01");
    expect(s.months[0]!.keptMinor).toBe(april.reduce((t, m) => t + m.keptMinor, 0));
    expect(s.months.reduce((t, m) => t + m.keptMinor, 0)).toBe(s.keptMinor);
  });

  it("says how much of the year bank history covers", () => {
    // 6 Apr to 31 May is 56 days; bank history from 20 Apr covers 42.
    expect(s.coverage).toEqual({ days: 56, bankDays: 42, share: 42 / 56, bankFrom: "2030-04-20", transfersRecorded: true });
    expect(s.soFar).toBe(true);
    const before = summariseTaxYear({ ...input, bankFrom: "2031-01-01" }, taxYear(2029), "2030-05-31");
    expect(before.coverage).toMatchObject({ days: 365, bankDays: 0, share: 0, bankFrom: null, transfersRecorded: true });
    expect(before.soFar).toBe(false);
  });

  it("exports totals only, in pounds", () => {
    expect(taxYearRows(s).find((r) => r.item === "Loans sent abroad")!.minor).toBe(25000);
    const csv = taxYearCsv(s);
    expect(csv.split("\n")[0]).toBe("Section,Item,Amount (GBP)");
    expect(csv).toContain("Tax year,2030/31,");
    expect(csv).toContain("Income,Salary,3000.00");
    expect(csv).toContain("Bank history,75% of days,");
    expect(csv).not.toContain("EXAMPLE");
  });
});

describe("loadTaxYears", () => {
  it("lists every year with data, picks the current one, and compares with last year so far", async () => {
    const asked: string[][] = [];
    const t = await loadTaxYears(
      {
        rowsBetween: async (from, to) => (asked.push([from, to]), [salary("2029-06-01", 100000), salary("2029-12-01", 100000), salary("2030-05-01", 200000)]),
        remittances: async () => [transfer("2028-12-01", 5000)],
        loanEntries: async () => [],
        bankFrom: async () => "2029-05-01",
      },
      "2030-05-31",
      null,
    );
    expect(t.years.map((y) => y.label)).toEqual(["2030/31", "2029/30", "2028/29"]);
    expect(asked).toEqual([["2028-04-06", "2030-05-31"]]);
    expect(t.selected.year.label).toBe("2030/31");
    expect(t.selected.income.totalMinor).toBe(200000);
    expect(t.lastYearSoFar?.through).toBe("2029-05-31");
    expect(t.lastYearSoFar?.income.totalMinor).toBe(0);
    expect(t.all.map((y) => y.income.totalMinor)).toEqual([200000, 200000, 0]);
    const past = await loadTaxYears({ rowsBetween: async () => [], remittances: async () => [], loanEntries: async () => [], bankFrom: async () => null }, "2030-05-31", 2029);
    expect([past.years.length, past.selected.year.start, past.lastYearSoFar]).toEqual([1, 2030, null]);
  });
});
