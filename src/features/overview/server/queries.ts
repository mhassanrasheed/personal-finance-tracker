import "server-only";
import { DrizzleBudgetRepository, DrizzleConnectionRepository, DrizzleDashboardRepository, getDb } from "@/data";
import { loadBudgets } from "@/domain/budgets";
import { dataGaps } from "@/domain/connections";
import { isPeriod, loadDashboard, type Period } from "@/domain/dashboard";
import { todayUk } from "@/domain/importing";
import { sharedDashboard } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";
import { postProcessingFailed } from "@/features/post-processing";
import { sharedSpending } from "@/features/shared-bills";

type SearchParams = Record<string, string | string[] | undefined>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads ?period=day|week|month and ?at=YYYY-MM-DD (any day in the period to show). Budgets are monthly, so only a month has them. */
export async function loadOverview(params: SearchParams) {
  await requireSession();
  const p = first(params.period);
  const period: Period = isPeriod(p) ? p : "month";
  const param = first(params.at);
  const today = todayUk();
  const at = param && DAY.test(param) && !Number.isNaN(Date.parse(param)) ? param : today;
  const db = getDb();
  const spending = sharedDashboard(new DrizzleDashboardRepository(db), await sharedSpending());
  const banks = new DrizzleConnectionRepository(db);
  const [dashboard, budgets, connections, files] = await Promise.all([
    loadDashboard(spending, period, today, at),
    period === "month" ? loadBudgets(new DrizzleBudgetRepository(db), spending, today, at) : null,
    banks.list(),
    banks.listOtherAccounts(),
  ]);
  const { end } = dashboard.current;
  const gaps = dataGaps({ connections, files, through: end < today ? end : today, now: new Date() });
  return { dashboard, budgets, gaps, unsorted: postProcessingFailed(), today };
}
