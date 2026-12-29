import { spendOf } from "../dashboard/spending";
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
  /** false for money lent, transfers, savings...: never spending, whatever the kind. */
  categoryIsSpending?: boolean | null;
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

/** A payment you added to a trip. */
export interface AddedPayment {
  transactionId: string;
  /** Your own trip it was added to. Null for a found trip, which isn't stored: then `day` says which. */
  tripId: string | null;
  /** A day inside the trip. */
  day: string;
}

/** Some of a trip's payments: how many, what they came to, and which. Newest first. */
export interface TripPart {
  count: number;
  spentMinor: number;
  rows: TripRow[];
}

/** A counted payment: where it was made (null when you added one with no sign of where), and whether you added it. */
export type CountedRow = TripRow & { country: string | null; added: boolean };

export interface TripSummary {
  trip: Trip;
  days: number;
  /** What the trip cost: spent abroad, plus what you added. */
  spentMinor: number;
  /** Spent abroad in the trip's dates. */
  abroadMinor: number;
  /** Spent abroad a day. Leaves out what you added, so a flight doesn't change it. */
  perDayMinor: number;
  /** Payments made elsewhere or at another time that you added, e.g. flights. */
  added: { count: number; spentMinor: number };
  byCountry: CountryBreakdown[];
  byCategory: Breakdown[];
  byAccount: Breakdown[];
  /** Spending in the trip's dates that wasn't counted: at home, or with no sign of where it was. */
  notCounted: { count: number; spentMinor: number };
  /** Subscriptions paid in the trip's dates: never part of a trip, wherever they were charged. Newest first. */
  subscriptions: TripPart;
  /** Payments abroad filed as something other than spending, e.g. money you lent: not counted, as on the Overview. */
  notSpending: TripPart;
  /** Counted rows, newest first. */
  rows: CountedRow[];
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

/** Money spent abroad is a sign you were there, whatever it's filed under. In the trip currency only. */
export function isTripSpend(r: Pick<TripRow, "kind" | "currency">): boolean {
  return isSpend(r.kind) && r.currency === TRIP_CURRENCY;
}

/** Whether a payment can count towards a trip: spending as the Overview has it, and not a subscription. */
export function isCountable(r: TripRow): boolean {
  return isTripSpend(r) && r.categoryIsSpending !== false && !isLeftOutOfTrips(r);
}

/** What a payment counts for: your share of a shared bill, nothing for money lent. The same rule as the Overview. */
const spentOf = (r: TripRow) => spendOf({ ...r, categoryIsSpending: r.categoryIsSpending ?? null });

function add<T extends Breakdown>(map: Map<string, T>, key: string, make: () => T, minor: number): T {
  let b = map.get(key);
  if (!b) map.set(key, (b = make()));
  b.spentMinor += minor;
  b.count += 1;
  return b;
}

const bySpend = (a: Breakdown, b: Breakdown) => b.spentMinor - a.spentMinor || a.label.localeCompare(b.label);

const newestFirst = (a: TripRow, b: TripRow) => b.localDate.localeCompare(a.localDate) || a.id.localeCompare(b.id);

const emptyPart = (): TripPart => ({ count: 0, spentMinor: 0, rows: [] });
function put(part: TripPart, r: TripRow, minor: number) {
  part.count += 1;
  part.spentMinor += minor;
  part.rows.push(r);
}

/**
 * Totals a trip. Counts spending (purchases, cash, fees, less refunds) made outside your home country in its dates:
 * by the shop's country where the bank gives it, otherwise by the foreign currency paid. Payments you added to it
 * count too, whenever and wherever they were made; ones added to another trip don't. Bills paid in pounds at home
 * during the trip are left out.
 *
 * `claims` says which trip each added payment belongs to (see claimsFor).
 */
export function summariseTrip(trip: Trip, rows: readonly TripRow[], claims: ReadonlyMap<string, string> = new Map(), home = HOME_COUNTRY): TripSummary {
  const countries = new Map<string, CountryBreakdown>();
  const categories = new Map<string, Breakdown>();
  const accounts = new Map<string, Breakdown>();
  const counted: CountedRow[] = [];
  const notCounted = { count: 0, spentMinor: 0 };
  const added = { count: 0, spentMinor: 0 };
  const subscriptions = emptyPart();
  const notSpending = emptyPart();
  let abroadMinor = 0;

  for (const r of rows) {
    const claim = claims.get(r.id);
    if (claim !== undefined && claim !== trip.id) continue;
    const inDates = r.localDate >= trip.startDate && r.localDate <= trip.endDate;
    if (!inDates && claim === undefined) continue;
    if (!isTripSpend(r)) continue;
    const country = placeOf(r);
    const abroad = inDates && country !== null && country !== home;
    if (r.categoryIsSpending === false) {
      if (abroad || claim !== undefined) put(notSpending, r, -r.amountMinor);
      continue;
    }
    const spent = spentOf(r);
    if (isLeftOutOfTrips(r)) {
      put(subscriptions, r, spent);
      continue;
    }
    if (abroad) {
      abroadMinor += spent;
      const c = add(countries, country, () => ({ key: country, label: countryName(country), spentMinor: 0, count: 0, localMinor: {} as Record<string, number> }), spent);
      if (r.originalCurrency && r.originalAmountMinor !== null) {
        const part = r.shareMinor === undefined || r.amountMinor === 0 ? 1 : spent / -r.amountMinor;
        c.localMinor[r.originalCurrency] = (c.localMinor[r.originalCurrency] ?? 0) - Math.round(r.originalAmountMinor * part);
      }
    } else if (claim !== undefined) {
      added.count += 1;
      added.spentMinor += spent;
    } else {
      notCounted.count += 1;
      notCounted.spentMinor += spent;
      continue;
    }
    const cat = r.category ?? UNCATEGORISED;
    add(categories, cat, () => ({ key: cat, label: cat, spentMinor: 0, count: 0 }), spent);
    add(accounts, r.account, () => ({ key: r.account, label: r.account, spentMinor: 0, count: 0 }), spent);
    counted.push({ ...r, country, added: !abroad });
  }

  const days = daysInclusive(trip.startDate, trip.endDate);
  return {
    trip,
    days,
    spentMinor: abroadMinor + added.spentMinor,
    abroadMinor,
    perDayMinor: Math.round(abroadMinor / days),
    added,
    byCountry: [...countries.values()].sort(bySpend),
    byCategory: [...categories.values()].sort(bySpend),
    byAccount: [...accounts.values()].sort(bySpend),
    notCounted,
    subscriptions: { ...subscriptions, rows: subscriptions.rows.sort(newestFirst) },
    notSpending: { ...notSpending, rows: notSpending.rows.sort(newestFirst) },
    rows: counted.sort(newestFirst),
  };
}

/** A found trip that no longer covers an added payment's day still keeps it when it's this close. */
export const MAX_DRIFT_DAYS = 14;

/**
 * Which trip each added payment belongs to, by transaction id: your own trip it was added to, otherwise the one
 * covering its day, otherwise the nearest within MAX_DRIFT_DAYS. One whose trip is gone belongs to none.
 */
export function claimsFor(payments: readonly AddedPayment[], trips: readonly Trip[]): Map<string, string> {
  const claims = new Map<string, string>();
  for (const p of payments) {
    const away = (t: Trip) => (p.day < t.startDate ? daysInclusive(p.day, t.startDate) - 1 : p.day > t.endDate ? daysInclusive(t.endDate, p.day) - 1 : 0);
    const own = trips.find((t) => t.id === p.tripId);
    const nearest = own ?? [...trips].sort((a, b) => away(a) - away(b))[0];
    if (nearest && (own || away(nearest) <= MAX_DRIFT_DAYS)) claims.set(p.transactionId, nearest.id);
  }
  return claims;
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
  /** Payments added to trips by hand. */
  addedPayments(): Promise<AddedPayment[]>;
  addPayment(payment: AddedPayment): Promise<void>;
  removePayment(transactionId: string): Promise<void>;
}

export interface TripOverview {
  trip: Trip;
  days: number;
  spentMinor: number;
  /** The part spent abroad, without what you added. */
  abroadMinor: number;
  countries: string[];
}

/** All transactions, for finding trips. */
const ALL_TIME = ["1900-01-01", "2999-12-31"] as const;

async function readTrips(repo: TripRepository) {
  const [mine, rows, payments] = await Promise.all([repo.list(), repo.rowsBetween(...ALL_TIME), repo.addedPayments()]);
  const trips = mergeTrips(mine, detectTrips(rows));
  return { trips, rows, claims: claimsFor(payments, trips) };
}

/** Your trips plus detected ones, each with its total, newest first. */
export async function listTripOverviews(repo: TripRepository): Promise<TripOverview[]> {
  const { trips, rows, claims } = await readTrips(repo);
  return trips
    .map((trip) => {
      const s = summariseTrip(trip, rows, claims);
      return { trip, days: s.days, spentMinor: s.spentMinor, abroadMinor: s.abroadMinor, countries: s.byCountry.map((c) => c.label) };
    })
    .sort((a, b) => b.trip.startDate.localeCompare(a.trip.startDate) || a.trip.name.localeCompare(b.trip.name));
}

export interface FoundTrip {
  summary: TripSummary;
  /** Every transaction, for finding ones to add. */
  rows: TripRow[];
  /** Which trip each added payment belongs to. */
  claims: ReadonlyMap<string, string>;
}

/** One trip by id: yours, or a detected one (id from its dates). Null when there's no such trip. */
export async function findTrip(repo: TripRepository, id: string): Promise<FoundTrip | null> {
  const { trips, rows, claims } = await readTrips(repo);
  let trip = trips.find((t) => t.id === id);
  if (!trip && isAutoTripId(id)) {
    // A found trip's id comes from its dates, which move when you re-file a payment (e.g. as a subscription).
    // Fall back to the trip that now covers those dates; the page then moves to its new address.
    const [start, end] = id.slice("auto-".length).split("_") as [string, string];
    trip = trips.find((t) => t.startDate <= end && t.endDate >= start);
  }
  return trip ? { summary: summariseTrip(trip, rows, claims), rows, claims } : null;
}

/** How the trip's transaction list is shown. */
export const TRIP_SORTS = { date: "Newest first", category: "Category", amount: "Biggest amount" } as const;
export type TripSort = keyof typeof TRIP_SORTS;

export interface TripView {
  /** A category name from the trip's own breakdown; anything else shows every category. */
  category?: string;
  sort: TripSort;
  /** What you're looking for to add to the trip. */
  find?: string;
}

type Params = Record<string, string | string[] | undefined>;
const firstParam = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** What was typed to find a payment to add. */
export const parseFind = (params: Params): string | undefined => firstParam(params.find)?.trim().slice(0, 100) || undefined;

export function parseTripView(params: Params, s: Pick<TripSummary, "byCategory">): TripView {
  const category = firstParam(params.category);
  const sort = firstParam(params.sort);
  const find = parseFind(params);
  return {
    ...(category && s.byCategory.some((c) => c.key === category) && { category }),
    ...(find && { find }),
    sort: sort && Object.hasOwn(TRIP_SORTS, sort) ? (sort as TripSort) : "date",
  };
}

/** The trip's counted transactions, filtered to one category and sorted as asked. */
export function viewTripRows(s: Pick<TripSummary, "rows">, view: TripView): TripSummary["rows"] {
  const rows = view.category ? s.rows.filter((r) => (r.category ?? UNCATEGORISED) === view.category) : [...s.rows];
  if (view.sort === "category") return rows.sort((a, b) => (a.category ?? UNCATEGORISED).localeCompare(b.category ?? UNCATEGORISED) || newestFirst(a, b));
  if (view.sort === "amount") return rows.sort((a, b) => a.amountMinor - b.amountMinor || newestFirst(a, b));
  return rows.sort(newestFirst);
}
