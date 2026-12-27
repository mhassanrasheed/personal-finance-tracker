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
  TxStatus,
} from "@/domain/ports/provider-adapter";
import { PotsUnavailableError, ReauthRequiredError } from "@/domain/ports/provider-adapter";
import { type FetchLike, getJson } from "../http";

/**
 * Starling Bank, read-only, with a personal access token from developer.starlingbank.com.
 * Docs: https://developer.starlingbank.com/docs. Limits: 5 requests a second, 1,000 a day;
 * a feed query may span at most about 180 days, so longer windows are split.
 */
export const STARLING_API = "https://api.starlingbank.com/api/v2";
/** The permissions the token needs. Starling can't add permissions to an existing token. */
export const STARLING_SCOPES = ["account:read", "account-list:read", "account-identifier:read", "balance:read", "transaction:read", "savings-goal:read"];
/** Needed for spaces only; a token without it still syncs everything else. */
export const STARLING_SPACES_SCOPE = "savings-goal:read";
const MAX_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

interface Money {
  currency: string;
  minorUnits: number;
}
interface StarlingAccount {
  accountUid: string;
  accountType: string;
  defaultCategory: string;
  currency: string;
  name: string;
}
interface StarlingSavingsGoal {
  savingsGoalUid: string;
  name?: string;
  target?: Money;
  totalSaved: Money;
  state?: string;
}
interface StarlingFeedItem {
  feedItemUid: string;
  amount: Money;
  sourceAmount?: Money;
  direction: "IN" | "OUT";
  status: string;
  transactionTime: string;
  settlementTime?: string;
  source?: string;
  counterPartyName?: string;
  reference?: string;
  spendingCategory?: string;
  /** Country where the payment was made, e.g. "GB". */
  country?: string;
}

const PENDING = new Set(["PENDING", "RETRYING"]);
const BOOKED = new Set(["SETTLED", "REFUNDED"]);

/** Maps a feed status to ours, or null for items that never moved money (declined, card checks, cancelled). */
export function starlingStatus(item: Pick<StarlingFeedItem, "status" | "settlementTime">): TxStatus | null {
  if (PENDING.has(item.status)) return "pending";
  if (BOOKED.has(item.status)) return "booked";
  if (item.status === "REVERSED" && item.settlementTime) return "booked";
  return null;
}

export class StarlingAdapter implements ProviderAdapter {
  readonly integration = "starling_pat" as const;
  /** Feed category per account, remembered from listAccounts during one sync. */
  private readonly categories = new Map<string, string>();

  constructor(
    private readonly fetchFn: FetchLike = fetch,
    private readonly base = STARLING_API,
  ) {}

  private get<T>(path: string, creds: ProviderCredentials): Promise<T> {
    return getJson<T>(this.fetchFn, "Starling", `${this.base}${path}`, creds.accessToken);
  }

  async listAccounts(creds: ProviderCredentials): Promise<ProviderAccount[]> {
    const { accounts } = await this.get<{ accounts: StarlingAccount[] }>("/accounts", creds);
    const result: ProviderAccount[] = [];
    for (const a of accounts) {
      this.categories.set(a.accountUid, a.defaultCategory);
      const ids = await this.get<{ accountIdentifier?: string; bankIdentifier?: string }>(
        `/accounts/${encodeURIComponent(a.accountUid)}/identifiers`,
        creds,
      );
      result.push({
        externalId: a.accountUid,
        type: a.accountType === "SAVINGS" ? "savings" : "current",
        currency: a.currency,
        displayName: a.name ? `Starling ${a.name}` : "Starling",
        isLiability: false,
        // Only the last four digits are kept, to recognise transfers between your own accounts.
        accountNumberLast4: ids.accountIdentifier?.slice(-4),
        sortCode: ids.bankIdentifier,
      });
    }
    return result;
  }

  async fetchBalances(creds: ProviderCredentials, accountExternalIds: string[]): Promise<ProviderBalance[]> {
    const asOf = new Date();
    const out: ProviderBalance[] = [];
    for (const id of accountExternalIds) {
      const b = await this.get<{ clearedBalance: Money; effectiveBalance?: Money }>(
        `/accounts/${encodeURIComponent(id)}/balance`,
        creds,
      );
      out.push({
        accountExternalId: id,
        asOf,
        currentMinor: b.clearedBalance.minorUnits,
        availableMinor: b.effectiveBalance?.minorUnits,
        currency: b.clearedBalance.currency,
      });
    }
    return out;
  }

  async fetchTransactions(creds: ProviderCredentials, accountExternalId: string, window: FetchWindow): Promise<FetchedTransactions> {
    let category = this.categories.get(accountExternalId);
    if (!category) {
      await this.listAccounts(creds);
      category = this.categories.get(accountExternalId);
      if (!category) return { transactions: [], completeFrom: null };
    }
    const until = window.until ?? new Date();
    const items: StarlingFeedItem[] = [];
    for (let from = window.since.getTime(); from < until.getTime(); from += MAX_WINDOW_DAYS * DAY_MS) {
      const to = Math.min(from + MAX_WINDOW_DAYS * DAY_MS, until.getTime());
      const q = new URLSearchParams({
        minTransactionTimestamp: new Date(from).toISOString(),
        maxTransactionTimestamp: new Date(to).toISOString(),
      });
      const page = await this.get<{ feedItems: StarlingFeedItem[] }>(
        `/feed/account/${encodeURIComponent(accountExternalId)}/category/${encodeURIComponent(category)}/transactions-between?${q}`,
        creds,
      );
      items.push(...page.feedItems);
    }
    return { transactions: items.flatMap((item) => toTransaction(accountExternalId, item)), completeFrom: window.since };
  }

  /** Spaces (savings goals). A token without savings-goal:read can't see them; that alone isn't a reason to reconnect. */
  async fetchPots(creds: ProviderCredentials, accountExternalIds: string[]): Promise<ProviderPot[]> {
    const out: ProviderPot[] = [];
    for (const id of accountExternalIds) {
      let goals: StarlingSavingsGoal[];
      try {
        ({ savingsGoalList: goals } = await this.get<{ savingsGoalList: StarlingSavingsGoal[] }>(`/account/${encodeURIComponent(id)}/savings-goals`, creds));
      } catch (e) {
        if (e instanceof ReauthRequiredError && e.message.includes("permission")) {
          throw new PotsUnavailableError(`Starling spaces need the ${STARLING_SPACES_SCOPE} permission on your access token.`);
        }
        throw e;
      }
      for (const g of goals ?? []) {
        out.push({
          accountExternalId: id,
          externalId: g.savingsGoalUid,
          name: g.name?.trim() || "Space",
          balanceMinor: g.totalSaved.minorUnits,
          ...(g.target && g.target.minorUnits > 0 && { goalMinor: g.target.minorUnits }),
          currency: g.totalSaved.currency,
          closed: Boolean(g.state && g.state !== "ACTIVE"),
        });
      }
    }
    return out;
  }

  async consentStatus(creds: ProviderCredentials): Promise<ConsentInfo> {
    // Personal access tokens don't expire; a call that succeeds means it still works.
    await this.get("/accounts", creds);
    return { status: "active" };
  }
}

function toTransaction(accountExternalId: string, item: StarlingFeedItem): ProviderTransaction[] {
  const status = starlingStatus(item);
  if (!status) return [];
  const sign = item.direction === "OUT" ? -1 : 1;
  const foreign = item.sourceAmount && item.sourceAmount.currency !== item.amount.currency;
  const description = item.counterPartyName?.trim() || item.reference?.trim() || "Starling transaction";
  return [
    {
      accountExternalId,
      externalId: item.feedItemUid,
      status,
      occurredAt: new Date(item.transactionTime),
      amountMinor: sign * item.amount.minorUnits,
      currency: item.amount.currency,
      ...(foreign && { originalAmountMinor: sign * item.sourceAmount!.minorUnits, originalCurrency: item.sourceAmount!.currency }),
      description,
      counterparty: item.counterPartyName?.trim() || undefined,
      providerCategory: item.spendingCategory,
      ...(item.country && { merchantCountry: item.country }),
      scheme: item.source,
      raw: item,
    },
  ];
}
