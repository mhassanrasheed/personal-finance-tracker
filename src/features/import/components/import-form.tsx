"use client";

import { startTransition, useActionState, useState } from "react";
import { Button, Field, Notice, Select } from "@/components/ui";
import { IMPORT_ACCOUNT_CHOICES } from "@/domain/importing";
import { importCsv, type ImportState } from "../server/actions";
import { FileDrop } from "./file-drop";
import { ImportResult } from "./import-result";

export function ImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [account, setAccount] = useState("");
  const [state, action, pending] = useActionState<ImportState, FormData>(async (previous, form) => {
    const result = await importCsv(previous, form);
    // After an error the file stays, so you can pick another account and try again.
    if (result?.ok) {
      setFile(null);
      setAccount("");
    }
    return result;
  }, null);

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!file) return;
          const form = new FormData();
          form.set("file", file);
          form.set("account", account);
          startTransition(() => action(form));
        }}
        className="space-y-4"
      >
        <FileDrop file={file} onChange={setFile} disabled={pending} />
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Bank and account" className="w-full sm:w-64">
            <Select value={account} onChange={(e) => setAccount(e.target.value)} disabled={pending}>
              <option value="">Work it out from the file</option>
              {IMPORT_ACCOUNT_CHOICES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" disabled={pending || !file} className="w-full sm:w-auto">
            {pending ? "Importing..." : "Import"}
          </Button>
        </div>
      </form>
      {!pending && state && (state.ok ? <ImportResult summary={state.summary} fileName={state.fileName} /> : <Notice tone="error">{state.error}</Notice>)}
    </div>
  );
}
