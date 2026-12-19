import "server-only";
import { DrizzleRecurringRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { loadRecurring, summariseRecurring } from "@/domain/recurring";
import { requireSession } from "@/features/auth";

export async function loadSubscriptions() {
  await requireSession();
  const today = todayUk();
  const { items, noPattern } = await loadRecurring(new DrizzleRecurringRepository(getDb()), today);
  return { summary: summariseRecurring(items, today), noPattern, found: items.length };
}
