import { describe, expect, it } from "vitest";
import { type ConnectionSummary, dataGaps, type OtherAccount } from "../../src/domain/connections";

const NOW = new Date("2030-03-27T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const live = (over: Partial<ConnectionSummary> = {}): ConnectionSummary => ({
  id: "c1",
  institutionId: "monzo",
  institutionName: "Monzo",
  integration: "monzo_api",
  status: "active",
  lastSuccessAt: hoursAgo(3),
  lastAttemptAt: hoursAgo(3),
  lastError: null,
  consecutiveFailures: 0,
  accounts: [{ id: "a1", displayName: "Current", type: "current", balanceMinor: null, currency: "GBP", isLiability: false }],
  ...over,
});
const file = (over: Partial<OtherAccount> = {}): OtherAccount => ({
  id: "f1",
  displayName: "Amex Gold",
  institutionName: "American Express",
  isHidden: false,
  transactions: 12,
  firstDay: "2029-01-01",
  lastDay: "2030-03-25",
  lastImportedOn: null,
  ...over,
});
const gaps = (connections: ConnectionSummary[], files: OtherAccount[] = [], through = "2030-03-27") => dataGaps({ connections, files, through, now: NOW });

describe("dataGaps", () => {
  it("says nothing when every bank synced lately and every file account is up to date", () => {
    expect(gaps([live()], [file()])).toEqual([]);
  });

  it("warns at once when a bank needs reconnecting, and whether days are missing yet", () => {
    expect(gaps([live({ status: "needs_reauth" })])).toEqual([{ id: "c1", name: "Monzo", reason: "reconnect", dataTo: "2030-03-27", lastImportedOn: null, incomplete: false }]);
    expect(gaps([live({ status: "needs_reauth", lastSuccessAt: hoursAgo(50) })])[0]).toMatchObject({ dataTo: "2030-03-25", incomplete: true });
  });

  it("warns after a day of failed syncs, not after one or two", () => {
    expect(gaps([live({ consecutiveFailures: 2, lastSuccessAt: hoursAgo(20) })])).toEqual([]);
    expect(gaps([live({ consecutiveFailures: 4, lastSuccessAt: hoursAgo(25) })])[0]).toMatchObject({ reason: "failing", dataTo: "2030-03-26", incomplete: true });
  });

  it("allows for a laptop asleep over a weekend, but not for longer", () => {
    expect(gaps([live({ lastSuccessAt: hoursAgo(70), lastAttemptAt: hoursAgo(70) })])).toEqual([]);
    expect(gaps([live({ lastSuccessAt: hoursAgo(73), lastAttemptAt: hoursAgo(73) })])[0]).toMatchObject({ reason: "late" });
  });

  it("leaves out banks you disconnected, ones never synced and ones with every account hidden", () => {
    expect(gaps([live({ status: "disabled", lastSuccessAt: hoursAgo(900) }), live({ lastSuccessAt: null }), live({ status: "needs_reauth", accounts: [] })])).toEqual([]);
  });

  it("warns about a file account when the days shown run more than a week past its data", () => {
    expect(gaps([], [file({ lastDay: "2030-03-20" })])).toEqual([]);
    expect(gaps([], [file({ lastDay: "2030-03-19" })])).toEqual([
      { id: "f1", name: "American Express", reason: "file", dataTo: "2030-03-19", lastImportedOn: null, incomplete: true },
    ]);
  });

  it("goes by the last import when that is later than the last payment, so a card you rarely use doesn't nag", () => {
    expect(gaps([], [file({ lastDay: "2030-01-10", lastImportedOn: "2030-03-22" })])).toEqual([]);
    expect(gaps([], [file({ lastDay: "2030-01-10", lastImportedOn: "2030-03-10" })])[0]).toMatchObject({ dataTo: "2030-01-10", lastImportedOn: "2030-03-10" });
    // Imported the day of the last payment or before it: the import says nothing more.
    expect(gaps([], [file({ lastDay: "2030-01-10", lastImportedOn: "2030-01-10" })])[0]).toMatchObject({ lastImportedOn: null });
  });

  it("goes by the days being looked at: a past month that was imported in full is fine", () => {
    const f = file({ lastDay: "2030-02-27" });
    expect(gaps([], [f], "2030-02-28")).toEqual([]);
    expect(gaps([], [f])).toHaveLength(1);
    expect(gaps([live({ status: "needs_reauth", lastSuccessAt: hoursAgo(200) })], [], "2030-02-28")[0]).toMatchObject({ incomplete: false });
  });

  it("leaves out hidden and empty file accounts, and names accounts apart when they share a bank", () => {
    expect(gaps([], [file({ isHidden: true, lastDay: "2030-01-01" }), file({ transactions: 0, firstDay: null, lastDay: null })])).toEqual([]);
    const two = gaps([], [file({ lastDay: "2030-01-01" }), file({ id: "f2", displayName: "Amex Blue", lastDay: "2030-01-01" })]);
    expect(two.map((g) => g.name)).toEqual(["Amex Gold", "Amex Blue"]);
  });
});
