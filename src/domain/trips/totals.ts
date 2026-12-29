import type { DayTotal } from "../transactions";
import type { TripOverview, TripRow } from "./trip";

/** The trips that started in one year, added up. */
export interface TripYear {
  year: string;
  trips: TripOverview[];
  days: number;
  /** What the trips cost, with what you added to them. */
  spentMinor: number;
  /** The part you added, e.g. flights: a year without any isn't the full cost. */
  addedMinor: number;
  /** Spent abroad a day. */
  perDayMinor: number;
}

/** Trips by the year they started in, newest year first. Trips whose dates overlap are each counted in full. */
export function groupTripsByYear(trips: readonly TripOverview[]): TripYear[] {
  const years = new Map<string, TripOverview[]>();
  for (const t of trips) {
    const year = t.trip.startDate.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), t]);
  }
  return [...years]
    .map(([year, list]) => {
      const days = list.reduce((n, t) => n + t.days, 0);
      const spentMinor = list.reduce((n, t) => n + t.spentMinor, 0);
      const abroadMinor = list.reduce((n, t) => n + t.abroadMinor, 0);
      return { year, trips: list, days, spentMinor, addedMinor: spentMinor - abroadMinor, perDayMinor: Math.round(abroadMinor / days) };
    })
    .sort((a, b) => b.year.localeCompare(a.year));
}

/** A part of a whole as 0 to 1; 0 when refunds leave either at nothing or less. */
export function shareOf(partMinor: number, totalMinor: number): number {
  return totalMinor > 0 ? Math.min(1, Math.max(0, partMinor / totalMinor)) : 0;
}

/** Each day's signed total, for grouping a trip's transactions by day. */
export function tripDayTotals(rows: readonly Pick<TripRow, "localDate" | "amountMinor">[]): DayTotal[] {
  const days = new Map<string, DayTotal>();
  for (const r of rows) {
    const d = days.get(r.localDate) ?? { day: r.localDate, totalMinor: 0, count: 0 };
    d.totalMinor += r.amountMinor;
    d.count += 1;
    days.set(r.localDate, d);
  }
  return [...days.values()];
}
