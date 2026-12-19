import Link from "next/link";
import { buttonClass, Notice } from "@/components/ui";
import type { ImportSummary } from "@/domain/importing";

const SKIPPED_SHOWN = 5;
const n = (count: number) => count.toLocaleString("en-GB");

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-secondary">{label}</dt>
      <dd className="min-w-0 text-right wrap-anywhere tabular-nums">{children}</dd>
    </div>
  );
}

/** What an import did: how many rows were new, already here, or unreadable, and what the file was taken for. */
export function ImportResult({ summary: s, fileName }: { summary: ImportSummary; fileName: string }) {
  const again = s.status === "already_imported";
  return (
    <div>
      <Notice tone="success">
        <span className="font-medium">
          {again
            ? "You already imported this file. Nothing was added."
            : s.inserted === 0
              ? `Nothing new for ${s.account}`
              : `${n(s.inserted)} new transaction${s.inserted === 1 ? "" : "s"} added to ${s.account}`}
        </span>
      </Notice>
      <dl className="mt-3 divide-y divide-line text-sm">
        <Line label="File">{fileName}</Line>
        <Line label="Read as">{s.format}</Line>
        <Line label="Account">{s.account}</Line>
        {s.duplicates > 0 && <Line label="Already here, skipped">{n(s.duplicates)}</Line>}
        {s.countriesAdded > 0 && <Line label="Earlier ones given a country, for Trips">{n(s.countriesAdded)}</Line>}
        {s.skipped.length > 0 && <Line label="Rows that couldn't be read">{n(s.skipped.length)}</Line>}
      </dl>
      {s.skipped.length > 0 && (
        <ul className="rounded-lg bg-raised p-3 text-sm text-secondary">
          {s.skipped.slice(0, SKIPPED_SHOWN).map((row) => (
            <li key={row.line}>
              Line {row.line}: {row.reason}
            </li>
          ))}
          {s.skipped.length > SKIPPED_SHOWN && <li>and {n(s.skipped.length - SKIPPED_SHOWN)} more</li>}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/transactions" className={buttonClass({ variant: "secondary" })}>
          View transactions
        </Link>
        {s.inserted > 0 && (
          <Link href="/review" className={buttonClass({ variant: "quiet" })}>
            Review categories
          </Link>
        )}
      </div>
    </div>
  );
}
