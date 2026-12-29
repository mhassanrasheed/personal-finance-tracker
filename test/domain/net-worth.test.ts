import { describe, expect, it } from "vitest";
import { type CardTransaction, type KnownBalance, summariseCard } from "../../src/domain/cards";
import type { DashboardRow } from "../../src/domain/dashboard";
import { buildLedger, type LoanEntry } from "../../src/domain/loans";
import { enterBalance, enterInvestmentValue, type InvestmentValue, type NetWorthInput, NetWorthInputError, type NetWorthRepository, summariseNetWorth, valueAt } from "../../src/domain/net-worth";

const TODAY = "2030-06-15";
const bank = { id: "bank", name: "Example Bank", institution: "Example Bank", currency: "GBP" };
const file = { id: "file", name: "Example File Bank", institution: "Example File Bank", currency: "GBP" };

const input = (x: Partial<NetWorthInput> = {}): NetWorthInput => ({
  today: TODAY,
  accounts: [bank],
  moves: [],
  bankBalances: [{ accountId: "bank", day: TODAY, valueMinor: 100_000 }],
  enteredBalances: [],
  investmentValues: [],
  rows: [],
  pots: [],
  potTransfers: [],
  potSnapshots: [],
  cards: [],
  cardTransactions: [],
  people: [],
  ...x,
});
const move = (accountId: string, day: string, amountMinor: number) => ({ accountId, day, amountMinor });
const invested = (localDate: string, paidMinor: number, description = "TRADING 212"): DashboardRow => ({
  id: `${localDate}-${description}`,
  localDate,
  amountMinor: -paidMinor,
  kind: "savings_transfer",
  categoryId: "c",
  categoryName: "Savings and investments",
  categorySlug: "savings-investments",
  categoryLeafSlug: "savings-investments.investing",
  categoryIsSpending: false,
  potId: null,
  description,
  account: "Example Bank",
});
const worth = (name: string, day: string, valueMinor: number): InvestmentValue => ({ id: `${name}-${day}`, name, day, valueMinor });
const loan = (date: string, type: LoanEntry["type"], amountMinor: number, currency = "GBP", name = "Sam Example"): LoanEntry => ({ id: `${date}-${type}-${currency}`, source: "bank", date, type, amountMinor, currency, name, personId: null, account: "Example Bank", note: null });
const totals = (r: ReturnType<typeof summariseNetWorth>) => r.months.map((m) => [m.month, m.totalMinor]);

describe("valueAt", () => {
  const moves = [
    { day: "2030-01-10", amountMinor: 500 },
    { day: "2030-02-10", amountMinor: -200 },
    { day: "2030-03-10", amountMinor: 1000 },
  ];
  it("adds what moved since the last reading, and works back only before the first", () => {
    const readings = [
      { day: "2030-02-01", valueMinor: 5000 },
      { day: "2030-03-10", valueMinor: 9000 },
    ];
    expect(valueAt("2030-01-05", readings, moves)).toEqual({ valueMinor: 4500, workedBack: true });
    expect(valueAt("2030-02-01", readings, moves)).toEqual({ valueMinor: 5000, workedBack: false });
    expect(valueAt("2030-02-28", readings, moves)).toEqual({ valueMinor: 4800, workedBack: false });
    // The reading on the 10th already holds that day's payment.
    expect(valueAt("2030-04-01", readings, moves)).toEqual({ valueMinor: 9000, workedBack: false });
  });
  it("is unknown without a reading", () => expect(valueAt("2030-01-01", [], moves)).toBeNull());
});

describe("summariseNetWorth", () => {
  it("adds up everything owned less everything owed, and the last month equals the total", () => {
    const cardTransactions: CardTransaction[] = [{ accountId: "card", date: "2030-05-20", amountMinor: -30_000, kind: "card_purchase" }];
    const known: KnownBalance[] = [{ accountId: "card", date: "2030-05-01", owedMinor: 10_000, source: "statement" }];
    const card = summariseCard({ id: "card", name: "Example Card", institution: "Example", type: "credit_card", currency: "GBP" }, cardTransactions, known)!;
    const r = summariseNetWorth(
      input({
        moves: [move("bank", "2030-04-02", 20_000)],
        pots: [
          { id: "p1", name: "Holiday", account: "Example Bank", currency: "GBP", balanceMinor: 5_000, goalMinor: null, closed: false, asOf: TODAY },
          { id: "p2", name: "Old", account: "Example Bank", currency: "GBP", balanceMinor: 700, goalMinor: null, closed: true, asOf: "2030-05-01" },
        ],
        investmentValues: [worth("Trading 212", "2030-06-10", 50_000)],
        cards: [card],
        cardTransactions,
        people: buildLedger([loan("2030-05-02", "lent", 8_000), loan("2030-06-02", "borrowed", 3_000, "GBP", "Alex Example"), loan("2030-05-03", "lent", 900_000, "PKR")], [], []),
      }),
    );
    expect(r.have.map((l) => [l.kind, l.valueMinor])).toEqual([["account", 100_000], ["pots", 5_000], ["investment", 50_000], ["loans", 8_000]]);
    expect(r.owe.map((l) => [l.kind, l.valueMinor])).toEqual([["card", -40_000], ["loans", -3_000]]);
    expect([r.haveMinor, r.oweMinor, r.totalMinor]).toEqual([163_000, 43_000, 120_000]);
    expect(r.otherCurrencies).toEqual([{ name: "Loans", currency: "PKR", minor: 900_000 }]);
    expect(r.months.at(-1)).toMatchObject({ month: "2030-06", totalMinor: 120_000, accountsMinor: 100_000, potsMinor: 5_000, investmentsMinor: 50_000, cardsMinor: -40_000, loansMinor: 5_000 });
  });

  it("puts an overdrawn account under what you owe, and leaves other currencies out", () => {
    const euro = { id: "eur", name: "Euro account", institution: "Example Bank", currency: "EUR" };
    const r = summariseNetWorth(input({ accounts: [bank, euro], bankBalances: [{ accountId: "bank", day: TODAY, valueMinor: -2_500 }, { accountId: "eur", day: TODAY, valueMinor: 9_900 }] }));
    expect([r.have.length, r.oweMinor, r.totalMinor]).toEqual([0, 2_500, -2_500]);
    expect(r.otherCurrencies).toEqual([{ name: "Euro account", currency: "EUR", minor: 9_900 }]);
  });

  it("follows an entered balance through imported payments, month by month", () => {
    const r = summariseNetWorth(
      input({
        accounts: [file],
        bankBalances: [],
        moves: [move("file", "2030-03-01", 10_000), move("file", "2030-04-10", -4_000), move("file", "2030-06-01", 1_500)],
        enteredBalances: [{ accountId: "file", day: "2030-05-10", valueMinor: 30_000 }],
      }),
    );
    expect(totals(r)).toEqual([["2030-03", 34_000], ["2030-04", 30_000], ["2030-05", 30_000], ["2030-06", 31_500]]);
    expect(r.months.map((m) => m.workedBack)).toEqual([true, true, false, false]);
    expect(r.thisMonthMinor).toBe(1_500);
    expect(r.longer).toEqual({ since: "2030-03", changeMinor: -2_500, months: 3 });
    expect(r.have[0]).toMatchObject({ source: "entered", readOn: "2030-05-10" });
  });

  it("doesn't treat a move between your own accounts, pots or investments as a gain or loss", () => {
    const r = summariseNetWorth(
      input({
        accounts: [bank, file],
        moves: [move("bank", "2030-03-01", 60_000), move("file", "2030-03-02", 40_000), move("file", "2030-04-05", -10_000), move("bank", "2030-04-05", 10_000), move("bank", "2030-05-05", -5_000), move("bank", "2030-05-06", -7_000)],
        bankBalances: [{ accountId: "bank", day: TODAY, valueMinor: 58_000 }],
        enteredBalances: [{ accountId: "file", day: TODAY, valueMinor: 30_000 }],
        pots: [{ id: "p", name: "Rainy day", account: "Example Bank", currency: "GBP", balanceMinor: 5_000, goalMinor: null, closed: false, asOf: TODAY }],
        potTransfers: [{ potId: "p", localDate: "2030-05-05", amountMinor: -5_000 }],
        rows: [invested("2030-05-06", 7_000)],
        investmentValues: [worth("Trading 212", "2030-04-20", 20_000)],
      }),
    );
    expect(r.months.map((m) => m.totalMinor)).toEqual([120_000, 120_000, 120_000, 120_000]);
    expect(r.have.find((l) => l.kind === "investment")!.valueMinor).toBe(27_000);
  });

  it("starts the history where every account has transactions, unless the account was new", () => {
    const moves = [move("bank", "2030-01-05", 1_000), move("file", "2030-04-03", 5_000)];
    const accounts = [bank, file];
    // £50 went in and £120 is there: £70 was in it before the first payment we know of.
    const old = summariseNetWorth(input({ accounts, moves, enteredBalances: [{ accountId: "file", day: TODAY, valueMinor: 12_000 }] }));
    expect(old.months[0]!.month).toBe("2030-04");
    const fresh = summariseNetWorth(input({ accounts, moves, enteredBalances: [{ accountId: "file", day: TODAY, valueMinor: 5_000 }] }));
    expect(fresh.months[0]!.month).toBe("2030-01");
  });

  it("says what is missing and holds the history back", () => {
    const moves = [move("bank", "2030-01-05", 1_000), move("file", "2030-01-03", 5_000)];
    const r = summariseNetWorth(input({ accounts: [bank, file], moves }));
    expect([r.missing, r.months, r.totalMinor]).toEqual([[{ id: "file", name: "Example File Bank" }], [], 100_000]);
    const noValue = summariseNetWorth(input({ moves, rows: [invested("2030-02-01", 9_000)] }));
    expect([noValue.uncountedInvestedMinor, noValue.months]).toEqual([9_000, []]);
  });

  it("gives payments to the investment they name, and points out ones that match none", () => {
    const values = [worth("Trading 212", "2030-05-01", 10_000), worth("Example Fund", "2030-05-01", 20_000)];
    const r = summariseNetWorth(input({ moves: [move("bank", "2030-04-01", 1)], investmentValues: values, rows: [invested("2030-05-10", 500, "Trading212 UK"), invested("2030-05-11", 300, "VANGUARD")] }));
    expect(r.have.filter((l) => l.kind === "investment").map((l) => [l.name, l.valueMinor])).toEqual([["Trading 212", 10_500], ["Example Fund", 20_000]]);
    expect(r.uncountedInvestedMinor).toBe(300);
    expect(r.months.length).toBeGreaterThan(1);
  });

  it("shows two years at most", () => {
    const r = summariseNetWorth(input({ moves: [move("bank", "2026-01-05", 1_000)] }));
    expect([r.months.length, r.months[0]!.month, r.longer!.months]).toEqual([24, "2028-07", 12]);
  });
});

describe("entering values", () => {
  function repo(values: InvestmentValue[] = []) {
    const saved: unknown[] = [];
    const fake: NetWorthRepository = {
      accounts: async () => [bank, file],
      moves: async () => [],
      bankBalances: async () => [{ accountId: "bank", day: TODAY, valueMinor: 1 }],
      enteredBalances: async () => [],
      saveBalance: async (b) => void saved.push(b),
      removeBalance: async () => {},
      investmentValues: async () => values,
      saveInvestmentValue: async (v) => void saved.push(v),
      removeInvestmentValue: async () => {},
    };
    return { fake, saved };
  }

  it("records a balance, overdrawn too, only where the bank gives none", async () => {
    const { fake, saved } = repo();
    await enterBalance(fake, "file", { date: "2030-06-01", amount: "£1,250.40" }, TODAY);
    await enterBalance(fake, "file", { date: "2030-06-02", amount: "−20" }, TODAY);
    expect(saved).toEqual([{ accountId: "file", day: "2030-06-01", valueMinor: 125_040 }, { accountId: "file", day: "2030-06-02", valueMinor: -2_000 }]);
    await expect(enterBalance(fake, "bank", { date: "2030-06-01", amount: "1" }, TODAY)).rejects.toThrow("already gives");
    await expect(enterBalance(fake, "gone", { date: "2030-06-01", amount: "1" }, TODAY)).rejects.toThrow("no longer exists");
  });

  it("refuses bad dates and amounts", async () => {
    const { fake, saved } = repo();
    for (const bad of [{ date: "2030-06-16", amount: "1" }, { date: "2030-02-31", amount: "1" }, { date: "", amount: "1" }, { date: "2030-06-01", amount: "abc" }, { date: "2030-06-01", amount: "10000001" }]) {
      await expect(enterBalance(fake, "file", bad, TODAY)).rejects.toThrow(NetWorthInputError);
    }
    await expect(enterInvestmentValue(fake, { name: "X", date: "2030-06-01", amount: "-5" }, TODAY)).rejects.toThrow("less than £0");
    await expect(enterInvestmentValue(fake, { name: "  ", date: "2030-06-01", amount: "5" }, TODAY)).rejects.toThrow("name");
    expect(saved).toEqual([]);
  });

  it("keeps one investment however its name is typed", async () => {
    const { fake, saved } = repo([worth("Trading 212", "2030-05-01", 1)]);
    await enterInvestmentValue(fake, { name: " trading  212 ", date: "2030-06-01", amount: "0" }, TODAY);
    expect(saved).toEqual([{ name: "Trading 212", day: "2030-06-01", valueMinor: 0 }]);
  });
});
