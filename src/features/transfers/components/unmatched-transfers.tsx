import { cardClass, formatMoney } from "@/components/ui";
import { KIND_LABELS } from "@/domain/transactions";
import { loadUnmatchedTransfers } from "../server/queries";
import { TransferAction } from "./transfer-action";

const SHOWN = 30;
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));

/** Transfers between your accounts that the app couldn't pair, with likely partners to link by hand. */
export async function UnmatchedTransfers() {
  const { unmatched, recent } = await loadUnmatchedTransfers();
  if (unmatched.length === 0 && recent.length === 0) return null;

  return (
    <section>
      <h2 className="mb-1 text-base font-medium">Transfers with no other side</h2>
      <p className="mb-3 max-w-2xl text-sm text-muted">
        Money moved between your accounts where the app couldn&rsquo;t find the matching payment. Link the right one, or say the
        other account isn&rsquo;t tracked here. Linked transfers never count as spending.
      </p>
      {unmatched.length === 0 ? (
        <p className="mb-4 text-sm text-muted">Every transfer has its other side.</p>
      ) : (
        <ul className={`mb-4 divide-y divide-line text-sm ${cardClass}`}>
          {unmatched.slice(0, SHOWN).map(({ row, suggestions }) => (
            <li key={row.id} className="p-4 sm:px-5">
              <div className="flex items-baseline justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium break-words">{row.description}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {formatDate(row.localDate)} · {row.accountName} · {KIND_LABELS[row.kind]}
                  </p>
                </div>
                <span className="shrink-0 tabular-nums">{formatMoney(row.amountMinor, row.currency)}</span>
              </div>
              <div className="mt-3 space-y-2">
                {suggestions.length === 0 && <p className="text-xs text-muted">No payment of the same amount the other way within 10 days.</p>}
                {suggestions.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 text-xs">
                    <TransferAction action="link" fields={{ a: row.id, b: s.id }} label="Link" />
                    <span className="min-w-0 text-secondary">
                      {formatDate(s.localDate)} · {s.accountName} · {s.description} · {formatMoney(s.amountMinor, s.currency)}
                    </span>
                  </div>
                ))}
                <TransferAction action="untracked" fields={{ a: row.id }} label="Other side isn't tracked here" quiet />
              </div>
            </li>
          ))}
        </ul>
      )}
      {unmatched.length > SHOWN && <p className="mb-4 text-xs text-muted">Showing {SHOWN} of {unmatched.length}.</p>}
      {recent.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted">Links you made ({recent.length})</summary>
          <ul className="mt-2 space-y-1">
            {recent.map((l) => (
              <li key={l.linkId} className="flex flex-wrap items-center gap-2 text-xs text-secondary">
                <TransferAction action="unlink" fields={{ link: l.linkId }} label="Unlink" />
                {formatDate(l.localDate)} · {formatMoney(l.amountMinor, l.currency)} · {l.fromAccount} → {l.toAccount ?? "an account not tracked here"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
