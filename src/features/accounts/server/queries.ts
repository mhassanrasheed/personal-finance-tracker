import "server-only";
import { requireSession } from "@/features/auth";
import { accountsDeps } from "./deps";

export async function loadConnections() {
  await requireSession();
  return accountsDeps().repo.list();
}
