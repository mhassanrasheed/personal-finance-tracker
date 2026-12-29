"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, cardClass, Field, Input, Select } from "@/components/ui";
import { canHoldYours, canRename, type CategoryBranch, type ManagedCategory, MAX_CATEGORY_NAME } from "@/domain/categories";
import { addOne, deleteOne, type FormState, renameOne } from "../server/actions";
import { FormNotice } from "./form-notice";

const payments = (n: number) => `${n.toLocaleString("en-GB")} payment${n === 1 ? "" : "s"}`;

function AddForm({ parents }: { parents: CategoryBranch[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addOne, null);
  return (
    <section aria-labelledby="add-category">
      <h2 id="add-category" className="mb-3 text-base font-medium">
        Add a category
      </h2>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <Field label="Name" className="w-full sm:w-56">
          <Input name="name" required maxLength={MAX_CATEGORY_NAME} autoComplete="off" placeholder="e.g. Pets" defaultValue={state && !state.ok ? state.name : ""} />
        </Field>
        <Field label="Inside" className="min-w-0 flex-1 sm:w-64 sm:flex-none">
          <Select name="parent" defaultValue="">
            <option value="">On its own</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding..." : "Add"}
        </Button>
      </form>
      <p className="mt-2 text-xs text-muted">On its own, it counts as spending and can have a budget. Inside another, it adds to that one.</p>
      <FormNotice state={state} className="mt-3" />
    </section>
  );
}

function RenameForm({ category }: { category: ManagedCategory }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameOne, null);
  return (
    <div>
      <form action={action} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="id" value={category.id} />
        <Field label="Name" className="w-full sm:w-64">
          <Input name="name" required maxLength={MAX_CATEGORY_NAME} autoComplete="off" defaultValue={state && !state.ok ? state.name : category.name} />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Saving..." : "Rename"}
        </Button>
      </form>
      <FormNotice state={state} className="mt-2" />
    </div>
  );
}

function DeleteForm({
  category,
  all,
  action,
  pending,
}: {
  category: ManagedCategory;
  all: ManagedCategory[];
  action: (form: FormData) => void;
  pending: boolean;
}) {
  const fallback = category.parentId ?? all.find((c) => c.slug === "other")?.id;
  const nameOf = new Map(all.map((c) => [c.id, c.name]));
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="id" value={category.id} />
      <Field label={category.payments ? `Move its ${payments(category.payments)} and any rules to` : "Move any rules to"} className="w-full sm:w-64">
        <Select name="moveTo" defaultValue={fallback}>
          {all
            .filter((c) => c.id !== category.id)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.parentId ? `${nameOf.get(c.parentId)} › ${c.name}` : c.name}
              </option>
            ))}
        </Select>
      </Field>
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Deleting..." : "Delete category"}
      </Button>
      {category.hasLimit && <p className="w-full text-xs text-muted">Its monthly budget is deleted too.</p>}
    </form>
  );
}

function CategoryRow({ category, count, inside, children }: { category: ManagedCategory; count: number; inside: boolean; children?: React.ReactNode }) {
  const name = (
    <span className={`min-w-0 break-words ${inside ? "pl-5 text-secondary" : "font-medium"}`}>
      {category.name}
      {!category.isSystem && <span className="font-normal text-muted"> · added by you</span>}
    </span>
  );
  const total = (
    <Link href={`/transactions?category=${category.id}`} className="shrink-0 text-right text-muted tabular-nums hover:text-accent hover:underline">
      {payments(count)}
    </Link>
  );
  return (
    <li className="relative px-4 py-2.5 text-sm sm:px-5">
      <div className="flex items-baseline justify-between gap-4 pr-14">
        {name}
        {total}
      </div>
      {children && (
        <details className="group">
          <summary
            aria-label={`Edit ${category.name}`}
            className="absolute top-1 right-2 flex h-8 cursor-pointer list-none items-center px-2 text-accent hover:underline sm:right-3 [&::-webkit-details-marker]:hidden"
          >
            <span className="group-open:hidden">Edit</span>
            <span className="hidden group-open:inline">Close</span>
          </summary>
          <div className={`space-y-4 pt-3 pb-2 ${inside ? "pl-5" : ""}`}>{children}</div>
        </details>
      )}
    </li>
  );
}

/** Every category under what it counts as, with your changes made in place. */
export function CategoryLists({ tree }: { tree: CategoryBranch[] }) {
  // Kept up here, as the row a deletion came from is gone when it's done.
  const [deleted, remove, removing] = useActionState<FormState, FormData>(deleteOne, null);
  const all = tree.flatMap((c) => [c, ...c.children]);

  const row = (c: ManagedCategory, count: number, hasChildren: boolean) => (
    <CategoryRow key={c.id} category={c} count={count} inside={c.parentId !== null}>
      {canRename(c) && (
        <>
          <RenameForm category={c} />
          {!c.isSystem &&
            (hasChildren ? (
              <p className="text-xs text-muted">To delete it, first delete the categories inside it.</p>
            ) : (
              <DeleteForm category={c} all={all} action={remove} pending={removing} />
            ))}
        </>
      )}
    </CategoryRow>
  );

  const section = (id: string, title: string, note: string, branches: CategoryBranch[]) => (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-base font-medium">
        {title}
      </h2>
      <p className="mt-0.5 mb-3 max-w-2xl text-sm text-muted">{note}</p>
      <ul className={`divide-y divide-line ${cardClass}`}>
        {branches.flatMap((b) => [row(b, b.totalPayments, b.children.length > 0), ...b.children.map((c) => row(c, c.payments, false))])}
      </ul>
    </section>
  );

  return (
    <div className="max-w-3xl space-y-10">
      <AddForm parents={tree.filter(canHoldYours)} />
      <FormNotice state={deleted} reveal />
      {section("spending", "Counts as spending", "Rename any of these. A new name changes nothing else: rules, budgets and payments stay as they are.", tree.filter((c) => c.isSpending))}
      {section("not-spending", "Doesn't count as spending", "Other pages work from these, so the app's own names here are fixed.", tree.filter((c) => !c.isSpending))}
    </div>
  );
}
