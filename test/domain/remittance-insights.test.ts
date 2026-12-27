import { describe, expect, it } from "vitest";
import { homeExpenses, type Remittance, recipientOf, remittanceInsights } from "../../src/domain/remittances";

let n = 0;
const tx = (sentOn: string, paidMinor: number, x: Partial<Remittance> = {}): Remittance => ({
  id: `r${++n}`,
  sentOn,
  sendAmountMinor: paidMinor - (x.feeMinor ?? 0),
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

const list = [
  tx("2029-02-03", 20000),
  tx("2029-11-05", 30000, { purpose: "loan", recipientName: "Other Example" }),
  tx("2030-01-04", 25000, { feeMinor: 199, receiveAmountMinor: 9_000_000 }),
  tx("2030-02-06", 40000, { purpose: "charity", recipientName: "EXAMPLE CHARITY", receiveAmountMinor: 14_800_000 }),
  tx("2030-03-02", 10000, { feeMinor: 50, purpose: "loan", recipientName: "Other example" }),
  tx("2030-04-20", 99999), // after today: left out
];
const today = "2030-03-31";

describe("remittanceInsights", () => {
  const s = remittanceInsights(list, { today });

  it("totals each year by purpose, fees included, with loans kept apart from sent home", () => {
    expect(s.years.map((y) => [y.key, y.count, y.paidMinor, y.sentHomeMinor, y.byPurpose.loan])).toEqual([
      ["2030", 3, 75000, 65000, 10000],
      ["2029", 2, 50000, 20000, 30000],
    ]);
    expect(s.years[0]!.change).toBeCloseTo(0.5);
    expect(s.years[1]!.change).toBeNull();
    expect(s.years[0]!.feeShare).toBeCloseTo(249 / 75000);
    expect(s.total).toBe(5);
  });

  it("shows the last 12 calendar months, empty ones included", () => {
    expect(s.months).toHaveLength(12);
    expect(s.months[0]!.key).toBe("2029-04");
    expect(s.months.at(-1)).toMatchObject({ key: "2030-03", paidMinor: 10000, count: 1 });
    expect(s.months.find((m) => m.key === "2029-11")!.byPurpose.loan).toBe(30000);
    expect(s.months.find((m) => m.key === "2029-05")!.count).toBe(0);
  });

  it("compares this year with last year up to the same day", () => {
    expect(s.yearToDate).toEqual({ year: "2030", paidMinor: 75000, count: 3, previousSoFarMinor: 20000, previousMinor: 50000, change: 2.75 });
  });

  it("works out habits: average, median, transfers a month and the usual days", () => {
    expect(s.habits).toEqual({ averageMinor: 25000, medianMinor: 25000, perMonth: Math.round((5 / 14) * 10) / 10, medianDay: 4, busiestDays: [1, 7] });
  });

  it("finds fees only where they are recorded, and the cheapest and dearest months", () => {
    expect(s.fees.withFee).toBe(2);
    expect(s.fees.cheapest).toEqual({ month: "2030-03", feeShare: 50 / 10000 });
    expect(s.fees.dearest).toEqual({ month: "2030-01", feeShare: 199 / 25000 });
  });

  it("gives rates only where rupees are known, and says how many are left out", () => {
    expect(s.rates.points.map((p) => [p.sentOn, p.rate])).toEqual([
      ["2030-01-04", 360],
      ["2030-02-06", 370],
    ]);
    expect(s.rates.best?.sentOn).toBe("2030-02-06");
    expect(s.rates.worst?.sentOn).toBe("2030-01-04");
    expect(s.rates.unknown).toBe(3);
    expect(s.rates.months.map((m) => m.month)).toEqual(["2030-01", "2030-02"]);
  });

  it("groups recipients by name however it's typed, and by the people you merged on the Loans page", () => {
    expect(s.recipients.map((r) => [r.name, r.count, r.paidMinor])).toEqual([
      ["Example Person", 2, 45000],
      ["Example Charity", 1, 40000],
      ["Other Example", 2, 40000],
    ]);
    const merged = remittanceInsights(list, { today, people: [{ id: "p1", name: "Sam" }], names: [{ key: "other example", personId: "p1" }, { key: "example person", personId: "p1" }] });
    expect(merged.recipients[0]).toMatchObject({ key: "p1", name: "Sam", count: 4, paidMinor: 85000, mainPurpose: "home" });
    expect(merged.recipients[0]!.byYear).toEqual([
      { year: "2030", paidMinor: 35000 },
      { year: "2029", paidMinor: 50000 },
    ]);
    expect(recipientOf(null, [], [])).toEqual({ key: "", name: "No name" });
  });

  it("lists the biggest transfers and the share of income from Savings' months", () => {
    expect(s.biggest.map((r) => r.sentOn)).toEqual(["2030-02-06", "2029-11-05", "2030-01-04", "2029-02-03", "2030-03-02"]);
    const withIncome = remittanceInsights(list, {
      today,
      income: [
        { month: "2030-01", incomeMinor: 300000, sentHomeMinor: 25000 },
        { month: "2030-02", incomeMinor: 0, sentHomeMinor: 40000 },
      ],
    });
    expect(withIncome.income.months.map((m) => m.share)).toEqual([25000 / 300000, null]);
    expect(withIncome.income.years).toEqual([{ key: "2030", incomeMinor: 300000, sentHomeMinor: 65000, share: 65000 / 300000 }]);
  });

  it("copes with no transfers at all", () => {
    const empty = remittanceInsights([], { today });
    expect([empty.years, empty.habits, empty.rates.best, empty.fees.cheapest, empty.total]).toEqual([[], null, null, null, 0]);
    expect(empty.months.every((m) => m.paidMinor === 0)).toBe(true);
  });
});

describe("homeExpenses", () => {
  const rows = [
    tx("2028-06-01", 10000),
    tx("2029-01-10", 20000),
    tx("2029-03-15", 30000),
    tx("2029-08-01", 40000),
    tx("2029-09-01", 50000, { purpose: "gift" }),
    tx("2030-01-05", 25000, { feeMinor: 199 }),
    tx("2030-03-02", 35000),
    tx("2030-03-02", 9000, { purpose: "loan" }),
    tx("2030-05-01", 1000), // after today
  ];
  const h = homeExpenses(rows, "2030-03-31");

  it("totals home expenses each year, with the share of all that was sent", () => {
    expect(h.years.map((y) => [y.year, y.paidMinor, y.count, y.months, y.perMonthMinor, y.soFar])).toEqual([
      ["2030", 60000, 2, 3, 20000, true],
      ["2029", 90000, 3, 12, 7500, false],
      ["2028", 10000, 1, 12, 833, false],
    ]);
    expect(h.years[0]!.share).toBeCloseTo(60000 / 69000);
    expect(h.years[1]!.share).toBeCloseTo(90000 / 140000);
  });

  it("compares a finished year with the whole year before, and this year with last year so far", () => {
    expect([h.years[1]!.change, h.years[1]!.changeMinor]).toEqual([8, 80000]);
    // 2029 up to 31 March: 50000.
    expect([h.years[0]!.change, h.years[0]!.changeMinor]).toEqual([0.2, 10000]);
    expect([h.years[2]!.change, h.years[2]!.changeMinor]).toEqual([null, null]);
  });

  it("lists a year's months, up to this month for the current year", () => {
    expect(h.monthsOf("2030").map((m) => [m.month, m.paidMinor, m.count])).toEqual([
      ["2030-01", 25000, 1],
      ["2030-02", 0, 0],
      ["2030-03", 35000, 1],
    ]);
    expect(h.monthsOf("2029")).toHaveLength(12);
    expect(homeExpenses([], "2030-03-31").years).toEqual([]);
  });
});
