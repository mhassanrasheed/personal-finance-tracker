"use server";

import { revalidatePath } from "next/cache";
import { DrizzleRemittanceRepository, getDb } from "@/data";
import { APP_TIME_ZONE } from "@/domain/importing";
import { parseRemittanceInput, recordRemittance, RemittanceInputError } from "@/domain/remittances";
import { requireSession } from "@/features/auth";

export type RemittanceFormState = { ok: true; message: string } | { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const todayUk = () => new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(new Date());

export async function addRemittance(_prev: RemittanceFormState, form: FormData): Promise<RemittanceFormState> {
  await requireSession();
  try {
    const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    if (fields.fundingTransactionId && !UUID.test(String(fields.fundingTransactionId))) return { ok: false, error: "That bank payment no longer exists." };
    const { linked } = await recordRemittance(new DrizzleRemittanceRepository(getDb()), parseRemittanceInput(fields, todayUk()));
    revalidatePath("/remittances");
    return { ok: true, message: linked ? "Saved, and matched to its bank payment." : "Saved. No matching bank payment was found, which is fine." };
  } catch (e) {
    if (e instanceof RemittanceInputError) return { ok: false, error: e.message };
    console.error("Remittance save failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

export async function deleteRemittance(form: FormData): Promise<void> {
  await requireSession();
  const id = form.get("id");
  if (typeof id === "string" && UUID.test(id)) await new DrizzleRemittanceRepository(getDb()).remove(id);
  revalidatePath("/remittances");
}
