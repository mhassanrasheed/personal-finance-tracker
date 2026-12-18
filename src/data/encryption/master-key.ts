/** Length of an AES-256 / HMAC-SHA256 key in bytes. */
export const KEY_BYTES = 32;

export class MasterKeyError extends Error {
  override name = "MasterKeyError";
}

/**
 * Parses a 32-byte random key given as base64 in the environment variable `envName`.
 * Fails loudly and early rather than using a weak or missing key. Errors never include the key.
 */
export function parseBase64Key(value: string | undefined, envName: string): Buffer {
  const hint = "Generate one with `openssl rand -base64 32` and put it in .env.";
  if (!value || value.trim() === "") throw new MasterKeyError(`${envName} is not set. ${hint}`);
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) throw new MasterKeyError(`${envName} must be base64. ${hint}`);
  const key = Buffer.from(trimmed, "base64");
  if (key.length !== KEY_BYTES) {
    throw new MasterKeyError(`${envName} must decode to ${KEY_BYTES} bytes (got ${key.length}). ${hint}`);
  }
  if (key.every((b) => b === key[0])) {
    throw new MasterKeyError(`${envName} looks like a placeholder (all bytes equal). ${hint}`);
  }
  return key;
}

/** SECRETS_MASTER_KEY: encrypts provider tokens at rest. */
export function parseMasterKey(value: string | undefined): Buffer {
  return parseBase64Key(value, "SECRETS_MASTER_KEY");
}

export function masterKeyFromEnv(env: NodeJS.ProcessEnv = process.env): Buffer {
  return parseMasterKey(env.SECRETS_MASTER_KEY);
}
