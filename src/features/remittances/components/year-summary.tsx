import { Card, formatMoney, LeadFigure, SideFigure, SideFigures } from "@/components/ui";
import type { YearToDate } from "@/domain/remittances";
import { formatRupees, transfers } from "./format";

/** What you sent this year, fees included, against last year up to the same day. */
export function YearSummary({ year: { year, current, previousSoFarMinor, previousMinor } }: { year: YearToDate }) {
  const sent = current?.paidMinor ?? 0;
  const diff = sent - previousSoFarMinor;
  const before = Number(year) - 1;

  return (
    <Card className="sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
        <LeadFigure label="Sent this year" minor={sent}>
          <p className="mt-2 text-sm text-muted">
            {previousSoFarMinor === 0 ? (
              `Nothing sent by this point in ${before}`
            ) : diff === 0 ? (
              `The same as by this point in ${before}`
            ) : (
              <>
                <span className="font-medium text-ink">
                  {formatMoney(Math.abs(diff))} {diff > 0 ? "more" : "less"}
                </span>{" "}
                than by this point in {before}
              </>
            )}
            {previousMinor > 0 && (
              <span className="block">
                {formatMoney(previousMinor)} in all of {before}
              </span>
            )}
          </p>
        </LeadFigure>
        {current && (
          <SideFigures>
            <SideFigure label="Fees, included" value={formatMoney(current.feeMinor)}>
              <span className="mt-1 block text-sm text-muted">{transfers(current.count)}</span>
            </SideFigure>
            <SideFigure label="Received" value={current.receivedMinor > 0 ? formatRupees(current.receivedMinor) : "Not entered"}>
              {current.effectiveRate !== null && (
                <span className="mt-1 block text-sm text-muted">
                  Rs {current.effectiveRate.toFixed(2)} to £1 after fees
                  {current.receivedCount < current.count && (
                    <span className="block">
                      Entered for {current.receivedCount} of {transfers(current.count)}
                    </span>
                  )}
                </span>
              )}
            </SideFigure>
          </SideFigures>
        )}
      </div>
    </Card>
  );
}
