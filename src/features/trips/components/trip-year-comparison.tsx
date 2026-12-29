import { Card, formatMoney, LeadFigure, ShareRow } from "@/components/ui";
import { shareOf, type TripYear } from "@/domain/trips";
import { plural } from "./format";

const tripCount = (y: TripYear) => `${plural(y.trips.length, "trip")}, ${plural(y.days, "day")}, ${formatMoney(y.perDayMinor)} a day there`;

/** What the latest year's trips came to, and a bar per year on one scale. The dearest year fills its bar. */
export function TripYearComparison({ years, thisYear }: { years: TripYear[]; thisYear: string }) {
  const [latest, before] = years;
  if (!latest) return null;
  const diff = before ? latest.spentMinor - before.spentMinor : 0;
  const top = Math.max(...years.map((y) => y.spentMinor));

  return (
    <Card className="mb-8 sm:p-6">
      <LeadFigure label={`Spent on trips in ${latest.year}${latest.year === thisYear ? " so far" : ""}`} minor={latest.spentMinor}>
        <p className="mt-2 text-sm text-muted">
          {before &&
            (diff === 0 ? (
              `The same as in ${before.year}`
            ) : (
              <>
                <span className="font-medium text-ink">
                  {formatMoney(Math.abs(diff))} {diff > 0 ? "more" : "less"}
                </span>{" "}
                than in all of {before.year}
              </>
            ))}
          {years.length === 1 && tripCount(latest)}
        </p>
      </LeadFigure>
      {years.length > 1 && (
        <div className="mt-6 border-t border-line pt-5">
          <h2 className="mb-2 text-sm font-medium">Year by year</h2>
          <ul className="space-y-1 text-sm">
            {years.map((y) => (
              <li key={y.year}>
                <ShareRow label={y.year} share={shareOf(y.spentMinor, top)} showShare={false} minor={y.spentMinor} current={y === latest}>
                  <span className="mt-1 block text-xs text-muted tabular-nums">
                    {tripCount(y)}
                    {years.some((x) => x.addedMinor !== 0) && (y.addedMinor === 0 ? ", no flights or other costs added" : `, ${formatMoney(y.addedMinor)} of it added by you`)}
                  </span>
                </ShareRow>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">A trip counts in the year it started</p>
        </div>
      )}
    </Card>
  );
}
