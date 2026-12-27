import { parseMoneyToMinor } from "@/domain/importing";
import type {
  ConsentInfo,
  FetchedTransactions,
  FetchWindow,
  ProviderAccount,
  ProviderAdapter,
  ProviderBalance,
  ProviderCredentials,
  ProviderTransaction,
  TxStatus,
} from "@/domain/ports/provider-adapter";
import { ReauthRequiredError } from "@/domain/ports/provider-adapter";
import type { FetchLike } from "../http";
import { EnableBankingClient } from "./client";
import type { EnableBankingConfig } from "./config";
import { ENABLE_BANKING_BANKS, type EnableBankingBank, isEnableBankingBank } from "./connect";

/**
 * Barclays and American Express through Enable Banking (Open Banking, read-only account information).
 * Consent lasts up to 90 days, then the person reconnects. Without the person present, banks allow
 * about 4 refreshes a day; going over comes back as a rate limit and the next sync catches up.
 */

interface Amount {
  amount: string;
  currency: string;
}
interface EbTransaction {
  entry_reference?: string;
  transaction_id?: string;
  transaction_amount: Amount;
  credit_debit_indicator: "CRDT" | "DBIT";
  status?: string;
  booking_date?: string;
  value_date?: string;
  transaction_date?: string;
  creditor?: { name?: string };
  debtor?: { name?: string };
  remittance_information?: string[];
  bank_transaction_code?: { description?: string; code?: string };
  merchant_category_code?: string;
  [key: string]: unknown;
}
interface StoredAccount {
  uid: string;
  name?: string;
  currency?: string;
  cash_account_type?: string;
  product?: string;
  last4?: string;
}

const BALANCE_PREFERENCE = ["CLBD", "ITBD", "XPCD", "ITAV", "CLAV", "OPBD"];
const PAGE_LIMIT = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Banks may leave out anything older than 90 days without saying so; a day to spare for clock differences. */
const RECENT_DAYS = 89;

/** Our status for an Enable Banking transaction status, or null for ones that never moved money. */
export function enableBankingStatus(status: string | undefined): TxStatus | null {
  if (!status || status === "BOOK") return "booked";
  if (status === "PDNG" || status === "HOLD") return "pending";
  return null; // CNCL, RJCT, SCHD, OTHR
}

function storedAccounts(creds: ProviderCredentials): StoredAccount[] {
  try {
    return JSON.parse(creds.extra?.accounts ?? "[]") as StoredAccount[];
  } catch {
    return [];
  }
}

function bankOf(creds: ProviderCredentials): EnableBankingBank {
  const bank = creds.extra?.bank ?? "";
  if (!isEnableBankingBank(bank)) throw new ReauthRequiredError("Reconnect this bank.");
  return bank;
}

export class EnableBankingAdapter implements ProviderAdapter {
  readonly integration = "enable_banking" as const;
  private readonly client: EnableBankingClient;

  constructor(
    config: EnableBankingConfig,
    fetchFn: FetchLike = fetch,
    base?: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.client = new EnableBankingClient(config, fetchFn, base, now);
  }

  async listAccounts(creds: ProviderCredentials): Promise<ProviderAccount[]> {
    const bank = bankOf(creds);
    const { status } = await this.client.request<{ status?: string }>("GET", `/sessions/${encodeURIComponent(creds.accessToken)}`);
    if (status && status !== "AUTHORIZED") throw new ReauthRequiredError("The bank consent has ended. Reconnect it.");
    return storedAccounts(creds).map((a) => {
      const card = bank === "amex_uk" || a.cash_account_type === "CARD";
      const label = ENABLE_BANKING_BANKS[bank].label;
      return {
        externalId: a.uid,
        type: card ? "credit_card" : a.cash_account_type === "SVGS" ? "savings" : "current",
        currency: a.currency ?? "GBP",
        displayName: a.name?.trim() ? `${label} ${a.name.trim()}` : label,
        isLiability: card,
        ...(a.last4 && (card ? { cardLast4: a.last4 } : { accountNumberLast4: a.last4 })),
      };
    });
  }

  async fetchBalances(creds: ProviderCredentials, accountExternalIds: string[]): Promise<ProviderBalance[]> {
    const asOf = this.now();
    const out: ProviderBalance[] = [];
    for (const uid of accountExternalIds) {
      const { balances } = await this.client.request<{ balances: { balance_amount: Amount; balance_type?: string }[] }>(
        "GET",
        `/accounts/${encodeURIComponent(uid)}/balances`,
      );
      const pick = BALANCE_PREFERENCE.map((t) => balances.find((b) => b.balance_type === t)).find(Boolean) ?? balances[0];
      const minor = pick ? parseMoneyToMinor(pick.balance_amount.amount) : null;
      if (pick && minor !== null) out.push({ accountExternalId: uid, asOf, currentMinor: minor, currency: pick.balance_amount.currency });
    }
    return out;
  }

  async fetchTransactions(_creds: ProviderCredentials, accountExternalId: string, window: FetchWindow): Promise<FetchedTransactions> {
    const out: ProviderTransaction[] = [];
    const reach = new Date(this.now().getTime() - RECENT_DAYS * DAY_MS);
    const completeFrom = window.since < reach ? reach : window.since;
    let continuation: string | undefined;
    for (let page = 0; page < PAGE_LIMIT; page++) {
      const q = new URLSearchParams({ date_from: window.since.toISOString().slice(0, 10) });
      if (window.until) q.set("date_to", window.until.toISOString().slice(0, 10));
      if (continuation) q.set("continuation_key", continuation);
      const res = await this.client.request<{ transactions: EbTransaction[]; continuation_key?: string | null }>(
        "GET",
        `/accounts/${encodeURIComponent(accountExternalId)}/transactions?${q}`,
      );
      for (const t of res.transactions) out.push(...toTransaction(accountExternalId, t));
      continuation = res.continuation_key ?? undefined;
      if (!continuation) return { transactions: out, completeFrom };
    }
    return { transactions: out, completeFrom: null }; // More pages than we read
  }

  async consentStatus(creds: ProviderCredentials): Promise<ConsentInfo> {
    const s = await this.client.request<{ status?: string; access?: { valid_until?: string } }>(
      "GET",
      `/sessions/${encodeURIComponent(creds.accessToken)}`,
    );
    const expiresAt = s.access?.valid_until ? new Date(s.access.valid_until) : creds.expiresAt;
    if (s.status && s.status !== "AUTHORIZED") return { status: s.status === "REVOKED" ? "revoked" : "expired", expiresAt };
    const soon = expiresAt && expiresAt.getTime() - this.now().getTime() < 7 * 86_400_000;
    return { status: soon ? "expiring" : "active", ...(expiresAt && { expiresAt }) };
  }
}

/** Drops the other party's account details; keeps names and the bank's own text. */
function trimRaw(t: EbTransaction): Record<string, unknown> {
  const { creditor_account: _c, debtor_account: _d, creditor, debtor, ...rest } = t;
  return { ...rest, ...(creditor && { creditor: { name: creditor.name } }), ...(debtor && { debtor: { name: debtor.name } }) };
}

function toTransaction(accountExternalId: string, t: EbTransaction): ProviderTransaction[] {
  const status = enableBankingStatus(t.status);
  const magnitude = parseMoneyToMinor(t.transaction_amount?.amount);
  if (!status || magnitude === null) return [];
  const sign = t.credit_debit_indicator === "DBIT" ? -1 : 1;
  const day = t.booking_date ?? t.transaction_date ?? t.value_date;
  if (!day) return [];
  const counterparty = (sign < 0 ? t.creditor?.name : t.debtor?.name)?.trim() || undefined;
  const text = (t.remittance_information ?? []).map((s) => s.trim()).filter(Boolean).join(" ");
  const id = t.entry_reference?.trim() || t.transaction_id?.trim();
  return [
    {
      accountExternalId,
      ...(id && { externalId: id }),
      status,
      occurredAt: new Date(`${t.transaction_date ?? day}T12:00:00Z`),
      ...(status === "booked" && t.booking_date && { bookedOn: t.booking_date }),
      amountMinor: sign * Math.abs(magnitude),
      currency: t.transaction_amount.currency,
      description: counterparty || text || t.bank_transaction_code?.description || "Bank transaction",
      ...(counterparty && { counterparty }),
      ...(t.bank_transaction_code?.code && { scheme: t.bank_transaction_code.code }),
      raw: trimRaw(t),
    },
  ];
}
