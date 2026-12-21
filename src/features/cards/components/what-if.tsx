"use client";

import { useId, useState } from "react";
import { formatMoney, Input } from "@/components/ui";
import { forecast } from "@/domain/cards";
import { parseMoneyToMinor } from "@/domain/importing/money";
import { forecastText } from "./labels";

/** Try a monthly repayment: when the card would be cleared, with and without new spending. Nothing is saved. */
export function WhatIf({ owedMinor, newSpendingMinor, from, currency }: { owedMinor: number; newSpendingMinor: number; from: string; currency: string }) {
  const id = useId();
  const [value, setValue] = useState("");
  const pay = parseMoneyToMinor(value.trim() || undefined);
  const valid = pay !== null && pay > 0;
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm text-secondary">
        If I pay a month
      </label>
      <Input id={id} inputMode="decimal" placeholder="e.g. 300" value={value} onChange={(e) => setValue(e.target.value)} className="w-full sm:w-48" />
      <div aria-live="polite" className="text-sm">
        {valid && (
          <ul className="space-y-1">
            {newSpendingMinor > 0 && (
              <li>
                {forecastText(forecast(owedMinor, pay, newSpendingMinor, from))}
                <span className="text-muted"> while spending about {formatMoney(newSpendingMinor, currency)} a month on it</span>
              </li>
            )}
            <li>
              {forecastText(forecast(owedMinor, pay, 0, from))}
              <span className="text-muted"> if you stop using it</span>
            </li>
          </ul>
        )}
      </div>
    </div>
  );
}
