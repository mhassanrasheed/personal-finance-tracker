import "server-only";
import { DrizzleDashboardRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { type Savings, loadSavings } from "@/domain/savings";
import { sharedDashboard } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

/** Reads ?salary=next: pay from the 25th counts towards the next month. */
export async function loadSavingsPage(params: Record<string, string | string[] | undefined>): Promise<Savings & { today: string }> {
  await requireSession();
  const salary = Array.isArray(params.salary) ? params.salary[0] : params.salary;
  const today = todayUk();
  // Spending is read the same way as on the Overview, shared bills at your share.
  const rows = sharedDashboard(new DrizzleDashboardRepository(getDb()), await sharedSpending());
  return { ...(await loadSavings(rows, today, salary === "next")), today };
}
