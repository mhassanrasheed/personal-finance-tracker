import Link from "next/link";
import { Card, EmptyState, formatMoney, LeadFigure, Notice, PageHeader, SideFigure, SideFigures, SwitchLinks } from "@/components/ui";
import { addDays } from "@/domain/dashboard";
import { MAX_DAYS_AHEAD, type SafeToSpendPageData } from "@/domain/safe-to-spend";
import { loadSafeToSpendPage } from "../server/queries";
import { dayName, dayShort, hrefFor, list, plural } from "./labels";
import { Passbook } from "./passbook";
import { UntilForm } from "./until-form";

const link = "underline underline-offset-4";

/** What makes the figure wrong or incomplete, worst first. */
function Warnings({ data: d }: { data: SafeToSpendPageData }) {
  const stale = d.accounts.filter((a) => a.stale && a.name !== d.unseenPay?.account);
  const short = d.accounts.filter((a) => a.shortMinor > 0);
  return (
    <>
      {d.missing.length > 0 && (
        <Notice tone="warning">
          {list(d.missing.map((m) => m.name))} {d.missing.length === 1 ? "has" : "have"} no balance yet, so the money there isn&apos;t counted
          {d.leftOut.count > 0 && `, and neither ${d.leftOut.count === 1 ? "is" : "are"} ${plural(d.leftOut.count, "payment")} due from it (${formatMoney(d.leftOut.minor)})`}.{" "}
          <Link href="/net-worth#entered" className={link}>
            Enter {d.missing.length === 1 ? "it" : "them"} on Net worth
          </Link>
        </Notice>
      )}
      {d.unseenPay && (
        <Notice tone="warning">
          Pay was expected around {dayShort(d.unseenPay.date)}, but {d.unseenPay.account} isn&apos;t up to date, so that pay and anything paid out since aren&apos;t in this figure.{" "}
          <Link href="/net-worth#entered" className={link}>
            Enter today&apos;s balance
          </Link>{" "}
          or{" "}
          <Link href="/import" className={link}>
            import a new file
          </Link>
        </Notice>
      )}
      {stale.map((a) => (
        <Notice key={a.id} tone="warning">
          {a.name} is only known up to {dayShort(a.knownTo)}. Money in or out since then isn&apos;t in this figure.
        </Notice>
      ))}
      {d.staleCards.map((c) => (
        <Notice key={c.name} tone="warning">
          {c.name} is only known up to {dayShort(c.knownTo)}. Anything spent on it or paid off since then isn&apos;t in this figure.
        </Notice>
      ))}
      {short.map((a) => (
        <Notice key={a.id} tone="warning">
          {a.name} needs {formatMoney(a.shortMinor)} more to cover the {formatMoney(a.dueMinor)} due from it.
        </Notice>
      ))}
    </>
  );
}

function Accounts({ data: d }: { data: SafeToSpendPageData }) {
  return (
    <section>
      <h2 className="pb-2 text-sm font-medium">Where the money is</h2>
      <dl className="text-sm">
        {d.accounts.map((a) => (
          <div key={a.id} className="flex items-baseline justify-between gap-4 border-t border-line py-3">
            <dt className="min-w-0">
              {a.name}
              <span className="mt-0.5 block text-xs text-muted tabular-nums">
                {a.knownTo === d.today ? "Up to date" : `Known up to ${dayShort(a.knownTo)}`}
                {a.dueMinor > 0 && ` · ${formatMoney(a.dueMinor)} due from it`}
              </span>
            </dt>
            <dd className="shrink-0 tabular-nums">{formatMoney(a.balanceMinor)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function NotTakenOff({ data: d }: { data: SafeToSpendPageData }) {
  const money = (minor: number) => <span className="tabular-nums">{formatMoney(minor)}</span>;
  return (
    <section>
      <h2 className="pb-2 text-sm font-medium">Not in this figure</h2>
      <ul className="divide-y divide-line border-t border-line text-sm text-secondary [&>li]:py-3">
        <li>Everyday spending, such as food and travel. That comes out of what is left.</li>
        {d.usual.sentHomeMinor > 0 && <li>Money you send home, usually {money(d.usual.sentHomeMinor)} a month.</li>}
        {d.usual.investedMinor > 0 && <li>Money you invest, usually {money(d.usual.investedMinor)} a month.</li>}
        {d.potsMinor > 0 && (
          <li>
            {money(d.potsMinor)} in your{" "}
            <Link href="/savings" className={link}>
              pots
            </Link>
            , even when a bill is paid from one.
          </li>
        )}
        {d.cardsMode === "repayments" && (
          <li>
            Bills paid by card, and what you will still owe on{" "}
            <Link href="/cards" className={link}>
              cards
            </Link>{" "}
            after the usual repayments.
          </li>
        )}
        {d.toCheck > 0 && (
          <li>
            {plural(d.toCheck, "repeating payment")} you haven&apos;t confirmed.{" "}
            <Link href="/subscriptions" className={link}>
              Check {d.toCheck === 1 ? "it" : "them"}
            </Link>
          </li>
        )}
        {d.late.length > 0 && <li>{list(d.late)}: expected a while ago and never seen.</li>}
      </ul>
    </section>
  );
}

/** What is left to spend until the next payday, once everything due before it is paid. */
export async function SafeToSpendPage({ params }: { params: Record<string, string | string[] | undefined> }) {
  const d = await loadSafeToSpendPage(params);
  const { payday } = d;
  const picked = payday?.picked ? payday.date : null;
  const form = <UntilForm cards={d.cardsMode} picked={picked} first={addDays(d.today, 1)} last={addDays(d.today, MAX_DAYS_AHEAD)} />;
  const partial = d.missing.length > 0 || d.unseenPay !== null;
  const end = payday && (payday.due ? "your pay arrives" : dayName(payday.date));

  return (
    <>
      <PageHeader title="Safe to spend" description="What your current accounts hold, less the bills, subscriptions and card repayments due before you're next paid." />
      {d.accounts.length === 0 && d.missing.length === 0 ? (
        <EmptyState>No current accounts yet. Connect a bank or import a file first.</EmptyState>
      ) : (
        <div className="space-y-4">
          <SwitchLinks
            label="What to take off for cards"
            scroll={false}
            options={[
              { href: hrefFor("repayments", picked), label: "Card repayments due", current: d.cardsMode === "repayments" },
              { href: hrefFor("owed", picked), label: "All you owe on cards", current: d.cardsMode === "owed" },
            ]}
          />
          <Warnings data={d} />

          {!payday ? (
            <Card className="space-y-4 sm:p-6">
              <p className="max-w-2xl text-sm text-secondary">
                No regular pay found yet. It needs two payments filed as Salary in{" "}
                <Link href="/transactions" className={link}>
                  Transactions
                </Link>
                . Until then, pick the day your money has to last until.
              </p>
              {form}
            </Card>
          ) : (
            d.accounts.length > 0 && (
              <>
                <Card className="sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
                    <LeadFigure label={partial ? `Until ${end}, from what is known so far` : `Safe to spend until ${end}`} minor={d.leftMinor}>
                      <p className="mt-2 text-sm text-muted tabular-nums">
                        {d.leftMinor < 0 ? `${formatMoney(d.dueMinor)} is due, more than the ${formatMoney(d.heldMinor)} in your accounts` : `${formatMoney(d.heldMinor)} in your accounts, less ${formatMoney(d.dueMinor)} due before then`}
                      </p>
                    </LeadFigure>
                    <SideFigures>
                      <SideFigure label="A day" value={formatMoney(d.perDayMinor)}>
                        <span className="mt-1 block text-sm text-muted">for {plural(d.days, "day")}, today included</span>
                      </SideFigure>
                      <SideFigure label={picked ? "Lasts until" : "Next pay"} value={payday.due ? "Any day now" : dayName(payday.date)}>
                        <span className="mt-1 block text-sm text-muted">{picked ? "the day you picked" : payday.due ? `expected ${dayShort(payday.date)}` : "from your usual payday"}</span>
                      </SideFigure>
                    </SideFigures>
                  </div>
                  <details open={picked !== null} className="mt-6 border-t border-line pt-4">
                    <summary className="w-fit cursor-pointer text-sm text-secondary hover:text-ink">Use another day</summary>
                    <div className="mt-3">{form}</div>
                  </details>
                </Card>
                <Passbook data={d} lastLabel={`Left until ${end}`} />
              </>
            )
          )}

          <Card className="sm:p-6">
            <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
              {d.accounts.length > 0 && <Accounts data={d} />}
              <NotTakenOff data={d} />
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
