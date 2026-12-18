import { describe, expect, it } from "vitest";
import { WebAuthnService } from "../../../src/data/auth/webauthn";
import type { Passkey } from "../../../src/domain/auth";
import { FakeAuthenticator } from "../../helpers/fake-authenticator";

const service = new WebAuthnService({ origin: "http://localhost:3000", rpId: "localhost", rpName: "Test" });

async function registered() {
  const device = new FakeAuthenticator();
  const { challenge } = await service.registrationOptions([]);
  const created = await service.verifyRegistration(device.register(challenge), challenge, "Test key");
  expect(created).not.toBeNull();
  const passkey: Passkey = { ...created!, createdAt: new Date(), lastUsedAt: null };
  return { device, passkey };
}

describe("WebAuthnService (with a software authenticator)", () => {
  it("registers a passkey and signs in with it", async () => {
    const { device, passkey } = await registered();
    expect(passkey.id).toBe(device.id);
    expect(passkey.name).toBe("Test key");

    const { challenge } = await service.authenticationOptions();
    expect(await service.verifyAuthentication(device.authenticate(challenge), challenge, passkey)).toBe(1);
  });

  it("asks for a resident key and user verification, and excludes existing passkeys", async () => {
    const { passkey } = await registered();
    const options = await service.registrationOptions([passkey]);
    expect(options.authenticatorSelection).toMatchObject({ residentKey: "required", userVerification: "required" });
    expect(options.excludeCredentials?.map((c) => c.id)).toEqual([passkey.id]);
  });

  it("rejects a registration answered for a different challenge", async () => {
    const device = new FakeAuthenticator();
    const { challenge } = await service.registrationOptions([]);
    const other = (await service.registrationOptions([])).challenge;
    expect(await service.verifyRegistration(device.register(other), challenge, "x")).toBeNull();
  });

  it("rejects a registration from another website (phishing)", async () => {
    const device = new FakeAuthenticator();
    const { challenge } = await service.registrationOptions([]);
    const response = device.register(challenge, { origin: "https://evil.example" });
    expect(await service.verifyRegistration(response, challenge, "x")).toBeNull();
  });

  it("rejects a sign-in signed by a different key", async () => {
    const { passkey } = await registered();
    const impostor = new FakeAuthenticator();
    const { challenge } = await service.authenticationOptions();
    const response = { ...impostor.authenticate(challenge), id: passkey.id, rawId: passkey.id };
    expect(await service.verifyAuthentication(response, challenge, passkey)).toBeNull();
  });

  it("rejects a replayed sign-in with the wrong challenge", async () => {
    const { device, passkey } = await registered();
    const first = await service.authenticationOptions();
    const response = device.authenticate(first.challenge);
    const second = await service.authenticationOptions();
    expect(await service.verifyAuthentication(response, second.challenge, passkey)).toBeNull();
  });

  it("rejects a counter that went backwards (possible cloned key)", async () => {
    const { device, passkey } = await registered();
    const stored = { ...passkey, counter: 10 };
    const { challenge } = await service.authenticationOptions();
    expect(await service.verifyAuthentication(device.authenticate(challenge, { counter: 3 }), challenge, stored)).toBeNull();
  });
});
