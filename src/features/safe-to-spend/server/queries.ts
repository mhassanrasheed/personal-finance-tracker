import "server-only";
import {
  DrizzleCardRepository,
  DrizzleDashboardRepository,
  DrizzleNetWorthRepository,
  DrizzlePotRepository,
  DrizzleRecurringRepository,
  DrizzleSafeToSpendRepository,
  getDb,
} from "@/data";
import { todayUk } from "@/domain/importing";
import { loadSafeToSpend, parseUntil, type SafeToSpendPageData } from "@/domain/safe-to-spend";
import { requireSession } from "@/features/auth";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Reads ?cards=owed (take off everything owed on cards) and ?until=2030-01-31 (last until that day, not payday). */
export async function loadSafeToSpendPage(params: Record<string, string | string[] | undefined>): Promise<SafeToSpendPageData> {
  await requireSession();
  const db = getDb();
  const today = todayUk();
  return loadSafeToSpend(
    {
      safe: new DrizzleSafeToSpendRepository(db),
      balances: new DrizzleNetWorthRepository(db),
      cards: new DrizzleCardRepository(db),
      recurring: new DrizzleRecurringRepository(db),
      pots: new DrizzlePotRepository(db),
      rows: new DrizzleDashboardRepository(db),
    },
    today,
    { until: parseUntil(one(params.until), today), cardsMode: one(params.cards) === "owed" ? "owed" : "repayments" },
  );
}
