"use client";

import { useState } from "react";
import { formatMoney } from "@/components/ui";
import { effectiveRateOf, type Remittance, totalPaidMinor } from "@/domain/remittances";
import { ChangePurpose } from "./change-purpose";
import { DeleteRemittanceButton } from "./delete-remittance-button";
import { EditTransferForm } from "./edit-transfer-form";
import { formatDate, formatRupees } from "./format";

/** One transfer: who and how much, then what for and the rupees, then the small print. */
export function TransferRow({ transfer: r }: { transfer: Remittance }) {
  const [editing, setEditing] = useState(false);
  const effective = effectiveRateOf(r);
  const rate = effective !== null && `rate ${effective.toFixed(2)}`;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5 md:grid-cols-[minmax(0,1fr)_13rem_10rem_7rem]">
      <div className="min-w-0">
        <p className="truncate font-medium">
          {r.recipientName ?? "No name"}
          {r.refunded && <span className="font-normal text-muted"> · came back</span>}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {formatDate(r.sentOn)} · {r.fundingAccount ? `from ${r.fundingAccount}` : "no bank payment linked"}
          {rate && <span className="md:hidden"> · {rate}</span>}
        </p>
      </div>
      <div className="text-right whitespace-nowrap tabular-nums md:order-last">
        <p>{formatMoney(totalPaidMinor(r))}</p>
        <p className="mt-0.5 text-xs text-muted">{r.receiveAmountMinor !== null ? formatRupees(r.receiveAmountMinor) : "No rupees entered"}</p>
      </div>
      {/* Open on a phone, the form takes the whole width. */}
      <div className="min-w-0 has-[[open]]:col-span-full md:has-[[open]]:col-span-1">
        <ChangePurpose remittanceId={r.id} purpose={r.purpose} recipient={r.recipientName} />
      </div>
      <div className="col-start-2 flex items-baseline justify-end gap-3 text-xs text-muted md:col-start-auto md:block">
        <p className="tabular-nums">
          Fee {formatMoney(r.feeMinor)}
          {rate && <span className="hidden md:inline"> · {rate}</span>}
        </p>
        <div className="flex gap-3">
          <button type="button" onClick={() => setEditing(!editing)} aria-expanded={editing} className="text-xs text-accent hover:underline">
            Edit
          </button>
          <DeleteRemittanceButton id={r.id} />
        </div>
      </div>
      {editing && (
        <div className="col-span-full md:order-last">
          <EditTransferForm transfer={r} onClose={() => setEditing(false)} />
        </div>
      )}
    </li>
  );
}
