import { describe, expect, it } from "vitest";
import type { DashboardRow } from "../../src/domain/dashboard";
import { amountFor, figureLabel, isFigure, rowsFor } from "../../src/domain/figures";
import { summariseTaxYear, taxYear } from "../../src/domain/tax-year";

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
const income = (slug: string | null, leaf: string | null, minor: number, kind: DashboardRow["kind"] = "income") =>
  row("2030-05-01", minor, kind, { categorySlug: slug, categoryLeafSlug: leaf, categoryName: slug ? "Income" : null, categoryIsSpending: slug ? false : null });

const rows: DashboardRow[] = [
  income("income", "income.salary", 300000),
  income("income", "income", 20000),
  income(null, null, 5000), // money in with no category counts as other income
  income("income", "income", 1500, "interest_earned"),
  row("2030-05-02", 40000, "income", { categorySlug: "loans", categoryIsSpending: false }), // a friend paying back: not income
  row("2030-05-03", -9000, "card_purchase", { categorySlug: "eating-out", categoryName: "Eating out", categoryIsSpending: true, shareMinor: 4500 }),
  row("2030-05-04", 1000, "refund", { categorySlug: "eating-out", categoryName: "Eating out", categoryIsSpending: true }),
  row("2030-05-05", -3000, "card_purchase", { categoryIsSpending: null }),
  { ...row("2030-05-06", -2500, "other", { categorySlug: "eating-out", categoryName: "Eating out", categoryIsSpending: true, shareMinor: 2500 }), id: "splitwise-b1" },
  row("2030-05-07", -40000, "remittance", { categorySlug: "international-transfers", categoryLeafSlug: "international-transfers.home", categoryIsSpending: false }),
  row("2030-05-08", -25000, "remittance", { categorySlug: "international-transfers", categoryLeafSlug: "international-transfers.loans", categoryIsSpending: false }),
  row("2030-05-09", -60000, "standing_order", { categorySlug: "savings-investments", categoryLeafSlug: "savings-investments.investing", categoryIsSpending: false }),
];

describe("figures", () => {
  it("names only figures it knows", () => {
    for (const f of ["income", "income.other", "spending", "spending.eating-out", "sent-home", "sent-home.charity", "loans-abroad", "invested"]) expect(isFigure(f)).toBe(true);
    for (const f of ["income.bonus", "sent-home.holiday", "spending.", "spending.A B", "everything", 3, null]) expect(isFigure(f)).toBe(false);
  });

  it("counts each row as the pages do", () => {
    expect(rows.map((r) => amountFor("income.other", r))).toEqual([0, 20000, 5000, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(rowsFor("income.other", rows)).toEqual({ ids: [rows[1]!.id, rows[2]!.id], totalMinor: 25000, othersPaidMinor: 0 });
    expect(rowsFor("spending.eating-out", rows)).toEqual({ ids: [rows[5]!.id, rows[6]!.id], totalMinor: 4500 - 1000 + 2500, othersPaidMinor: 2500 });
    expect(rowsFor("spending.uncategorised", rows).totalMinor).toBe(3000);
    expect(rowsFor("sent-home", rows).totalMinor).toBe(40000);
    expect(rowsFor("loans-abroad", rows).totalMinor).toBe(25000);
    expect(rowsFor("invested", rows).totalMinor).toBe(60000);
  });

  it("adds up to every line on the tax year page", () => {
    const s = summariseTaxYear({ rows, remittances: [], loans: [], bankFrom: "2030-04-06" }, taxYear(2030), "2030-12-31");
    for (const l of [...s.income.lines, ...s.spending.byCategory, ...s.sentHome.byPurpose]) expect(rowsFor(l.figure, rows).totalMinor).toBe(l.minor);
    expect(rowsFor("income", rows).totalMinor).toBe(s.income.totalMinor);
    expect(rowsFor("spending", rows).totalMinor).toBe(s.spending.totalMinor);
    expect(rowsFor("sent-home", rows).totalMinor).toBe(s.sentHome.totalMinor);
    expect(rowsFor("loans-abroad", rows).totalMinor).toBe(s.sentHome.loansAbroadMinor);
    expect(rowsFor("invested", rows).totalMinor).toBe(s.investedMinor);
  });

  it("labels figures", () => {
    expect(figureLabel("income.other")).toBe("Other income");
    expect(figureLabel("spending.eating-out", rows)).toBe("Spending: Eating out");
    expect(figureLabel("spending.uncategorised")).toBe("Spending: Not categorised");
    expect(figureLabel("sent-home.home")).toBe("Sent home: Home expenses");
    expect(figureLabel("loans-abroad")).toBe("Loans sent abroad");
  });
});
