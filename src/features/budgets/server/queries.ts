import "server-only";
import { DrizzleBudgetRepository, DrizzleDashboardRepository, getDb } from "@/data";
import { loadBudgets, type MonthBudgets } from "@/domain/budgets";
import { todayUk } from "@/domain/importing";
import { sharedDashboard } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

type SearchParams = Record<string, string | string[] | undefined>;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Reads ?month=YYYY-MM; this month if missing. */
export async function loadBudgetsPage(params: SearchParams): Promise<MonthBudgets> {
  await requireSession();
  const month = Array.isArray(params.month) ? params.month[0] : params.month;
  const db = getDb();
  const today = todayUk();
  return loadBudgets(new DrizzleBudgetRepository(db), sharedDashboard(new DrizzleDashboardRepository(db), await sharedSpending()), today, month && MONTH.test(month) ? `${month}-01` : today);
}
