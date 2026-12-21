import { describe, expect, it } from "vitest";
import {
  addMonths,
  CardInputError,
  type CardRepository,
  type CardTransaction,
  forecast,
  type KnownBalance,
  loadCards,
  owedAt,
  parseStatement,
  removeStatement,
  setStatement,
  summariseCard,
} from "../../src/domain/cards";

const CARD = { id: "amex", name: "Example Gold", institution: "Example Bank", type: "credit_card" as const, currency: "GBP" };
const FLEX = { id: "flex", name: "Example Flex", institution: "Example Bank", type: "flex" as const, currency: "GBP" };

const tx = (date: string, amountMinor: number, kind: CardTransaction["kind"] = "card_purchase", accountId = "amex"): CardTransaction => ({ accountId, date, amountMinor, kind });

/** Six months of £400 spent and £500 repaid each month, from January. */
function steady(accountId = "amex"): CardTransaction[] {
  return Array.from({ length: 6 }, (_, i) => {
    const m = addMonths("2030-01", i);
    return [tx(`${m}-05`, -40000, "card_purchase", accountId), tx(`${m}-20`, 50000, "card_repayment", accountId)];
  }).flat();
}

describe("forecast", () => {
  it("counts the months until the balance is paid off", () => {
    expect(forecast(25000, 10000, 0, "2030-06")).toEqual({ status: "clearing", months: 3, by: "2030-09" });
    expect(forecast(25000, 15000, 5000, "2030-12")).toEqual({ status: "clearing", months: 3, by: "2031-03" });
  });

  it("says when new spending keeps up with repayments, and when nothing is owed", () => {
    expect(forecast(25000, 5000, 5000, "2030-06")).toEqual({ status: "not-clearing" });
    expect(forecast(0, 0, 100, "2030-06")).toEqual({ status: "cleared" });
  });
});

describe("owedAt", () => {
  it("works forward and back from a known balance", () => {
    const txs = [tx("2030-01-05", -1000), tx("2030-01-10", 400, "refund"), tx("2030-01-20", 2000, "card_repayment")];
    const known = { date: "2030-01-10", owedMinor: 5000 };
    expect([owedAt("2030-01-01", known, txs), owedAt("2030-01-10", known, txs), owedAt("2030-01-31", known, txs)]).toEqual([4400, 5000, 3000]);
  });
});

describe("summariseCard", () => {
  it("adds up history when no balance is known, and forecasts from the usual repayments and spending", () => {
    const s = summariseCard(CARD, [...steady(), tx("2030-07-03", -10000)], [])!;
    // Six months each leave £100 less owed than nothing: the card is £600 in credit, less July's £100.
    expect([s.owedMinor, s.asOf, s.source, s.since]).toEqual([-50000, "2030-07-03", "history", "2030-01-05"]);
    expect(s.forecast).toEqual({ status: "cleared" });
    expect([s.averagedMonths, s.avgRepaymentMinor, s.avgNewSpendingMinor, s.repaymentCount]).toEqual([6, 50000, 40000, 6]);
    expect(s.lastRepayment).toEqual({ date: "2030-06-20", amountMinor: 50000 });
    expect(s.history.map((h) => h.month)).toEqual(["2030-01", "2030-02", "2030-03", "2030-04", "2030-05", "2030-06", "2030-07"]);
  });

  it("starts from a statement balance and forecasts the clear date", () => {
    const statement: KnownBalance = { accountId: "amex", date: "2030-06-30", owedMinor: 150000, source: "statement" };
    const s = summariseCard(CARD, [...steady(), tx("2030-07-10", -20000)], [statement])!;
    expect([s.owedMinor, s.source, s.since]).toEqual([170000, "statement", "2030-06-30"]);
    // £1,700 owed, £100 a month net: 17 months from July.
    expect(s.forecast).toEqual({ status: "clearing", months: 17, by: "2031-12" });
    expect(s.history.at(-2)).toEqual({ month: "2030-06", owedMinor: 150000 });
    expect(s.history.at(-1)).toEqual({ month: "2030-07", owedMinor: 170000 });
    expect(s.history).toHaveLength(12);
  });

  it("prefers the bank's balance on the same day, takes the newest one, and counts Flex repayments", () => {
    const known: KnownBalance[] = [
      { accountId: "flex", date: "2030-07-01", owedMinor: 999, source: "statement" },
      { accountId: "flex", date: "2030-07-01", owedMinor: 30000, source: "bank" },
      { accountId: "flex", date: "2030-05-01", owedMinor: 1, source: "bank" },
    ];
    const s = summariseCard(FLEX, [tx("2030-06-02", 10000, "flex_repayment", "flex"), tx("2030-06-03", -5000, "card_purchase", "flex")], known)!;
    expect([s.owedMinor, s.source, s.asOf, s.repaymentCount]).toEqual([30000, "bank", "2030-07-01", 1]);
    expect(s.forecast).toEqual({ status: "clearing", months: 6, by: "2031-01" });
  });

  it("says when spending outruns repayments, shows interest, and waits for a whole month of history", () => {
    const txs = [tx("2030-05-01", -60000), tx("2030-05-25", 10000, "card_repayment"), tx("2030-05-28", -1500, "interest_charged"), tx("2030-06-02", -100)];
    const s = summariseCard(CARD, txs, [])!;
    expect(s.forecast).toEqual({ status: "not-clearing" });
    expect(s.interestMinor).toBe(1500);
    expect(summariseCard(CARD, [tx("2030-06-02", -100)], [])!.forecast).toEqual({ status: "no-history" });
    expect(summariseCard(CARD, [], [])).toBeNull();
  });
});

class MemoryCards implements CardRepository {
  saved = new Map<string, KnownBalance>();
  constructor(private readonly txs: CardTransaction[] = [], private readonly bank: KnownBalance[] = []) {}
  cards = async () => [CARD, FLEX];
  transactions = async () => this.txs;
  bankBalances = async () => this.bank;
  statements = async () => [...this.saved.values()];
  saveStatement = async (b: Omit<KnownBalance, "source">) => void this.saved.set(b.accountId, { ...b, source: "statement" });
  removeStatement = async (id: string) => void this.saved.delete(id);
}

describe("loadCards", () => {
  it("totals what is owed and finds when every card is cleared", async () => {
    const repo = new MemoryCards(steady(), [{ accountId: "flex", date: "2030-06-30", owedMinor: 20000, source: "bank" }]);
    await setStatement(repo, "amex", { date: "2030-06-30", owed: "300.00" }, "2030-07-01");
    const out = await loadCards(repo);
    expect(out.cards.map((c) => [c.card.id, c.owedMinor])).toEqual([
      ["amex", 30000],
      ["flex", 20000],
    ]);
    expect(out.totalOwedMinor).toBe(50000);
    // The Flex card has no repayments, so it isn't clearing.
    expect(out.allClearBy).toBeNull();
    await removeStatement(repo, "amex");
    expect((await loadCards(repo)).cards.find((c) => c.card.id === "amex")!.source).toBe("history");
  });
});

describe("statements", () => {
  it("reads a date and an amount, 0 included", () => {
    expect(parseStatement({ date: "2030-06-30", owed: "1,250.40" }, "2030-07-01")).toEqual({ date: "2030-06-30", owedMinor: 125040 });
    expect(parseStatement({ date: "2030-06-30", owed: "0" }, "2030-07-01").owedMinor).toBe(0);
  });

  it("refuses bad input, future dates and cards whose bank gives the balance", async () => {
    for (const input of [{ date: "", owed: "1" }, { date: "2030-07-02", owed: "1" }, { date: "2030-06-30", owed: "lots" }, { date: "2030-06-30", owed: "2000000" }]) {
      expect(() => parseStatement(input, "2030-07-01")).toThrow(CardInputError);
    }
    const repo = new MemoryCards([], [{ accountId: "flex", date: "2030-06-30", owedMinor: 1, source: "bank" }]);
    await expect(setStatement(repo, "flex", { date: "2030-06-30", owed: "1" }, "2030-07-01")).rejects.toThrow(CardInputError);
    await expect(setStatement(repo, "missing", { date: "2030-06-30", owed: "1" }, "2030-07-01")).rejects.toThrow(CardInputError);
  });
});
