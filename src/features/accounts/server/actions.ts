"use server";

import { revalidatePath } from "next/cache";
import { checkAccess, ConnectionRejectedError, connectWithCredentials, disconnect } from "@/domain/connections";
import { syncConnection } from "@/domain/sync";
import { requireSession } from "@/features/auth";
import { postProcess } from "@/features/post-processing";
import { accountsDeps, adapterFor } from "./deps";

export type ConnectState = { ok: true; message: string } | { ok: false; error: string } | null;

const STARLING = { institutionId: "starling", integration: "starling_pat" } as const;

function refresh() {
  revalidatePath("/accounts");
  revalidatePath("/transactions");
}

function describe(result: Awaited<ReturnType<typeof syncConnection>>): string {
  if (result.status === "needs_reauth") return "The bank no longer accepts this connection. Reconnect it.";
  if (result.status === "failed") return "The sync failed. Your data is unchanged; try again later.";
  const parts = [`${result.inserted} new`, `${result.updated} updated`];
  if (result.settled) parts.push(`${result.settled} settled`);
  return `Synced ${result.accounts} account${result.accounts === 1 ? "" : "s"}: ${parts.join(", ")}.${result.status === "partial" ? " Some accounts were rate limited and will catch up next time." : ""}`;
}

export async function connectStarling(_prev: ConnectState, form: FormData): Promise<ConnectState> {
  await requireSession();
  const raw = form.get("token");
  const token = typeof raw === "string" ? raw.trim() : "";
  if (token.length < 20 || /\s/.test(token)) return { ok: false, error: "Paste the full personal access token." };

  const adapter = adapterFor(STARLING.integration)!;
  const deps = accountsDeps();
  try {
    const id = await connectWithCredentials({ ...deps, adapter }, STARLING.institutionId, { accessToken: token });
    const result = await syncConnection({ repo: deps.syncRepo, credentials: deps.credentials, adapter }, id, "initial");
    await postProcess();
    refresh();
    return { ok: true, message: `Starling connected. ${describe(result)}` };
  } catch (e) {
    if (e instanceof ConnectionRejectedError) {
      return { ok: false, error: "Starling rejected this token. Check it was copied in full and has the read permissions listed below." };
    }
    console.error("Starling connect failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't reach Starling. Nothing was saved. Please try again." };
  }
}

export async function syncNow(_prev: ConnectState, form: FormData): Promise<ConnectState> {
  await requireSession();
  const id = form.get("connectionId");
  const integration = form.get("integration");
  if (typeof id !== "string" || typeof integration !== "string") return { ok: false, error: "Unknown connection." };
  const adapter = adapterFor(integration);
  if (!adapter) return { ok: false, error: "This connection can't be synced yet." };
  const deps = accountsDeps();
  try {
    const result = await syncConnection({ repo: deps.syncRepo, credentials: deps.credentials, adapter }, id, "manual");
    await postProcess();
    refresh();
    return result.status === "failed" || result.status === "needs_reauth"
      ? { ok: false, error: describe(result) }
      : { ok: true, message: describe(result) };
  } catch (e) {
    console.error("Manual sync failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "The sync failed. Your data is unchanged; try again later." };
  }
}

export async function disconnectConnection(_prev: ConnectState, form: FormData): Promise<ConnectState> {
  await requireSession();
  const id = form.get("connectionId");
  if (typeof id !== "string") return { ok: false, error: "Unknown connection." };
  const { repo, credentials } = accountsDeps();
  try {
    await disconnect({ repo, credentials }, id);
  } catch (e) {
    console.error("Disconnect failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't disconnect. Please try again." };
  }
  refresh();
  return { ok: true, message: "Disconnected." };
}

/**
 * After a Monzo sign-in: once the person has approved access in the Monzo app, runs the first sync.
 * Monzo serves full history only for 5 minutes after approval, so this should follow it promptly.
 */
export async function finishMonzo(_prev: ConnectState, form: FormData): Promise<ConnectState> {
  await requireSession();
  const id = form.get("connectionId");
  if (typeof id !== "string") return { ok: false, error: "Unknown connection." };
  const adapter = adapterFor("monzo_api");
  if (!adapter) return { ok: false, error: "Add MONZO_CLIENT_ID and MONZO_CLIENT_SECRET to .env, then restart the app." };
  const deps = accountsDeps();
  try {
    const conn = await deps.syncRepo.getConnection(id);
    if (!conn?.secretRef) return { ok: false, error: "Connect Monzo again." };
    if ((await checkAccess({ credentials: deps.credentials, adapter }, conn.secretRef)) === "waiting") {
      return { ok: false, error: "Monzo hasn't seen your approval yet. Approve access in the Monzo app, then press Finish again." };
    }
    const result = await syncConnection({ repo: deps.syncRepo, credentials: deps.credentials, adapter }, id, "initial");
    await postProcess();
    refresh();
    return result.status === "failed" || result.status === "needs_reauth"
      ? { ok: false, error: describe(result) }
      : { ok: true, message: `Monzo connected. ${describe(result)}` };
  } catch (e) {
    console.error("Monzo first sync failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't reach Monzo. Nothing was changed. Please try again." };
  }
}
