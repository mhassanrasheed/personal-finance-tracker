import { cardClass, formatMoney } from "@/components/ui";
import { KIND_LABELS } from "@/domain/transactions";
import type { LinkSummary, ManualLeg, RejectedSummary, SuggestedTransfer } from "@/domain/transfers";
import { loadTransfersToCheck } from "../server/queries";
import { TransferAction } from "./transfer-action";

const SHOWN = 30;
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));

/** One side of a possible pair. */
function Side({ side }: { side: ManualLeg }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <div className="min-w-0">
        <p className="font-medium break-words">{side.description}</p>
        <p className="mt-0.5 text-xs text-muted">
          {formatDate(side.localDate)} · {side.accountName} · {KIND_LABELS[side.kind]}
        </p>
      </div>
      <span className="shrink-0 tabular-nums">{formatMoney(side.amountMinor, side.currency)}</span>
    </div>
  );
}

/** Pairs that may or may not be one transfer. Nothing changes until you say. */
function SuggestedPairs({ pairs }: { pairs: SuggestedTransfer[] }) {
  if (pairs.length === 0) return null;
  return (
    <section>
      <h2 className="mb-1 text-base font-medium">Possible transfers</h2>
      <p className="mb-3 max-w-2xl text-sm text-muted">
        The same amount left one of your accounts and arrived in another, but nothing says it was the same money. Until you link
        them they count as separate payments.
      </p>
      <ul className={`divide-y divide-line text-sm ${cardClass}`}>
        {pairs.slice(0, SHOWN).map(({ out, inn }) => (
          <li key={`${out.id}:${inn.id}`} className="space-y-3 p-4 sm:px-5">
            <Side side={out} />
            <Side side={inn} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <TransferAction action="link" fields={{ a: out.id, b: inn.id }} label="Same money, link them" />
              <TransferAction action="notATransfer" fields={{ a: out.id, b: inn.id }} label="Not a transfer" quiet />
            </div>
          </li>
        ))}
      </ul>
      {pairs.length > SHOWN && <p className="mt-3 text-xs text-muted">Showing {SHOWN} of {pairs.length}.</p>}
    </section>
  );
}

/** Pairs the app made, folded away, each with an undo. */
function AutomaticPairs({ pairs }: { pairs: LinkSummary[] }) {
  if (pairs.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted">Paired automatically ({pairs.length})</summary>
      <p className="mt-2 max-w-2xl text-xs text-muted">The least certain first. Undo one that wasn&rsquo;t a transfer and both payments are filed again.</p>
      <ul className="mt-2 divide-y divide-line">
        {pairs.map((l) => (
          <li key={l.linkId} className="flex items-start justify-between gap-4 py-2 text-xs text-secondary">
            <span className="min-w-0 break-words">
              {formatDate(l.localDate)} · <span className="tabular-nums">{formatMoney(Math.abs(l.amountMinor), l.currency)}</span> · {l.fromAccount} → {l.toAccount}
              <span className="block text-muted">
                {l.description} → {l.toDescription}
              </span>
            </span>
            <TransferAction action="undoAuto" fields={{ link: l.linkId }} label="Undo" />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Pairs you said no to, folded away, in case you change your mind. */
function RejectedPairs({ pairs }: { pairs: RejectedSummary[] }) {
  if (pairs.length === 0) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted">Pairs you said aren&rsquo;t transfers ({pairs.length})</summary>
      <ul className="mt-2 space-y-1">
        {pairs.map((r) => (
          <li key={`${r.outId}:${r.inId}`} className="flex flex-wrap items-center gap-2 text-xs text-secondary">
            <TransferAction action="link" fields={{ a: r.outId, b: r.inId }} label="Link after all" />
            {formatDate(r.localDate)} · {formatMoney(Math.abs(r.amountMinor), r.currency)} · {r.fromAccount} → {r.toAccount}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Everything about pairing transfers: ones to confirm, ones with no other side, and what was paired already. */
export async function TransfersToCheck() {
  const { unmatched, suggested, recent, automatic, rejected } = await loadTransfersToCheck();
  const history = recent.length + automatic.length + rejected.length > 0;
  if (unmatched.length === 0 && suggested.length === 0 && !history) return null;

  return (
    <>
      <SuggestedPairs pairs={suggested} />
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
                <Side side={row} />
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
        <div className="space-y-2">
          <AutomaticPairs pairs={automatic} />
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
          <RejectedPairs pairs={rejected} />
        </div>
      </section>
    </>
  );
}
