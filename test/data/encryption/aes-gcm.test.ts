import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DecryptionError, open, seal } from "../../../src/data/encryption/aes-gcm";

const key = randomBytes(32);
const aad = Buffer.from("row-1");
const plaintext = Buffer.from("example-token-not-real");

const flip = (b: Buffer) => {
  const c = Buffer.from(b);
  c[0] = c[0]! ^ 0xff;
  return c;
};

describe("AES-256-GCM seal/open", () => {
  it("round-trips", () => {
    expect(open(key, seal(key, plaintext, aad), aad).toString()).toBe(plaintext.toString());
  });

  it("uses a fresh IV each time, so equal inputs give different ciphertexts", () => {
    const a = seal(key, plaintext, aad);
    const b = seal(key, plaintext, aad);
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
  });

  it("never contains the plaintext", () => {
    const s = seal(key, plaintext, aad);
    expect(s.ciphertext.includes(plaintext)).toBe(false);
  });

  it("rejects the wrong key", () => {
    expect(() => open(randomBytes(32), seal(key, plaintext, aad), aad)).toThrow(DecryptionError);
  });

  it("rejects a ciphertext moved to another row (different AAD)", () => {
    expect(() => open(key, seal(key, plaintext, aad), Buffer.from("row-2"))).toThrow(DecryptionError);
  });

  it.each(["iv", "ciphertext", "authTag"] as const)("detects a modified %s", (field) => {
    const s = seal(key, plaintext, aad);
    expect(() => open(key, { ...s, [field]: flip(s[field]) }, aad)).toThrow(DecryptionError);
  });

  it("refuses keys of the wrong length", () => {
    expect(() => seal(randomBytes(16), plaintext, aad)).toThrow();
  });
});
