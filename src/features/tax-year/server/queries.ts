import "server-only";
import { DrizzleDashboardRepository, DrizzleLoanRepository, DrizzleRemittanceRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { loadLedger } from "@/domain/loans";
import { sharedDashboard } from "@/domain/shared-spending";
import { loadTaxYears, type TaxYears, type TaxYearSource } from "@/domain/tax-year";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads ?year=2025 (the tax year starting 6 April 2025). */
export const chosenYear = (params: Record<string, string | string[] | undefined>) => {
  const y = first(params.year);
  return y && /^\d{4}$/.test(y) ? Number(y) : null;
};

/** Everything a tax year is counted from, read the same way as the Overview, Savings, Remittances and Loans. */
export async function loadTaxYearPage(year: number | null): Promise<TaxYears> {
  await requireSession();
  const db = getDb();
  const shared = await sharedSpending();
  const rows = sharedDashboard(new DrizzleDashboardRepository(db), shared);
  const source: TaxYearSource = {
    rowsBetween: (from, to) => rows.rowsBetween(from, to),
    remittances: () => new DrizzleRemittanceRepository(db).list(),
    loanEntries: async () => (await loadLedger(new DrizzleLoanRepository(db))).flatMap((p) => p.entries),
    bankFrom: async () => shared.countFrom,
  };
  return loadTaxYears(source, todayUk(), year);
}
