import { describe, expect, it } from "vitest";
import { spendOf } from "../../src/domain/dashboard";
import {
  addToTrip,
  type AddedPayment,
  anchorDay,
  autoTripId,
  candidatesFor,
  claimsFor,
  findTrip,
  listTripOverviews,
  openTrip,
  parseTripView,
  summariseTrip,
  type Trip,
  TripInputError,
  type TripRepository,
  type TripRow,
} from "../../src/domain/trips";

let n = 0;
function row(p: Partial<TripRow> = {}): TripRow {
  n += 1;
  return {
    id: `p${String(n).padStart(3, "0")}`,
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
    categorySlug: "eating-out",
    categoryIsSpending: true,
    ...p,
  };
}
const pk = (localDate: string, p: Partial<TripRow> = {}) => row({ localDate, merchantCountry: "PK", ...p });
const flight = (p: Partial<TripRow> = {}) =>
  row({ id: "flight", localDate: "2030-08-10", amountMinor: -60000, merchantCountry: "GB", description: "Example Airways", category: "Travel", categorySlug: "travel", ...p });
const lent = { category: "Money you lent", categorySlug: "loans.lent", categoryIsSpending: false };

const trip: Trip = { id: "mine", name: "Pakistan 2030", startDate: "2030-12-01", endDate: "2030-12-10" };

function memory(rows: TripRow[], mine: Trip[] = []) {
  const added = new Map<string, AddedPayment>();
  const repo: TripRepository = {
    list: async () => mine,
    get: async (id) => mine.find((t) => t.id === id) ?? null,
    create: async () => trip,
    update: async () => true,
    remove: async () => true,
    rowsBetween: async () => rows,
    addedPayments: async () => [...added.values()],
    addPayment: async (p) => void added.set(p.transactionId, p),
    removePayment: async (id) => void added.delete(id),
  };
  return { repo, added };
}

describe("payments added to a trip", () => {
  it("count towards the total, categories and accounts, but not the country or the daily figure", () => {
    const s = summariseTrip(trip, [pk("2030-12-02"), pk("2030-12-04"), flight()], new Map([["flight", "mine"]]));
    expect(s).toMatchObject({ spentMinor: 62000, abroadMinor: 2000, perDayMinor: 200, added: { count: 1, spentMinor: 60000 } });
    expect(s.byCountry.map((c) => c.spentMinor)).toEqual([2000]);
    expect(s.byCategory.map((c) => [c.label, c.spentMinor])).toEqual([["Travel", 60000], ["Eating out", 2000]]);
    expect(s.byAccount[0]!.spentMinor).toBe(62000);
    expect(s.rows.filter((r) => r.added).map((r) => r.id)).toEqual(["flight"]);
  });

  it("count at your share, and a refund takes away", () => {
    const refund = flight({ id: "refund", kind: "refund", amountMinor: 10000 });
    const s = summariseTrip(trip, [flight({ shareMinor: 30000 }), refund], new Map([["flight", "mine"], ["refund", "mine"]]));
    expect(s.added).toEqual({ count: 2, spentMinor: 20000 });
  });

  it("aren't counted twice: not as home spending, not when made abroad, not in another trip", () => {
    const home = row({ id: "home", merchantCountry: "GB" });
    const abroad = pk("2030-12-03", { id: "abroad" });
    const other = pk("2030-12-04", { id: "other" });
    const s = summariseTrip(trip, [home, abroad, other], new Map([["home", "mine"], ["abroad", "mine"], ["other", "next"]]));
    expect(s).toMatchObject({ spentMinor: 2000, abroadMinor: 1000, added: { count: 1 }, notCounted: { count: 0 } });
    expect(s.rows.map((r) => r.id)).not.toContain("other");
  });

  it("stop counting when filed as a subscription or money lent, and are listed there", () => {
    const claims = new Map([["flight", "mine"]]);
    expect(summariseTrip(trip, [flight({ categorySlug: "subscriptions" })], claims)).toMatchObject({ spentMinor: 0, subscriptions: { count: 1 } });
    expect(summariseTrip(trip, [flight(lent)], claims)).toMatchObject({ spentMinor: 0, notSpending: { count: 1, spentMinor: 60000 } });
  });
});

describe("money lent abroad", () => {
  const rows = [
    pk("2030-12-02"),
    pk("2030-12-03", { amountMinor: -9000, ...lent }),
    pk("2030-12-04", { kind: "refund", amountMinor: 200 }),
    pk("2030-12-05", { amountMinor: -5000, shareMinor: 2500 }),
    pk("2030-12-06", { amountMinor: -4000, shareMinor: 1000, ...lent }),
  ];

  it("isn't trip spending, the same as on the Overview", () => {
    const s = summariseTrip(trip, rows);
    const overview = rows.reduce((sum, r) => sum + spendOf({ ...r, categoryIsSpending: r.categoryIsSpending ?? null }), 0);
    expect(s.spentMinor).toBe(3300);
    expect(s.spentMinor).toBe(overview);
    expect(s.notSpending).toMatchObject({ count: 2, spentMinor: 13000 });
  });

  it("still shows you were there, and is ignored at home", async () => {
    const { repo } = memory([pk("2030-12-01", lent), pk("2030-12-02"), pk("2030-12-08"), row({ localDate: "2030-12-03", ...lent })]);
    const [t] = await listTripOverviews(repo);
    expect(t!.trip.startDate).toBe("2030-12-01");
    const { summary } = (await findTrip(repo, t!.trip.id))!;
    expect(summary).toMatchObject({ notSpending: { count: 1 }, notCounted: { count: 0 }, spentMinor: 2000 });
  });
});

describe("which trip an added payment belongs to", () => {
  const found: Trip = { id: autoTripId("2030-12-01", "2030-12-20"), name: "Pakistan", startDate: "2030-12-01", endDate: "2030-12-20", auto: true };
  const next: Trip = { ...found, id: autoTripId("2031-04-01", "2031-04-09"), startDate: "2031-04-01", endDate: "2031-04-09" };
  const claim = (p: Partial<AddedPayment>, trips: Trip[]) => claimsFor([{ transactionId: "x", tripId: null, day: "2030-12-10", ...p }], trips).get("x");

  it("is your own trip, else the one covering its day, else the nearest close by", () => {
    expect(claim({ tripId: "mine", day: "2031-04-02" }, [trip, next])).toBe("mine");
    expect(claim({}, [next, found])).toBe(found.id);
    expect(claim({ day: "2030-12-30" }, [next, found])).toBe(found.id);
    expect(claim({ day: "2031-02-05" }, [next, found])).toBeUndefined();
    expect(claim({}, [])).toBeUndefined();
  });

  it("survives a found trip growing and its first payment being re-filed", async () => {
    const rows = [pk("2030-12-01"), pk("2030-12-04"), pk("2030-12-07"), flight()];
    const { repo } = memory(rows);
    await addToTrip(repo, autoTripId("2030-12-01", "2030-12-07"), "flight");
    rows.push(pk("2030-12-12"), pk("2030-12-18"));
    rows[0]!.categorySlug = "subscriptions";
    expect((await listTripOverviews(repo)).map((t) => [t.trip.startDate, t.trip.endDate, t.spentMinor])).toEqual([["2030-12-04", "2030-12-18", 64000]]);
  });

  it("hangs on the middle payment abroad, or the middle of the dates without one", () => {
    expect(anchorDay(summariseTrip(trip, [pk("2030-12-02"), pk("2030-12-03"), pk("2030-12-09")]))).toBe("2030-12-03");
    expect(anchorDay(summariseTrip(trip, []))).toBe("2030-12-05");
  });
});

describe("adding a payment", () => {
  const rows = [pk("2030-12-02", { id: "abroad" }), flight(), row({ id: "lent", ...lent }), row({ id: "sub", categorySlug: "subscriptions" }), flight({ id: "moved", kind: "internal_transfer" })];
  const second: Trip = { id: "second", name: "Second", startDate: "2031-03-01", endDate: "2031-03-09" };

  it("saves it on your own trip by id", async () => {
    const { repo, added } = memory(rows, [trip]);
    await addToTrip(repo, "mine", "flight");
    expect(added.get("flight")).toEqual({ transactionId: "flight", tripId: "mine", day: "2030-12-02" });
  });

  it("refuses what can't count or is already in a trip", async () => {
    const { repo } = memory(rows, [trip, second]);
    await addToTrip(repo, "second", "flight");
    for (const [t, id] of [["gone", "flight"], ["mine", "gone"], ["mine", "abroad"], ["mine", "flight"], ["mine", "lent"], ["mine", "sub"], ["mine", "moved"]] as const)
      await expect(addToTrip(repo, t, id), `${t} ${id}`).rejects.toThrow(TripInputError);
  });
});

describe("finding payments to add", () => {
  const s = summariseTrip(trip, [pk("2030-12-02", { id: "abroad" })]);
  const rows = [
    pk("2030-12-02", { id: "abroad", categorySlug: "travel" }),
    flight(),
    flight({ id: "near", localDate: "2030-11-20", amountMinor: -4550, description: "Café Parking" }),
    flight({ id: "taken" }),
    flight({ id: "old", localDate: "2029-11-01" }),
    flight({ id: "late", localDate: "2031-04-01" }),
    row({ id: "food", description: "450 Diner" }),
    flight({ id: "sub", categorySlug: "subscriptions" }),
    flight({ id: "lent", ...lent }),
  ];
  const ids = (search?: string) => candidatesFor(s, rows, new Set(["taken"]), search).rows.map((r) => r.id);

  it("suggests travel around the trip, nearest first", () => {
    expect(ids()).toEqual(["near", "flight"]);
  });

  it("searches names, categories and amounts", () => {
    expect(ids("airways example")).toEqual(["flight"]);
    expect(ids("cafe")).toEqual(["near"]);
    expect(ids("eating")).toEqual(["food"]);
    expect(ids("£45.50")).toEqual(["near"]);
    expect(ids("600")).toEqual(["flight"]);
    expect(ids("450")).toEqual(["food"]);
    expect(ids("nothing like it")).toEqual([]);
  });

  it("says how many matched when not all are listed", () => {
    const many = Array.from({ length: 30 }, (_, i) => flight({ id: `m${i}` }));
    const c = candidatesFor(s, many, new Set(), "airways");
    expect([c.rows.length, c.total]).toEqual([20, 30]);
  });

  it("opens with the trip, and reads the search from the address", async () => {
    const { repo } = memory(rows, [trip]);
    expect((await openTrip(repo, "mine", "cafe"))!.candidates.rows.map((r) => r.id)).toEqual(["near"]);
    expect(await openTrip(repo, "gone")).toBeNull();
    expect(parseTripView({ find: "  flight " }, s)).toEqual({ find: "flight", sort: "date" });
    expect(parseTripView({ find: " " }, s)).toEqual({ sort: "date" });
  });
});
