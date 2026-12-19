import "server-only";
import { DrizzleTripRepository, getDb } from "@/data";
import { findTrip, isAutoTripId, listTripOverviews, type TripSummary } from "@/domain/trips";
import { requireSession } from "@/features/auth";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadTrips() {
  await requireSession();
  return listTripOverviews(new DrizzleTripRepository(getDb()));
}

export async function loadTrip(id: string): Promise<TripSummary | null> {
  await requireSession();
  if (!UUID.test(id) && !isAutoTripId(id)) return null;
  return findTrip(new DrizzleTripRepository(getDb()), id);
}
