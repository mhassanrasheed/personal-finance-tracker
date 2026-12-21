import type { TxKind } from "../model/values";
import { SPENDING_KINDS, SPENDING_OFFSET_KINDS } from "../transactions/kinds";
import { countryName, placeOf } from "./country";
import { detectTrips, isAutoTripId, mergeTrips } from "./detect";

export interface Trip {
  id: string;
  name: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, inclusive
  /** Found automatically from your spending abroad (not saved). */
  auto?: boolean;
}

export type TripInput = Pick<Trip, "name" | "startDate" | "endDate">;

/** A transaction inside a trip's dates, as the trip summary needs it. */
export interface TripRow {
  id: string;
  localDate: string;
  amountMinor: number; // signed, account currency
  currency: string;
  originalAmountMinor: number | null;
  originalCurrency: string | null;
  merchantCountry: string | null;
  kind: TxKind;
  description: string;
  account: string;
  category: string | null;
  categoryId?: string | null;
  /** e.g. "subscriptions" or "bills.phone-internet". */
  categorySlug?: string | null;
  /** Set when only part of the payment was yours (a bill you paid for friends): what counts. */
  shareMinor?: number;
}

export interface Breakdown {
  key: string;
  label: string;
  /** Spent, in pounds (minor units, positive = spent). */
  spentMinor: number;
  count: number;
}

export interface CountryBreakdown extends Breakdown {
  /** What you paid in local money, per currency, e.g. { PKR: 4500000 }. */
  localMinor: Record<string, number>;
}

export interface TripSummary {
  trip: Trip;
  days: number;
  spentMinor: number;
  perDayMinor: number;
  byCountry: CountryBreakdown[];
  byCategory: Breakdown[];
  byAccount: Breakdown[];
  /** Spending in the trip's dates that wasn't counted: at home, or with no sign of where it was. */
  notCounted: { count: number; spentMinor: number };
  /** Subscriptions paid in the trip's dates: never part of a trip, wherever they were charged. Newest first. */
  subscriptions: { count: number; spentMinor: number; rows: TripRow[] };
  /** Counted rows, newest first. */
  rows: (TripRow & { country: string })[];
}

const UNCATEGORISED = "Uncategorised";

/** Your home country: spending here is never part of a trip. */
export const HOME_COUNTRY = "GB";
/** Trip totals are in this currency (every account is in pounds today). */
export const TRIP_CURRENCY = "GBP";

export function daysInclusive(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Categories that are never trip spending (a subscription billed from abroad is not a trip). */
export const NOT_TRIP_CATEGORIES: ReadonlySet<string> = new Set(["subscriptions"]);

export function isLeftOutOfTrips(r: Pick<TripRow, "categorySlug">): boolean {
  const root = r.categorySlug?.split(".")[0];
  return root !== undefined && NOT_TRIP_CATEGORIES.has(root);
}

function isSpend(kind: TxKind): boolean {
  return SPENDING_KINDS.has(kind) || SPENDING_OFFSET_KINDS.has(kind);
}

/** Spending in the trip currency (purchases, cash, fees and refunds). */
export function isTripSpend(r: Pick<TripRow, "kind" | "currency">): boolean {
  return isSpend(r.kind) && r.currency === TRIP_CURRENCY;
}

function add<T extends Breakdown>(map: Map<string, T>, key: string, make: () => T, minor: number): T {
  let b = map.get(key);
  if (!b) map.set(key, (b = make()));
  b.spentMinor += minor;
  b.count += 1;
  return b;
}

const bySpend = (a: Breakdown, b: Breakdown) => b.spentMinor - a.spentMinor || a.label.localeCompare(b.label);

/**
 * Totals a trip. Counts spending (purchases, cash, fees, less refunds) made outside your home country:
 * by the shop's country where the bank gives it, otherwise by the foreign currency paid.
 * Bills paid in pounds at home during the trip are left out.
 */
export function summariseTrip(trip: Trip, rows: readonly TripRow[], home = HOME_COUNTRY): TripSummary {
  const countries = new Map<string, CountryBreakdown>();
  const categories = new Map<string, Breakdown>();
  const accounts = new Map<string, Breakdown>();
  const counted: TripSummary["rows"] = [];
  const notCounted = { count: 0, spentMinor: 0 };
  const subscriptions: TripSummary["subscriptions"] = { count: 0, spentMinor: 0, rows: [] };
  let spentMinor = 0;

  for (const r of rows) {
    if (r.localDate < trip.startDate || r.localDate > trip.endDate) continue;
    if (!isTripSpend(r)) continue;
    const spent = r.shareMinor ?? -r.amountMinor;
    if (isLeftOutOfTrips(r)) {
      subscriptions.count += 1;
      subscriptions.spentMinor += spent;
      subscriptions.rows.push(r);
      continue;
    }
    const country = placeOf(r);
    if (!country || country === home) {
      notCounted.count += 1;
      notCounted.spentMinor += spent;
      continue;
    }
    spentMinor += spent;
    const c = add(countries, country, () => ({ key: country, label: countryName(country), spentMinor: 0, count: 0, localMinor: {} as Record<string, number> }), spent);
    if (r.originalCurrency && r.originalAmountMinor !== null) {
      const part = r.shareMinor === undefined || r.amountMinor === 0 ? 1 : spent / -r.amountMinor;
      c.localMinor[r.originalCurrency] = (c.localMinor[r.originalCurrency] ?? 0) - Math.round(r.originalAmountMinor * part);
    }
    const cat = r.category ?? UNCATEGORISED;
    add(categories, cat, () => ({ key: cat, label: cat, spentMinor: 0, count: 0 }), spent);
    add(accounts, r.account, () => ({ key: r.account, label: r.account, spentMinor: 0, count: 0 }), spent);
    counted.push({ ...r, country });
  }

  const days = daysInclusive(trip.startDate, trip.endDate);
  return {
    trip,
    days,
    spentMinor,
    perDayMinor: Math.round(spentMinor / days),
    byCountry: [...countries.values()].sort(bySpend),
    byCategory: [...categories.values()].sort(bySpend),
    byAccount: [...accounts.values()].sort(bySpend),
    notCounted,
    subscriptions: { ...subscriptions, rows: subscriptions.rows.sort((a, b) => b.localDate.localeCompare(a.localDate) || a.id.localeCompare(b.id)) },
    rows: counted.sort((a, b) => b.localDate.localeCompare(a.localDate) || a.id.localeCompare(b.id)),
  };
}

export class TripInputError extends Error {
  override name = "TripInputError";
}

export const MAX_TRIP_DAYS = 366;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(v: string): boolean {
  if (!DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Checks a trip from a form. Throws TripInputError with a message to show. */
export function parseTripInput(input: { name: unknown; startDate: unknown; endDate: unknown }): TripInput {
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  const startDate = typeof input.startDate === "string" ? input.startDate : "";
  const endDate = typeof input.endDate === "string" ? input.endDate : "";
  if (!name) throw new TripInputError("Give the trip a name, for example \"Pakistan 2026\".");
  if (name.length > 80) throw new TripInputError("Keep the name under 80 characters.");
  if (!validDate(startDate) || !validDate(endDate)) throw new TripInputError("Choose a start and end date.");
  if (endDate < startDate) throw new TripInputError("The end date is before the start date.");
  if (daysInclusive(startDate, endDate) > MAX_TRIP_DAYS) throw new TripInputError("A trip can be at most a year long.");
  return { name, startDate, endDate };
}

/** Port: storage for trips. Implemented in src/data/trips. */
export interface TripRepository {
  list(): Promise<Trip[]>;
  get(id: string): Promise<Trip | null>;
  create(trip: TripInput): Promise<Trip>;
  update(id: string, trip: TripInput): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  /** Live (not superseded or reversed) transactions between two dates, inclusive. */
  rowsBetween(startDate: string, endDate: string): Promise<TripRow[]>;
}

export interface TripOverview {
  trip: Trip;
  days: number;
  spentMinor: number;
  countries: string[];
}

/** All transactions, for finding trips. */
const ALL_TIME = ["1900-01-01", "2999-12-31"] as const;

/** Your trips plus detected ones, each with its total, newest first. One query covers everything. */
export async function listTripOverviews(repo: TripRepository): Promise<TripOverview[]> {
  const [mine, rows] = await Promise.all([repo.list(), repo.rowsBetween(...ALL_TIME)]);
  return mergeTrips(mine, detectTrips(rows))
    .map((trip) => {
      const s = summariseTrip(trip, rows);
      return { trip, days: s.days, spentMinor: s.spentMinor, countries: s.byCountry.map((c) => c.label) };
    })
    .sort((a, b) => b.trip.startDate.localeCompare(a.trip.startDate) || a.trip.name.localeCompare(b.trip.name));
}

/** One trip by id: yours, or a detected one (id from its dates). Null when there's no such trip. */
export async function findTrip(repo: TripRepository, id: string): Promise<TripSummary | null> {
  if (isAutoTripId(id)) {
    const rows = await repo.rowsBetween(...ALL_TIME);
    const all = mergeTrips(await repo.list(), detectTrips(rows));
    // A found trip's id comes from its dates, which move when you re-file a payment (e.g. as a subscription).
    // Fall back to the trip that now covers those dates; the page then moves to its new address.
    const [start, end] = id.slice("auto-".length).split("_") as [string, string];
    const trip = all.find((t) => t.id === id) ?? all.find((t) => t.startDate <= end && t.endDate >= start);
    return trip ? summariseTrip(trip, rows) : null;
  }
  const trip = await repo.get(id);
  return trip ? summariseTrip(trip, await repo.rowsBetween(trip.startDate, trip.endDate)) : null;
}

/** How the trip's transaction list is shown. */
export const TRIP_SORTS = { date: "Newest first", category: "Category", amount: "Biggest amount" } as const;
export type TripSort = keyof typeof TRIP_SORTS;

export interface TripView {
  /** A category name from the trip's own breakdown; anything else shows every category. */
  category?: string;
  sort: TripSort;
}

type Params = Record<string, string | string[] | undefined>;
const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseTripView(params: Params, s: Pick<TripSummary, "byCategory">): TripView {
  const category = firstParam(params.category);
  const sort = firstParam(params.sort);
  return {
    ...(category && s.byCategory.some((c) => c.key === category) && { category }),
    sort: sort && Object.hasOwn(TRIP_SORTS, sort) ? (sort as TripSort) : "date",
  };
}

/** The trip's counted transactions, filtered to one category and sorted as asked. */
export function viewTripRows(s: Pick<TripSummary, "rows">, view: TripView): TripSummary["rows"] {
  const rows = view.category ? s.rows.filter((r) => (r.category ?? UNCATEGORISED) === view.category) : [...s.rows];
  const byDate = (a: TripRow, b: TripRow) => b.localDate.localeCompare(a.localDate) || a.id.localeCompare(b.id);
  if (view.sort === "category") return rows.sort((a, b) => (a.category ?? UNCATEGORISED).localeCompare(b.category ?? UNCATEGORISED) || byDate(a, b));
  if (view.sort === "amount") return rows.sort((a, b) => a.amountMinor - b.amountMinor || byDate(a, b));
  return rows.sort(byDate);
}
