import "server-only";
import { DrizzleTransactionQueryRepository, DrizzleTripRepository, getDb } from "@/data";
import { sharedTrips } from "@/domain/shared-spending";
import { findTrip, isAutoTripId, listTripOverviews, type TripSummary } from "@/domain/trips";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadTrips() {
  await requireSession();
  return listTripOverviews(sharedTrips(new DrizzleTripRepository(getDb()), await sharedSpending()));
}

export async function loadTrip(id: string): Promise<{ summary: TripSummary; categories: { id: string; label: string }[] } | null> {
  await requireSession();
  if (!UUID.test(id) && !isAutoTripId(id)) return null;
  const db = getDb();
  const [summary, categories] = await Promise.all([findTrip(sharedTrips(new DrizzleTripRepository(db), await sharedSpending()), id), new DrizzleTransactionQueryRepository(db).categories()]);
  return summary && { summary, categories };
}
