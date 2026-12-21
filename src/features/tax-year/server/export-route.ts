import "server-only";
import { taxYearCsv } from "@/domain/tax-year";
import { chosenYear, loadTaxYearPage } from "./queries";

/** GET /api/tax-year/export?year=2025: the year's summary as a CSV of totals (no transactions). */
export async function downloadTaxYearCsv(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const { selected } = await loadTaxYearPage(chosenYear(params));
  return new Response(taxYearCsv(selected), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="tax-year-${selected.year.label.replace("/", "-")}.csv"`,
      "cache-control": "no-store",
    },
  });
}
