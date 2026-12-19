import "server-only";
import { arrangeAccounts, type AccountsOverview } from "@/domain/connections";
import { requireSession } from "@/features/auth";
import { accountsDeps } from "./deps";

export async function loadAccounts(): Promise<AccountsOverview> {
  await requireSession();
  const { repo } = accountsDeps();
  const [connections, others] = await Promise.all([repo.list(), repo.listOtherAccounts()]);
  return arrangeAccounts(connections, others);
}
