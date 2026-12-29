import { describe, expect, it } from "vitest";
import { type CardTransaction, type KnownBalance, summariseCard } from "../../src/domain/cards";
import type { RecurringItem } from "../../src/domain/recurring";
import { bankHolidays, nextPay, onePerMonth, parseUntil, type SafeToSpendInput, summariseSafeToSpend, usualPayDay, workingDayOnOrBefore } from "../../src/domain/safe-to-spend";

const TODAY = "2030-06-10";
const live = { id: "live", name: "Example Bank", currency: "GBP", through: "2030-06-09" };
const file = { id: "file", name: "Example File Bank", currency: "GBP", through: "2030-06-01" };
const amex = { id: "card", name: "Example Card", institution: "Example Issuer", type: "credit_card" as const, currency: "GBP" };

// Paid on the 26th, or the working day before.
const PAYDAYS = ["2030-02-26", "2030-03-26", "2030-04-26", "2030-05-24"];
const pay = (accountId = "live", days = PAYDAYS) => days.map((date) => ({ accountId, date, amountMinor: 200_000 }));

const item = (x: Partial<RecurringItem> & { accountId?: string } = {}): RecurringItem => {
  const { accountId = "live", ...rest } = x;
  const base = { id: "rent", name: "Rent", payee: "RENT", kind: "bill" as const, decided: false, cadence: "monthly" as const, amountMinor: 50_000, foreignPrice: null, varies: false, monthlyMinor: 50_000, lastDate: "2030-05-15", nextDate: "2030-06-15", status: "active" as const, priceChange: null, account: "Example Bank", category: null, search: "RENT" };
  const payment = { id: "p", date: "2030-05-15", amountMinor: 50_000, originalAmountMinor: null, originalCurrency: null, payeeKey: "rent", payee: "RENT", description: "RENT", accountId, account: "Example Bank", kind: "direct_debit" as const, categorySlug: null, category: null };
  return { ...base, payments: [payment], ...rest };
};
const input = (x: Partial<SafeToSpendInput> = {}): SafeToSpendInput => ({
  today: TODAY,
  until: null,
  cardsMode: "repayments",
  accounts: [live],
  moves: [],
  bankBalances: [{ accountId: "live", day: TODAY, valueMinor: 100_000 }],
  enteredBalances: [],
  pay: pay(),
  recurring: [],
  cards: [],
  cardTransactions: [],
  repayments: [],
  ...x,
});
const repaid = (dates: string[], amountMinor = 30_000): CardTransaction[] => dates.map((date) => ({ accountId: "card", date, amountMinor, kind: "card_repayment" }));
const card = (txs: CardTransaction[], known: KnownBalance[] = [{ accountId: "card", date: "2030-06-05", owedMinor: 80_000, source: "statement" }]) => summariseCard(amex, txs, known)!;
const run = (x: Partial<SafeToSpendInput> = {}) => summariseSafeToSpend(input(x));
const dues = (r: ReturnType<typeof run>) => r.dues.map((d) => [d.name, d.date, d.amountMinor]);

describe("working days", () => {
  it("knows the bank holidays, with weekend ones moved on", () => {
    expect([...bankHolidays(2026)].sort()).toEqual(["2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28"]);
    expect([...bankHolidays(2027)].filter((d) => d > "2027-12").sort()).toEqual(["2027-12-27", "2027-12-28"]);
  });
  it("moves pay back over weekends and holidays", () => {
    expect(workingDayOnOrBefore("2026-12-26")).toBe("2026-12-24");
    expect(workingDayOnOrBefore("2026-07-26")).toBe("2026-07-24");
    expect(workingDayOnOrBefore("2026-05-26")).toBe("2026-05-26");
  });
});

describe("usualPayDay", () => {
  it("sees through weekends", () => expect(usualPayDay(PAYDAYS)).toBe(26));
  it("finds the last working day of the month", () => expect(usualPayDay(["2030-01-31", "2030-02-28", "2030-03-29", "2030-04-30", "2030-05-31"])).toBe(31));
  it("finds the 1st, when some pay lands in the month before", () => expect(usualPayDay(["2030-03-01", "2030-04-01", "2030-05-01", "2030-05-31", "2030-07-01"])).toBe(1));
});

describe("nextPay", () => {
  it("gives the next payday, and the one after once paid early", () => {
    expect(nextPay(PAYDAYS, TODAY, TODAY)).toEqual({ date: "2030-06-26", due: false, unseen: null });
    expect(nextPay([...PAYDAYS, "2030-06-24"], "2030-06-25", "2030-06-25")).toEqual({ date: "2030-07-26", due: false, unseen: null });
  });
  it("waits a few days for pay that hasn't come, then moves on", () => {
    expect(nextPay(PAYDAYS, "2030-06-27", "2030-06-27")).toEqual({ date: "2030-06-26", due: true, unseen: null });
    expect(nextPay(PAYDAYS, "2030-07-05", "2030-07-05")).toEqual({ date: "2030-07-26", due: false, unseen: "2030-06-26" });
  });
  it("doesn't call pay late on an account that isn't up to date", () => {
    expect(nextPay(PAYDAYS, "2030-06-27", "2030-06-09")).toEqual({ date: "2030-07-26", due: false, unseen: "2030-06-26" });
  });
  it("needs two paydays", () => expect(nextPay(["2030-05-24"], TODAY, TODAY)).toBeNull());
  it("ignores a second payment beside the pay", () => {
    expect(onePerMonth([{ date: "2030-05-24", amountMinor: 200 }, { date: "2030-05-28", amountMinor: 20 }, { date: "2030-06-26", amountMinor: 200 }]).map((p) => p.date)).toEqual(["2030-05-24", "2030-06-26"]);
  });
});

describe("summariseSafeToSpend", () => {
  it("takes what is due before payday off what accounts hold, with the balance after each", () => {
    const r = run({ recurring: [item(), item({ id: "tv", name: "TV", kind: "subscription", amountMinor: 1_000, nextDate: "2030-06-12" }), item({ id: "gym", name: "Gym", amountMinor: 3_000, nextDate: "2030-06-26" })] });
    expect(r.payday).toEqual({ date: "2030-06-26", picked: false, due: false });
    expect(r.days).toBe(16);
    // The gym is due on payday, so the pay covers it.
    expect(r.dues.map((d) => [d.name, d.leftMinor])).toEqual([["TV", 99_000], ["Rent", 49_000]]);
    expect([r.heldMinor, r.dueMinor, r.leftMinor, r.perDayMinor]).toEqual([100_000, 51_000, 49_000, 3_062]);
  });

  it("goes below zero, with nothing a day, when more is due than there is", () => {
    const r = run({ recurring: [item({ amountMinor: 120_000 })] });
    expect([r.leftMinor, r.perDayMinor, r.accounts[0]!.shortMinor]).toEqual([-20_000, 0, 20_000]);
  });

  it("lasts until a day you pick", () => {
    const r = run({ until: "2030-07-20", recurring: [item()] });
    expect(r.payday).toEqual({ date: "2030-07-20", picked: true, due: false });
    expect(dues(r)).toEqual([["Rent", "2030-06-15", 50_000], ["Rent", "2030-07-15", 50_000]]);
  });

  it("takes nothing off without a payday", () => {
    const r = run({ pay: [], recurring: [item()] });
    expect([r.payday, r.dues.length]).toEqual([null, 0]);
  });

  it("leaves out what was never confirmed, dismissed, late or stopped", () => {
    const r = run({ recurring: [item({ id: "a", kind: "unsure" }), item({ id: "b", kind: "dismissed" }), item({ id: "c", name: "Late one", status: "late" }), item({ id: "d", status: "stopped" })] });
    expect([r.dues.length, r.toCheck, r.late]).toEqual([0, 1, ["Late one"]]);
  });

  describe("accounts without a live balance", () => {
    const withFile = (x: Partial<SafeToSpendInput>) => run({ accounts: [live, file], pay: pay("file"), ...x });

    it("leaves out an account with no balance, and what it pays", () => {
      const r = withFile({ recurring: [item({ accountId: "file" }), item({ id: "past", accountId: "file", nextDate: "2030-06-05" })] });
      expect(r.missing).toEqual([{ id: "file", name: "Example File Bank" }]);
      // The one due before today has probably been paid, so only the one to come is mentioned.
      expect([r.leftMinor, r.leftOut]).toEqual([100_000, { count: 1, minor: 50_000 }]);
      expect(r.unseenPay).toBeNull();
    });

    it("takes a bill off a balance that ends before it, and not off one from after it", () => {
      const bill = item({ accountId: "file", nextDate: "2030-06-05" });
      const old = withFile({ enteredBalances: [{ accountId: "file", day: "2030-06-01", valueMinor: 70_000 }], recurring: [bill] });
      expect(old.dues).toMatchObject([{ date: "2030-06-05", overdue: true }]);
      expect(old.accounts[1]).toMatchObject({ knownTo: "2030-06-01", stale: true });
      const fresh = withFile({ enteredBalances: [{ accountId: "file", day: "2030-06-09", valueMinor: 20_000 }], recurring: [bill] });
      expect([fresh.dues.length, fresh.leftMinor, fresh.accounts[1]!.stale]).toEqual([0, 120_000, false]);
    });

    it("says when pay should have come but the account isn't up to date", () => {
      const x = { today: "2030-06-29", bankBalances: [{ accountId: "live", day: "2030-06-29", valueMinor: 1 }] };
      const old = withFile({ ...x, enteredBalances: [{ accountId: "file", day: "2030-06-01", valueMinor: 1 }] });
      expect([old.unseenPay, old.payday!.date]).toEqual([{ date: "2030-06-26", account: "Example File Bank" }, "2030-07-26"]);
      // A balance from after payday already holds the pay.
      expect(withFile({ ...x, enteredBalances: [{ accountId: "file", day: "2030-06-28", valueMinor: 1 }] }).unseenPay).toBeNull();
    });
  });

  it("still takes off a bill a live account hasn't shown yet", () => {
    expect(run({ recurring: [item({ nextDate: "2030-06-08" })] }).dues).toMatchObject([{ date: "2030-06-08", overdue: true }]);
  });

  describe("cards", () => {
    const txs = repaid(["2030-03-18", "2030-04-18", "2030-05-18"]);
    const bank = (dates: string[], accountId = "live") => dates.map((date) => ({ accountId, date, amountMinor: 30_000, kind: "card_repayment" as const }));
    const cards = { cards: [card(txs)], cardTransactions: txs, repayments: bank(["2030-03-17", "2030-04-17", "2030-05-17"]) };
    const onCard = item({ id: "music", name: "Music", kind: "subscription", accountId: "card", amountMinor: 1_000 });

    it("expects the usual repayment, and leaves out what goes on the card", () => {
      const r = run({ ...cards, recurring: [onCard] });
      // The day comes from both sides together: the bank shows the 17th first.
      expect(r.dues).toMatchObject([{ kind: "repayment", account: "Example Bank", date: "2030-06-17", amountMinor: 30_000, about: true }]);
    });

    it("never expects more than is owed, unless the balance is only added up", () => {
      const nearly = card(txs, [{ accountId: "card", date: "2030-06-05", owedMinor: 4_000, source: "bank" }]);
      expect(run({ ...cards, cards: [nearly] }).dues[0]!.amountMinor).toBe(4_000);
      expect(run({ ...cards, cards: [card(txs, [])] }).dues[0]!.amountMinor).toBe(30_000);
    });

    it("counts a repayment the bank shows before the card does", () => {
      expect(run({ ...cards, repayments: [...cards.repayments, ...bank(["2030-06-08"])] }).dues).toEqual([]);
    });

    it("stops expecting repayments once they lapse", () => {
      const old = repaid(["2030-01-18", "2030-02-18"]);
      expect(run({ cards: [card(old)], cardTransactions: old }).dues).toEqual([]);
    });

    it("can take off everything owed instead, and what is still to go on the card", () => {
      const r = run({ ...cards, cardsMode: "owed", recurring: [onCard] });
      expect(dues(r)).toEqual([["Example Card", null, 80_000], ["Music", "2030-06-15", 1_000]]);
      expect(r.leftMinor).toBe(19_000);
    });
  });
});

describe("parseUntil", () => {
  it("takes a day after today within two months", () => {
    expect(parseUntil("2030-06-11", TODAY)).toBe("2030-06-11");
    for (const bad of [TODAY, "2030-06-09", "2030-08-12", "2030-06-31", "x", undefined, ["2030-06-11"]]) expect(parseUntil(bad, TODAY)).toBeNull();
  });
});
