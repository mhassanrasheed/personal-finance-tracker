import { countryName, placeOf } from "./country";
import { HOME_COUNTRY, isLeftOutOfTrips, isTripSpend, type Trip, type TripRow } from "./trip";

/** Foreign spending days further apart than this start a new trip. */
export const MAX_GAP_DAYS = 7;
/** A run needs this many foreign payments (on at least two days) to count as a trip, unless it has a cash withdrawal. */
export const MIN_PAYMENTS = 3;

const AUTO_PREFIX = "auto-";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Detected trips get a stable id from their dates, e.g. "auto-2030-12-01_2030-12-20". */
export function autoTripId(startDate: string, endDate: string): string {
  return `${AUTO_PREFIX}${startDate}_${endDate}`;
}

export function isAutoTripId(id: string): boolean {
  if (!id.startsWith(AUTO_PREFIX)) return false;
  const [s, e] = id.slice(AUTO_PREFIX.length).split("_");
  return Boolean(s && e && DATE.test(s) && DATE.test(e));
}

const dayNumber = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

function monthYear(d: string): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
}

function tripName(countries: string[], startDate: string): string {
  const names = countries.map(countryName);
  const where = names.length <= 2 ? names.join(" and ") : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
  return `${where}, ${monthYear(startDate)}`;
}

/**
 * Finds trips in your history: runs of card payments and cash withdrawals made abroad,
 * no more than MAX_GAP_DAYS apart. Single foreign purchases (a dollar subscription, an online order)
 * don't make a trip. Trips run from the first to the last foreign payment.
 */
export function detectTrips(rows: readonly TripRow[], home = HOME_COUNTRY): Trip[] {
  const abroad = rows
    .filter((r) => isTripSpend(r) && !isLeftOutOfTrips(r))
    .map((r) => ({ r, place: placeOf(r) }))
    .filter((x): x is { r: TripRow; place: string } => x.place !== null && x.place !== home)
    .sort((a, b) => a.r.localDate.localeCompare(b.r.localDate));

  const runs: (typeof abroad)[] = [];
  for (const x of abroad) {
    const run = runs.at(-1);
    if (run && dayNumber(x.r.localDate) - dayNumber(run.at(-1)!.r.localDate) <= MAX_GAP_DAYS) run.push(x);
    else runs.push([x]);
  }

  const trips: Trip[] = [];
  for (const run of runs) {
    const days = new Set(run.map((x) => x.r.localDate));
    const hasCash = run.some((x) => x.r.kind === "cash_withdrawal");
    if (!hasCash && (run.length < MIN_PAYMENTS || days.size < 2)) continue;
    const spend = new Map<string, number>();
    for (const x of run) spend.set(x.place, (spend.get(x.place) ?? 0) - x.r.amountMinor);
    const countries = [...spend].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
    const startDate = run[0]!.r.localDate;
    const endDate = run.at(-1)!.r.localDate;
    trips.push({ id: autoTripId(startDate, endDate), name: tripName(countries, startDate), startDate, endDate, auto: true });
  }
  return trips;
}

const overlaps = (a: Trip, b: Trip) => a.startDate <= b.endDate && b.startDate <= a.endDate;

/** Your own trips, plus detected ones that don't overlap any of yours (yours win). */
export function mergeTrips(mine: readonly Trip[], detected: readonly Trip[]): Trip[] {
  return [...mine, ...detected.filter((d) => !mine.some((m) => overlaps(m, d)))];
}
