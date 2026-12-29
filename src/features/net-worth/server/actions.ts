"use server";

import { revalidatePath } from "next/cache";
import { DrizzleNetWorthRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { enterBalance, enterInvestmentValue, NetWorthInputError } from "@/domain/net-worth";
import { requireSession } from "@/features/auth";

export type ValueFormState = { ok: false; error: string } | { ok: true } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

async function change(work: (repo: DrizzleNetWorthRepository) => Promise<void>): Promise<ValueFormState> {
  await requireSession();
  try {
    await work(new DrizzleNetWorthRepository(getDb()));
  } catch (e) {
    if (e instanceof NetWorthInputError) return { ok: false, error: e.message };
    console.error("Net worth change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
  revalidatePath("/net-worth");
  return { ok: true };
}

function accountOf(form: FormData): string {
  const id = String(form.get("account") ?? "");
  if (!UUID.test(id)) throw new NetWorthInputError("That account no longer exists.");
  return id;
}

export async function saveBalance(_prev: ValueFormState, form: FormData): Promise<ValueFormState> {
  return change((repo) => enterBalance(repo, accountOf(form), { date: form.get("date"), amount: form.get("amount") }, todayUk()));
}

export async function removeBalance(_prev: ValueFormState, form: FormData): Promise<ValueFormState> {
  return change(async (repo) => {
    const day = String(form.get("day") ?? "");
    if (!DAY.test(day)) throw new NetWorthInputError("That balance no longer exists.");
    await repo.removeBalance(accountOf(form), day);
  });
}

export async function saveInvestmentValue(_prev: ValueFormState, form: FormData): Promise<ValueFormState> {
  return change((repo) => enterInvestmentValue(repo, { name: form.get("name"), date: form.get("date"), amount: form.get("amount") }, todayUk()));
}

export async function removeInvestmentValue(_prev: ValueFormState, form: FormData): Promise<ValueFormState> {
  return change(async (repo) => {
    const id = String(form.get("id") ?? "");
    if (!UUID.test(id)) throw new NetWorthInputError("That value no longer exists.");
    await repo.removeInvestmentValue(id);
  });
}
