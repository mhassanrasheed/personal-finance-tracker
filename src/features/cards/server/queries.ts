import "server-only";
import { DrizzleCardRepository, getDb } from "@/data";
import { type CardsOverview, loadCards } from "@/domain/cards";
import { todayUk } from "@/domain/importing";
import { requireSession } from "@/features/auth";

export async function loadCardsPage(): Promise<CardsOverview & { today: string }> {
  await requireSession();
  return { ...(await loadCards(new DrizzleCardRepository(getDb()))), today: todayUk() };
}
