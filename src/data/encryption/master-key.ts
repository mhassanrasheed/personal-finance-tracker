/** Length of an AES-256 key in bytes. */
export const KEY_BYTES = 32;

export class MasterKeyError extends Error {
  override name = "MasterKeyError";
}

/**
 * Parses SECRETS_MASTER_KEY (32 random bytes, base64). Fails loudly and early rather than
 * encrypting with a weak or missing key. The error never includes the key itself.
 */
export function parseMasterKey(value: string | undefined): Buffer {
  if (!value || value.trim() === "") {
    throw new MasterKeyError(
      "SECRETS_MASTER_KEY is not set. Generate one with `openssl rand -base64 32` and put it in .env.",
    );
  }
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    throw new MasterKeyError("SECRETS_MASTER_KEY must be base64. Generate one with `openssl rand -base64 32`.");
  }
  const key = Buffer.from(trimmed, "base64");
  if (key.length !== KEY_BYTES) {
    throw new MasterKeyError(
      `SECRETS_MASTER_KEY must decode to ${KEY_BYTES} bytes (got ${key.length}). Generate one with \`openssl rand -base64 32\`.`,
    );
  }
  if (key.every((b) => b === key[0])) {
    throw new MasterKeyError("SECRETS_MASTER_KEY looks like a placeholder (all bytes equal). Generate a random key.");
  }
  return key;
}

export function masterKeyFromEnv(env: NodeJS.ProcessEnv = process.env): Buffer {
  return parseMasterKey(env.SECRETS_MASTER_KEY);
}
