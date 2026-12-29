import "server-only";
import { DrizzleDashboardRepository, DrizzleLoanRepository, DrizzleRemittanceRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { homeExpenses, missingRupees, remittanceInsights, summariseRemittances, withTransferPurposes, yearToDate } from "@/domain/remittances";
import { loadSavings } from "@/domain/savings";
import { sharedDashboard } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

export async function loadRemittances() {
  await requireSession();
  const repo = new DrizzleRemittanceRepository(getDb());
  const [list, waiting, back] = await Promise.all([repo.list(), repo.waitingPayments(), repo.refunds()]);
  const refunds = withTransferPurposes(list, back, waiting);
  return { list, waiting, year: yearToDate(list, todayUk(), refunds), totals: summariseRemittances(list, refunds) };
}

/** Transfers with no rupees entered, newest first. */
export async function loadMissingRupees() {
  await requireSession();
  return missingRupees(await new DrizzleRemittanceRepository(getDb()).list());
}

/** Trends in what you send home. Share of income uses the Savings page's months, so the two pages agree. */
export async function loadInsights() {
  await requireSession();
  const db = getDb();
  const today = todayUk();
  const loans = new DrizzleLoanRepository(db);
  const repo = new DrizzleRemittanceRepository(db);
  const [list, waiting, back, people, names, savings] = await Promise.all([
    repo.list(),
    repo.waitingPayments(),
    repo.refunds(),
    loans.people(),
    loans.claimedNames(),
    loadSavings(sharedDashboard(new DrizzleDashboardRepository(db), await sharedSpending()), today, false),
  ]);
  const refunds = withTransferPurposes(list, back, waiting);
  const income = savings.months.map((m) => ({ month: m.month, incomeMinor: m.incomeMinor, sentHomeMinor: m.sentHomeMinor }));
  return { insights: remittanceInsights(list, { today, people, names, income, refunds }), home: homeExpenses(list, today, refunds) };
}
