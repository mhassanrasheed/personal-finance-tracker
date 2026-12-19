import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Card, EmptyState, formatMoney, LeadFigure, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import { parseTripView } from "@/domain/trips";
import { loadTrip } from "../server/queries";
import { DeleteTripButton } from "./delete-trip-button";
import { formatRange, plural } from "./format";
import { TripBreakdown } from "./trip-breakdown";
import { TripForm } from "./trip-form";
import { TripSubscriptions, TripTransactions } from "./trip-transactions";

/** One trip: its total, where it went, every payment counted, and the subscriptions that weren't. */
export async function TripDetailPage({ id, searchParams }: { id: string; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const loaded = await loadTrip(id);
  if (!loaded) notFound();
  const { summary: s, categories } = loaded;
  const { trip } = s;
  const address = `/trips/${encodeURIComponent(trip.id)}`;
  const params = await searchParams;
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
          <LeadFigure label="Spent abroad" minor={s.spentMinor}>
            <p className="mt-2 text-sm text-muted">
              <span className="font-medium text-ink">{formatMoney(s.perDayMinor)}</span> a day
            </p>
          </LeadFigure>
          <SideFigures>
            <SideFigure label="Not counted" value={formatMoney(s.notCounted.spentMinor)}>
              <span className="mt-1 block text-sm text-muted">{plural(s.notCounted.count, "payment")} at home or with no country</span>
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
            <TripBreakdown title="By country" items={s.byCountry} totalMinor={s.spentMinor} />
            <TripBreakdown title="By account" items={s.byAccount} totalMinor={s.spentMinor} />
          </div>
        </div>
      )}

      <div className="mt-10 space-y-10">
        {s.rows.length > 0 && <TripTransactions summary={s} view={view} categories={categories} action={`${address}#transactions`} showAllHref={hrefFor()} />}
        {s.subscriptions.count > 0 && <TripSubscriptions subscriptions={s.subscriptions} categories={categories} />}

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
