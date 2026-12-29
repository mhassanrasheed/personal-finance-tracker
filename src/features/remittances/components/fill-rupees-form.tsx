"use client";

import { type KeyboardEvent, useActionState, useState } from "react";
import { Button, cardClass, formatMoney, Input, LedgerSection, Notice } from "@/components/ui";
import { typedRate } from "@/domain/remittances";
import { type FillState, saveRupees } from "../server/actions";
import { formatDate, transfers } from "./format";

export interface FillRow {
  id: string;
  sentOn: string;
  recipient: string | null;
  /** What left your account, fee included. */
  paidMinor: number;
  feeMinor: number;
}

const columns = "md:grid-cols-[minmax(0,1fr)_7rem_6rem_9rem_8rem]";

/** Enter goes down the column, as in a spreadsheet, instead of saving half a list. */
function nextRow(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter" || !e.currentTarget.form) return;
  e.preventDefault();
  const column = [...e.currentTarget.form.querySelectorAll<HTMLInputElement>(`input[data-column="${e.currentTarget.dataset.column}"]`)];
  column[column.indexOf(e.currentTarget) + 1]?.focus();
}

function Row({ row, error }: { row: FillRow; error?: string }) {
  const [received, setReceived] = useState("");
  const [fee, setFee] = useState(row.feeMinor > 0 ? (row.feeMinor / 100).toFixed(2) : "");
  const rate = typedRate(row.paidMinor, received);
  const who = `${row.recipient ?? "no name"}, ${formatDate(row.sentOn)}`;
  const invalid = error ? { "aria-invalid": true, "aria-describedby": `problem-${row.id}` } : {};
  return (
    <li className={`grid grid-cols-2 items-center gap-x-4 gap-y-2 px-4 py-3 text-sm sm:px-5 ${columns}`}>
      <div className="min-w-0">
        <p className="truncate font-medium">{row.recipient ?? "No name"}</p>
        <p className="mt-0.5 text-xs text-muted">{formatDate(row.sentOn)}</p>
      </div>
      <p className="text-right tabular-nums">{formatMoney(row.paidMinor)}</p>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted md:sr-only">Fee (£)</span>
        <Input name={`fee:${row.id}`} data-column="fee" value={fee} onChange={(e) => setFee(e.target.value)} onKeyDown={nextRow} inputMode="decimal" autoComplete="off" placeholder="0.00" aria-label={`Fee in pounds, ${who}`} className="w-full text-right tabular-nums" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted md:sr-only">Received (Rs)</span>
        <Input name={`received:${row.id}`} data-column="received" value={received} onChange={(e) => setReceived(e.target.value)} onKeyDown={nextRow} inputMode="decimal" autoComplete="off" aria-label={`Rupees received, ${who}`} {...invalid} className="w-full text-right tabular-nums" />
      </label>
      <p className="col-span-2 text-right text-xs text-muted tabular-nums md:col-span-1">
        <span className="md:hidden">Rupees to £1: </span>
        {rate === null ? "–" : rate.toFixed(2)}
      </p>
      {error && (
        <p id={`problem-${row.id}`} className="col-span-full text-xs text-negative">
          {error}
        </p>
      )}
    </li>
  );
}

/** One row per transfer and one Save. Rows saved leave the list; the rest keep what you typed. */
export function FillRupeesForm({ rows }: { rows: FillRow[] }) {
  const [state, action, pending] = useActionState<FillState, FormData>(saveRupees, null);
  const problems = state && !state.ok ? state.rows : undefined;
  const years = [...new Set(rows.map((r) => r.sentOn.slice(0, 4)))];
  return (
    <form action={action}>
      {rows.length > 0 && (
        <div className={`overflow-hidden ${cardClass}`}>
          <div className={`hidden gap-x-4 px-5 py-2 text-xs text-muted md:grid ${columns}`} aria-hidden>
            <span>Sent to</span>
            <span className="text-right">You paid</span>
            <span className="text-right">Fee (£)</span>
            <span className="text-right">Received (Rs)</span>
            <span className="text-right">Rupees to £1</span>
          </div>
          {years.map((year) => {
            const items = rows.filter((r) => r.sentOn.startsWith(year));
            return (
              <LedgerSection key={year} id={`fill-${year}`} title={year} totalLabel="To fill in" total={transfers(items.length)}>
                {items.map((r) => (
                  <Row key={r.id} row={r} error={problems?.[r.id]} />
                ))}
              </LedgerSection>
            );
          })}
        </div>
      )}
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${rows.length > 0 ? "sticky bottom-0 border-t border-line bg-page py-3" : "mb-4"}`}>
        {rows.length > 0 && (
          <Button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Save"}
          </Button>
        )}
        {state ? (
          <Notice tone={state.ok ? "success" : "error"} plain>
            {state.ok ? state.message : state.error}
          </Notice>
        ) : (
          <p className="text-sm text-muted">Rows left empty stay on this list.<span className="hidden md:inline"> Enter moves to the next row.</span></p>
        )}
      </div>
    </form>
  );
}
