import { Search } from "lucide-react";
import { Button, buttonClass, Field, Input, Select } from "@/components/ui";
import { type AccountOption, type CategoryFilterOption, KIND_GROUPS, TRANSACTION_SORTS, type TransactionFilter } from "@/domain/transactions";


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
      <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm">
        <span className="text-secondary">Search</span>
        <span className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input name="q" defaultValue={filter.search} placeholder="Merchant or description" className="w-full pl-9" />
        </span>
      </label>
      <Field label="Account">
        <Select name="account" defaultValue={filter.accountId ?? ""}>
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Month">
        <Input type="month" name="month" defaultValue={filter.month} />
      </Field>
      <Field label="Direction">
        <Select name="direction" defaultValue={filter.direction ?? ""}>
          <option value="">In and out</option>
          <option value="out">Money out</option>
          <option value="in">Money in</option>
        </Select>
      </Field>
      <Field label="Type">
        <Select name="type" defaultValue={filter.type ?? ""}>
          <option value="">All types</option>
          {Object.entries(KIND_GROUPS).map(([key, g]) => (
            <option key={key} value={key}>
              {g.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Category">
        <Select name="category" defaultValue={filter.categoryId ?? ""}>
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Sort">
        <Select name="sort" defaultValue={filter.sort ?? "date"}>
          {Object.entries(TRANSACTION_SORTS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Button type="submit">
        Apply
      </Button>
      <a href="/transactions" className={buttonClass({ variant: "quiet" })}>
        Clear
      </a>
    </form>
  );
}
