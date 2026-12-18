import "server-only";
import { DrizzleTransactionQueryRepository, getDb } from "@/data";
import { PAGE_SIZE, type TransactionFilter } from "@/domain/transactions";
import { requireSession } from "@/features/auth";

export async function loadTransactions(filter: TransactionFilter) {
  await requireSession();
  const repo = new DrizzleTransactionQueryRepository(getDb());
  const [page, accounts] = await Promise.all([
    repo.list(filter, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE),
    repo.accounts(),
  ]);
  return { ...page, accounts, pageCount: Math.max(1, Math.ceil(page.total / PAGE_SIZE)) };
}
