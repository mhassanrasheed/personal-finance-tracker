import "server-only";
import { DrizzleDashboardRepository, DrizzlePotRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { loadPots, type Pots } from "@/domain/pots";
import { type Savings, loadSavings } from "@/domain/savings";
import { sharedDashboard } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

/** Reads ?salary=next: pay from the 25th counts towards the next month. */
export async function loadSavingsPage(params: Record<string, string | string[] | undefined>): Promise<Savings & { today: string; pots: Pots }> {
  await requireSession();
  const salary = Array.isArray(params.salary) ? params.salary[0] : params.salary;
  const today = todayUk();
  // Spending is read the same way as on the Overview, shared bills at your share.
  const rows = sharedDashboard(new DrizzleDashboardRepository(getDb()), await sharedSpending());
  const [savings, pots] = await Promise.all([loadSavings(rows, today, salary === "next"), loadPots(new DrizzlePotRepository(getDb()), today)]);
  return { ...savings, today, pots };
}
