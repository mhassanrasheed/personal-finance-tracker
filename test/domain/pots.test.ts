import { describe, expect, it } from "vitest";
import { balanceOn, loadPots, type StoredPot, summarisePots } from "../../src/domain/pots";

// Made-up pots and amounts.
const pot = (over: Partial<StoredPot>): StoredPot => ({
  id: "p1",
  name: "Example Pot",
  account: "Example Bank",
  currency: "GBP",
  balanceMinor: 30000,
  goalMinor: null,
  closed: false,
  asOf: "2030-03-20",
  ...over,
});
const move = (potId: string, localDate: string, amountMinor: number) => ({ potId, localDate, amountMinor });

describe("balanceOn", () => {
  const p = pot({});
  const transfers = [move("p1", "2030-02-10", -10000), move("p1", "2030-03-05", -25000), move("p1", "2030-03-10", 5000), move("p2", "2030-03-06", -999)];

  it("reads a stored balance when there is one", () => {
    expect(balanceOn(p, "2030-03-20", transfers, [])).toEqual({ balanceMinor: 30000, estimated: false });
    expect(balanceOn(p, "2030-03-01", transfers, [{ potId: "p1", day: "2030-03-01", balanceMinor: 7 }])).toEqual({ balanceMinor: 7, estimated: false });
  });

  it("works back from the next known balance over the moves in between", () => {
    // 30,000 now, less 25,000 moved in, plus 5,000 taken out since the end of February.
    expect(balanceOn(p, "2030-02-28", transfers, [])).toEqual({ balanceMinor: 10000, estimated: true });
    expect(balanceOn(p, "2030-01-31", transfers, [])).toEqual({ balanceMinor: 0, estimated: true });
    // A stored balance after the day is a nearer starting point.
    expect(balanceOn(p, "2030-02-28", transfers, [{ potId: "p1", day: "2030-03-06", balanceMinor: 36000 }])).toEqual({ balanceMinor: 11000, estimated: true });
  });
});

describe("summarisePots", () => {
  const input = {
    pots: [
      pot({ id: "p1", name: "Example Rainy Day", balanceMinor: 30000, goalMinor: 60000 }),
      pot({ id: "p2", name: "Example Bills", balanceMinor: 45000 }),
      pot({ id: "p3", name: "Example Closed", balanceMinor: 0, closed: true }),
    ],
    transfers: [move("p1", "2030-03-05", -25000), move("p1", "2030-03-10", 5000), move("p2", "2030-02-01", -45000), move("p3", "2030-02-02", 2000)],
    snapshots: [],
    today: "2030-03-20",
    historyFrom: "2030-01-15",
  };
  const s = summarisePots(input);

  it("lists open pots biggest first, with goal progress and this month's moves", () => {
    expect(s.pots.map((p) => [p.name, p.progress, p.inMinor, p.outMinor])).toEqual([
      ["Example Bills", null, 0, 0],
      ["Example Rainy Day", 0.5, 25000, 5000],
    ]);
    expect([s.totalMinor, s.inThisMonthMinor, s.outThisMonthMinor]).toEqual([75000, 25000, 5000]);
  });

  it("totals each month end from your bank history on, closed pots included", () => {
    expect(s.months).toEqual([
      { month: "2030-01", balanceMinor: 10000 - 45000 + 45000 + 2000, estimated: true },
      { month: "2030-02", balanceMinor: 10000 + 45000, estimated: true },
      { month: "2030-03", balanceMinor: 75000, estimated: false },
    ]);
  });

  it("caps progress at the goal and has nothing to chart without pots", () => {
    expect(summarisePots({ ...input, pots: [pot({ balanceMinor: 900, goalMinor: 500 })] }).pots[0]!.progress).toBe(1);
    expect(summarisePots({ ...input, pots: [] })).toMatchObject({ pots: [], totalMinor: 0, months: [] });
  });

  it("loads through its port", async () => {
    const asked: string[] = [];
    const loaded = await loadPots(
      {
        pots: async () => input.pots,
        transfers: async (from) => (asked.push(from), input.transfers),
        snapshots: async () => [],
        unavailable: async () => [{ bank: "Example Bank", reason: "Example reason" }],
        historyFrom: async () => input.historyFrom,
      },
      input.today,
    );
    expect(asked).toEqual(["2030-01-15"]);
    expect(loaded.totalMinor).toBe(75000);
    expect(loaded.unavailable).toEqual([{ bank: "Example Bank", reason: "Example reason" }]);
  });
});
