import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../../../src/data/db/client";
import { connections, encryptedSecrets, institutions } from "../../../src/data/db/schema";
import { DecryptionError } from "../../../src/data/encryption/aes-gcm";
import { EncryptedCredentialStore } from "../../../src/data/encryption/encrypted-credential-store";
import { createTestDb } from "../../helpers/db";

// Obviously fake values: nothing here resembles a real provider token.
const creds = {
  accessToken: "fake-access-token-for-tests",
  refreshToken: "fake-refresh-token-for-tests",
  expiresAt: new Date("2030-01-01T00:00:00Z"),
  extra: { sessionId: "fake-session" },
};

describe("EncryptedCredentialStore (on real Postgres via PGlite)", () => {
  let db: Database;
  let store: EncryptedCredentialStore;
  const key = randomBytes(32);

  beforeAll(async () => {
    ({ db } = await createTestDb());
    store = new EncryptedCredentialStore(db, key);
  });

  it("saves and reads back credentials, including dates and extras", async () => {
    const ref = await store.save(creds);
    expect(await store.read(ref)).toEqual(creds);
  });

  it("stores no plaintext in the database", async () => {
    const ref = await store.save(creds);
    const [row] = await db.select().from(encryptedSecrets).where(eq(encryptedSecrets.id, ref));
    const everything = JSON.stringify(row) + Buffer.concat([row!.iv, row!.ciphertext, row!.authTag]).toString("latin1");
    for (const secret of [creds.accessToken, creds.refreshToken, "fake-session"]) expect(everything).not.toContain(secret);
  });

  it("replaces credentials after a token refresh", async () => {
    const ref = await store.save(creds);
    await store.replace(ref, { accessToken: "fake-new-access-token" });
    expect(await store.read(ref)).toEqual({ accessToken: "fake-new-access-token" });
  });

  it("returns null for an unknown reference, and fails to replace one", async () => {
    const unknown = "00000000-0000-4000-8000-000000000000";
    expect(await store.read(unknown)).toBeNull();
    await expect(store.replace(unknown, creds)).rejects.toThrow("not found");
  });

  it("cannot be read with a different key", async () => {
    const ref = await store.save(creds);
    await expect(new EncryptedCredentialStore(db, randomBytes(32)).read(ref)).rejects.toThrow(DecryptionError);
  });

  it("detects a ciphertext copied from another row", async () => {
    const a = await store.save(creds);
    const b = await store.save({ accessToken: "fake-other-token" });
    await db.execute(sql`update encrypted_secrets set iv = s.iv, ciphertext = s.ciphertext, auth_tag = s.auth_tag
      from encrypted_secrets s where s.id = ${a} and encrypted_secrets.id = ${b}`);
    await expect(store.read(b)).rejects.toThrow(DecryptionError);
  });

  it("links from a connection, and the link clears when the secret is removed", async () => {
    await db.insert(institutions).values({ id: "monzo", name: "Monzo", kind: "bank", integration: "monzo_api" });
    const ref = await store.save(creds);
    const [conn] = await db
      .insert(connections)
      .values({ institutionId: "monzo", integration: "monzo_api", secretRef: ref })
      .returning();
    await store.remove(ref);
    expect(await store.read(ref)).toBeNull();
    const [after] = await db.select().from(connections).where(eq(connections.id, conn!.id));
    expect(after!.secretRef).toBeNull();
  });
});
