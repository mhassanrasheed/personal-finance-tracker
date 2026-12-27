import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleConnectionRepository } from "../../src/data/connections";
import type { Database } from "../../src/data/db/client";
import { accounts, balanceSnapshots, connections, importFiles, institutions, transactions } from "../../src/data/db/schema";
import { EncryptedCredentialStore } from "../../src/data/encryption/encrypted-credential-store";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { connectWithCredentials, disconnect } from "../../src/domain/connections";
import type { ProviderAdapter } from "../../src/domain/ports/provider-adapter";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

const adapter = {
  integration: "starling_pat",
  listAccounts: async () => [{ externalId: "acc-1", type: "current", currency: "GBP", displayName: "Starling Personal", isLiability: false }],
} as unknown as ProviderAdapter;

describe("DrizzleConnectionRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleConnectionRepository;
  let credentials: EncryptedCredentialStore;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleConnectionRepository(db);
    credentials = new EncryptedCredentialStore(db, randomBytes(32));
  });

  it("lists live connections with accounts and their latest balance, hiding CSV-only ones", async () => {
    const id = await connectWithCredentials({ repo, credentials, adapter }, "starling", { accessToken: "fake-token" });
    const [file] = await db.insert(connections).values({ institutionId: "amex_uk", integration: "file_import" }).returning();
    await db.insert(accounts).values({ connectionId: file!.id, externalId: "file:amex", type: "credit_card", displayName: "Amex", isLiability: true });
    const [acc] = await db
      .insert(accounts)
      .values({ connectionId: id, externalId: "acc-1", type: "current", displayName: "Starling Personal" })
      .returning();
    await db.insert(balanceSnapshots).values([
      { accountId: acc!.id, asOf: new Date("2030-01-01T00:00:00Z"), currentMinor: 100, currency: "GBP", source: "starling_pat" },
      { accountId: acc!.id, asOf: new Date("2030-01-02T00:00:00Z"), currentMinor: 250, currency: "GBP", source: "starling_pat" },
    ]);

    const list = await repo.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id, institutionName: expect.any(String), integration: "starling_pat", status: "active" });
    expect(list[0]!.accounts).toEqual([expect.objectContaining({ displayName: "Starling Personal", balanceMinor: 250 })]);
    expect((await db.select().from(institutions)).length).toBeGreaterThan(0);
  });

  it("lists CSV-only and hidden accounts with the days they cover", async () => {
    const live = await repo.create("starling", "starling_pat", (await credentials.save({ accessToken: "fake-token" })));
    const [file] = await db.insert(connections).values({ institutionId: "amex_uk", integration: "file_import" }).returning();
    const [amex] = await db
      .insert(accounts)
      .values([
        { connectionId: file!.id, externalId: "file:amex", type: "credit_card", displayName: "Amex" },
        { connectionId: live, externalId: "a", type: "current", displayName: "Shown" },
        { connectionId: live, externalId: "b", type: "savings", displayName: "Old pot", isHidden: true },
      ])
      .returning();
    const row = (n: number, localDate: string, status: "booked" | "reversed" = "booked") => ({
      accountId: amex!.id,
      externalId: `t${n}`,
      status,
      occurredAt: new Date(`${localDate}T12:00:00Z`),
      localDate,
      amountMinor: -100,
      currency: "GBP",
      description: "EXAMPLE",
      descriptionRaw: "EXAMPLE",
      fingerprint: `f${n}`,
      kind: "card_purchase" as const,
    });
    await db.insert(transactions).values([row(1, "2030-01-05"), row(2, "2030-03-01"), row(3, "2030-04-01", "reversed")]);
    // 23:30 UTC on 1 July is already 2 July in the UK.
    await db.insert(importFiles).values([
      { accountId: amex!.id, kind: "amex_csv", fileName: "one.csv", sha256: "one", importedAt: new Date("2030-07-01T23:30:00Z") },
      { accountId: amex!.id, kind: "amex_csv", fileName: "two.csv", sha256: "two", importedAt: new Date("2030-06-01T10:00:00Z") },
    ]);

    const list = await repo.listOtherAccounts();
    expect(list.map((a) => [a.displayName, a.isHidden, a.transactions, a.firstDay, a.lastDay])).toEqual([
      ["Amex", false, 2, "2030-01-05", "2030-03-01"],
      ["Old pot", true, 0, null, null],
    ]);
    expect(list.map((a) => a.lastImportedOn)).toEqual(["2030-07-02", null]);
  });

  it("disconnect deletes the stored token and reconnect reuses the connection", async () => {
    const id = await connectWithCredentials({ repo, credentials, adapter }, "starling", { accessToken: "fake-token" });
    const before = await repo.findByInstitution("starling", "starling_pat");
    await disconnect({ repo, credentials }, id);
    expect(await credentials.read(before!.secretRef!)).toBeNull();
    expect((await repo.list())[0]!.status).toBe("disabled");

    const again = await connectWithCredentials({ repo, credentials, adapter }, "starling", { accessToken: "fake-token-2" });
    expect(again).toBe(id);
    expect((await repo.list())[0]!.status).toBe("active");
  });
});
