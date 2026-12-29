import "server-only";
import { DrizzleTripRepository, getDb } from "@/data";
import { sharedTrips } from "@/domain/shared-spending";
import type { TripRepository } from "@/domain/trips";
import { sharedSpending } from "@/features/shared-bills";

/** Trips with shared bills counted at your share. */
export async function tripRepository(): Promise<TripRepository> {
  return sharedTrips(new DrizzleTripRepository(getDb()), await sharedSpending());
}
