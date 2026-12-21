"use server";

import { revalidatePath } from "next/cache";
import { DrizzleSharedSpendingRepository, getDb } from "@/data";
import { forgetLink, linkPayment, SharedSpendingError, type SharedSpendingRepository, unlinkPayment } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";

export type SharedFormState = { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (form: FormData, key: string) => String(form.get(key) ?? "");

async function change(work: (repo: SharedSpendingRepository) => Promise<void>): Promise<SharedFormState> {
  await requireSession();
  try {
    await work(new DrizzleSharedSpendingRepository(getDb()));
    // Every spending total changes with it.
    revalidatePath("/", "layout");
    return null;
  } catch (e) {
    if (e instanceof SharedSpendingError) return { ok: false, error: e.message };
    console.error("Shared bill change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

function paymentId(form: FormData): string {
  const id = text(form, "transaction");
  if (!UUID.test(id)) throw new SharedSpendingError("Pick a payment.");
  return id;
}

export async function unlinkSharedPayment(_prev: SharedFormState, form: FormData): Promise<SharedFormState> {
  return change((repo) => unlinkPayment(repo, paymentId(form)));
}

export async function forgetSharedLink(_prev: SharedFormState, form: FormData): Promise<SharedFormState> {
  return change((repo) => forgetLink(repo, paymentId(form)));
}

export async function linkSharedPayment(_prev: SharedFormState, form: FormData): Promise<SharedFormState> {
  const expense = Number(text(form, "expense"));
  return change(async (repo) => {
    if (!Number.isSafeInteger(expense) || expense <= 0) throw new SharedSpendingError("That bill no longer exists.");
    await linkPayment(repo, paymentId(form), expense);
  });
}
