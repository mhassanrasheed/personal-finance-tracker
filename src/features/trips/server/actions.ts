"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DrizzleTripRepository, getDb } from "@/data";
import { addToTrip, isAutoTripId, parseTripInput, TripInputError } from "@/domain/trips";
import { requireSession } from "@/features/auth";
import { tripRepository } from "./repository";

export type TripFormState = { ok: false; error: string } | { ok: true; message: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readForm(form: FormData) {
  return parseTripInput({ name: form.get("name"), startDate: form.get("startDate"), endDate: form.get("endDate") });
}

function failure(e: unknown, what: string): TripFormState {
  if (e instanceof TripInputError) return { ok: false, error: e.message };
  console.error(`Trip ${what} failed:`, e instanceof Error ? e.name : "unknown error");
  return { ok: false, error: "Couldn't save the trip. Please try again." };
}

export async function createTrip(_prev: TripFormState, form: FormData): Promise<TripFormState> {
  await requireSession();
  let id: string;
  try {
    id = (await new DrizzleTripRepository(getDb()).create(readForm(form))).id;
  } catch (e) {
    return failure(e, "create");
  }
  revalidatePath("/trips");
  redirect(`/trips/${id}`);
}

export async function updateTrip(_prev: TripFormState, form: FormData): Promise<TripFormState> {
  await requireSession();
  const id = form.get("id");
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "That trip no longer exists." };
  try {
    if (!(await new DrizzleTripRepository(getDb()).update(id, readForm(form)))) return { ok: false, error: "That trip no longer exists." };
  } catch (e) {
    return failure(e, "update");
  }
  revalidatePath("/trips");
  revalidatePath(`/trips/${id}`);
  return { ok: true, message: "Saved." };
}

/** Adds a payment made at home, such as a flight. Only the trip's total changes, never the Overview. */
export async function addTripPayment(_prev: TripFormState, form: FormData): Promise<TripFormState> {
  await requireSession();
  const trip = form.get("trip");
  const transaction = form.get("transaction");
  if (typeof trip !== "string" || !(UUID.test(trip) || isAutoTripId(trip))) return { ok: false, error: "That trip no longer exists." };
  if (typeof transaction !== "string" || !UUID.test(transaction)) return { ok: false, error: "That payment no longer exists." };
  try {
    await addToTrip(await tripRepository(), trip, transaction);
  } catch (e) {
    return failure(e, "payment add");
  }
  revalidatePath("/trips", "layout");
  return { ok: true, message: "Added." };
}

export async function removeTripPayment(_prev: TripFormState, form: FormData): Promise<TripFormState> {
  await requireSession();
  const transaction = form.get("transaction");
  if (typeof transaction !== "string" || !UUID.test(transaction)) return { ok: false, error: "That payment no longer exists." };
  try {
    await (await tripRepository()).removePayment(transaction);
  } catch (e) {
    return failure(e, "payment removal");
  }
  revalidatePath("/trips", "layout");
  return { ok: true, message: "Removed." };
}

export async function deleteTrip(form: FormData): Promise<void> {
  await requireSession();
  const id = form.get("id");
  // Deleting a trip only removes its name and dates; transactions are never touched.
  if (typeof id === "string" && UUID.test(id)) await new DrizzleTripRepository(getDb()).remove(id);
  revalidatePath("/trips");
  redirect("/trips");
}
