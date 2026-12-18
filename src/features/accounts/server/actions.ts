"use server";

import { revalidatePath } from "next/cache";
import { ConnectionRejectedError, connectWithCredentials, disconnect } from "@/domain/connections";
import { syncConnection } from "@/domain/sync";
import { requireSession } from "@/features/auth";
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
    refresh();
    return result.status === "failed" || result.status === "needs_reauth"
      ? { ok: false, error: describe(result) }
      : { ok: true, message: describe(result) };
  } catch (e) {
    console.error("Manual sync failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "The sync failed. Your data is unchanged; try again later." };
  }
}

export async function disconnectConnection(form: FormData): Promise<void> {
  await requireSession();
  const id = form.get("connectionId");
  if (typeof id !== "string") return;
  const { repo, credentials } = accountsDeps();
  await disconnect({ repo, credentials }, id);
  refresh();
}
