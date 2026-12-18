"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  signToken,
  verifyToken,
} from "@/data";
import { CHALLENGE_TTL_SECONDS, canRegisterPasskey, passkeyName, safeReturnPath } from "@/domain/auth";
import { authContext, sessionKey } from "./context";
import { endSession, isSignedIn, startSession } from "./session";

const CHALLENGE_COOKIE = "ft_webauthn";

export type ActionResult = { error: string } | undefined;
type Begin<T> = { ok: true; options: T } | { ok: false; error: string };

async function saveChallenge(purpose: "registration-challenge" | "authentication-challenge", challenge: string) {
  const token = await signToken(sessionKey(), purpose, CHALLENGE_TTL_SECONDS, { challenge });
  (await cookies()).set(CHALLENGE_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: authContext().secure,
    path: "/",
    maxAge: CHALLENGE_TTL_SECONDS,
  });
}

/** Reads and clears the challenge, so each one can be used only once. */
async function takeChallenge(purpose: "registration-challenge" | "authentication-challenge") {
  const jar = await cookies();
  const claims = await verifyToken(sessionKey(), purpose, jar.get(CHALLENGE_COOKIE)?.value);
  jar.delete(CHALLENGE_COOKIE);
  return typeof claims?.challenge === "string" ? claims.challenge : null;
}

async function mayRegister() {
  const { passkeys } = authContext();
  return canRegisterPasskey({ existingPasskeys: await passkeys.count(), signedIn: await isSignedIn() });
}

export async function beginRegistration(): Promise<Begin<PublicKeyCredentialCreationOptionsJSON>> {
  if (!(await mayRegister())) return { ok: false, error: "Sign in first to add another passkey." };
  const { passkeys, webauthn } = authContext();
  const options = await webauthn.registrationOptions(await passkeys.list());
  await saveChallenge("registration-challenge", options.challenge);
  return { ok: true, options };
}

export async function finishRegistration(
  response: RegistrationResponseJSON,
  name: string,
  next: string | undefined,
): Promise<ActionResult> {
  if (!(await mayRegister())) return { error: "Sign in first to add another passkey." };
  const challenge = await takeChallenge("registration-challenge");
  if (!challenge) return { error: "That took too long. Please try again." };
  const { passkeys, webauthn } = authContext();
  const passkey = await webauthn.verifyRegistration(response, challenge, passkeyName(name));
  if (!passkey) return { error: "The passkey could not be verified. Please try again." };
  await passkeys.add(passkey);
  await startSession();
  redirect(safeReturnPath(next));
}

export async function beginLogin(): Promise<Begin<PublicKeyCredentialRequestOptionsJSON>> {
  const { webauthn } = authContext();
  const options = await webauthn.authenticationOptions();
  await saveChallenge("authentication-challenge", options.challenge);
  return { ok: true, options };
}

export async function finishLogin(response: AuthenticationResponseJSON, next: string | undefined): Promise<ActionResult> {
  const challenge = await takeChallenge("authentication-challenge");
  if (!challenge) return { error: "That took too long. Please try again." };
  const { passkeys, webauthn } = authContext();
  const passkey = await passkeys.findById(response.id);
  // Same message whether the passkey is unknown or the signature is wrong: reveal nothing.
  const failed = { error: "Sign-in failed. Use a passkey registered for this app." };
  if (!passkey) return failed;
  const counter = await webauthn.verifyAuthentication(response, challenge, passkey);
  if (counter === null) return failed;
  await passkeys.recordUse(passkey.id, counter, new Date());
  await startSession();
  redirect(safeReturnPath(next));
}

export async function signOut(): Promise<void> {
  await endSession();
  redirect("/login");
}
