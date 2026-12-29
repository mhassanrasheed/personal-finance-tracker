import { Search, SlidersHorizontal } from "lucide-react";
import { Button, Field, Input, Select } from "@/components/ui";
import { type AccountOption, type CategoryFilterOption, KIND_GROUPS, TRANSACTION_SORTS, type TransactionFilter } from "@/domain/transactions";

/**
 * Plain GET form: filters live in the URL, so they can be bookmarked and work without JavaScript.
 * The less used ones are folded away, and still sent with the rest.
 */
export function TransactionFilters({
  filter,
  accounts,
  categories,
}: {
  filter: TransactionFilter;
  accounts: AccountOption[];
  categories: CategoryFilterOption[];
}) {
  const moreInUse = [filter.type, filter.direction, filter.sort].filter(Boolean).length;
  return (
    <form method="get" className="@container mb-6">
      {/* A range or figure opened from another page stays while you narrow the list down. */}
      {filter.from && <input type="hidden" name="from" value={filter.from} />}
      {filter.to && <input type="hidden" name="to" value={filter.to} />}
      {filter.figure && <input type="hidden" name="figure" value={filter.figure} />}
      {filter.ruleId && <input type="hidden" name="rule" value={filter.ruleId} />}
      <div className="grid grid-cols-2 items-end gap-3 @2xl:grid-cols-[repeat(3,minmax(0,1fr))_auto] @4xl:grid-cols-[minmax(0,1fr)_10rem_12rem_11rem_auto]">
        <Field label="Search" className="col-span-full min-w-0 @4xl:col-span-1">
          <span className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input name="q" type="search" defaultValue={filter.search} placeholder="Merchant, description or note" className="w-full pl-9" />
          </span>
        </Field>
        <Field label="Account" className="min-w-0">
          <Select name="account" defaultValue={filter.accountId ?? ""}>
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Category" className="min-w-0">
          <Select name="category" defaultValue={filter.categoryId ?? ""}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Month" className="min-w-0">
          <Input type="month" name="month" defaultValue={filter.month} />
        </Field>
        <Button type="submit">Apply</Button>
      </div>

      <details className="mt-3" open={moreInUse > 0}>
        <summary className="flex h-10 w-fit cursor-pointer list-none items-center gap-2 text-sm text-secondary hover:text-ink md:h-9 [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal className="size-4" aria-hidden />
          More filters
          {moreInUse > 0 && <span className="text-muted">{moreInUse} in use</span>}
        </summary>
        <div className="mt-2 grid grid-cols-2 gap-3 @2xl:grid-cols-[repeat(3,12rem)]">
          <Field label="Type" className="min-w-0">
            <Select name="type" defaultValue={filter.type ?? ""}>
              <option value="">All types</option>
              {Object.entries(KIND_GROUPS).map(([key, g]) => (
                <option key={key} value={key}>
                  {g.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Direction" className="min-w-0">
            <Select name="direction" defaultValue={filter.direction ?? ""}>
              <option value="">In and out</option>
              <option value="out">Money out</option>
              <option value="in">Money in</option>
            </Select>
          </Field>
          <Field label="Sort" className="min-w-0">
            <Select name="sort" defaultValue={filter.sort ?? "date"}>
              {Object.entries(TRANSACTION_SORTS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </details>
    </form>
  );
}
