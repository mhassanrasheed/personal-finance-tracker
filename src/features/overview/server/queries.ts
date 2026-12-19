import "server-only";
import { DrizzleDashboardRepository, getDb } from "@/data";
import { isPeriod, loadDashboard, type Period } from "@/domain/dashboard";
import { todayUk } from "@/domain/importing";
import { requireSession } from "@/features/auth";

type SearchParams = Record<string, string | string[] | undefined>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads ?period=day|week|month and ?at=YYYY-MM-DD (any day in the period to show). */
export async function loadOverview(params: SearchParams) {
  await requireSession();
  const p = first(params.period);
  const period: Period = isPeriod(p) ? p : "month";
  const at = first(params.at);
  const today = todayUk();
  return { dashboard: await loadDashboard(new DrizzleDashboardRepository(getDb()), period, today, at && DAY.test(at) && !Number.isNaN(Date.parse(at)) ? at : today) };
}
