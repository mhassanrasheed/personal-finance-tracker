import "server-only";
import { DrizzleCardRepository, DrizzleDashboardRepository, DrizzleLoanRepository, DrizzleNetWorthRepository, DrizzlePotRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { loadNetWorth, type NetWorthPageData } from "@/domain/net-worth";
import { requireSession } from "@/features/auth";

export async function loadNetWorthPage(): Promise<NetWorthPageData> {
  await requireSession();
  const db = getDb();
  return loadNetWorth(
    {
      netWorth: new DrizzleNetWorthRepository(db),
      cards: new DrizzleCardRepository(db),
      pots: new DrizzlePotRepository(db),
      loans: new DrizzleLoanRepository(db),
      rows: new DrizzleDashboardRepository(db),
    },
    todayUk(),
  );
}
