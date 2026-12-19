import { describe, expect, it } from "vitest";
import type { ProviderTransaction } from "../../src/domain/ports/provider-adapter";
import { fetchWindow, normaliseTransactions, reconcilePending, type SyncTransaction, toLocalDate } from "../../src/domain/sync";

const tx = (over: Partial<ProviderTransaction>): ProviderTransaction => ({
  accountExternalId: "acc_synthetic",
  externalId: "tx_synthetic",
  status: "booked",
  occurredAt: new Date("2030-03-01T12:00:00Z"),
  amountMinor: -320,
  currency: "gbp",
  description: "EXAMPLE COFFEE CO",
  raw: {},
  ...over,
});

describe("toLocalDate", () => {
  it("uses the UK calendar day, including during BST", () => {
    expect(toLocalDate(new Date("2030-06-30T23:30:00Z"))).toBe("2030-07-01");
    expect(toLocalDate(new Date("2030-01-31T23:30:00Z"))).toBe("2030-01-31");
  });
});

describe("normaliseTransactions", () => {
  it("drops £0 rows, upper-cases currencies and prefers the merchant name", () => {
    const rows = normaliseTransactions([
      tx({ amountMinor: 0, externalId: "tx_zero" }),
      tx({ merchantName: "Example Coffee", originalCurrency: "eur", originalAmountMinor: -400 }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      externalId: "tx_synthetic",
      currency: "GBP",
      originalCurrency: "EUR",
      description: "Example Coffee",
      descriptionRaw: "EXAMPLE COFFEE CO",
      localDate: "2030-03-01",
    });
  });

  it("numbers look-alike rows without ids so both are kept", () => {
    const rows = normaliseTransactions([tx({ externalId: undefined }), tx({ externalId: undefined })]);
    expect(rows[0]!.externalId).toBeNull();
    expect(rows[0]!.dedupKey).not.toBe(rows[1]!.dedupKey);
  });

  it("stores the shop's country as a two-letter code, or null when unknown", () => {
    const rows = normaliseTransactions([tx({ merchantCountry: "PAK" }), tx({ merchantCountry: "Nowhere" }), tx({})]);
    expect(rows.map((r) => r.merchantCountry)).toEqual(["PK", null, null]);
  });

  it("uses the booking date as the local date when the provider gives one", () => {
    expect(normaliseTransactions([tx({ bookedOn: "2030-03-03" })])[0]!.localDate).toBe("2030-03-03");
  });
});

describe("fetchWindow", () => {
  const now = new Date("2030-03-10T00:00:00Z");
  it("goes back a year on the first sync", () => {
    expect(fetchWindow(null, now).since.toISOString()).toBe("2029-03-10T00:00:00.000Z");
  });
  it("overlaps the last success by a week", () => {
    expect(fetchWindow(new Date("2030-03-09T00:00:00Z"), now).since.toISOString()).toBe("2030-03-02T00:00:00.000Z");
  });
});

describe("reconcilePending", () => {
  const booked = (id: string, amountMinor: number, iso: string): SyncTransaction =>
    ({ ...normaliseTransactions([tx({ externalId: id, amountMinor, occurredAt: new Date(iso) })])[0]! });

  it("pairs a vanished pending row with a settled row of the same amount", () => {
    const out = reconcilePending(
      [{ id: "p1", externalId: "pend_1", amountMinor: -500, occurredAt: new Date("2030-03-01T10:00:00Z") }],
      [booked("book_1", -500, "2030-03-03T00:00:00Z")],
    );
    expect(out).toEqual({ settled: [{ pendingId: "p1", bookedExternalId: "book_1" }], dropped: [] });
  });

  it("drops a pending row with no settled match (released authorisation)", () => {
    const out = reconcilePending(
      [{ id: "p1", externalId: "pend_1", amountMinor: -500, occurredAt: new Date("2030-03-01T10:00:00Z") }],
      [booked("book_1", -499, "2030-03-02T00:00:00Z"), booked("book_2", -500, "2030-03-20T00:00:00Z")],
    );
    expect(out).toEqual({ settled: [], dropped: ["p1"] });
  });

  it("uses each settled row for only one pending row", () => {
    const out = reconcilePending(
      [
        { id: "p1", externalId: "pend_1", amountMinor: -300, occurredAt: new Date("2030-03-01T08:00:00Z") },
        { id: "p2", externalId: "pend_2", amountMinor: -300, occurredAt: new Date("2030-03-01T09:00:00Z") },
      ],
      [booked("book_1", -300, "2030-03-02T00:00:00Z")],
    );
    expect(out.settled).toHaveLength(1);
    expect(out.dropped).toHaveLength(1);
  });
});
