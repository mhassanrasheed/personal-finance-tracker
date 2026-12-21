import "server-only";
import { DrizzleTransactionQueryRepository, getDb } from "@/data";
import { PAGE_SIZE, type TransactionFilter } from "@/domain/transactions";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

export async function loadTransactions(filter: TransactionFilter) {
  await requireSession();
  const repo = new DrizzleTransactionQueryRepository(getDb());
  const [page, accounts, categories, shared] = await Promise.all([
    repo.list(filter, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE),
    repo.accounts(),
    repo.categories(),
    sharedSpending(),
  ]);
  const items = page.items.map((t) => {
    const s = shared.payments.get(t.id);
    return s ? { ...t, shared: { shareMinor: s.shareMinor, billMinor: s.bill.costMinor, billCurrency: s.bill.currency } } : t;
  });
  return { ...page, items, accounts, categories, pageCount: Math.max(1, Math.ceil(page.total / PAGE_SIZE)) };
}
