import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Card, EmptyState, formatMoney, LeadFigure, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import { parseFind, parseTripView } from "@/domain/trips";
import { loadTrip } from "../server/queries";
import { DeleteTripButton } from "./delete-trip-button";
import { formatRange, plural } from "./format";
import { TripBreakdown } from "./trip-breakdown";
import { TripFinder } from "./trip-finder";
import { TripForm } from "./trip-form";
import { TripLeftOut, TripTransactions } from "./trip-transactions";

/** One trip: what it cost, where it went, every payment counted, costs from home to add, and what was left out. */
export async function TripDetailPage({ id, searchParams }: { id: string; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const loaded = await loadTrip(id, parseFind(params));
  if (!loaded) notFound();
  const { summary: s, candidates, categories } = loaded;
  const { trip } = s;
  const address = `/trips/${encodeURIComponent(trip.id)}`;
  if (trip.id !== id) {
    // A found trip's dates changed (you re-filed one of its payments): go to its new address.
    const q = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
    redirect(`${address}${q ? `?${q}` : ""}`);
  }
  const view = parseTripView(params, s);
  const hrefFor = (category?: string) => {
    const q = new URLSearchParams({ ...(category && { category }), ...(view.sort !== "date" && { sort: view.sort }) }).toString();
    return `${address}${q ? `?${q}` : ""}#transactions`;
  };

  return (
    <>
      <Link href="/trips" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> All trips
      </Link>
      <PageHeader title={trip.name} description={`${formatRange(trip.startDate, trip.endDate)} · ${plural(s.days, "day")}`} />

      <Card className="sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <LeadFigure label="Trip cost" minor={s.spentMinor}>
            <p className="mt-2 text-sm text-muted">
              {s.added.count > 0 ? (
                "Spent abroad, plus what you added"
              ) : (
                <>
                  Only what you spent abroad.{" "}
                  <a href="#add" className="text-accent hover:underline">
                    Add your flights
                  </a>
                </>
              )}
            </p>
          </LeadFigure>
          <SideFigures>
            <SideFigure label="Spent abroad" value={formatMoney(s.abroadMinor)}>
              <span className="mt-1 block text-sm text-muted tabular-nums">{formatMoney(s.perDayMinor)} a day</span>
            </SideFigure>
            <SideFigure label="Added by you" value={formatMoney(s.added.spentMinor)}>
              <span className="mt-1 block text-sm text-muted">
                {s.added.count > 0 ? (
                  <>
                    {plural(s.added.count, "payment")},{" "}
                    <a href="#add" className="text-accent hover:underline">
                      add more
                    </a>
                  </>
                ) : (
                  "Nothing yet"
                )}
              </span>
            </SideFigure>
            <SideFigure label="Not counted" value={formatMoney(s.notCounted.spentMinor)}>
              <span className="mt-1 block text-sm text-muted">{plural(s.notCounted.count, "payment")} at home or with no country</span>
              {s.notSpending.count > 0 && (
                <span className="mt-1 block text-sm text-muted">
                  <a href="#not-spending" className="text-accent hover:underline">
                    {plural(s.notSpending.count, "payment")}
                  </a>{" "}
                  filed as lent or moved
                </span>
              )}
            </SideFigure>
            <SideFigure label="Subscriptions" value={formatMoney(s.subscriptions.spentMinor)}>
              {s.subscriptions.count > 0 && (
                <span className="mt-1 block text-sm text-muted">
                  <a href="#subscriptions" className="text-accent hover:underline">
                    {plural(s.subscriptions.count, "payment")}
                  </a>
                  , not counted
                </span>
              )}
            </SideFigure>
          </SideFigures>
        </div>
      </Card>

      {s.rows.length === 0 ? (
        <EmptyState className="mt-4">No spending abroad found in these dates. If the trip was a while ago, import the bank statements for those months.</EmptyState>
      ) : (
        <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
          <TripBreakdown title="By category" items={s.byCategory} totalMinor={s.spentMinor} hrefFor={hrefFor} current={view.category} className="lg:col-span-3" />
          <div className="grid gap-4 lg:col-span-2">
            {s.byCountry.length > 0 && <TripBreakdown title="By country" items={s.byCountry} totalMinor={s.abroadMinor} totalLabel="Total abroad" />}
            <TripBreakdown title="By account" items={s.byAccount} totalMinor={s.spentMinor} />
          </div>
        </div>
      )}

      <div className="mt-10 space-y-10">
        {s.rows.length > 0 && <TripTransactions summary={s} view={view} categories={categories} action={`${address}#transactions`} showAllHref={hrefFor()} />}
        <TripFinder tripId={trip.id} candidates={candidates} view={view} action={`${address}#add`} />
        {s.notSpending.count > 0 && (
          <TripLeftOut
            id="not-spending"
            title="Not spending, not counted"
            description="Paid on the trip but filed as money lent, a transfer or savings, so your Overview leaves it out too. Change a category to count one."
            part={s.notSpending}
            categories={categories}
          />
        )}
        {s.subscriptions.count > 0 && (
          <TripLeftOut
            id="subscriptions"
            title="Subscriptions, not counted"
            description="Paid during the trip but left out of its total. Change a category to count one."
            part={s.subscriptions}
            categories={categories}
          />
        )}

        <Card>
          <h2 className="mb-1 text-sm font-medium">{trip.auto ? "Rename or change the dates" : "Edit trip"}</h2>
          {trip.auto && <p className="mb-4 text-sm text-muted">This trip was found automatically. Saving makes it yours and keeps your name and dates.</p>}
          <TripForm trip={trip} />
          {!trip.auto && (
            <div className="mt-4">
              <DeleteTripButton id={trip.id} />
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
