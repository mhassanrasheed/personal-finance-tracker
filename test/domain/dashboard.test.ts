import { describe, expect, it } from "vitest";
import {
  type DashboardRepository,
  type DashboardRow,
  axisTicks,
  isMoneyIn,
  loadDashboard,
  periodEnd,
  periodStart,
  shiftPeriod,
  spendOf,
} from "../../src/domain/dashboard";

let n = 0;
const row = (localDate: string, amountMinor: number, p: Partial<DashboardRow> = {}): DashboardRow => ({
  id: `r${++n}`,
  localDate,
  amountMinor,
  kind: "card_purchase",
  categoryId: "food",
  categoryName: "Groceries",
  categorySlug: "groceries",
  categoryIsSpending: true,
  description: "EXAMPLE SHOP",
  account: "Current",
  ...p,
});

class FakeRepo implements DashboardRepository {
  calls: [string, string][] = [];
  constructor(private readonly rows: DashboardRow[]) {}
  async reviewCount() {
    return 7;
  }
  async rowsBetween(from: string, to: string) {
    this.calls.push([from, to]);
    return this.rows.filter((r) => r.localDate >= from && r.localDate <= to);
  }
}

describe("periods", () => {
  it("starts weeks on Monday and months on the 1st", () => {
    expect(periodStart("2030-12-19", "week")).toBe("2030-12-16"); // Thursday -> Monday
    expect(periodStart("2030-12-16", "week")).toBe("2030-12-16");
    expect(periodStart("2030-12-22", "week")).toBe("2030-12-16"); // Sunday
    expect(periodStart("2030-12-19", "month")).toBe("2030-12-01");
    expect(periodEnd("2030-02-01", "month")).toBe("2030-02-28");
    expect(shiftPeriod("2030-01-01", "month", -1)).toBe("2029-12-01");
    expect(shiftPeriod("2030-12-16", "week", 1)).toBe("2030-12-23");
  });
});

describe("spendOf", () => {
  it("counts purchases, takes refunds away and ignores the rest", () => {
    expect(spendOf(row("2030-01-01", -1000))).toBe(1000);
    expect(spendOf(row("2030-01-01", 300, { kind: "refund" }))).toBe(-300);
    expect(spendOf(row("2030-01-01", -5000, { kind: "flex_repayment" }))).toBe(0);
    expect(spendOf(row("2030-01-01", -5000, { kind: "remittance" }))).toBe(0);
    // A payment filed under a non-spending category (e.g. a transfer) never counts.
    expect(spendOf(row("2030-01-01", -5000, { kind: "bank_transfer_out", categoryIsSpending: false }))).toBe(0);
  });
});

describe("loadDashboard", () => {
  const rows = [
    row("2030-11-05", -2000),
    row("2030-11-25", -9000),
    row("2030-12-02", -1500),
    row("2030-12-10", -2500, { categoryId: "eat", categoryName: "Restaurants" }),
    row("2030-12-11", 500, { kind: "refund", categoryId: "eat", categoryName: "Restaurants" }),
    row("2030-12-12", -700, { categoryId: null, categoryName: null }),
    row("2030-12-01", 300000, { kind: "income", categoryId: "inc", categoryName: "Income", categorySlug: "income", categoryIsSpending: false }),
    row("2030-12-04", 20000, { kind: "income", categoryId: "loan", categoryName: "Loans", categorySlug: "loans", categoryIsSpending: false }),
    row("2030-12-03", -50000, { kind: "remittance", categoryId: "int", categoryName: "International transfers", categoryIsSpending: false }),
  ];

  it("totals this month so far and compares it with last month up to the same day", async () => {
    const repo = new FakeRepo(rows);
    const d = await loadDashboard(repo, "month", "2030-12-19");
    expect(repo.calls).toEqual([["2030-01-01", "2030-12-19"]]);
    expect(d.current).toEqual({ start: "2030-12-01", end: "2030-12-31", spentMinor: 4200, inMinor: 300000, sentAbroadMinor: 50000 });
    expect(d.previous.spentMinor).toBe(11000);
    expect(d.previousSoFarMinor).toBe(2000);
    expect(d.trend).toHaveLength(12);
    expect(d.trend.map((t) => t.start).slice(-2)).toEqual(["2030-11-01", "2030-12-01"]);
    expect(d.byCategory.map((c) => [c.name, c.spentMinor, Math.round(c.share * 100)])).toEqual([
      ["Restaurants", 2000, 48],
      ["Groceries", 1500, 36],
      ["Not categorised", 700, 17],
    ]);
    expect(d.biggest.map((b) => [b.localDate, b.spentMinor])).toEqual([
      ["2030-12-10", 2500],
      ["2030-12-02", 1500],
      ["2030-12-12", 700],
    ]);
    expect(d.toReview).toBe(7);
  });

  it("shows a past period in full, never past today", async () => {
    const d = await loadDashboard(new FakeRepo(rows), "month", "2030-12-19", "2030-11-14");
    expect(d.current).toMatchObject({ start: "2030-11-01", spentMinor: 11000 });
    expect(d.previousSoFarMinor).toBeNull();
    expect((await loadDashboard(new FakeRepo(rows), "week", "2030-12-19", "2031-06-01")).current.start).toBe("2030-12-16");
  });

  it("handles days and weeks", async () => {
    const day = await loadDashboard(new FakeRepo(rows), "day", "2030-12-12");
    expect([day.current.spentMinor, day.previous.spentMinor, day.trend.length, day.previousSoFarMinor]).toEqual([700, -500, 14, null]);
    const week = await loadDashboard(new FakeRepo(rows), "week", "2030-12-12");
    expect(week.current).toMatchObject({ start: "2030-12-09", spentMinor: 2700 });
    expect(week.previousSoFarMinor).toBe(1500); // Mon 2 to Thu 5 Dec
  });
});

describe("isMoneyIn", () => {
  it("counts income, but not a loan paid back or a transfer filed by hand", () => {
    expect(isMoneyIn(row("2030-01-01", 100, { kind: "income", categorySlug: "income", categoryIsSpending: false }))).toBe(true);
    expect(isMoneyIn(row("2030-01-01", 100, { kind: "interest_earned", categorySlug: null, categoryIsSpending: null }))).toBe(true);
    expect(isMoneyIn(row("2030-01-01", 100, { kind: "income", categorySlug: "loans", categoryIsSpending: false }))).toBe(false);
    expect(isMoneyIn(row("2030-01-01", 100, { kind: "refund" }))).toBe(false);
  });
});

describe("the period in progress", () => {
  const rows = [row("2030-12-02", -1500), row("2030-12-10", 400, { kind: "refund", categoryId: "eat", categoryName: "Restaurants" })];

  it("says how far it has got, and nothing for a finished period", async () => {
    expect((await loadDashboard(new FakeRepo(rows), "month", "2030-12-19")).throughDay).toBe("2030-12-19");
    expect((await loadDashboard(new FakeRepo(rows), "month", "2030-12-31")).throughDay).toBe("2030-12-31");
    expect((await loadDashboard(new FakeRepo(rows), "day", "2030-12-19")).throughDay).toBe("2030-12-19");
    expect((await loadDashboard(new FakeRepo(rows), "month", "2031-01-01", "2030-12-05")).throughDay).toBeNull();
  });

  it("accounts for refunds in categories too small to list, so the categories add up to the total", async () => {
    const d = await loadDashboard(new FakeRepo(rows), "month", "2030-12-19");
    expect(d.byCategory.map((c) => c.spentMinor)).toEqual([1500]);
    expect(d.unlistedRefundsMinor).toBe(400);
    expect(d.current.spentMinor).toBe(1500 - 400);
  });
});

describe("axisTicks", () => {
  it("goes from zero to at least the biggest value in round steps", () => {
    expect(axisTicks(210_000)).toEqual([0, 50_000, 100_000, 150_000, 200_000, 250_000]);
    expect(axisTicks(100_000)).toEqual([0, 20_000, 40_000, 60_000, 80_000, 100_000]);
    expect(axisTicks(4_200)).toEqual([0, 1_000, 2_000, 3_000, 4_000, 5_000]);
  });

  it("uses whole pounds and few steps at any size", () => {
    for (const max of [0, 1, 99, 100, 750, 1_234, 9_999, 45_678, 1_234_567, 98_765_432]) {
      const ticks = axisTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1)!).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks.every((t) => t % 100 === 0)).toBe(true);
    }
  });
});
