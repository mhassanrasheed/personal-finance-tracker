import "server-only";
import { DrizzleTransactionQueryRepository, DrizzleTripRepository, getDb } from "@/data";
import { findTrip, isAutoTripId, listTripOverviews, type TripSummary } from "@/domain/trips";
import { requireSession } from "@/features/auth";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadTrips() {
  await requireSession();
  return listTripOverviews(new DrizzleTripRepository(getDb()));
}

export async function loadTrip(id: string): Promise<{ summary: TripSummary; categories: { id: string; label: string }[] } | null> {
  await requireSession();
  if (!UUID.test(id) && !isAutoTripId(id)) return null;
  const db = getDb();
  const [summary, categories] = await Promise.all([findTrip(new DrizzleTripRepository(db), id), new DrizzleTransactionQueryRepository(db).categories()]);
  return summary && { summary, categories };
}
