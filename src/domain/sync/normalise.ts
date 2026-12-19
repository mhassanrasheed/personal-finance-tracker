import { APP_TIME_ZONE } from "../importing/dates";
import { cleanDescription, dedupKeys } from "../importing/dedup";
import type { ProviderTransaction } from "../ports/provider-adapter";
import { normaliseCountry } from "../trips/country";
import type { SyncTransaction } from "./model";

/** The UK calendar day an instant falls on, e.g. 00:30 BST on 1 June is "2030-06-01". */
export function toLocalDate(instant: Date, timeZone = APP_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(
    instant,
  );
  const get = (t: string) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Turns one account's provider transactions into rows to store.
 * £0 rows (card checks, declined authorisations) are dropped. Rows keep the order the provider gave,
 * which keeps the numbering of look-alike rows stable between syncs.
 */
export function normaliseTransactions(txs: ProviderTransaction[]): SyncTransaction[] {
  const kept = txs.filter((t) => t.amountMinor !== 0);
  const withDates = kept.map((t) => ({ t, localDate: t.bookedOn ?? toLocalDate(t.occurredAt) }));
  const keys = dedupKeys(
    withDates.map(({ t, localDate }) => ({ localDate, amountMinor: t.amountMinor, description: t.description })),
  );
  return withDates.map(({ t, localDate }, i) => {
    const description = cleanDescription(t.merchantName || t.description);
    return {
      externalId: t.externalId?.trim() || null,
      dedupKey: `${t.status}|${keys[i]}`,
      status: t.status,
      occurredAt: t.occurredAt,
      bookedOn: t.bookedOn ?? null,
      localDate,
      amountMinor: t.amountMinor,
      currency: t.currency.toUpperCase(),
      originalAmountMinor: t.originalAmountMinor ?? null,
      originalCurrency: t.originalCurrency?.toUpperCase() ?? null,
      descriptionRaw: t.description,
      description: description || "(no description)",
      counterparty: t.counterparty ?? null,
      providerCategory: t.providerCategory ?? null,
      merchantCountry: normaliseCountry(t.merchantCountry),
      raw: t.raw,
    };
  });
}
