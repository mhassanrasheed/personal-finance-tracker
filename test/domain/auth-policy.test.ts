import { describe, expect, it } from "vitest";
import { canRegisterPasskey, passkeyName, safeReturnPath } from "../../src/domain/auth";

describe("auth policy", () => {
  it("lets anyone create the first passkey, and only a signed-in user add more", () => {
    expect(canRegisterPasskey({ existingPasskeys: 0, signedIn: false })).toBe(true);
    expect(canRegisterPasskey({ existingPasskeys: 1, signedIn: false })).toBe(false);
    expect(canRegisterPasskey({ existingPasskeys: 1, signedIn: true })).toBe(true);
  });

  it.each([
    [undefined, "/"],
    ["/transactions?month=2030-01", "/transactions?month=2030-01"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/login", "/"],
    ["/login?next=/x", "/"],
  ])("only redirects inside the app after sign-in (%s)", (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected);
  });

  it("cleans passkey names", () => {
    expect(passkeyName("  MacBook   Touch ID ")).toBe("MacBook Touch ID");
    expect(passkeyName("")).toBe("Passkey");
    expect(passkeyName("x".repeat(100))).toHaveLength(60);
  });
});
