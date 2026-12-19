import { describe, expect, it } from "vitest";
import { BudgetInputError, type BudgetCategory, type BudgetRepository, countStatuses, loadBudgets, MAX_LIMIT_MINOR, parseLimit, progressOf, removeBudget, setBudget } from "../../src/domain/budgets";
import type { DashboardRow } from "../../src/domain/dashboard";

let n = 0;
const row = (localDate: string, amountMinor: number, categoryId: string | null, p: Partial<DashboardRow> = {}): DashboardRow => ({
  id: `r${++n}`,
  localDate,
  amountMinor,
  kind: "card_purchase",
  categoryId,
  categoryName: categoryId,
  categorySlug: categoryId,
  categoryIsSpending: categoryId === null ? null : true,
  description: "EXAMPLE SHOP",
  account: "Current",
  ...p,
});

class FakeBudgets implements BudgetRepository {
  constructor(private readonly all: BudgetCategory[]) {}
  async categories() {
    return this.all;
  }
  async setLimit(categoryId: string, limitMinor: number) {
    const c = this.all.find((x) => x.id === categoryId);
    if (c) c.limitMinor = limitMinor;
    return c !== undefined;
  }
  async removeLimit(categoryId: string) {
    const c = this.all.find((x) => x.id === categoryId);
    if (c) c.limitMinor = null;
  }
}

const spending = (rows: DashboardRow[]) => {
  const calls: [string, string][] = [];
  return {
    calls,
    async rowsBetween(from: string, to: string) {
      calls.push([from, to]);
      return rows.filter((r) => r.localDate >= from && r.localDate <= to);
    },
  };
};

const category = (id: string, limitMinor: number | null): BudgetCategory => ({ id, name: id, limitMinor });

describe("progressOf", () => {
  it("works out what is left and the share used", () => {
    expect(progressOf(10000, 4000, null)).toEqual({ limitMinor: 10000, spentMinor: 4000, remainingMinor: 6000, share: 0.4, expectedMinor: null, aheadMinor: 0, status: "under" });
  });

  it("is near from 80%, and over only once past the limit", () => {
    expect(progressOf(10000, 7999, null).status).toBe("under");
    expect(progressOf(10000, 8000, null).status).toBe("near");
    expect(progressOf(10000, 10000, null)).toMatchObject({ status: "near", remainingMinor: 0 });
    expect(progressOf(10000, 10001, null)).toMatchObject({ status: "over", remainingMinor: -1 });
  });

  it("is near when ahead of an even pace by more than a tenth of the limit", () => {
    expect(progressOf(10000, 3000, 0.2)).toMatchObject({ expectedMinor: 2000, aheadMinor: 0, status: "under" });
    expect(progressOf(10000, 3001, 0.2)).toMatchObject({ expectedMinor: 2000, aheadMinor: 1001, status: "near" });
  });

  it("copes with refunds bigger than the spending", () => {
    expect(progressOf(10000, -500, 0.5)).toMatchObject({ share: 0, remainingMinor: 10500, status: "under" });
  });
});

describe("countStatuses", () => {
  it("counts the budgets with each status", () => {
    expect(countStatuses([{ status: "over" }, { status: "near" }, { status: "near" }])).toEqual({ under: 0, near: 2, over: 1 });
    expect(countStatuses([])).toEqual({ under: 0, near: 0, over: 0 });
  });
});

describe("loadBudgets", () => {
  const categories = () => [category("groceries", 20000), category("eating-out", 10000), category("shopping", null), category("travel", null)];
  const rows = [
    row("2030-03-30", -9900, "groceries"),
    row("2030-04-02", -6000, "groceries"),
    row("2030-04-03", 1000, "groceries", { kind: "refund" }),
    row("2030-04-04", -12000, "eating-out"),
    row("2030-04-05", -700, "travel"),
    row("2030-04-05", -300, null),
    row("2030-04-06", -50000, "loans", { kind: "bank_transfer_out", categoryIsSpending: false }),
    row("2030-04-06", -50000, "groceries", { kind: "card_repayment" }),
    row("2030-04-20", -2000, "groceries"),
  ];

  it("compares this month so far with each limit and an even pace", async () => {
    const read = spending(rows);
    const b = await loadBudgets(new FakeBudgets(categories()), read, "2030-04-15");
    expect(read.calls).toEqual([["2030-04-01", "2030-04-15"]]);
    expect(b).toMatchObject({ start: "2030-04-01", end: "2030-04-30", throughDay: "2030-04-15", elapsed: 0.5 });
    // Most used first.
    expect(b.budgeted.map((c) => [c.name, c.spentMinor, c.expectedMinor, c.status])).toEqual([
      ["eating-out", 12000, 5000, "over"],
      ["groceries", 5000, 10000, "under"],
    ]);
    expect(b.total).toMatchObject({ limitMinor: 30000, spentMinor: 17000, remainingMinor: 13000, expectedMinor: 15000, status: "under" });
  });

  it("lists the categories without a limit, and spending in no category", async () => {
    const b = await loadBudgets(new FakeBudgets(categories()), spending(rows), "2030-04-15");
    expect(b.unbudgeted).toEqual([
      { id: "travel", name: "travel", spentMinor: 700 },
      { id: "shopping", name: "shopping", spentMinor: 0 },
    ]);
    expect(b.uncategorisedMinor).toBe(300);
    expect(b.notBudgetedMinor).toBe(1000);
  });

  it("shows a finished month in full, with no pace", async () => {
    const b = await loadBudgets(new FakeBudgets(categories()), spending(rows), "2030-05-10", "2030-04-11");
    expect(b).toMatchObject({ start: "2030-04-01", throughDay: null, elapsed: null });
    expect(b.budgeted.find((c) => c.name === "groceries")).toMatchObject({ spentMinor: 7000, expectedMinor: null });
  });

  it("never looks past today, and has no total without budgets", async () => {
    const b = await loadBudgets(new FakeBudgets([category("groceries", null)]), spending(rows), "2030-04-15", "2031-01-01");
    expect(b.start).toBe("2030-04-01");
    expect(b.total).toBeNull();
  });

  it("expects the whole limit on the last day", async () => {
    const b = await loadBudgets(new FakeBudgets(categories()), spending(rows), "2030-04-30");
    expect(b.total?.expectedMinor).toBe(30000);
  });
});

describe("parseLimit", () => {
  it("reads pounds", () => {
    expect(parseLimit("350")).toBe(35000);
    expect(parseLimit(" £1,250.50 ")).toBe(125050);
  });

  it("refuses anything else", () => {
    for (const bad of ["", "abc", "0", "-5", "1.234", "1e3", null, undefined, 5]) expect(() => parseLimit(bad), String(bad)).toThrow(BudgetInputError);
    expect(parseLimit(String(MAX_LIMIT_MINOR / 100))).toBe(MAX_LIMIT_MINOR);
    expect(() => parseLimit(String(MAX_LIMIT_MINOR / 100 + 1))).toThrow(BudgetInputError);
  });
});

describe("setBudget and removeBudget", () => {
  it("sets, changes and removes a limit", async () => {
    const repo = new FakeBudgets([category("groceries", null)]);
    const limit = async () => (await repo.categories())[0]!.limitMinor;
    await setBudget(repo, "groceries", "200");
    expect(await limit()).toBe(20000);
    await setBudget(repo, "groceries", "250");
    expect(await limit()).toBe(25000);
    await removeBudget(repo, "groceries");
    expect(await limit()).toBeNull();
  });

  it("refuses a category that can't have a budget", async () => {
    await expect(setBudget(new FakeBudgets([]), "income", "200")).rejects.toThrow(BudgetInputError);
  });
});
