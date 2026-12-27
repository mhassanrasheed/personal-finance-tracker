import { cardClass, formatMoney } from "@/components/ui";
import type { LoanSuggestion } from "@/domain/loans";
import type { LoanType } from "@/domain/model/values";
import { loadPossibleRepayments } from "../server/queries";
import { formatDate } from "./format";
import { ConfirmSuggestion, DismissSuggestion } from "./suggestion-forms";

const SHOWN = 30;

const settleUpLabel = (type: LoanType, name: string) => (type === "repaying" ? `Yes, I paid ${name} back` : `Yes, ${name} paid me back`);
/** The likely answer first. */
const typesFor = (likely: LoanType): LoanType[] => {
  const pair: LoanType[] = likely === "lent" || likely === "repaying" ? ["lent", "repaying"] : ["paid_back", "borrowed"];
  return [likely, ...pair.filter((t) => t !== likely)];
};

function why({ reason, payment, options }: LoanSuggestion): string {
  if (reason === "known_person") return `${options[0]!.personName} is on your Loans page.`;
  const names = options.map((o) => o.personName).join(" or ");
  return payment.amountMinor < 0
    ? `Splitwise says you paid ${names} back this amount around then.`
    : `Splitwise says ${names} paid you back this amount around then.`;
}

/** Payments that may be loans or repayments, for the Review page. Nothing changes until you say. */
export async function PossibleRepayments() {
  const suggestions = await loadPossibleRepayments();
  if (suggestions.length === 0) return null;
  return (
    <section>
      <h2 className="mb-1 text-base font-medium">Possible repayments</h2>
      <p className="mb-3 max-w-2xl text-sm text-muted">
        Your share of a bill a friend paid already counts as spending, so paying them back shouldn&rsquo;t count again. Saying yes
        files the payment under Loans, and the app remembers the name on it as theirs.
      </p>
      <ul className={`divide-y divide-line text-sm ${cardClass}`}>
        {suggestions.slice(0, SHOWN).map((s) => (
          <li key={s.payment.id} className="p-4 sm:px-5">
            <div className="flex items-baseline justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium break-words">{s.payment.name}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {formatDate(s.payment.date)} · {s.payment.account}
                </p>
                <p className="mt-1 text-xs text-secondary">{why(s)}</p>
              </div>
              <span className="shrink-0 tabular-nums">{formatMoney(s.payment.amountMinor, s.payment.currency)}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {s.options.map((o) =>
                s.reason === "settle_up" ? (
                  <ConfirmSuggestion key={o.personId} paymentId={s.payment.id} personId={o.personId} types={[o.type]} label={settleUpLabel(o.type, o.personName)} />
                ) : (
                  <ConfirmSuggestion key={o.personId} paymentId={s.payment.id} personId={o.personId} types={typesFor(o.type)} label="File under Loans" />
                ),
              )}
              {s.payment.needsReview ? (
                <span className="text-xs text-muted">If not, pick its category above.</span>
              ) : (
                <DismissSuggestion paymentId={s.payment.id} />
              )}
            </div>
          </li>
        ))}
      </ul>
      {suggestions.length > SHOWN && <p className="mt-3 text-xs text-muted">Showing {SHOWN} of {suggestions.length}.</p>}
    </section>
  );
}
