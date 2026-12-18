import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { connections } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleScheduleRepository } from "../../src/data/scheduling";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleScheduleRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleScheduleRepository;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleScheduleRepository(db);
  });

  it("lists live connections only", async () => {
    const last = new Date("2030-01-01T00:00:00Z");
    await db.insert(connections).values([
      { institutionId: "starling", integration: "starling_pat", lastSuccessAt: last, lastAttemptAt: last },
      { institutionId: "amex_uk", integration: "file_import" },
      { institutionId: "lemfi", integration: "manual" },
    ]);
    const list = await repo.listSchedules();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ integration: "starling_pat", status: "active", lastSuccessAt: last, consecutiveFailures: 0 });
  });

  it("lets only one process claim a connection", async () => {
    const read = new Date("2030-01-01T00:00:00Z");
    const [c] = await db
      .insert(connections)
      .values({ institutionId: "starling", integration: "starling_pat", lastSuccessAt: read, lastAttemptAt: read })
      .returning();
    const notSince = new Date(read.getTime() + 1);
    const now = new Date("2030-01-01T05:00:00Z");
    expect(await repo.claim(c!.id, now, notSince)).toBe(true);
    // A second server that read the same row is now too late.
    expect(await repo.claim(c!.id, new Date("2030-01-01T05:00:01Z"), notSince)).toBe(false);
    const [after] = await repo.listSchedules();
    expect(after!.lastAttemptAt).toEqual(now);
  });
});
