"use client";

import { CheckCircle2, FileUp } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { Button, FileInput, Notice, Select } from "@/components/ui";
import { IMPORT_ACCOUNT_CHOICES } from "@/domain/importing";
import { importCsv, type ImportState } from "../server/actions";

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importCsv, null);

  return (
    <div className="space-y-4">
      <form action={action} className="flex flex-wrap items-center gap-3">
        <FileInput
          name="file"
          accept=".csv,text/csv"
          required
        />
        <label className="flex items-center gap-2 text-sm">
          <span className="text-secondary">Account</span>
          <Select name="account" defaultValue="">
            <option value="">Detect from file</option>
            {IMPORT_ACCOUNT_CHOICES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </label>
        <Button type="submit" disabled={pending}>
          <FileUp className="size-4" />
          {pending ? "Importing..." : "Import"}
        </Button>
      </form>

      {state && !state.ok && (
        <Notice tone="error">
          {state.error}
        </Notice>
      )}

      {state?.ok && (
        <div role="status" className="rounded-lg bg-positive-soft p-4 text-sm text-positive">
          <p className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="size-4" />
            {state.summary.status === "already_imported"
              ? `${state.fileName} was already imported. Nothing changed.`
              : `${state.summary.inserted} new transaction${state.summary.inserted === 1 ? "" : "s"} added to ${state.summary.account}.`}
          </p>
          <ul className="mt-2 space-y-1 pl-6 text-positive">
            <li>Detected format: {state.summary.format}</li>
            {state.summary.status === "imported" && state.summary.duplicates > 0 && (
              <li>{state.summary.duplicates} already stored from an earlier import, skipped</li>
            )}
            {state.summary.countriesAdded > 0 && (
              <li>
                Added the country to {state.summary.countriesAdded} earlier transaction{state.summary.countriesAdded === 1 ? "" : "s"}, for
                trips
              </li>
            )}
            {state.summary.skipped.length > 0 && (
              <li>
                {state.summary.skipped.length} row{state.summary.skipped.length === 1 ? "" : "s"} could not be read:{" "}
                {state.summary.skipped
                  .slice(0, 5)
                  .map((s) => `line ${s.line} (${s.reason})`)
                  .join(", ")}
                {state.summary.skipped.length > 5 ? ", ..." : ""}
              </li>
            )}
          </ul>
          <Link href="/transactions" className="mt-3 inline-block pl-6 font-medium underline">
            View transactions
          </Link>
        </div>
      )}
    </div>
  );
}
