import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MasterKeyError, parseMasterKey } from "../../../src/data/encryption/master-key";

describe("parseMasterKey", () => {
  it("accepts 32 random bytes in base64", () => {
    const k = randomBytes(32);
    expect(parseMasterKey(k.toString("base64")).equals(k)).toBe(true);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not base64", "not a key!"],
    ["too short", randomBytes(16).toString("base64")],
    ["placeholder", Buffer.alloc(32).toString("base64")],
  ])("rejects a %s key", (_, value) => {
    expect(() => parseMasterKey(value)).toThrow(MasterKeyError);
  });

  it("never echoes the key in its error message", () => {
    const bad = randomBytes(20).toString("base64");
    try {
      parseMasterKey(bad);
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain(bad);
    }
  });
});
