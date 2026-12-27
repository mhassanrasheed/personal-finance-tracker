import type {
  ConsentInfo,
  FetchedTransactions,
  FetchWindow,
  ProviderAccount,
  ProviderAdapter,
  ProviderBalance,
  ProviderCredentials,
  ProviderPot,
  ProviderTransaction,
} from "@/domain/ports/provider-adapter";
import { type FetchLike, getJson } from "../http";
import type { MonzoConfig } from "./monzo-config";
import { refreshMonzoToken } from "./monzo-oauth";

/**
 * Monzo, read-only, via the Monzo Developer API (developers.monzo.com) with a confidential OAuth client.
 * Access starts only after the person approves it in the Monzo app. Full history is available for
 * 5 minutes after that; later requests may reach back at most 90 days.
 */
export const MONZO_API = "https://api.monzo.com";
const PAGE = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Stay inside Monzo's 90-day limit, with a day to spare for clock differences. */
const RECENT_DAYS = 89;
const FULL_HISTORY_MS = 4 * 60 * 1000;

interface MonzoAccount {
  id: string;
  closed?: boolean;
  type?: string;
  currency?: string;
  account_number?: string;
  sort_code?: string;
}
interface MonzoPot {
  id: string;
  name?: string;
  balance: number;
  currency?: string;
  goal_amount?: number | null;
  deleted?: boolean;
}
interface MonzoTransaction {
  id: string;
  created: string;
  amount: number;
  currency: string;
  local_amount?: number;
  local_currency?: string;
  description?: string;
  settled?: string;
  decline_reason?: string;
  category?: string;
  scheme?: string;
  merchant?: { name?: string; address?: { country?: string } } | string | null;
  counterparty?: { name?: string } & Record<string, unknown>;
  [key: string]: unknown;
}

/** Our account type for a Monzo account type, or null for ones we don't track (prepaid, closed products). */
export function monzoAccountKind(type: string | undefined): Pick<ProviderAccount, "type" | "isLiability" | "displayName"> | null {
  if (!type) return null;
  if (type.includes("flex")) return { type: "flex", isLiability: true, displayName: "Monzo Flex" };
  if (type === "uk_retail") return { type: "current", isLiability: false, displayName: "Monzo" };
  if (type === "uk_retail_joint") return { type: "current", isLiability: false, displayName: "Monzo Joint" };
  return null;
}

export class MonzoAdapter implements ProviderAdapter {
  readonly integration = "monzo_api" as const;

  constructor(
    private readonly config: MonzoConfig,
    private readonly fetchFn: FetchLike = fetch,
    private readonly base = MONZO_API,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private get<T>(path: string, creds: ProviderCredentials): Promise<T> {
    return getJson<T>(this.fetchFn, "Monzo", `${this.base}${path}`, creds.accessToken, this.now);
  }

  async listAccounts(creds: ProviderCredentials): Promise<ProviderAccount[]> {
    const { accounts } = await this.get<{ accounts: MonzoAccount[] }>("/accounts", creds);
    return accounts.flatMap((a) => {
      const kind = a.closed ? null : monzoAccountKind(a.type);
      if (!kind) return [];
      return [
        {
          externalId: a.id,
          currency: a.currency ?? "GBP",
          ...kind,
          // Only the last four digits are kept, to recognise transfers between your own accounts.
          ...(a.account_number && { accountNumberLast4: a.account_number.slice(-4) }),
          ...(a.sort_code && { sortCode: a.sort_code }),
        },
      ];
    });
  }

  async fetchBalances(creds: ProviderCredentials, accountExternalIds: string[]): Promise<ProviderBalance[]> {
    const asOf = this.now();
    const out: ProviderBalance[] = [];
    for (const id of accountExternalIds) {
      const b = await this.get<{ balance: number; currency: string }>(`/balance?${new URLSearchParams({ account_id: id })}`, creds);
      out.push({ accountExternalId: id, asOf, currentMinor: b.balance, currency: b.currency });
    }
    return out;
  }

  async fetchPots(creds: ProviderCredentials, accountExternalIds: string[]): Promise<ProviderPot[]> {
    const out: ProviderPot[] = [];
    for (const id of accountExternalIds) {
      const { pots } = await this.get<{ pots: MonzoPot[] }>(`/pots?${new URLSearchParams({ current_account_id: id })}`, creds);
      for (const p of pots) {
        out.push({
          accountExternalId: id,
          externalId: p.id,
          name: p.name?.trim() || "Pot",
          balanceMinor: p.balance,
          ...(typeof p.goal_amount === "number" && p.goal_amount > 0 && { goalMinor: p.goal_amount }),
          currency: p.currency ?? "GBP",
          closed: Boolean(p.deleted),
        });
      }
    }
    return out;
  }

  /** The earliest date Monzo will serve right now. */
  earliestAllowed(creds: ProviderCredentials): Date | null {
    const authorisedAt = Date.parse(creds.extra?.authorisedAt ?? "");
    const now = this.now().getTime();
    if (Number.isFinite(authorisedAt) && now - authorisedAt < FULL_HISTORY_MS) return null;
    return new Date(now - RECENT_DAYS * DAY_MS);
  }

  async fetchTransactions(creds: ProviderCredentials, accountExternalId: string, window: FetchWindow): Promise<FetchedTransactions> {
    const floor = this.earliestAllowed(creds);
    const since = floor && window.since < floor ? floor : window.since;
    const before = (window.until ?? this.now()).toISOString();
    const out: ProviderTransaction[] = [];
    let cursor = since.toISOString();
    for (;;) {
      const q = new URLSearchParams({ account_id: accountExternalId, since: cursor, before, limit: String(PAGE) });
      q.append("expand[]", "merchant");
      const { transactions } = await this.get<{ transactions: MonzoTransaction[] }>(`/transactions?${q}`, creds);
      for (const t of transactions) out.push(...toTransaction(accountExternalId, t));
      if (transactions.length < PAGE) break;
      cursor = transactions[transactions.length - 1]!.id; // Monzo pages forward from an object id
    }
    return { transactions: out, completeFrom: since };
  }

  async consentStatus(creds: ProviderCredentials): Promise<ConsentInfo> {
    await this.get("/accounts", creds);
    return { status: "active", ...(creds.expiresAt && { expiresAt: creds.expiresAt }) };
  }

  refresh(creds: ProviderCredentials): Promise<ProviderCredentials> {
    return refreshMonzoToken(this.config, creds, this.fetchFn, this.now());
  }
}

/** Drops fields that identify other people or places (counterparty account numbers, addresses). */
function trimRaw(t: MonzoTransaction): Record<string, unknown> {
  const { counterparty, merchant, ...rest } = t;
  return {
    ...rest,
    ...(counterparty && { counterparty: { name: counterparty.name } }),
    // Of the merchant's address only the country is kept (for trips).
    ...(merchant && {
      merchant:
        typeof merchant === "string"
          ? merchant
          : { name: merchant.name, ...(merchant.address?.country && { address: { country: merchant.address.country } }) },
    }),
  };
}

function toTransaction(accountExternalId: string, t: MonzoTransaction): ProviderTransaction[] {
  if (t.decline_reason) return [];
  const merchantName = typeof t.merchant === "object" && t.merchant?.name?.trim() ? t.merchant.name.trim() : undefined;
  const merchantCountry = typeof t.merchant === "object" ? t.merchant?.address?.country?.trim() || undefined : undefined;
  const counterparty = t.counterparty?.name?.trim() || undefined;
  const foreign = t.local_currency && t.local_currency !== t.currency && typeof t.local_amount === "number";
  return [
    {
      accountExternalId,
      externalId: t.id,
      status: t.settled ? "booked" : "pending",
      occurredAt: new Date(t.created),
      amountMinor: t.amount,
      currency: t.currency,
      ...(foreign && { originalAmountMinor: t.local_amount, originalCurrency: t.local_currency }),
      description: merchantName || counterparty || t.description?.trim() || "Monzo transaction",
      ...(counterparty && { counterparty }),
      ...(merchantName && { merchantName }),
      ...(t.category && { providerCategory: t.category }),
      ...(merchantCountry && { merchantCountry }),
      ...(t.scheme && { scheme: t.scheme }),
      raw: trimRaw(t),
    },
  ];
}
