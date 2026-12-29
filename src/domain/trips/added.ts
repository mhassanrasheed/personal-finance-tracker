import {
  daysInclusive,
  findTrip,
  isCountable,
  TripInputError,
  type TripRepository,
  type TripRow,
  type TripSummary,
} from "./trip";

/** How long before a trip a payment for it is looked for (flights are often booked months ahead). */
export const DAYS_BEFORE = 365;
/** And how long after it (a late refund or bill). */
export const DAYS_AFTER = 90;
export const SUGGESTIONS_SHOWN = 6;
export const FOUND_SHOWN = 20;

const DAY_MS = 86_400_000;
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * The day an added payment hangs on. A found trip isn't stored and its first and last day move, so this is
 * the middle one of its payments abroad, which stays inside the trip while the ends change.
 */
export function anchorDay(s: Pick<TripSummary, "trip" | "rows">): string {
  const days = s.rows.filter((r) => !r.added).map((r) => r.localDate).sort();
  return days[Math.floor(days.length / 2)] ?? shift(s.trip.startDate, Math.floor((daysInclusive(s.trip.startDate, s.trip.endDate) - 1) / 2));
}

export interface Candidates {
  /** Payments that can be added, best first. */
  rows: TripRow[];
  /** How many matched, including any not listed. */
  total: number;
}

const isTravel = (r: TripRow) => r.categorySlug?.split(".")[0] === "travel";
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** "Pakistan airlines" matches words in the name or category; "450" or "£450.20" an amount. */
function matcher(search: string): (r: TripRow) => boolean {
  const amount = search.replace(/[£,\s]/g, "");
  if (/^\d+(\.\d{0,2})?$/.test(amount)) return (r) => (Math.abs(r.amountMinor) / 100).toFixed(2).startsWith(amount) || r.description.includes(search);
  const words = fold(search).split(/\s+/).filter(Boolean);
  return (r) => {
    const text = fold(`${r.description} ${r.category ?? ""}`);
    return words.every((w) => text.includes(w));
  };
}

/**
 * Payments you could add to a trip: spending that isn't in this trip or added to another, from a year before it to
 * three months after. With no search, the ones filed under Travel, nearest the trip first.
 */
export function candidatesFor(s: Pick<TripSummary, "trip" | "rows">, rows: readonly TripRow[], added: ReadonlySet<string>, search = ""): Candidates {
  const { startDate, endDate } = s.trip;
  const from = shift(startDate, -DAYS_BEFORE);
  const to = shift(endDate, DAYS_AFTER);
  const inTrip = new Set(s.rows.map((r) => r.id));
  const matches = search.trim() ? matcher(search.trim()) : isTravel;
  const distance = (d: string) => (d < startDate ? daysInclusive(d, startDate) : d > endDate ? daysInclusive(endDate, d) : 0);
  const found = rows
    .filter((r) => r.localDate >= from && r.localDate <= to && isCountable(r) && !inTrip.has(r.id) && !added.has(r.id) && matches(r))
    .sort((a, b) => distance(a.localDate) - distance(b.localDate) || b.localDate.localeCompare(a.localDate) || a.id.localeCompare(b.id));
  return { rows: found.slice(0, search.trim() ? FOUND_SHOWN : SUGGESTIONS_SHOWN), total: found.length };
}

/** Everything a trip's page needs: the trip, and payments that could be added to it. */
export async function openTrip(repo: TripRepository, id: string, search = ""): Promise<{ summary: TripSummary; candidates: Candidates } | null> {
  const found = await findTrip(repo, id);
  return found && { summary: found.summary, candidates: candidatesFor(found.summary, found.rows, new Set(found.claims.keys()), search) };
}

/** Adds a payment made at home, such as a flight, to a trip. It then counts there and in no other trip. */
export async function addToTrip(repo: TripRepository, tripId: string, transactionId: string): Promise<void> {
  const found = await findTrip(repo, tripId);
  if (!found) throw new TripInputError("That trip no longer exists.");
  const { summary, rows, claims } = found;
  const row = rows.find((r) => r.id === transactionId);
  if (!row) throw new TripInputError("That payment no longer exists.");
  if (summary.rows.some((r) => r.id === transactionId)) throw new TripInputError("That payment is already in this trip.");
  if (claims.has(transactionId)) throw new TripInputError("That payment was added to another trip. Remove it there first.");
  if (!isCountable(row)) throw new TripInputError("Only spending can be added. Change the payment's category first.");
  await repo.addPayment({ transactionId, tripId: summary.trip.auto ? null : summary.trip.id, day: anchorDay(summary) });
}
