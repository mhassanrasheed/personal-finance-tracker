import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";
import type { ConnectionSchedule, ScheduleRepository } from "@/domain/scheduling";
import type { Database } from "../db/client";
import { connections } from "../db/schema";

export class DrizzleScheduleRepository implements ScheduleRepository {
  constructor(private readonly db: Database) {}

  async listSchedules(): Promise<ConnectionSchedule[]> {
    return this.db
      .select({
        id: connections.id,
        integration: connections.integration,
        status: connections.status,
        lastSuccessAt: connections.lastSuccessAt,
        lastAttemptAt: connections.lastAttemptAt,
        consecutiveFailures: connections.consecutiveFailures,
      })
      .from(connections)
      .where(inArray(connections.integration, ["monzo_api", "starling_pat", "enable_banking"]));
  }

  /**
   * Atomically marks the connection as being synced, unless another process did so since
   * `notAttemptedSince`. One UPDATE decides the winner, so two servers never sync one bank at once.
   */
  async claim(connectionId: string, now: Date, notAttemptedSince: Date): Promise<boolean> {
    const rows = await this.db
      .update(connections)
      .set({ lastAttemptAt: now })
      .where(
        and(
          eq(connections.id, connectionId),
          or(isNull(connections.lastAttemptAt), lt(connections.lastAttemptAt, notAttemptedSince)),
        ),
      )
      .returning({ id: connections.id });
    return rows.length > 0;
  }
}
