import { describe, expect, it } from "vitest";
import { type DashboardRow, loadDashboard } from "../../src/domain/dashboard";
import { intoPotsOf, investedOf, loadSavings, monthFor, monthlySavings, sentHomeOf, summariseSavings } from "../../src/domain/savings";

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
const pay = (date: string, minor = 300000) => row(date, minor, "income", { categorySlug: "income", categoryIsSpending: false });
const spend = (date: string, minor: number) => row(date, -minor, "card_purchase", { categorySlug: "groceries", categoryIsSpending: true });
const home = (date: string, minor: number, x: Partial<DashboardRow> = {}) => row(date, -minor, "remittance", { categorySlug: "international-transfers", categoryLeafSlug: "international-transfers.home", categoryIsSpending: false, ...x });

describe("monthlySavings", () => {
  it("splits what you kept into invested, moved into pots and left in your accounts", () => {
    const pot = (d: string, minor: number, x: Partial<DashboardRow> = {}) =>
      row(d, minor, "savings_transfer", { categorySlug: "savings-investments", categoryIsSpending: false, potId: "pot-1", ...x });
    const rows = [
      pay("2030-03-01"),
      spend("2030-03-02", 100000),
      pot("2030-03-03", -50000),
      pot("2030-03-04", 10000),
      // A pot payment filed as spending stays spending, not a move into the pot.
      pot("2030-03-05", -2000, { kind: "card_purchase", categorySlug: "groceries", categoryIsSpending: true }),
      // A move to a savings account that isn't a pot is left in your accounts.
      row("2030-03-06", -30000, "savings_transfer", { categorySlug: "savings-investments", categoryIsSpending: false }),
    ];
    const [m] = monthlySavings(rows, ["2030-03"], "2030-04");
    expect(m).toMatchObject({ spentMinor: 102000, keptMinor: 198000, intoPotsMinor: 40000, leftMinor: 158000 });
    expect(rows.map(intoPotsOf)).toEqual([0, 0, 50000, -10000, 0, 0]);
  });

  it("keeps income less spending and money sent home, leaving out loans, transfers and repayments", () => {
    const rows = [
      pay("2030-03-01"),
      spend("2030-03-05", 100000),
      row("2030-03-06", 5000, "refund", { categoryIsSpending: true }),
      home("2030-03-10", 50000),
      home("2030-03-11", 20000, { categoryLeafSlug: "international-transfers.loans" }),
      row("2030-03-12", -40000, "bank_transfer_out", { categorySlug: "loans", categoryIsSpending: false }),
      row("2030-03-13", 40000, "income", { categorySlug: "loans", categoryIsSpending: false }),
      row("2030-03-14", -60000, "card_repayment", { categorySlug: "debt-repayments", categoryIsSpending: false }),
      row("2030-03-15", -70000, "internal_transfer", { categorySlug: "transfers", categoryIsSpending: false }),
      row("2030-03-16", 1200, "interest_earned"),
    ];
    expect(monthlySavings(rows, ["2030-03"], "2030-04")).toEqual([
      { month: "2030-03", incomeMinor: 301200, spentMinor: 95000, sentHomeMinor: 50000, investedMinor: 0, intoPotsMinor: 0, keptMinor: 156200, leftMinor: 156200, rate: 156200 / 301200, finished: true },
    ]);
  });

  it("agrees with the Overview on income and spending", async () => {
    const rows = [pay("2030-03-01"), spend("2030-03-05", 100000), home("2030-03-10", 50000), row("2030-03-12", -100, "fee", { categoryIsSpending: true })];
    const dash = await loadDashboard({ rowsBetween: async () => rows, reviewCount: async () => 0 }, "month", "2030-03-31");
    const [m] = monthlySavings(rows, ["2030-03"], "2030-04");
    expect([m!.incomeMinor, m!.spentMinor, m!.sentHomeMinor]).toEqual([dash.current.inMinor, dash.current.spentMinor, dash.current.sentAbroadMinor]);
  });

  it("goes below zero when more goes out than comes in, gives no rate without income, and starts with your history", () => {
    const months = monthlySavings([spend("2030-02-03", 1000), pay("2030-03-01", 1000), spend("2030-03-02", 3000)], ["2030-01", "2030-02", "2030-03"], "2030-03");
    expect(months.map((m) => [m.month, m.keptMinor, m.rate, m.finished])).toEqual([
      ["2030-02", -1000, null, true],
      ["2030-03", -2000, -2, false],
    ]);
  });

  it("can count pay from the 25th in the month it's for", () => {
    const rows = [pay("2030-02-26"), pay("2030-03-24", 100), spend("2030-03-26", 500), pay("2030-03-27")];
    expect(monthFor(rows[0]!, true)).toBe("2030-03");
    expect(monthFor(rows[2]!, true)).toBe("2030-03");
    expect(monthlySavings(rows, ["2030-03", "2030-04"], "2030-05", true).map((m) => m.incomeMinor)).toEqual([300100, 300000]);
    expect(monthlySavings(rows, ["2030-03", "2030-04"], "2030-05", false).map((m) => m.incomeMinor)).toEqual([300100, 0]);
  });

  it("counts money sent home with its fee, but not a loan", () => {
    expect([sentHomeOf(home("2030-01-01", 1500)), sentHomeOf(home("2030-01-01", 1500, { categorySlug: "loans", categoryLeafSlug: "loans.lent" })), sentHomeOf(spend("2030-01-01", 1))]).toEqual([1500, 0, 0]);
  });
});

describe("investing", () => {
  const invest = (date: string, minor: number, x: Partial<DashboardRow> = {}) =>
    row(date, -minor, "standing_order", { categorySlug: "savings-investments", categoryLeafSlug: "savings-investments.investing", categoryIsSpending: false, description: "EXAMPLE INVEST", ...x });

  it("counts money into investments less what came out, by category or by a platform filed under savings", () => {
    expect(investedOf(invest("2030-01-01", 10000))).toBe(10000);
    expect(investedOf(row("2030-01-01", 4000, "income", { categorySlug: "savings-investments", categoryLeafSlug: "savings-investments.withdrawn" }))).toBe(-4000);
    expect(investedOf(invest("2030-01-01", 10000, { categoryLeafSlug: "savings-investments", description: "TRADING 212" }))).toBe(10000);
    // A platform's name alone isn't enough when you filed it as something else.
    expect(investedOf(invest("2030-01-01", 10000, { categorySlug: "transfers", categoryLeafSlug: "transfers", description: "TRADING 212" }))).toBe(0);
    expect(investedOf(invest("2030-01-01", 10000, { categoryLeafSlug: "savings-investments", description: "EXAMPLE POT" }))).toBe(0);
  });

  it("splits what you kept into invested and left in your accounts, and never counts investing as spending", () => {
    const [m] = monthlySavings([pay("2030-03-01", 300000), spend("2030-03-02", 100000), invest("2030-03-05", 150000, { kind: "card_purchase" })], ["2030-03"], "2030-04");
    expect([m!.spentMinor, m!.keptMinor, m!.investedMinor, m!.leftMinor, m!.rate]).toEqual([100000, 200000, 150000, 50000, 200000 / 300000]);
    const s = summariseSavings([m!], "2030-04");
    expect(s.lastTwelve?.investedMinor).toBe(150000);
  });
});

describe("summariseSavings", () => {
  const months = monthlySavings(
    [pay("2029-12-01", 200000), spend("2029-12-02", 250000), pay("2030-01-01"), spend("2030-01-02", 200000), pay("2030-02-01"), spend("2030-02-02", 100000), spend("2030-03-02", 5000)],
    ["2029-12", "2030-01", "2030-02", "2030-03"],
    "2030-03",
  );

  it("leads with the last finished month until this one has income, and averages finished months", () => {
    const s = summariseSavings(months, "2030-03");
    expect(s.lead?.month).toBe("2030-02");
    expect(s.lastTwelve).toEqual({ months: 3, incomeMinor: 800000, keptMinor: 250000, investedMinor: 0, intoPotsMinor: 0, avgKeptMinor: 83333, rate: 250000 / 800000 });
    expect(s.yearToDate).toMatchObject({ months: 3, keptMinor: 295000 });
    expect([s.best?.month, s.worst?.month]).toEqual(["2030-02", "2029-12"]);
  });

  it("leads with this month once pay is in, and has nothing to show without history", () => {
    const withPay = monthlySavings([pay("2030-03-01"), spend("2030-03-02", 1)], ["2030-03"], "2030-03");
    expect(summariseSavings(withPay, "2030-03").lead).toMatchObject({ month: "2030-03", finished: false });
    expect(summariseSavings([], "2030-03")).toMatchObject({ lead: null, lastTwelve: null, best: null, worst: null });
  });
});

describe("loadSavings", () => {
  it("reads the last 12 months and the month before, for pay that arrives early", async () => {
    let asked: string[] = [];
    const repo = {
      rowsBetween: async (from: string, to: string) => {
        asked = [from, to];
        return [pay("2030-01-28"), spend("2030-02-03", 1000)];
      },
    };
    const s = await loadSavings(repo, "2031-01-15", true);
    expect(asked).toEqual(["2030-01-01", "2031-01-15"]);
    expect(s.months[0]).toMatchObject({ month: "2030-02", incomeMinor: 300000 });
    expect(s.months).toHaveLength(12);
  });
});
