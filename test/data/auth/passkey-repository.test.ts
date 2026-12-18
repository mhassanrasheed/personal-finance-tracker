import { beforeAll, describe, expect, it } from "vitest";
import { DrizzlePasskeyRepository } from "../../../src/data/auth/drizzle-passkey-repository";
import { createTestDb } from "../../helpers/db";

describe("DrizzlePasskeyRepository (on real Postgres via PGlite)", () => {
  let repo: DrizzlePasskeyRepository;

  beforeAll(async () => {
    const { db } = await createTestDb();
    repo = new DrizzlePasskeyRepository(db);
  });

  it("starts empty, then stores and finds a passkey", async () => {
    expect(await repo.count()).toBe(0);
    await repo.add({
      id: "cred-1",
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: true,
      name: "Laptop",
    });
    expect(await repo.count()).toBe(1);
    const found = await repo.findById("cred-1");
    expect(found).toMatchObject({ id: "cred-1", counter: 0, transports: ["internal"], deviceType: "multiDevice", name: "Laptop" });
    expect(Array.from(found!.publicKey)).toEqual([1, 2, 3]);
    expect(await repo.findById("nope")).toBeNull();
  });

  it("records each use", async () => {
    const at = new Date("2030-01-01T10:00:00Z");
    await repo.recordUse("cred-1", 7, at);
    const found = await repo.findById("cred-1");
    expect(found!.counter).toBe(7);
    expect(found!.lastUsedAt).toEqual(at);
  });
});
