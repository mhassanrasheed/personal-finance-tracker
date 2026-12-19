import { describe, expect, it } from "vitest";
import {
  cadenceOf,
  findRecurring,
  loadRecurring,
  nextDate,
  type RecurringChoice,
  RecurringInputError,
  type RecurringPayment,
  type RecurringRepository,
  renameRecurring,
  setRecurringKind,
  summariseRecurring,
} from "../../src/domain/recurring";

let n = 0;
const pay = (date: string, amountMinor: number, x: Partial<RecurringPayment> = {}): RecurringPayment => ({
  id: `p${String(++n).padStart(4, "0")}`,
  date,
  amountMinor,
  originalAmountMinor: null,
  originalCurrency: null,
  payeeKey: "example stream",
  payee: "Example Stream",
  description: "EXAMPLE STREAM",
  accountId: "a",
  account: "Example current",
  kind: "card_purchase",
  categorySlug: "subscriptions",
  category: "Subscriptions",
  ...x,
});
const monthly = (amounts: number[], x: Partial<RecurringPayment> = {}, day = "05") =>
  amounts.map((a, i) => pay(`2030-${String(i + 1).padStart(2, "0")}-${day}`, a, x));
const find = (payments: RecurringPayment[], today: string, choices: RecurringChoice[] = [], through = today) =>
  findRecurring({ payments, choices, today, accountsThrough: new Map([["a", through]]) });

describe("cadenceOf", () => {
  it("knows each cadence, allowing for weekends", () => {
    expect(cadenceOf(["2030-01-01", "2030-01-08", "2030-01-16", "2030-01-22"])).toBe("weekly");
    expect(cadenceOf(["2030-01-01", "2030-01-15", "2030-01-29", "2030-02-12"])).toBe("fortnightly");
    expect(cadenceOf(["2030-01-31", "2030-02-28", "2030-04-01"])).toBe("monthly");
    expect(cadenceOf(["2030-01-01", "2030-04-01", "2030-07-02"])).toBe("quarterly");
    expect(cadenceOf(["2029-03-01", "2030-03-04"])).toBe("yearly");
  });

  it("needs enough payments and even gaps, but forgives a skipped one", () => {
    expect(cadenceOf(["2030-01-01", "2030-02-01"])).toBeNull();
    expect(cadenceOf(["2030-01-01", "2030-02-01"], 2)).toBe("monthly");
    expect(cadenceOf(["2030-01-01", "2030-01-08", "2030-01-15"])).toBeNull();
    expect(cadenceOf(["2030-01-01", "2030-01-12", "2030-02-20", "2030-03-01"])).toBeNull();
    expect(cadenceOf(["2030-01-01", "2030-02-01", "2030-03-01", "2030-04-01", "2030-06-01"])).toBe("monthly");
  });
});

describe("nextDate", () => {
  it("keeps to the usual day, in short months too", () => {
    expect(nextDate("2030-01-31", "monthly")).toBe("2030-02-28");
    expect(nextDate("2030-02-28", "monthly", 31)).toBe("2030-03-31");
    expect(nextDate("2030-03-04", "monthly", 1)).toBe("2030-04-01");
    expect(nextDate("2030-01-31", "monthly", 1)).toBe("2030-03-01");
    expect(nextDate("2030-01-01", "weekly")).toBe("2030-01-08");
    expect(nextDate("2028-02-29", "yearly")).toBe("2029-02-28");
  });
});

describe("findRecurring", () => {
  it("describes a monthly subscription", () => {
    const { items } = find(monthly([999, 999, 999]), "2030-03-20");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ name: "Example Stream", kind: "subscription", decided: false, cadence: "monthly", amountMinor: 999, monthlyMinor: 999, lastDate: "2030-03-05", nextDate: "2030-04-05", status: "active", varies: false, priceChange: null, search: "EXAMPLE STREAM" });
    expect(items[0]!.payments[0]!.date).toBe("2030-03-05");
  });

  it("notes a price rise and expects the new price", () => {
    const [i] = find(monthly([999, 999, 999, 1099, 1099]), "2030-05-20").items;
    expect(i).toMatchObject({ amountMinor: 1099, priceChange: { from: { amountMinor: 999 }, to: { amountMinor: 1099 }, date: "2030-04-05" } });
  });

  it("compares a foreign price in its own currency, so the exchange rate is no price change", () => {
    const usd = (date: string, pounds: number, dollars: number) => pay(date, pounds, { originalAmountMinor: -dollars, originalCurrency: "USD" });
    const [i] = find([usd("2030-01-05", 1580, 2000), usd("2030-02-05", 1640, 2000), usd("2030-03-05", 1702, 2000)], "2030-03-20").items;
    expect(i).toMatchObject({ amountMinor: 1702, varies: false, priceChange: null, foreignPrice: { amountMinor: 2000, currency: "USD" } });
  });

  it("takes the middle of recent amounts for a bill that changes every time", () => {
    const [i] = find(monthly([4000, 9000, 6500, 3000], { kind: "direct_debit", categorySlug: "bills.energy" }), "2030-04-20").items;
    expect(i).toMatchObject({ kind: "bill", varies: true, amountMinor: 4000, priceChange: null });
  });

  it("tells subscriptions apart from each other and from purchases at the same shop", () => {
    const shop = { categorySlug: "shopping" };
    const { items } = find([...monthly([299, 299, 299, 299], shop), ...monthly([899, 899, 999, 999], shop, "18"), pay("2030-01-09", 5420, shop), pay("2030-03-11", 1875, shop)], "2030-04-20");
    expect(items.map((i) => [i.amountMinor, i.payments.length, i.kind])).toEqual([
      [999, 4, "unsure"],
      [299, 4, "unsure"],
    ]);
  });

  it("leaves irregular shopping alone, and card payments whose amounts jump about", () => {
    const shop = { categorySlug: "groceries" };
    expect(find(["2030-01-02", "2030-01-05", "2030-01-19", "2030-02-27"].map((d) => pay(d, 500, shop)), "2030-03-01").items).toEqual([]);
    expect(find(monthly([500, 4000, 900], shop), "2030-03-20").items).toEqual([]);
  });

  it("lists what is filed under Subscriptions without a pattern", () => {
    const one = pay("2030-03-01", 500);
    expect(find([one, pay("2030-03-02", 500, { payeeKey: "b", categorySlug: "shopping" })], "2030-03-20")).toEqual({ items: [], noPattern: [one] });
  });

  it("goes from active to late to stopped, judged by how recent the account's data is", () => {
    const status = (today: string, through = today) => find(monthly([999, 999, 999]), today, [], through).items[0]!.status;
    expect(status("2030-04-12")).toBe("active");
    expect(status("2030-04-13")).toBe("late");
    expect(status("2030-05-13")).toBe("stopped");
    // Nothing imported since March: no reason to think it was missed, for a while.
    expect(status("2030-04-20", "2030-03-31")).toBe("active");
    expect(status("2030-09-01", "2030-03-31")).toBe("stopped");
  });

  it("applies the latest decision on any of its payments", () => {
    const payments = monthly([999, 999, 999]);
    const [i] = find(payments, "2030-03-20", [
      { paymentId: payments[1]!.id, kind: "dismissed", name: null },
      { paymentId: payments[0]!.id, kind: "bill", name: "Telly" },
    ]).items;
    expect(i).toMatchObject({ kind: "bill", decided: true, name: "Telly", payee: "Example Stream" });
  });
});

describe("summariseRecurring", () => {
  it("adds up by kind, leaving out what is unsure, dismissed or stopped", () => {
    const yearly = [pay("2029-04-10", 6000, { payeeKey: "y" }), pay("2030-04-10", 6000, { payeeKey: "y" })];
    const gym = monthly([2500, 2500, 2500, 2500], { payeeKey: "g", kind: "direct_debit", categorySlug: "healthcare" }, "28");
    const unsure = monthly([300, 300, 300, 300], { payeeKey: "u", categorySlug: "eating-out" });
    const old = monthly([800, 800], { payeeKey: "o" });
    const s = summariseRecurring(find([...monthly([999, 999, 999, 999]), ...yearly, ...gym, ...unsure, ...old], "2030-05-01").items, "2030-05-01");
    expect([s.subscriptionsMonthlyMinor, s.subscriptionsYearlyMinor, s.billsMonthlyMinor]).toEqual([1499, 17988, 2500]);
    expect([s.subscriptions.length, s.bills.length, s.unsure.length, s.stopped.length]).toEqual([2, 1, 1, 1]);
    expect(s.upcoming.map((u) => [u.date, u.overdue])).toEqual([
      ["2030-05-05", false],
      ["2030-05-28", false],
    ]);
    expect(s.upcomingMinor).toBe(3499);
  });

  it("lists a weekly payment each time, and one that is a few days overdue", () => {
    const week = ["2030-01-01", "2030-01-08", "2030-01-15", "2030-01-22"].map((d) => pay(d, 100));
    const s = summariseRecurring(find(week, "2030-01-30").items, "2030-01-30");
    expect(s.upcoming.map((u) => [u.date, u.overdue])).toEqual([
      ["2030-01-29", true],
      ["2030-02-05", false],
      ["2030-02-12", false],
      ["2030-02-19", false],
      ["2030-02-26", false],
    ]);
  });
});

describe("your decisions", () => {
  class MemoryRecurring implements RecurringRepository {
    saved: RecurringChoice[] = [];
    constructor(private readonly list: RecurringPayment[]) {}
    payments = async () => this.list;
    accountsThrough = async () => new Map<string, string>();
    choices = async () => this.saved;
    async saveChoice(ids: string[], choice: RecurringChoice) {
      this.saved = [...this.saved.filter((c) => !ids.includes(c.paymentId)), ...(choice.kind || choice.name ? [choice] : [])];
    }
  }
  const today = "2030-03-20";

  it("keeps the name and the kind when the other changes, and can take both back", async () => {
    const list = monthly([999, 999, 999]);
    const repo = new MemoryRecurring(list);
    const item = async () => (await loadRecurring(repo, today)).items[0]!;
    await renameRecurring(repo, list[2]!.id, "  Telly  ", today);
    expect(await item()).toMatchObject({ name: "Telly", kind: "subscription", decided: false });
    await setRecurringKind(repo, list[0]!.id, "dismissed", today);
    expect(await item()).toMatchObject({ name: "Telly", kind: "dismissed", decided: true });
    await setRecurringKind(repo, list[0]!.id, "auto", today);
    await renameRecurring(repo, list[0]!.id, "", today);
    expect(await item()).toMatchObject({ name: "Example Stream", kind: "subscription" });
    expect(repo.saved).toEqual([]);
  });

  it("refuses unknown kinds, long names and payments that aren't recurring", async () => {
    const list = monthly([999, 999, 999]);
    const repo = new MemoryRecurring(list);
    await expect(setRecurringKind(repo, list[0]!.id, "x", today)).rejects.toThrow(RecurringInputError);
    await expect(renameRecurring(repo, list[0]!.id, "x".repeat(81), today)).rejects.toThrow(RecurringInputError);
    await expect(setRecurringKind(repo, "nope", "bill", today)).rejects.toThrow(RecurringInputError);
  });
});
