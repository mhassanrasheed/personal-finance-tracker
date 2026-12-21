import { describe, expect, it } from "vitest";
import { loadBudgets } from "../../src/domain/budgets";
import { type DashboardRow, loadDashboard, spendOf } from "../../src/domain/dashboard";
import {
  candidatesFor,
  categoryForSplitwise,
  findSharedSpending,
  linkPayment,
  loadSharedSpending,
  type SharedBill,
  type SharedLink,
  type SharedPayment,
  SharedSpendingError,
  type SharedSpendingRepository,
  sharedDashboard,
  sharedTrips,
  unlinkPayment,
  withSharedRows,
} from "../../src/domain/shared-spending";
import { summariseTrip, type TripRow } from "../../src/domain/trips";

const GROCERIES = { id: "c-groceries", name: "Groceries", slug: "groceries" };

const bill = (id: number, x: Partial<SharedBill> = {}): SharedBill => ({
  id,
  date: "2030-01-10",
  costMinor: 6000,
  currency: "GBP",
  paidMinor: 6000,
  owedMinor: 2000,
  description: `Bill ${id}`,
  category: GROCERIES,
  ...x,
});

const payment = (id: string, x: Partial<SharedPayment> = {}): SharedPayment => ({
  id,
  date: "2030-01-10",
  amountMinor: 6000,
  currency: "GBP",
  originalAmountMinor: null,
  originalCurrency: null,
  description: "EXAMPLE SHOP",
  account: "Current",
  ...x,
});

const find = (bills: SharedBill[], payments: SharedPayment[], links: SharedLink[] = [], countFrom: string | null = "2030-01-01") =>
  findSharedSpending({ bills, payments, links, countFrom });

const row = (id: string, x: Partial<DashboardRow> = {}): DashboardRow => ({
  id,
  localDate: "2030-01-10",
  amountMinor: -6000,
  kind: "card_purchase",
  categoryId: GROCERIES.id,
  categoryName: GROCERIES.name,
  categorySlug: GROCERIES.slug,
  categoryIsSpending: true,
  description: "EXAMPLE SHOP",
  account: "Current",
  ...x,
});

describe("findSharedSpending", () => {
  it("pairs a bill you paid with the payment of the same amount, and counts your share of it", () => {
    const s = find([bill(1)], [payment("p1"), payment("p2", { amountMinor: 5999 })]);
    expect([...s.payments.values()].map((m) => [m.payment.id, m.bill.id, m.shareMinor, m.byHand])).toEqual([["p1", 1, 2000, false]]);
    expect(s.unmatched).toEqual([]);
  });

  it("looks three days either side, takes the closest, and pairs each once", () => {
    const s = find(
      [bill(1), bill(2, { date: "2030-01-11" })],
      [payment("far", { date: "2030-01-13" }), payment("near", { date: "2030-01-12" }), payment("too-far", { date: "2030-01-06" })],
    );
    expect([...s.payments.values()].map((m) => [m.bill.id, m.payment.id])).toEqual([
      [2, "near"],
      [1, "far"],
    ]);
    expect(find([bill(1)], [payment("p", { date: "2030-01-07" })]).payments.size).toBe(1);
    expect(find([bill(1)], [payment("p", { date: "2030-01-14" })]).payments.size).toBe(0);
  });

  it("matches a bill in another currency on what the card paid in it, and counts your share of the pounds", () => {
    const rupees = bill(1, { currency: "PKR", costMinor: 900_000, paidMinor: 900_000, owedMinor: 300_000 });
    const s = find([rupees], [payment("card", { amountMinor: 2600, originalAmountMinor: 900_000, originalCurrency: "PKR" })]);
    expect(s.payments.get("card")?.shareMinor).toBe(867);
  });

  it("matches what you paid when you paid only part of a bill", () => {
    const part = bill(1, { costMinor: 9000, paidMinor: 4500, owedMinor: 3000 });
    expect(find([part], [payment("p", { amountMinor: 4500 })]).payments.get("p")?.shareMinor).toBe(3000);
  });

  it("counts your share of bills others paid, in pounds, and keeps other currencies apart", () => {
    const s = find([bill(1, { paidMinor: 0 }), bill(2, { paidMinor: 0, currency: "PKR" }), bill(3, { paidMinor: 0, owedMinor: 0 })], []);
    expect([s.othersPaid.map((b) => b.id), s.notInPounds.map((b) => b.id), s.payments.size]).toEqual([[1], [2], 0]);
  });

  it("leaves bills you paid with no payment found as not counted, and bills from before your history out", () => {
    const s = find([bill(1), bill(2, { date: "2029-12-01", paidMinor: 0 })], []);
    expect([s.unmatched.map((b) => b.id), s.othersPaid]).toEqual([[1], []]);
    expect(find([bill(1, { paidMinor: 0 })], [], [], null).othersPaid).toEqual([]);
  });

  it("follows your links: one you made wins, and a payment you said is no bill stays whole", () => {
    const links = [
      { transactionId: "odd", expenseId: 1 },
      { transactionId: "p1", expenseId: null },
    ];
    const s = find([bill(1), bill(2)], [payment("p1"), payment("p2"), payment("odd", { amountMinor: 3000, date: "2030-02-20" })], links);
    expect([...s.payments.values()].map((m) => [m.payment.id, m.bill.id, m.shareMinor, m.byHand])).toEqual([
      ["odd", 1, 1000, true],
      ["p2", 2, 2000, false],
    ]);
  });
});

describe("candidatesFor", () => {
  it("lists payments within a week, exact amounts first, then the closest", () => {
    const list = candidatesFor(bill(1), [payment("far", { date: "2030-01-15" }), payment("odd", { amountMinor: 10 }), payment("exact", { date: "2030-01-12" }), payment("gone", { date: "2030-01-20" })], new Set(["taken"]));
    expect(list.map((p) => p.id)).toEqual(["exact", "far", "odd"]);
  });
});

describe("categoryForSplitwise", () => {
  it("files Splitwise's categories under the app's, and anything else under Shared", () => {
    expect([categoryForSplitwise("Groceries"), categoryForSplitwise("Dining out"), categoryForSplitwise("Gas/fuel"), categoryForSplitwise("Utilities - Other")]).toEqual(["groceries", "eating-out.restaurants", "transport.fuel", "bills"]);
    expect([categoryForSplitwise("General"), categoryForSplitwise(null)]).toEqual(["shared", "shared"]);
  });
});

describe("spending with shared bills", () => {
  const shared = find([bill(1), bill(2, { paidMinor: 0, owedMinor: 1500, date: "2030-01-12" }), bill(3, { paidMinor: 0, currency: "PKR" })], [payment("p1")]);
  const rows = [row("p1"), row("other", { amountMinor: -1000, localDate: "2030-01-11" }), row("settle", { amountMinor: -500, categoryIsSpending: false })];
  const repo = { rowsBetween: async (from: string, to: string) => rows.filter((r) => r.localDate >= from && r.localDate <= to), reviewCount: async () => 0 };

  it("counts your share of a bill you paid, adds bills others paid in pounds, and nothing else", () => {
    const all = withSharedRows(rows, shared, "2030-01-01", "2030-01-31");
    expect(all.map((r) => [r.id, spendOf(r)])).toEqual([
      ["p1", 2000],
      ["other", 1000],
      ["settle", 0],
      ["splitwise-2", 1500],
    ]);
    expect(withSharedRows(rows, shared, "2030-01-01", "2030-01-11").map((r) => r.id)).not.toContain("splitwise-2");
  });

  it("uses the same amounts on the Overview and in budgets", async () => {
    const dash = await loadDashboard(sharedDashboard(repo, shared), "month", "2030-01-31");
    expect(dash.current.spentMinor).toBe(4500);
    expect(dash.byCategory.map((c) => [c.name, c.spentMinor])).toEqual([["Groceries", 4500]]);
    expect(dash.biggest[0]).toMatchObject({ id: "p1", spentMinor: 2000 });
    expect(dash.toReview).toBe(0);
    const budgets = await loadBudgets({ categories: async () => [{ id: GROCERIES.id, name: "Groceries", limitMinor: 5000 }], setLimit: async () => true, removeLimit: async () => {} }, sharedDashboard(repo, shared), "2030-01-31");
    expect(budgets.budgeted[0]).toMatchObject({ spentMinor: 4500 });
    // Without shared bills everything counts in full.
    expect((await loadDashboard(repo, "month", "2030-01-31")).current.spentMinor).toBe(7000);
  });

  it("counts your share of a trip payment, in pounds and in the local currency", async () => {
    const abroad: TripRow = {
      id: "p1",
      localDate: "2030-01-10",
      amountMinor: -6000,
      currency: "GBP",
      kind: "card_purchase",
      description: "EXAMPLE CAFE",
      account: "Current",
      category: "Groceries",
      merchantCountry: "FR",
      originalAmountMinor: -7000,
      originalCurrency: "EUR",
    };
    const rows = await sharedTrips({ rowsBetween: async (_from: string, _to: string) => [abroad] }, shared).rowsBetween("2030-01-01", "2030-01-31");
    const trip = summariseTrip({ id: "t", name: "Example", startDate: "2030-01-09", endDate: "2030-01-11" }, rows);
    expect([trip.spentMinor, trip.byCountry[0]!.localMinor]).toEqual([2000, { EUR: 2333 }]);
  });
});

class MemoryShared implements SharedSpendingRepository {
  saved = new Map<string, number | null>();
  constructor(
    private readonly b: SharedBill[],
    private readonly p: SharedPayment[],
  ) {}
  bills = async () => this.b;
  payments = async () => this.p;
  links = async () => [...this.saved].map(([transactionId, expenseId]) => ({ transactionId, expenseId }));
  firstDay = async () => "2030-01-01";
  saveLink = async (l: SharedLink) => void this.saved.set(l.transactionId, l.expenseId);
  removeLink = async (id: string) => void this.saved.delete(id);
}

describe("linking by hand", () => {
  it("unlinks a matched payment so it counts in full, and refuses one that isn't matched", async () => {
    const repo = new MemoryShared([bill(1)], [payment("p1"), payment("p2", { amountMinor: 10 })]);
    await unlinkPayment(repo, "p1");
    expect((await loadSharedSpending(repo)).payments.size).toBe(0);
    await expect(unlinkPayment(repo, "p2")).rejects.toThrow(SharedSpendingError);
  });

  it("links a payment to a bill you paid, moving the bill off any payment you linked before", async () => {
    const repo = new MemoryShared([bill(1), bill(2, { paidMinor: 0 })], [payment("a", { amountMinor: 10 }), payment("b", { amountMinor: 20 })]);
    await linkPayment(repo, "a", 1);
    await linkPayment(repo, "b", 1);
    expect([...(await loadSharedSpending(repo)).payments.keys()]).toEqual(["b"]);
    expect(await repo.links()).toEqual([{ transactionId: "b", expenseId: 1 }]);
    await expect(linkPayment(repo, "a", 2)).rejects.toThrow(SharedSpendingError);
    await expect(linkPayment(repo, "missing", 1)).rejects.toThrow(SharedSpendingError);
  });
});
