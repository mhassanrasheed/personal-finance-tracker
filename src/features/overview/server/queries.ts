import "server-only";
import { DrizzleDashboardRepository, getDb } from "@/data";
import { isPeriod, loadDashboard, type Period } from "@/domain/dashboard";
import { APP_TIME_ZONE } from "@/domain/importing";
import { requireSession } from "@/features/auth";

type SearchParams = Record<string, string | string[] | undefined>;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export const todayUk = () => new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(new Date());

/** Reads ?period=day|week|month and ?at=YYYY-MM-DD (any day in the period to show). */
export async function loadOverview(params: SearchParams) {
  await requireSession();
  const p = first(params.period);
  const period: Period = isPeriod(p) ? p : "month";
  const at = first(params.at);
  const today = todayUk();
  const dashboard = await loadDashboard(new DrizzleDashboardRepository(getDb()), period, today, at && DAY.test(at) && !Number.isNaN(Date.parse(at)) ? at : today);
  return { dashboard, today };
}
