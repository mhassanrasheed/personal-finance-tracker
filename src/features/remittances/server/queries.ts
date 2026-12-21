import "server-only";
import { DrizzleDashboardRepository, DrizzleLoanRepository, DrizzleRemittanceRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { homeExpenses, remittanceInsights, summariseRemittances, yearToDate } from "@/domain/remittances";
import { loadSavings } from "@/domain/savings";
import { sharedDashboard } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

export async function loadRemittances() {
  await requireSession();
  const repo = new DrizzleRemittanceRepository(getDb());
  const [list, waiting] = await Promise.all([repo.list(), repo.waitingPayments()]);
  return { list, waiting, year: yearToDate(list, todayUk()), totals: summariseRemittances(list) };
}

/** Trends in what you send home. Share of income uses the Savings page's months, so the two pages agree. */
export async function loadInsights() {
  await requireSession();
  const db = getDb();
  const today = todayUk();
  const loans = new DrizzleLoanRepository(db);
  const [list, people, names, savings] = await Promise.all([
    new DrizzleRemittanceRepository(db).list(),
    loans.people(),
    loans.claimedNames(),
    loadSavings(sharedDashboard(new DrizzleDashboardRepository(db), await sharedSpending()), today, false),
  ]);
  const income = savings.months.map((m) => ({ month: m.month, incomeMinor: m.incomeMinor, sentHomeMinor: m.sentHomeMinor }));
  return { insights: remittanceInsights(list, { today, people, names, income }), home: homeExpenses(list, today) };
}
