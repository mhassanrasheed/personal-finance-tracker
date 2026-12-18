import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { CredentialRef, CredentialStore } from "@/domain/ports/credential-store";
import type { ProviderCredentials } from "@/domain/ports/provider-adapter";
import type { Database } from "../db/client";
import { encryptedSecrets } from "../db/schema";
import { open, seal } from "./aes-gcm";

const KEY_VERSION = 1;

/** JSON shape inside the ciphertext. Dates are stored as ISO strings. */
interface StoredCredentials {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  extra?: Record<string, string>;
}

function serialise(c: ProviderCredentials): Buffer {
  const stored: StoredCredentials = {
    accessToken: c.accessToken,
    ...(c.refreshToken !== undefined && { refreshToken: c.refreshToken }),
    ...(c.expiresAt !== undefined && { expiresAt: c.expiresAt.toISOString() }),
    ...(c.extra !== undefined && { extra: c.extra }),
  };
  return Buffer.from(JSON.stringify(stored), "utf8");
}

function deserialise(b: Buffer): ProviderCredentials {
  const s = JSON.parse(b.toString("utf8")) as StoredCredentials;
  return {
    accessToken: s.accessToken,
    ...(s.refreshToken !== undefined && { refreshToken: s.refreshToken }),
    ...(s.expiresAt !== undefined && { expiresAt: new Date(s.expiresAt) }),
    ...(s.extra !== undefined && { extra: s.extra }),
  };
}

/** Binds a ciphertext to its row, so it cannot be moved to another row and still decrypt. */
const aadFor = (id: string) => Buffer.from(`encrypted_secrets:${id}:v${KEY_VERSION}`, "utf8");

/**
 * CredentialStore backed by Postgres, encrypted with AES-256-GCM.
 * Only ciphertext, IV and auth tag are stored; the key is passed in from the environment.
 */
export class EncryptedCredentialStore implements CredentialStore {
  constructor(
    private readonly db: Database,
    private readonly key: Buffer,
  ) {}

  async save(credentials: ProviderCredentials): Promise<CredentialRef> {
    const id = randomUUID();
    const sealed = seal(this.key, serialise(credentials), aadFor(id));
    await this.db.insert(encryptedSecrets).values({ id, keyVersion: KEY_VERSION, ...sealed });
    return id;
  }

  async read(ref: CredentialRef): Promise<ProviderCredentials | null> {
    const [row] = await this.db.select().from(encryptedSecrets).where(eq(encryptedSecrets.id, ref));
    if (!row) return null;
    return deserialise(open(this.key, row, aadFor(row.id)));
  }

  async replace(ref: CredentialRef, credentials: ProviderCredentials): Promise<void> {
    const sealed = seal(this.key, serialise(credentials), aadFor(ref));
    const updated = await this.db
      .update(encryptedSecrets)
      .set({ ...sealed, keyVersion: KEY_VERSION, updatedAt: sql`now()` })
      .where(eq(encryptedSecrets.id, ref))
      .returning({ id: encryptedSecrets.id });
    if (updated.length === 0) throw new Error("Cannot replace credentials: reference not found.");
  }

  async remove(ref: CredentialRef): Promise<void> {
    await this.db.delete(encryptedSecrets).where(eq(encryptedSecrets.id, ref));
  }
}
