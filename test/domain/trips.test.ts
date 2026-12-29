import { describe, expect, it } from "vitest";
import {
  autoTripId,
  countryName,
  detectTrips,
  findTrip,
  isAutoTripId,
  isLeftOutOfTrips,
  mergeTrips,
  countryOfCurrency,
  daysInclusive,
  listTripOverviews,
  normaliseCountry,
  parseTripInput,
  parseTripView,
  placeOf,
  summariseTrip,
  type Trip,
  TripInputError,
  viewTripRows,
  groupTripsByYear,
  shareOf,
  tripDayTotals,
  type TripRepository,
  type TripRow,
} from "../../src/domain/trips";

describe("countries", () => {
  it("reads codes and names in the shapes banks use", () => {
    expect(normaliseCountry("PK")).toBe("PK");
    expect(normaliseCountry("gbr")).toBe("GB");
    expect(normaliseCountry("UK")).toBe("GB");
    expect(normaliseCountry("UNITED KINGDOM")).toBe("GB");
    expect(normaliseCountry("TÜRKİYE")).toBe("TR");
    expect(normaliseCountry("Turkey")).toBe("TR");
    expect(normaliseCountry("France")).toBe("FR");
    for (const bad of [undefined, null, "", "ZZ", "XYZ", "Atlantis"]) expect(normaliseCountry(bad)).toBeNull();
  });

  it("names countries, with the euro area for euros of unknown country", () => {
    expect(countryName("PK")).toBe("Pakistan");
    expect(countryName("EU")).toBe("Euro area");
    expect(countryOfCurrency("PKR")).toBe("PK");
    expect(countryOfCurrency("try")).toBe("TR");
    expect(countryOfCurrency("EUR")).toBe("EU");
    expect(countryOfCurrency("GBP")).toBeNull();
    expect(placeOf({ merchantCountry: "FR", originalCurrency: "EUR" })).toBe("FR");
    expect(placeOf({ merchantCountry: null, originalCurrency: "EUR" })).toBe("EU");
    expect(placeOf({ merchantCountry: null, originalCurrency: null })).toBeNull();
  });
});

const trip: Trip = { id: "trip-1", name: "Pakistan 2030", startDate: "2030-12-01", endDate: "2030-12-10" };

let n = 0;
function row(p: Partial<TripRow> = {}): TripRow {
  n += 1;
  return {
    id: `r${String(n).padStart(3, "0")}`,
    localDate: "2030-12-05",
    amountMinor: -1000,
    currency: "GBP",
    originalAmountMinor: null,
    originalCurrency: null,
    merchantCountry: null,
    kind: "card_purchase",
    description: "Example",
    account: "Monzo Flex",
    category: "Eating out",
    ...p,
  };
}

describe("summariseTrip", () => {
  it("counts spending abroad by country, category and account, and leaves home bills out", () => {
    const s = summariseTrip(trip, [
      row({ originalCurrency: "PKR", originalAmountMinor: -350000 }), // rupees, no country: Pakistan
      row({ merchantCountry: "PK", amountMinor: -2000, category: "Shopping", originalCurrency: "PKR", originalAmountMinor: -700000 }),
      row({ kind: "cash_withdrawal", originalCurrency: "PKR", originalAmountMinor: -1000000, amountMinor: -3000, category: "Cash", account: "Starling" }),
      row({ merchantCountry: "AE", amountMinor: -500, category: "Shopping" }), // stopover
      row({ kind: "refund", merchantCountry: "PK", amountMinor: 400, category: "Shopping" }),
      row({ kind: "direct_debit", amountMinor: -6000 }), // bill at home in pounds
      row({ merchantCountry: "GB", amountMinor: -700 }), // UK shop
      row({ kind: "internal_transfer", amountMinor: -9999, originalCurrency: "PKR" }), // not spending
      row({ localDate: "2030-11-30", originalCurrency: "PKR" }), // before the trip
    ]);
    expect(s.days).toBe(10);
    expect(s.spentMinor).toBe(1000 + 2000 + 3000 + 500 - 400);
    expect(s.perDayMinor).toBe(610);
    expect(s.byCountry.map((c) => [c.key, c.label, c.spentMinor, c.count])).toEqual([
      ["PK", "Pakistan", 5600, 4],
      ["AE", "United Arab Emirates", 500, 1],
    ]);
    expect(s.byCountry[0]!.localMinor).toEqual({ PKR: 2050000 });
    expect(s.byCategory.map((c) => [c.label, c.spentMinor])).toEqual([
      ["Cash", 3000],
      ["Shopping", 2100],
      ["Eating out", 1000],
    ]);
    expect(s.byAccount.map((c) => [c.label, c.spentMinor])).toEqual([
      ["Starling", 3000],
      ["Monzo Flex", 3100],
    ].sort((a, b) => (b[1] as number) - (a[1] as number)));
    expect(s.notCounted).toEqual({ count: 2, spentMinor: 6700 });
    expect(s.rows).toHaveLength(5);
  });

  it("handles a trip across several countries", () => {
    const europe: Trip = { id: "t2", name: "Europe", startDate: "2029-06-01", endDate: "2029-06-14" };
    const s = summariseTrip(europe, [
      row({ localDate: "2029-06-02", merchantCountry: "FR", originalCurrency: "EUR", originalAmountMinor: -1200 }),
      row({ localDate: "2029-06-06", merchantCountry: "IT", originalCurrency: "EUR", originalAmountMinor: -2400, amountMinor: -2000 }),
      row({ localDate: "2029-06-09", originalCurrency: "EUR", originalAmountMinor: -600, amountMinor: -500 }), // Barclays-style: no country
      row({ localDate: "2029-06-12", originalCurrency: "CHF", originalAmountMinor: -1100, amountMinor: -950 }),
    ]);
    expect(s.byCountry.map((c) => c.label)).toEqual(["Italy", "France", "Switzerland", "Euro area"]);
    expect(s.spentMinor).toBe(4450);
  });
});

describe("parseTripInput", () => {
  it("accepts a named trip with ordered dates", () => {
    expect(parseTripInput({ name: "  Turkey   2031 ", startDate: "2031-04-01", endDate: "2031-04-01" })).toEqual({
      name: "Turkey 2031",
      startDate: "2031-04-01",
      endDate: "2031-04-01",
    });
    expect(daysInclusive("2031-04-01", "2031-04-01")).toBe(1);
  });

  it("refuses missing names, bad dates, reversed dates and over-long trips", () => {
    const bad = [
      { name: "", startDate: "2031-04-01", endDate: "2031-04-02" },
      { name: "x".repeat(81), startDate: "2031-04-01", endDate: "2031-04-02" },
      { name: "A", startDate: "2031-02-30", endDate: "2031-03-02" },
      { name: "A", startDate: "2031-04-02", endDate: "2031-04-01" },
      { name: "A", startDate: "2031-01-01", endDate: "2032-01-03" },
      { name: 5, startDate: null, endDate: undefined },
    ];
    for (const b of bad) expect(() => parseTripInput(b)).toThrow(TripInputError);
  });
});

describe("listTripOverviews", () => {
  it("totals every trip from one query, newest first", async () => {
    const t2023: Trip = { id: "a", name: "Pakistan 2029", startDate: "2029-12-01", endDate: "2029-12-20" };
    const t2024: Trip = { id: "b", name: "Pakistan 2030", startDate: "2030-12-01", endDate: "2030-12-20" };
    const calls: string[][] = [];
    const repo: TripRepository = {
      list: async () => [t2023, t2024],
      get: async () => null,
      create: async () => t2023,
      update: async () => true,
      remove: async () => true,
      addedPayments: async () => [],
      addPayment: async () => {},
      removePayment: async () => {},
      rowsBetween: async (s, e) => {
        calls.push([s, e]);
        return [
          row({ localDate: "2029-12-05", originalCurrency: "PKR", amountMinor: -10000 }),
          row({ localDate: "2030-12-05", originalCurrency: "PKR", amountMinor: -25000 }),
        ];
      },
    };
    const list = await listTripOverviews(repo);
    expect(calls).toEqual([["1900-01-01", "2999-12-31"]]);
    expect(list.map((o) => [o.trip.name, o.spentMinor, o.countries, o.days])).toEqual([
      ["Pakistan 2030", 25000, ["Pakistan"], 20],
      ["Pakistan 2029", 10000, ["Pakistan"], 20],
    ]);
  });
});

describe("detectTrips", () => {
  const pk = (localDate: string, p: Partial<TripRow> = {}) => row({ localDate, originalCurrency: "PKR", originalAmountMinor: -100000, ...p });

  it("finds runs of payments abroad and names them by country and month", () => {
    const trips = detectTrips([
      pk("2030-11-17"),
      pk("2030-11-20"),
      pk("2030-11-27"), // 7 days later: same trip
      pk("2030-12-18"),
      pk("2030-12-19"),
      pk("2030-12-19"),
      row({ localDate: "2030-12-10", kind: "direct_debit" }), // home bill
      row({ localDate: "2031-03-26", originalCurrency: "TRY", originalAmountMinor: -50000 }),
      row({ localDate: "2031-03-27", originalCurrency: "TRY", originalAmountMinor: -50000 }),
      row({ localDate: "2031-03-30", originalCurrency: "TRY", originalAmountMinor: -50000 }),
    ]);
    expect(trips.map((t) => [t.name, t.startDate, t.endDate, t.auto])).toEqual([
      ["Pakistan, Nov 2030", "2030-11-17", "2030-11-27", true],
      ["Pakistan, Dec 2030", "2030-12-18", "2030-12-19", true],
      ["Türkiye, Mar 2031", "2031-03-26", "2031-03-30", true],
    ]);
    expect(trips[0]!.id).toBe(autoTripId("2030-11-17", "2030-11-27"));
  });

  it("ignores one-off foreign purchases but counts a cash withdrawal abroad", () => {
    expect(detectTrips([row({ localDate: "2030-01-05", originalCurrency: "USD" }), row({ localDate: "2030-02-05", originalCurrency: "USD" })])).toEqual([]);
    expect(detectTrips([row({ localDate: "2030-01-05", originalCurrency: "USD" }), row({ localDate: "2030-01-05", originalCurrency: "USD" }), row({ localDate: "2030-01-05", originalCurrency: "USD" })])).toEqual([]);
    expect(detectTrips([row({ kind: "cash_withdrawal", merchantCountry: "TR" })]).map((t) => t.name)).toEqual(["Türkiye, Dec 2030"]);
  });

  it("names multi-country trips", () => {
    const t = detectTrips([
      row({ localDate: "2029-06-02", merchantCountry: "FR", amountMinor: -3000 }),
      row({ localDate: "2029-06-05", merchantCountry: "IT", amountMinor: -5000 }),
      row({ localDate: "2029-06-08", merchantCountry: "CH", amountMinor: -1000 }),
      row({ localDate: "2029-06-09", originalCurrency: "EUR", amountMinor: -500 }),
    ]);
    expect(t.map((x) => x.name)).toEqual(["Italy, France and 2 more, Jun 2029"]);
  });

  it("lets your own trips replace overlapping detected ones", () => {
    const mine: Trip = { id: "mine", name: "Family visit", startDate: "2030-12-01", endDate: "2030-12-31" };
    const found = [
      { id: autoTripId("2030-11-20", "2030-12-03"), name: "Pakistan, Nov 2030", startDate: "2030-11-20", endDate: "2030-12-03", auto: true },
      { id: autoTripId("2031-03-26", "2031-03-30"), name: "Türkiye, Mar 2031", startDate: "2031-03-26", endDate: "2031-03-30", auto: true },
    ];
    expect(mergeTrips([mine], found).map((t) => t.name)).toEqual(["Family visit", "Türkiye, Mar 2031"]);
  });

  it("recognises detected trip ids", () => {
    expect(isAutoTripId("auto-2030-12-01_2030-12-20")).toBe(true);
    for (const bad of ["auto-", "auto-2030-12-01", "2030-12-01_2030-12-20", "auto-x_y"]) expect(isAutoTripId(bad)).toBe(false);
  });

  it("opens a detected trip by its id", async () => {
    const rows = [pk("2030-12-01"), pk("2030-12-02"), pk("2030-12-03")];
    const repo: TripRepository = {
      list: async () => [],
      get: async () => null,
      create: async () => trip,
      update: async () => true,
      remove: async () => true,
      addedPayments: async () => [],
      addPayment: async () => {},
      removePayment: async () => {},
      rowsBetween: async () => rows,
    };
    const s = await findTrip(repo, autoTripId("2030-12-01", "2030-12-03"));
    expect(s?.summary).toMatchObject({ trip: { name: "Pakistan, Dec 2030", auto: true }, spentMinor: 3000 });
    // Its dates changed since (e.g. a payment was re-filed as a subscription): the trip covering them opens.
    expect((await findTrip(repo, autoTripId("2030-12-01", "2030-12-04")))?.summary.trip.id).toBe(autoTripId("2030-12-01", "2030-12-03"));
    expect(await findTrip(repo, autoTripId("2031-06-01", "2031-06-04"))).toBeNull();
  });
});

describe("trip transaction list", () => {
  const s = summariseTrip(trip, [
    row({ id: "a", localDate: "2030-12-02", merchantCountry: "PK", category: "Shopping", amountMinor: -500 }),
    row({ id: "b", localDate: "2030-12-03", merchantCountry: "PK", category: "Cash", amountMinor: -3000 }),
    row({ id: "c", localDate: "2030-12-04", merchantCountry: "PK", category: null, amountMinor: -100 }),
    row({ id: "d", localDate: "2030-12-05", merchantCountry: "PK", category: "Shopping", amountMinor: -900 }),
  ]);

  it("filters to one of the trip's categories and sorts", () => {
    expect(viewTripRows(s, parseTripView({}, s)).map((r) => r.id)).toEqual(["d", "c", "b", "a"]);
    expect(viewTripRows(s, parseTripView({ category: "Shopping" }, s)).map((r) => r.id)).toEqual(["d", "a"]);
    expect(viewTripRows(s, parseTripView({ category: "Uncategorised" }, s)).map((r) => r.id)).toEqual(["c"]);
    expect(viewTripRows(s, parseTripView({ sort: "category" }, s)).map((r) => r.id)).toEqual(["b", "d", "a", "c"]);
    expect(viewTripRows(s, parseTripView({ sort: "amount" }, s)).map((r) => r.id)).toEqual(["b", "d", "a", "c"]);
  });

  it("ignores unknown categories and sorts", () => {
    expect(parseTripView({ category: "Nope", sort: "sideways" }, s)).toEqual({ sort: "date" });
    expect(parseTripView({ sort: "hasOwnProperty" }, s)).toEqual({ sort: "date" });
  });
});

describe("subscriptions", () => {
  const trip = { id: "t", name: "Pakistan", startDate: "2030-12-01", endDate: "2030-12-31" };
  const sub = { category: "Subscriptions", categorySlug: "subscriptions", merchantCountry: "US", originalCurrency: "USD", originalAmountMinor: -2000 };

  it("leaves subscriptions out of a trip's totals and lists them separately", () => {
    const s = summariseTrip(trip, [
      row({ localDate: "2030-12-05", originalCurrency: "PKR", originalAmountMinor: -500000, amountMinor: -1500 }),
      row({ localDate: "2030-12-06", amountMinor: -1800, ...sub }),
    ]);
    expect(s.spentMinor).toBe(1500);
    expect(s.byCategory.map((c) => c.label)).toEqual(["Eating out"]);
    expect(s.subscriptions.count).toBe(1);
    expect(s.subscriptions.spentMinor).toBe(1800);
    expect(s.notCounted.count).toBe(0);
  });

  it("doesn't let foreign subscriptions make or stretch a trip", () => {
    const subs = ["2031-01-02", "2031-01-04", "2031-01-06"].map((d) => row({ localDate: d, ...sub }));
    expect(detectTrips(subs)).toEqual([]);
    const pk = ["2030-12-05", "2030-12-06", "2030-12-07"].map((d) => row({ localDate: d, originalCurrency: "PKR", originalAmountMinor: -1 }));
    const [t] = detectTrips([...pk, row({ localDate: "2030-12-12", ...sub })]);
    expect(t?.endDate).toBe("2030-12-07");
  });

  it("treats only the subscriptions family as not trip spending", () => {
    expect(isLeftOutOfTrips({ categorySlug: "subscriptions" })).toBe(true);
    expect(isLeftOutOfTrips({ categorySlug: "subscriptions.streaming" })).toBe(true);
    expect(isLeftOutOfTrips({ categorySlug: "travel" })).toBe(false);
    expect(isLeftOutOfTrips({ categorySlug: null })).toBe(false);
  });
});

describe("trip totals", () => {
  const overview = (id: string, startDate: string, endDate: string, days: number, spentMinor: number, abroadMinor = spentMinor) => ({ trip: { id, name: id, startDate, endDate }, days, spentMinor, abroadMinor, countries: [] });

  it("adds trips up by the year they started in, newest first", () => {
    const years = groupTripsByYear([overview("c", "2030-12-28", "2031-01-06", 10, 5000, 3000), overview("b", "2030-04-01", "2030-04-10", 10, 1000), overview("a", "2029-12-01", "2029-12-20", 20, 4000)]);
    expect(years.map((y) => [y.year, y.trips.map((t) => t.trip.id), y.days, y.spentMinor, y.addedMinor, y.perDayMinor])).toEqual([
      ["2030", ["c", "b"], 20, 6000, 2000, 200],
      ["2029", ["a"], 20, 4000, 0, 200],
    ]);
  });

  it("keeps shares between 0 and 1 when refunds are larger than spending", () => {
    expect(shareOf(25, 100)).toBe(0.25);
    expect(shareOf(-25, 100)).toBe(0);
    expect(shareOf(150, 100)).toBe(1);
    expect(shareOf(10, 0)).toBe(0);
  });

  it("totals each day, refunds taken off", () => {
    const rows = [row({ localDate: "2030-12-05", amountMinor: -900 }), row({ localDate: "2030-12-05", amountMinor: 400, kind: "refund" }), row({ localDate: "2030-12-04", amountMinor: -100 })];
    expect(tripDayTotals(rows)).toEqual([
      { day: "2030-12-05", totalMinor: -500, count: 2 },
      { day: "2030-12-04", totalMinor: -100, count: 1 },
    ]);
  });
});
