import { describe, expect, it } from "vitest";
import { canonicalOriginRedirect, canRegisterPasskey, passkeyName, safeReturnPath } from "../../src/domain/auth";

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

describe("canonicalOriginRedirect", () => {
  it("does nothing when the request is already on the app origin", () => {
    expect(canonicalOriginRedirect("http://localhost:3000/transactions?q=a", "http://localhost:3000")).toBeNull();
  });

  it("moves 127.0.0.1 to localhost, keeping the path and query", () => {
    expect(canonicalOriginRedirect("http://127.0.0.1:3000/login?next=%2Fimport", "http://localhost:3000")).toBe(
      "http://localhost:3000/login?next=%2Fimport",
    );
  });

  it("treats a different port as a different origin", () => {
    expect(canonicalOriginRedirect("http://localhost:3001/", "http://localhost:3000")).toBe("http://localhost:3000/");
  });
});
