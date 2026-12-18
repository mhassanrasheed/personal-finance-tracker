import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signToken, verifyToken } from "../../../src/data/auth/tokens";

const key = randomBytes(32);

describe("signed cookie tokens", () => {
  afterEach(() => vi.useRealTimers());

  it("round-trips claims", async () => {
    const token = await signToken(key, "session", 60, { sub: "owner" });
    expect(await verifyToken(key, "session", token)).toMatchObject({ sub: "owner", aud: "session" });
  });

  it("cannot be used for a different purpose", async () => {
    const token = await signToken(key, "authentication-challenge", 60, { challenge: "abc" });
    expect(await verifyToken(key, "session", token)).toBeNull();
  });

  it("is rejected with another key, when modified, or when missing", async () => {
    const token = await signToken(key, "session", 60);
    expect(await verifyToken(randomBytes(32), "session", token)).toBeNull();
    expect(await verifyToken(key, "session", `${token.slice(0, -2)}xx`)).toBeNull();
    expect(await verifyToken(key, "session", undefined)).toBeNull();
  });

  it("expires", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
    const token = await signToken(key, "session", 60);
    vi.setSystemTime(new Date("2030-01-01T00:02:00Z"));
    expect(await verifyToken(key, "session", token)).toBeNull();
  });
});
