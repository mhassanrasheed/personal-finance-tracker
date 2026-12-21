import { describe, expect, it } from "vitest";
import { importSplitwise, parseSplitwiseExport, type SplitwiseExpense, SplitwiseFileError, type SplitwiseRepository } from "../../src/domain/splitwise";
import { splitwiseExpense as expense, splitwiseFile as file } from "../helpers/splitwise";

const parse = (...expenses: unknown[]) => parseSplitwiseExport(file(expenses));
const shares = (...expenses: unknown[]) => parse(...expenses).expenses.flatMap((e) => e.shares);

class MemorySplitwise implements SplitwiseRepository {
  rows = new Map<number, SplitwiseExpense>();
  stored = async () => [...this.rows.values()];
  async replace(expenses: SplitwiseExpense[]) {
    for (const e of expenses) {
      if (e.shares.length || e.bill) this.rows.set(e.id, e);
      else this.rows.delete(e.id);
    }
  }
}

describe("parseSplitwiseExport", () => {
  it("reads who owes whom, in the expense's own currency", () => {
    expect(shares(expense(7, { cost: "30.0", owed: "12.5", currency_code: "PKR" }))).toEqual([
      { expenseId: 7, friendId: 2, friendName: "Alex Example", date: "2030-01-01", amountMinor: 1250, currency: "PKR", description: "Example", isPayment: false, wholeCost: false },
    ]);
    expect(shares(expense(8, { to: 2, payment: true }))[0]).toMatchObject({ amountMinor: -1000, isPayment: true, wholeCost: true });
  });

  it("puts a late evening in summer on the UK day", () => {
    expect(shares(expense(1, { date: "2030-06-30T23:30:00Z" }))[0]!.date).toBe("2030-07-01");
  });

  it("splits a group expense between friends and leaves out what others owe each other", () => {
    const group = expense(1, {
      cost: "30.0",
      repayments: [
        { from: 2, to: 1, amount: "10.0" },
        { from: 3, to: 1, amount: "10.0" },
        { from: 3, to: 2, amount: "5.0" },
      ],
    });
    expect(shares(group).map((s) => [s.friendId, s.amountMinor])).toEqual([
      [2, 1000],
      [3, 1000],
    ]);
    expect(shares(expense(2, { repayments: [{ from: 3, to: 2, amount: "5.0" }] }))).toEqual([]);
  });

  it("falls back to the balances of a two-person expense without repayments", () => {
    expect(shares(expense(1, { repayments: [] }))[0]!.amountMinor).toBe(1000);
    const three = expense(2, { repayments: [] });
    expect(parse({ ...three, users: [...three.users, { user_id: 3, user: { first_name: "Sam" }, net_balance: "0" }] }).unreadable).toBe(1);
  });

  it("gives a deleted expense no shares, and counts ones it can't read", () => {
    const out = parse(expense(1, { deleted_at: "2030-01-02T00:00:00Z" }), expense(2, { currency_code: "pounds" }), expense(3, { repayments: [{ from: 2, to: 1, amount: "x" }] }), null);
    expect(out.expenses.map((e) => [e.id, e.shares])).toEqual([[1, []]]);
    expect(out.unreadable).toBe(3);
  });

  it("keeps what a bill cost and how much of it was yours, but not for settle-ups", () => {
    const [mine, theirs, settle, gone] = parse(
      expense(1, { cost: "30.0", owed: "20.0", category: { id: 12, name: "Groceries" } }),
      expense(2, { cost: "30.0", owed: "10.0", to: 2, currency_code: "PKR" }),
      expense(3, { payment: true }),
      expense(4, { deleted_at: "2030-01-02T00:00:00Z" }),
    ).expenses;
    expect(mine!.bill).toEqual({ date: "2030-01-01", costMinor: 3000, currency: "GBP", paidMinor: 3000, owedMinor: 1000, category: "Groceries", description: "Example" });
    expect(theirs!.bill).toMatchObject({ currency: "PKR", paidMinor: 0, owedMinor: 1000, category: null });
    expect([settle!.bill, gone!.bill]).toEqual([null, null]);
  });

  it("keeps a bill you paid for others alone, with nothing owed between you and the friend you share it with", () => {
    const e = expense(1, { cost: "30.0", owed: "30.0" });
    const solo = { ...e, repayments: [], users: [{ ...e.users[0], net_balance: "0", owed_share: "30.0" }, { ...e.users[1], net_balance: "0", paid_share: "0", owed_share: "0" }] };
    const [only] = parse(solo).expenses;
    expect([only!.shares, only!.bill?.owedMinor]).toEqual([[], 3000]);
  });

  it("refuses other files", () => {
    for (const content of ["", "Date,Amount", "[]", '{"expenses":[]}']) expect(() => parseSplitwiseExport(content)).toThrow(SplitwiseFileError);
  });
});

describe("importSplitwise", () => {
  it("adds, then changes, removes and leaves alone, by Splitwise's ids", async () => {
    const repo = new MemorySplitwise();
    expect(await importSplitwise(repo, parse(expense(1), expense(2), expense(3), expense(4, { deleted_at: "x" })))).toEqual({ added: 3, updated: 0, removed: 0, unchanged: 0, unreadable: 0 });
    const later = "2030-03-01T00:00:00Z";
    const newer = parse(expense(1), expense(2, { cost: "99.0", updated_at: later }), expense(3, { deleted_at: later, updated_at: later }));
    expect(await importSplitwise(repo, newer)).toEqual({ added: 0, updated: 1, removed: 1, unchanged: 1, unreadable: 0 });
    expect(await importSplitwise(repo, newer)).toMatchObject({ added: 0, updated: 0, removed: 0 });
  });

  it("doesn't let an older file undo a newer edit", async () => {
    const repo = new MemorySplitwise();
    await importSplitwise(repo, parse(expense(1, { cost: "20.0", updated_at: "2030-03-01T00:00:00Z" })));
    expect(await importSplitwise(repo, parse(expense(1)))).toMatchObject({ unchanged: 1, updated: 0 });
    expect(repo.rows.get(1)!.shares[0]!.amountMinor).toBe(2000);
  });

  it("fills in bills for expenses stored before bills were kept", async () => {
    const repo = new MemorySplitwise();
    const [e] = parse(expense(1, { owed: "5.0" })).expenses;
    repo.rows.set(1, { ...e!, bill: null });
    expect(await importSplitwise(repo, parse(expense(1, { owed: "5.0" })))).toMatchObject({ updated: 1 });
    expect(repo.rows.get(1)!.bill).toMatchObject({ owedMinor: 500 });
  });

  it("refuses a file with nothing in it", async () => {
    await expect(importSplitwise(new MemorySplitwise(), parse())).rejects.toThrow(SplitwiseFileError);
  });
});
