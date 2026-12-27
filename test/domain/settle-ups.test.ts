import { describe, expect, it } from "vitest";
import { type LoanEntry, matchSettleUps, type OpenPayment, type SettleUpInput } from "../../src/domain/loans";

let n = 0;
const settleUp = (p: Partial<LoanEntry> = {}): LoanEntry => ({
  id: `s${++n}`,
  source: "splitwise",
  date: "2030-01-10",
  type: "repaying",
  amountMinor: 2000,
  currency: "GBP",
  name: "Alex Example",
  personId: null,
  account: null,
  note: null,
  mayBePayment: true,
  ...p,
});
const payment = (p: Partial<OpenPayment> = {}): OpenPayment => ({
  id: `p${++n}`,
  date: "2030-01-11",
  amountMinor: -2000,
  currency: "GBP",
  name: "ALEX EXAMPLE",
  description: "ALEX EXAMPLE",
  account: "Current",
  categoryId: "c",
  automatic: true,
  needsReview: true,
  ...p,
});
const run = (entries: LoanEntry[], payments: OpenPayment[], x: Partial<SettleUpInput> = {}) => matchSettleUps({ entries, payments, people: [], claimed: [], ...x });

describe("matchSettleUps", () => {
  it("files the one payment to that person as paying back, and money in as being paid back", () => {
    const out = payment();
    expect(run([settleUp()], [out])).toEqual({ matched: [{ paymentId: out.id, type: "repaying" }], suggestions: [] });
    const inn = payment({ amountMinor: 2000 });
    expect(run([settleUp({ type: "paid_back" })], [inn]).matched).toEqual([{ paymentId: inn.id, type: "paid_back" }]);
  });

  it("uses the names you merged on the Loans page", () => {
    const p = payment({ name: "A EXAMPLE" });
    const people = [{ id: "1", name: "Alex Example" }];
    expect(run([settleUp()], [p], { people }).matched).toEqual([]);
    expect(run([settleUp()], [p], { people, claimed: [{ key: "a example", personId: "1" }] }).matched).toHaveLength(1);
  });

  it("needs the same amount, direction and currency within 3 days", () => {
    for (const x of [{ amountMinor: -2001 }, { amountMinor: 2000 }, { currency: "EUR" }, { date: "2030-01-14" }]) {
      expect(run([settleUp()], [payment(x)]).matched).toEqual([]);
    }
  });

  it("suggests instead of deciding when the name is new, two fit, or a rule of yours filed it", () => {
    const unknown = payment({ name: "COUNTER CREDIT" });
    expect(run([settleUp()], [unknown])).toMatchObject({ matched: [], suggestions: [{ payment: unknown, reason: "settle_up", options: [{ personName: "Alex Example", type: "repaying" }] }] });

    const two = run([settleUp()], [payment(), payment({ date: "2030-01-09" })]);
    expect([two.matched.length, two.suggestions.length]).toEqual([0, 2]);
    const twice = run([settleUp(), settleUp({ date: "2030-01-12" })], [payment()]);
    expect([twice.matched.length, twice.suggestions.length]).toEqual([0, 1]);
    expect(twice.suggestions[0]!.options).toHaveLength(1);

    expect(run([settleUp()], [payment({ automatic: false })])).toMatchObject({ matched: [], suggestions: [{ reason: "settle_up" }] });
  });

  it("isn't put off by a stranger's payment of the same amount, nor suggests a different friend's", () => {
    const alex = payment();
    const sam = payment({ name: "Sam Other" });
    const r = run([settleUp(), settleUp({ name: "Sam Other", date: "2029-01-01", amountMinor: 1 })], [alex, sam, payment({ name: "Shop" })]);
    expect(r.matched).toEqual([{ paymentId: alex.id, type: "repaying" }]);
    expect(r.suggestions.map((s) => s.reason)).toEqual(["known_person"]);
  });

  it("leaves a settle-up alone once a payment filed under Loans covers it", () => {
    const filed: LoanEntry = { ...settleUp({ date: "2030-01-10" }), source: "bank", mayBePayment: undefined };
    const r = run([settleUp(), filed], [payment()]);
    expect(r.matched).toEqual([]);
    expect(r.suggestions).toMatchObject([{ reason: "known_person" }]);
  });

  it("hints at payments to people from Loans, by who owes whom", () => {
    const owed = settleUp({ type: "borrowed", amountMinor: 5000, date: "2029-12-01" });
    const hint = (e: LoanEntry[], p: OpenPayment) => run(e, [p]).suggestions[0]?.options[0]?.type;
    expect(hint([owed], payment())).toBe("repaying");
    expect(hint([owed], payment({ amountMinor: 700 }))).toBe("borrowed");
    expect(hint([{ ...owed, type: "lent" }], payment())).toBe("lent");
    expect(hint([{ ...owed, type: "lent" }], payment({ amountMinor: 700 }))).toBe("paid_back");
    // Someone never in Loans, or a payment your own rule filed: nothing to say.
    expect(hint([owed], payment({ name: "Sam Other" }))).toBeUndefined();
    expect(hint([owed], payment({ automatic: false }))).toBeUndefined();
  });
});
