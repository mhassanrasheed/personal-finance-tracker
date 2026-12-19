"use client";

import { CheckCircle2, FileUp, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import { IMPORT_ACCOUNT_CHOICES } from "@/domain/importing";
import { importCsv, type ImportState } from "../server/actions";

export function ImportForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importCsv, null);

  return (
    <div className="space-y-4">
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          name="file"
          accept=".csv,text/csv"
          required
          className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-sm file:font-medium dark:file:bg-zinc-800 dark:file:text-zinc-100"
        />
        <label className="flex items-center gap-2 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Account</span>
          <select
            name="account"
            defaultValue=""
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">Detect from file</option>
            {IMPORT_ACCOUNT_CHOICES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
        >
          <FileUp className="size-4" />
          {pending ? "Importing..." : "Import"}
        </button>
      </form>

      {state && !state.ok && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-4 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      )}

      {state?.ok && (
        <div role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
          <p className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="size-4" />
            {state.summary.status === "already_imported"
              ? `${state.fileName} was already imported. Nothing changed.`
              : `${state.summary.inserted} new transaction${state.summary.inserted === 1 ? "" : "s"} added to ${state.summary.account}.`}
          </p>
          <ul className="mt-2 space-y-1 pl-6 text-emerald-700 dark:text-emerald-400">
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
