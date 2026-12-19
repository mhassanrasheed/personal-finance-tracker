import Link from "next/link";
import { formatMoney, PageHeader } from "@/components/ui";
import { loadTrips } from "../server/queries";
import { formatRange } from "./format";
import { TripForm } from "./trip-form";

export async function TripsPage() {
  const trips = await loadTrips();

  return (
    <>
      <PageHeader
        title="Trips"
        description="Trips are found from your card payments and cash withdrawals abroad. Each shows what you spent, by country. Pound payments at home during a trip aren't counted."
      />

      {trips.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No trips found yet. They appear once you have a few payments abroad, or you can add one below.
        </p>
      ) : (
        <ul className="space-y-3">
          {trips.map(({ trip, days, spentMinor, countries }) => (
            <li key={trip.id}>
              <Link
                href={`/trips/${trip.id}`}
                className="flex flex-wrap items-baseline justify-between gap-2 rounded-2xl border border-zinc-200 p-4 hover:border-brand-500 dark:border-zinc-800"
              >
                <div>
                  <p className="font-medium">
                    {trip.name}
                    {trip.auto && <span className="ml-2 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-normal text-zinc-500 dark:bg-zinc-800">Found automatically</span>}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {formatRange(trip.startDate, trip.endDate)} · {days} day{days === 1 ? "" : "s"}
                    {countries.length > 0 && ` · ${countries.join(", ")}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-medium tabular-nums">{formatMoney(spentMinor)}</p>
                  <p className="text-xs text-zinc-500 tabular-nums">{formatMoney(Math.round(spentMinor / days))} a day</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <details className="mt-8 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
        <summary className="cursor-pointer text-sm font-medium">Add a trip by hand</summary>
        <p className="mt-2 mb-3 text-xs text-zinc-500">For a trip that wasn't found, for example one paid mostly on a card that doesn't say where you were.</p>
        <TripForm />
      </details>
    </>
  );
}
