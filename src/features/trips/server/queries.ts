import "server-only";
import { DrizzleTransactionQueryRepository, getDb } from "@/data";
import { type Candidates, isAutoTripId, listTripOverviews, openTrip, type TripSummary } from "@/domain/trips";
import { requireSession } from "@/features/auth";
import { tripRepository } from "./repository";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function loadTrips() {
  await requireSession();
  return listTripOverviews(await tripRepository());
}

export interface LoadedTrip {
  summary: TripSummary;
  /** Payments that could be added: what `find` matches, or suggestions without it. */
  candidates: Candidates;
  categories: { id: string; label: string }[];
}

export async function loadTrip(id: string, find?: string): Promise<LoadedTrip | null> {
  await requireSession();
  if (!UUID.test(id) && !isAutoTripId(id)) return null;
  const [found, categories] = await Promise.all([openTrip(await tripRepository(), id, find), new DrizzleTransactionQueryRepository(getDb()).categories()]);
  return found && { ...found, categories };
}
