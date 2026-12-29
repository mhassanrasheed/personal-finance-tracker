import { beforeEach, describe, expect, it } from "vitest";
import {
  addEntry,
  autoPersonId,
  bankLoanType,
  buildLedger,
  canSeparate,
  type ClaimedName,
  findPerson,
  groupByYear,
  loadLedger,
  type LoanEntry,
  LoanInputError,
  type LoanInput,
  type LoanRepository,
  matchSplitwise,
  mergePeople,
  nameKey,
  parseLoanInput,
  parsePersonName,
  readableName,
  renamePerson,
  type SavedPerson,
  separateName,
  splitwiseType,
  summariseLoans,
  updateEntry,
} from "../../src/domain/loans";

let n = 0;
const entry = (name: string | null, date: string, type: LoanEntry["type"], amountMinor: number, x: Partial<LoanEntry> = {}): LoanEntry => ({
  id: `e${++n}`,
  source: "bank",
  date,
  type,
  amountMinor,
  currency: "GBP",
  name,
  personId: null,
  account: "Current",
  note: null,
  ...x,
});

class MemoryLoans implements LoanRepository {
  saved: SavedPerson[] = [];
  claimed: ClaimedName[] = [];
  constructor(public rows: LoanEntry[] = []) {}
  entries = async () => this.rows;
  people = async () => this.saved;
  claimedNames = async () => this.claimed;
  async savePerson({ id, name, nameKeys }: { id: string | null; name: string; nameKeys: string[] }) {
    const personId = id ?? `p${this.saved.length + 1}`;
    this.saved = [...this.saved.filter((p) => p.id !== personId), { id: personId, name }];
    this.claimed = [...this.claimed.filter((c) => !nameKeys.includes(c.key)), ...nameKeys.map((key) => ({ key, personId }))];
    return personId;
  }
  async mergePeople(from: string, into: string) {
    this.claimed = this.claimed.map((c) => (c.personId === from ? { ...c, personId: into } : c));
    this.rows = this.rows.map((e) => (e.personId === from ? { ...e, personId: into } : e));
    this.saved = this.saved.filter((p) => p.id !== from);
  }
  async releaseName(personId: string, key: string) {
    this.claimed = this.claimed.filter((c) => c.personId !== personId || c.key !== key);
  }
  async addEntry(personId: string, i: LoanInput) {
    this.rows = [...this.rows, entry(null, i.date, i.type, i.amountMinor, { source: "manual", personId, note: i.note })];
  }
  async updateEntry(id: string, personId: string, i: LoanInput) {
    const found = this.rows.some((e) => e.id === id);
    this.rows = this.rows.map((e) => (e.id === id ? { ...e, ...i, personId } : e));
    return found;
  }
  async removeEntry(id: string) {
    this.rows = this.rows.filter((e) => e.id !== id);
    return true;
  }
  setTransferType = async () => true;
}

describe("bankLoanType", () => {
  it("goes by which way the money went, and by the category for whose loan it is", () => {
    expect(bankLoanType("loans.lent", -100)).toBe("lent");
    expect(bankLoanType("loans.lent", 100)).toBe("paid_back");
    expect(bankLoanType("loans.paid-back-to-you", -100)).toBe("lent");
    expect(bankLoanType("loans", 100)).toBe("paid_back");
    expect(bankLoanType("loans.borrowed", 100)).toBe("borrowed");
    expect(bankLoanType("loans.borrowed", -100)).toBe("repaying");
    expect(bankLoanType("loans.repaying", -100)).toBe("repaying");
  });
});

describe("names", () => {
  it("treats the same name typed differently as one", () => {
    expect(nameKey("  ALEX   O'Example ")).toBe(nameKey("alex o example"));
    expect(nameKey("Zoë")).toBe("zoe");
    expect(nameKey("علی")).not.toBe("");
  });
  it("makes capitals readable and leaves other names alone", () => {
    expect(readableName("ALEX  O'EXAMPLE")).toBe("Alex O'Example");
    expect(readableName("Alex McExample")).toBe("Alex McExample");
  });
  it("makes an address that doesn't show the name", () => {
    expect(autoPersonId("alex example")).toMatch(/^name-[0-9a-f]{16}$/);
    expect(autoPersonId("alex example")).not.toBe(autoPersonId("alex exampel"));
  });
});

describe("buildLedger", () => {
  it("groups by person with a running balance, newest first", () => {
    const [p] = buildLedger(
      [entry("ALEX EXAMPLE", "2030-02-01", "paid_back", 4000), entry("Alex Example", "2030-01-01", "lent", 10000), entry("Alex Example", "2030-03-01", "lent", 500, { source: "remittance" })],
      [],
      [],
    );
    expect(p).toMatchObject({ name: "Alex Example", saved: false, lastDate: "2030-03-01" });
    expect(p!.balances).toEqual([
      { currency: "GBP", lentMinor: 10500, paidBackMinor: 4000, borrowedMinor: 0, repaidMinor: 0, balanceMinor: 6500, overpaid: false, splitwiseMinor: null },
    ]);
    expect(p!.entries.map((e) => e.balanceMinor)).toEqual([6500, 6000, 10000]);
  });

  it("counts borrowing against you, and flags more paid back than lent", () => {
    const people = buildLedger(
      [
        entry("Sam", "2030-01-01", "borrowed", 9000),
        entry("Sam", "2030-01-02", "repaying", 2000),
        entry("Kim", "2030-01-01", "paid_back", 3000),
        entry("Lee", "2030-01-01", "lent", 15000),
        entry("Jo", "2030-01-01", "lent", 100),
        entry("Jo", "2030-01-05", "paid_back", 100),
      ],
      [],
      [],
    );
    const { home, others, settled } = summariseLoans(people);
    expect([home.owedToYou.minor, home.youOwe.minor, home.netMinor, settled.map((p) => p.name), others]).toEqual([15000, 10000, 5000, ["Jo"], []]);
    expect(home.youOwe.people.map((l) => [l.person.name, l.balance.balanceMinor, l.balance.overpaid])).toEqual([
      ["Sam", -7000, false],
      ["Kim", -3000, true],
    ]);
  });

  it("keeps entries with no name together", () => {
    expect(buildLedger([entry(null, "2030-01-01", "lent", 1), entry(" ", "2030-01-02", "lent", 1)], [], []).map((p) => [p.name, p.entries.length])).toEqual([["No name", 2]]);
  });

  it("puts entries under years with each year's closing balance", () => {
    const [p] = buildLedger([entry("A", "2029-05-01", "lent", 100), entry("A", "2029-06-01", "lent", 50), entry("A", "2030-01-01", "paid_back", 30)], [], []);
    expect(groupByYear(p!.entries).map((y) => [y.year, y.closing, y.entries.length])).toEqual([
      ["2030", [{ currency: "GBP", minor: 120 }], 1],
      ["2029", [{ currency: "GBP", minor: 150 }], 2],
    ]);
  });

  it("keeps a balance per currency and never adds them up", () => {
    const people = buildLedger(
      [entry("A", "2029-01-01", "borrowed", 90000, { currency: "PKR" }), entry("A", "2030-01-01", "lent", 100), entry("A", "2030-02-01", "repaying", 40000, { currency: "PKR" })],
      [],
      [],
    );
    expect(people[0]!.balances.map((b) => [b.currency, b.balanceMinor])).toEqual([
      ["GBP", 100],
      ["PKR", -50000],
    ]);
    expect(people[0]!.entries.map((e) => e.balanceMinor)).toEqual([-50000, 100, -90000]);
    expect(groupByYear(people[0]!.entries)[0]!.closing).toHaveLength(2);
    const s = summariseLoans(people);
    expect([s.home.netMinor, s.others.map((o) => [o.currency, o.netMinor]), s.settled.length]).toEqual([100, [["PKR", -50000]], 0]);
  });
});

describe("parseLoanInput", () => {
  const form = { type: "lent", date: "2030-01-02", amount: "£1,250.50", note: " cash " };
  it("reads the form", () => {
    expect(parseLoanInput(form, "2030-01-02")).toEqual({ type: "lent", date: "2030-01-02", amountMinor: 125050, note: "cash" });
  });
  it("says what is wrong", () => {
    for (const bad of [{ type: "gift" }, { date: "2030-02-31" }, { date: "2030-01-03" }, { amount: "0" }, { amount: "-5" }, { amount: "ten" }]) {
      expect(() => parseLoanInput({ ...form, ...bad }, "2030-01-02"), JSON.stringify(bad)).toThrow(LoanInputError);
    }
    expect(() => parsePersonName(" - ")).toThrow(LoanInputError);
  });
});

describe("people", () => {
  const input: LoanInput = { type: "lent", date: "2030-05-01", amountMinor: 700, note: null };
  let repo: MemoryLoans;
  beforeEach(() => {
    repo = new MemoryLoans([entry("ALEX EXAMPLE", "2030-01-01", "lent", 1000), entry("A Example", "2030-02-01", "paid_back", 400), entry("Sam", "2030-01-01", "lent", 50)]);
  });
  const find = async (name: string) => (await loadLedger(repo)).find((p) => p.name === name)!;

  it("merges two spellings, for later payments too, and separates them again", async () => {
    const [from, into] = [await find("A Example"), await find("Alex Example")];
    const id = await mergePeople(repo, from.id, into.id);
    repo.rows.push(entry("A EXAMPLE", "2030-03-01", "paid_back", 100));
    const merged = await find("Alex Example");
    expect(merged).toMatchObject({ id, saved: true });
    expect(merged.balances[0]!.balanceMinor).toBe(500);
    expect(merged.names).toHaveLength(2);
    // Old addresses still lead to the person.
    expect((await findPerson(repo, from.id))?.id).toBe(id);

    expect(canSeparate(merged, "alex example")).toBe(false);
    await expect(separateName(repo, id, "alex example")).rejects.toThrow(LoanInputError);
    await separateName(repo, id, "a example");
    expect((await find("Alex Example")).balances[0]!.balanceMinor).toBe(1000);
    expect((await find("A Example")).balances[0]!.balanceMinor).toBe(-500);
  });

  it("refuses to merge someone with themselves or someone gone", async () => {
    const sam = await find("Sam");
    await expect(mergePeople(repo, sam.id, sam.id)).rejects.toThrow(LoanInputError);
    await expect(mergePeople(repo, sam.id, "nobody")).rejects.toThrow(LoanInputError);
  });

  it("renames without losing payments, and not to a name already taken", async () => {
    const id = await renamePerson(repo, (await find("Sam")).id, "Samira");
    expect(await renamePerson(repo, id, "Sammy")).toBe(id);
    expect(await find("Sammy")).toMatchObject({ id, balances: [{ balanceMinor: 50 }] });
    await expect(renamePerson(repo, id, "alex EXAMPLE")).rejects.toThrow(/Merge/);
  });

  it("adds an entry to the person a name means, or to someone new", async () => {
    await addEntry(repo, "alex example", input);
    expect((await find("Alex Example")).balances[0]!.balanceMinor).toBe(1700);
    await addEntry(repo, "New Person", input);
    await addEntry(repo, "new person", input);
    expect((await find("New Person")).balances[0]!.balanceMinor).toBe(1400);
    // A bank payment with that name joins them.
    repo.rows.push(entry("NEW PERSON", "2030-06-01", "paid_back", 400));
    expect((await find("New Person")).balances[0]!.balanceMinor).toBe(1000);
  });

  it("moves an edited entry to another person", async () => {
    await addEntry(repo, "New Person", input);
    const id = (await find("New Person")).entries[0]!.id;
    await updateEntry(repo, id, "Sam", { ...input, amountMinor: 25 });
    expect((await find("Sam")).balances[0]!.balanceMinor).toBe(75);
    expect(await find("New Person")).toBeUndefined();
    await expect(updateEntry(repo, "gone", "Sam", input)).rejects.toThrow(LoanInputError);
  });
});

describe("matchSplitwise", () => {
  const shared = (date: string, type: LoanEntry["type"], amountMinor: number, x: Partial<LoanEntry> = {}) =>
    entry("Sam", date, type, amountMinor, { source: "splitwise", account: null, note: "Example", mayBePayment: true, ...x });
  const left = (...entries: LoanEntry[]) => matchSplitwise(entries).map((e) => [e.source, e.type, e.date, e.splitwise !== null]);

  it("counts a settle-up that is also a bank payment once, with Splitwise saying what it was", () => {
    expect(left(entry("Sam", "2030-01-04", "lent", 500), shared("2030-01-01", "repaying", 500))).toEqual([["bank", "repaying", "2030-01-04", true]]);
    expect(left(entry("Sam", "2030-01-01", "paid_back", 500), shared("2030-01-02", "paid_back", 500))).toEqual([["bank", "paid_back", "2030-01-01", true]]);
  });

  it("leaves apart other amounts, directions, currencies, far dates and shares of something bigger", () => {
    const bank = entry("Sam", "2030-01-05", "lent", 500);
    for (const other of [
      shared("2030-01-05", "lent", 501),
      shared("2030-01-05", "borrowed", 500),
      shared("2030-01-05", "lent", 500, { currency: "PKR" }),
      shared("2030-01-01", "lent", 500),
      shared("2030-01-05", "lent", 500, { mayBePayment: false }),
    ])
      expect(matchSplitwise([bank, other])).toHaveLength(2);
    expect(matchSplitwise([entry("Sam", "2030-01-05", "lent", 500, { source: "manual" }), shared("2030-01-05", "lent", 500)])).toHaveLength(2);
  });

  it("pairs each entry once, closest dates first", () => {
    const out = matchSplitwise([entry("Sam", "2030-01-03", "lent", 500), shared("2030-01-01", "lent", 500), shared("2030-01-03", "lent", 500, { note: "Near" })]);
    expect(out.map((e) => [e.source, e.date, e.splitwise?.note])).toEqual([
      ["bank", "2030-01-03", "Near"],
      ["splitwise", "2030-01-01", undefined],
    ]);
  });

  it("matches a transfer in pounds to rupees on Splitwise, and counts the rupees", () => {
    const sent = (minor: number | null) => entry("Sam", "2030-01-01", "lent", 10000, { source: "remittance", received: { currency: "PKR", amountMinor: minor } });
    const rupees = (amountMinor: number, type: LoanEntry["type"] = "lent") => shared("2030-01-02", type, amountMinor, { currency: "PKR" });
    const [known] = matchSplitwise([sent(3_600_000), rupees(3_590_000)]);
    expect(known).toMatchObject({ source: "remittance", currency: "PKR", amountMinor: 3_590_000, sent: { amountMinor: 10000, currency: "GBP" } });
    expect(matchSplitwise([sent(null), rupees(3_600_000)])).toHaveLength(1);

    for (const pair of [
      [sent(3_600_000), rupees(3_700_000)],
      [sent(null), rupees(9_000_000)],
      [sent(null), rupees(3_600_000, "borrowed")],
      [entry("Sam", "2030-01-01", "lent", 10000), rupees(3_600_000)],
    ])
      expect(matchSplitwise(pair)).toHaveLength(2);

    // Paying back in rupees settles it.
    const [p] = buildLedger([sent(null), rupees(3_600_000), shared("2030-03-01", "paid_back", 3_600_000, { currency: "PKR" })], [], []);
    expect(p!.balances).toMatchObject([{ currency: "PKR", balanceMinor: 0 }]);
  });

  it("matches only within a person, so it follows a merge", async () => {
    const repo = new MemoryLoans([entry("S EXAMPLE", "2030-01-03", "lent", 500), shared("2030-01-03", "lent", 500)]);
    const [a, b] = await loadLedger(repo);
    await mergePeople(repo, a!.id, b!.id);
    const [sam] = await loadLedger(repo);
    expect(sam!.balances[0]).toMatchObject({ balanceMinor: 500, splitwiseMinor: 500 });
    expect(sam!.names).toHaveLength(2);
  });

  it("reads what a Splitwise entry was", () => {
    expect([splitwiseType(1, false), splitwiseType(-1, false), splitwiseType(1, true), splitwiseType(-1, true)]).toEqual(["lent", "borrowed", "repaying", "paid_back"]);
  });

  it("still matches a transfer in pounds once its fee is taken out", () => {
    const sent = entry("Sam", "2030-01-03", "lent", 49801, { source: "remittance", paidMinor: 50000 });
    for (const written of [49801, 50000]) expect(left(sent, shared("2030-01-03", "lent", written))).toEqual([["remittance", "lent", "2030-01-03", true]]);
    expect(left(sent, shared("2030-01-03", "lent", 49900))).toHaveLength(2);
  });
});

describe("a transfer home that isn't linked to its bank payment", () => {
  const sent = entry("Sam", "2030-01-03", "lent", 5000, { source: "remittance", account: null, unlinkedTotalMinor: 5099 });
  const paid = (x: Partial<LoanEntry> = {}, amount = 5099) => entry("LemFi", "2030-01-01", "lent", amount, { toTransferService: true, ...x });

  it("counts once, under the person, with the account it left from", () => {
    for (const amount of [5099, 5000]) {
      const people = buildLedger([sent, paid({ account: "Example" }, amount)], [], []);
      expect(people.map((p) => [p.name, p.balances[0]!.balanceMinor, p.entries[0]!.account])).toEqual([["Sam", 5000, "Example"]]);
    }
  });

  it("stays apart from payments straight to a person, other amounts, far dates and linked transfers", () => {
    for (const other of [paid({ toTransferService: false }), paid({}, 5050), paid({ date: "2029-12-30" })]) expect(buildLedger([sent, other], [], [])).toHaveLength(2);
    expect(buildLedger([{ ...sent, unlinkedTotalMinor: undefined }, paid()], [], [])).toHaveLength(2);
    expect(buildLedger([sent, paid(), paid()], [], [])).toHaveLength(2);
  });
});
