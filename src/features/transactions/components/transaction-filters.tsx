import { Search } from "lucide-react";
import { type AccountOption, type CategoryFilterOption, KIND_GROUPS, TRANSACTION_SORTS, type TransactionFilter } from "@/domain/transactions";

const field =
  "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:[color-scheme:dark]";

/** Plain GET form: filters live in the URL, so they can be bookmarked and work without JavaScript. */
export function TransactionFilters({
  filter,
  accounts,
  categories,
}: {
  filter: TransactionFilter;
  accounts: AccountOption[];
  categories: CategoryFilterOption[];
}) {
  return (
    <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
      <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs text-zinc-500">
        Search
        <span className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-zinc-400" />
          <input name="q" defaultValue={filter.search} placeholder="Merchant or description" className={`${field} w-full pl-9`} />
        </span>
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Account
        <select name="account" defaultValue={filter.accountId ?? ""} className={field}>
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Month
        <input type="month" name="month" defaultValue={filter.month} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Direction
        <select name="direction" defaultValue={filter.direction ?? ""} className={field}>
          <option value="">In and out</option>
          <option value="out">Money out</option>
          <option value="in">Money in</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Type
        <select name="type" defaultValue={filter.type ?? ""} className={field}>
          <option value="">All types</option>
          {Object.entries(KIND_GROUPS).map(([key, g]) => (
            <option key={key} value={key}>
              {g.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Category
        <select name="category" defaultValue={filter.categoryId ?? ""} className={field}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Sort
        <select name="sort" defaultValue={filter.sort ?? "date"} className={field}>
          {Object.entries(TRANSACTION_SORTS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
        Apply
      </button>
      <a href="/transactions" className="px-2 py-2 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
        Clear
      </a>
    </form>
  );
}
