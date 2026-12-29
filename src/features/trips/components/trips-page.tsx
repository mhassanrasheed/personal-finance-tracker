import Link from "next/link";
import { cardClass, EmptyState, formatMoney, LedgerSection, PageHeader } from "@/components/ui";
import { todayUk } from "@/domain/importing";
import { groupTripsByYear, type TripOverview } from "@/domain/trips";
import { loadTrips } from "../server/queries";
import { formatRange, plural } from "./format";
import { TripForm } from "./trip-form";
import { TripYearComparison } from "./trip-year-comparison";

function TripRow({ overview: { trip, days, spentMinor, abroadMinor, countries } }: { overview: TripOverview }) {
  return (
    <li>
      <Link
        href={`/trips/${encodeURIComponent(trip.id)}`}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-sm transition-colors hover:bg-raised sm:px-5"
      >
        <span className="font-medium">{trip.name}</span>
        <span className="text-right font-medium tabular-nums">{formatMoney(spentMinor)}</span>
        <span className="text-xs text-muted">
          {[formatRange(trip.startDate, trip.endDate), plural(days, "day"), countries.join(", "), trip.auto && "found automatically"].filter(Boolean).join(" · ")}
        </span>
        <span className="text-right text-xs text-muted tabular-nums">{formatMoney(Math.round(abroadMinor / days))} a day there</span>
      </Link>
    </li>
  );
}

/** Trips: what this year's came to against other years, then every trip under its year. */
export async function TripsPage() {
  const years = groupTripsByYear(await loadTrips());

  return (
    <>
      <PageHeader
        title="Trips"
        description="Found from your card payments and cash withdrawals abroad. Pound payments at home and subscriptions aren't counted. Open a trip to add its flights and other costs from home."
      />

      {years.length === 0 ? (
        <EmptyState>No trips found yet. They appear once you have a few payments abroad, or you can add one below.</EmptyState>
      ) : (
        <>
          <TripYearComparison years={years} thisYear={todayUk().slice(0, 4)} />
          <div className={`overflow-hidden ${cardClass}`}>
            {years.map((y) => (
              <LedgerSection key={y.year} id={`year-${y.year}`} title={y.year} note={plural(y.trips.length, "trip")} totalLabel="Year total" total={formatMoney(y.spentMinor)}>
                {y.trips.map((t) => (
                  <TripRow key={t.trip.id} overview={t} />
                ))}
              </LedgerSection>
            ))}
          </div>
        </>
      )}

      <details className={`mt-8 p-4 sm:p-5 ${cardClass}`}>
        <summary className="cursor-pointer text-sm font-medium">Add a trip by hand</summary>
        <p className="mt-2 mb-4 text-sm text-muted">For a trip that wasn&rsquo;t found, for example one paid mostly on a card that doesn&rsquo;t say where you were.</p>
        <TripForm />
      </details>
    </>
  );
}
