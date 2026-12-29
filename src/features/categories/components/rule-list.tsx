"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, cardClass, EmptyState, formatMoney, Input } from "@/components/ui";
import type { FilingRule, RuleMaker } from "@/domain/categorisation";
import { KIND_LABELS } from "@/domain/transactions";
import { changeRule, type FormState } from "../server/actions";
import { FormNotice } from "./form-notice";

const GROUPS: { maker: RuleMaker; title: string; note: string }[] = [
  { maker: "you", title: "Made by you", note: "From “Every payment to this shop”. Choosing it again for the same shop replaces the rule." },
  { maker: "ai", title: "From AI review files", note: "Used only where you have no rule of your own for the shop." },
  { maker: "learned", title: "Learned from LemFi statements", note: "Turn one off if it's wrong. If it were deleted, the next statement would only teach it again." },
];

/** Fewer than this and you can see them all anyway. */
const SEARCH_FROM = 10;

const nameOf = (r: FilingRule) =>
  r.matchType === "merchant" ? r.matches : r.matchType === "counterparty" ? `Paid to or by “${r.matches}”` : r.matchType === "description_contains" ? `Description has “${r.matches}”` : `Description matches ${r.matches}`;

function amountRange({ minAmountMinor: min, maxAmountMinor: max }: FilingRule): string | false {
  if (min !== null && max !== null) return `${formatMoney(min)} to ${formatMoney(max)}`;
  if (min !== null) return `${formatMoney(min)} or more`;
  return max !== null && `up to ${formatMoney(max)}`;
}

const conditions = (r: FilingRule) =>
  [
    r.direction && `money ${r.direction} only`,
    r.accountName && `in ${r.accountName}`,
    amountRange(r),
    r.setKind && `sets the type to ${KIND_LABELS[r.setKind]}`,
  ]
    .filter(Boolean)
    .join(" · ");

function RuleRow({ rule: r, action, pending }: { rule: FilingRule; action: (form: FormData) => void; pending: boolean }) {
  const [asking, setAsking] = useState(false);
  const name = nameOf(r);
  const extra = conditions(r);
  return (
    <li id={`rule-${r.id}`} className="scroll-mt-20 px-4 py-3 text-sm target:bg-raised sm:px-5 md:scroll-mt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_5rem]">
        <div className="min-w-0">
          <p className="font-medium break-words">
            {name}
            {!r.isEnabled && <span className="font-normal text-warning"> · off</span>}
          </p>
          {extra && <p className="mt-0.5 text-xs text-muted">{extra}</p>}
        </div>
        <p className="col-start-1 min-w-0 break-words text-secondary md:col-start-auto">{r.category}</p>
        <p className="col-start-1 text-xs text-muted tabular-nums md:col-start-auto md:text-right md:text-sm">
          {r.payments > 0 ? (
            <Link href={`/transactions?rule=${r.id}`} className="hover:text-accent hover:underline">
              {r.payments.toLocaleString("en-GB")} payment{r.payments === 1 ? "" : "s"}
            </Link>
          ) : (
            "0 payments"
          )}
        </p>
        <div className="col-start-2 row-start-1 text-right md:col-start-auto md:row-start-auto">
          {r.maker === "learned" ? (
            <form action={action}>
              <input type="hidden" name="id" value={r.id} />
              <button type="submit" name="do" value={r.isEnabled ? "off" : "on"} disabled={pending} aria-label={`Turn ${r.isEnabled ? "off" : "on"} the rule for ${name}`} className="text-accent hover:underline disabled:opacity-60">
                Turn {r.isEnabled ? "off" : "on"}
              </button>
            </form>
          ) : (
            !asking && (
              <button type="button" onClick={() => setAsking(true)} aria-label={`Delete the rule for ${name}`} className="text-muted hover:text-negative hover:underline">
                Delete
              </button>
            )
          )}
        </div>
      </div>
      {asking && (
        <form action={action} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="hidden" name="id" value={r.id} />
          <p className="w-full max-w-2xl text-secondary">
            {r.payments > 0 ? `The ${r.payments === 1 ? "payment" : `${r.payments.toLocaleString("en-GB")} payments`} it filed will be filed again without it, and may land on the Review page. ` : ""}
            Categories you or an AI review file chose stay.
          </p>
          <Button type="submit" name="do" value="delete" size="sm" variant="danger" disabled={pending}>
            {pending ? "Deleting..." : "Delete rule"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </form>
      )}
    </li>
  );
}

/** Every rule, under who made it. */
export function RuleList({ rules }: { rules: FilingRule[] }) {
  // Kept up here, as a deleted rule's row is gone when it's done.
  const [state, action, pending] = useActionState<FormState, FormData>(changeRule, null);
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const shown = wanted ? rules.filter((r) => `${r.matches} ${r.category}`.toLowerCase().includes(wanted)) : rules;

  return (
    <div className="space-y-8">
      {(rules.length >= SEARCH_FROM || search) && (
        <span className="relative block max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Shop or category" aria-label="Search rules" className="w-full pl-9" />
        </span>
      )}
      <FormNotice state={state} reveal />
      {shown.length === 0 && <EmptyState>No rule matches that</EmptyState>}
      {GROUPS.map(({ maker, title, note }) => {
        const list = shown.filter((r) => r.maker === maker);
        if (list.length === 0) return null;
        return (
          <section key={maker} aria-labelledby={`rules-${maker}`}>
            <div className="flex items-baseline justify-between gap-4">
              <h2 id={`rules-${maker}`} className="text-base font-medium">
                {title}
              </h2>
              <p className="text-sm text-muted tabular-nums">{list.length.toLocaleString("en-GB")}</p>
            </div>
            <p className="mt-0.5 mb-3 max-w-2xl text-sm text-muted">{note}</p>
            <ul className={`divide-y divide-line ${cardClass}`}>
              {list.map((r) => (
                <RuleRow key={r.id} rule={r} action={action} pending={pending} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
