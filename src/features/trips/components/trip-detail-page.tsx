import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatMoney, Money, PageHeader } from "@/components/ui";
import { type Breakdown, type CountryBreakdown, parseTripView, TRIP_SORTS, viewTripRows } from "@/domain/trips";
import { KIND_LABELS } from "@/domain/transactions";
import { ChangeCategory } from "@/features/review";
import { loadTrip } from "../server/queries";
import { DeleteTripButton } from "./delete-trip-button";
import { formatDay, formatRange } from "./format";
import { TripForm } from "./trip-form";

const ROWS_SHOWN = 100;

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

function Table({
  title,
  items,
  total,
  local,
  linkTo,
}: {
  title: string;
  items: (Breakdown | CountryBreakdown)[];
  total: number;
  local?: boolean;
  /** Makes each label a link, e.g. to filter the list below by that category. */
  linkTo?: (key: string) => string;
}) {
  return (
    <section className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="mb-3 text-sm font-medium">{title}</h2>
      <ul className="space-y-2 text-sm">
        {items.map((b) => (
          <li key={b.key}>
            <div className="flex justify-between gap-3">
              {linkTo ? (
                <Link href={linkTo(b.key)} className="hover:underline">
                  {b.label}
                </Link>
              ) : (
                <span>{b.label}</span>
              )}
              <span className="tabular-nums">{formatMoney(b.spentMinor)}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${total > 0 ? Math.max(0, Math.min(100, (b.spentMinor / total) * 100)) : 0}%` }} />
            </div>
            {local && "localMinor" in b && Object.keys(b.localMinor).length > 0 && (
              <p className="mt-1 text-xs text-zinc-500">
                Paid locally:{" "}
                {Object.entries(b.localMinor)
                  .map(([cur, minor]) => formatMoney(minor, cur))
                  .join(", ")}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function TripDetailPage({ id, searchParams }: { id: string; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const loaded = await loadTrip(id);
  if (!loaded) notFound();
  const { summary: s, categories } = loaded;
  const { trip } = s;
  const params = await searchParams;
  if (trip.id !== id) {
    // A found trip's dates changed (you re-filed one of its payments): go to its new address.
    const q = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
    redirect(`/trips/${encodeURIComponent(trip.id)}${q ? `?${q}` : ""}`);
  }
  const view = parseTripView(params, s);
  const shown = viewTripRows(s, view);
  const query = (category?: string, sort = view.sort) => {
    const p = new URLSearchParams();
    if (category) p.set("category", category);
    if (sort !== "date") p.set("sort", sort);
    const q = p.toString();
    return `/trips/${encodeURIComponent(trip.id)}${q ? `?${q}` : ""}#transactions`;
  };

  return (
    <>
      <Link href="/trips" className="mb-4 inline-flex items-center gap-1 text-sm text-zinc-500 hover:underline">
        <ArrowLeft className="size-4" /> All trips
      </Link>
      <PageHeader title={trip.name} description={`${formatRange(trip.startDate, trip.endDate)} · ${s.days} day${s.days === 1 ? "" : "s"}`} />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Spent abroad</p>
          <p className="text-2xl font-semibold tabular-nums">{formatMoney(s.spentMinor)}</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Per day</p>
          <p className="text-2xl font-semibold tabular-nums">{formatMoney(s.perDayMinor)}</p>
        </div>
        <div className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-xs text-zinc-500">Not counted (at home, or no country)</p>
          <p className="text-2xl font-semibold tabular-nums">{formatMoney(s.notCounted.spentMinor)}</p>
          <p className="text-xs text-zinc-500">
            {s.notCounted.count} transaction{s.notCounted.count === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {s.rows.length === 0 ? (
        <p className="mb-6 rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No spending abroad found in these dates. If the trip was a while ago, import the bank statements for those months.
        </p>
      ) : (
        <>
          <div className="mb-6 grid gap-3 lg:grid-cols-3">
            <Table title="By country" items={s.byCountry} total={s.spentMinor} local />
            <Table title="By category" items={s.byCategory} total={s.spentMinor} linkTo={(c) => query(c)} />
            <Table title="By account" items={s.byAccount} total={s.spentMinor} />
          </div>

          <section id="transactions" className="mb-6">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-sm font-medium">
                Transactions{view.category ? ` in ${view.category}` : ""}
                {view.category && (
                  <Link href={query(undefined)} className="ml-2 text-xs font-normal text-brand-600 hover:underline">
                    Show all
                  </Link>
                )}
              </h2>
              <form method="get" action={`/trips/${encodeURIComponent(trip.id)}#transactions`} className="flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 text-xs text-zinc-500">
                  Category
                  <select name="category" defaultValue={view.category ?? ""} className={field}>
                    <option value="">All categories</option>
                    {s.byCategory.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-zinc-500">
                  Sort
                  <select name="sort" defaultValue={view.sort} className={field}>
                    {Object.entries(TRIP_SORTS).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
                  Apply
                </button>
              </form>
            </div>
            <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
              {shown.slice(0, ROWS_SHOWN).map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2">
                  <div className="min-w-0">
                    <p className="truncate">{r.description}</p>
                    <p className="text-xs text-zinc-500">
                      {formatDay(r.localDate)} · {r.account} · {KIND_LABELS[r.kind]}
                    </p>
                    <ChangeCategory transactionId={r.id} categoryId={r.categoryId ?? null} label={r.category ?? "Uncategorised"} categories={categories} />
                  </div>
                  <div className="text-right">
                    <Money minor={r.amountMinor} currency={r.currency} />
                    {r.originalCurrency && r.originalAmountMinor !== null && (
                      <p className="text-xs text-zinc-500 tabular-nums">{formatMoney(r.originalAmountMinor, r.originalCurrency)}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {shown.length > ROWS_SHOWN && (
              <p className="mt-2 text-xs text-zinc-500">
                Showing {ROWS_SHOWN} of {shown.length}.
              </p>
            )}
          </section>
        </>
      )}

      {s.subscriptions.count > 0 && (
        <section id="subscriptions" className="mb-6">
          <h2 className="mb-1 text-sm font-medium">
            Subscriptions during this trip · <span className="tabular-nums">{formatMoney(s.subscriptions.spentMinor)}</span>
          </h2>
          <p className="mb-3 text-xs text-zinc-500">Not counted in the trip. Change a category to move one back.</p>
          <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
            {s.subscriptions.rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2">
                <div className="min-w-0">
                  <p className="truncate">{r.description}</p>
                  <p className="text-xs text-zinc-500">
                    {formatDay(r.localDate)} · {r.account}
                  </p>
                  <ChangeCategory transactionId={r.id} categoryId={r.categoryId ?? null} label={r.category ?? "Uncategorised"} categories={categories} />
                </div>
                <Money minor={r.amountMinor} currency={r.currency} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="mb-1 text-sm font-medium">{trip.auto ? "Rename or change the dates" : "Edit trip"}</h2>
        {trip.auto && (
          <p className="mb-3 text-xs text-zinc-500">
            Found automatically from your payments abroad. Saving keeps your name and dates, and stops this trip being found again.
          </p>
        )}
        <TripForm trip={trip} />
        {!trip.auto && (
          <div className="mt-4">
            <DeleteTripButton id={trip.id} />
          </div>
        )}
      </section>
    </>
  );
}
