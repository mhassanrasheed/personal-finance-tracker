import { describe, expect, it } from "vitest";
import type { FetchLike } from "../../../src/data/providers/http";
import { ProviderHttpError } from "../../../src/data/providers/http";
import { StarlingAdapter, starlingStatus } from "../../../src/data/providers/starling/starling-adapter";
import { PotsUnavailableError, RateLimitedError, ReauthRequiredError } from "../../../src/domain/ports/provider-adapter";

// Everything below is invented: fake token, fake ids, fake merchants.
const BASE = "https://starling.test/api/v2";
const CREDS = { accessToken: "fake-starling-token" };
const ACCOUNT = { accountUid: "acc-0001", accountType: "PRIMARY", defaultCategory: "cat-0001", currency: "GBP", name: "Personal" };

function fakeFetch(routes: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) {
  const calls: { url: string; auth: string | null }[] = [];
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, auth: new Headers(init.headers).get("authorization") });
    if (status !== 200) return new Response("{}", { status, headers });
    const path = url.slice(BASE.length).split("?")[0]!;
    const body = Object.entries(routes).find(([p]) => path === p || (p.endsWith("*") && path.startsWith(p.slice(0, -1))))?.[1];
    return body === undefined ? new Response("{}", { status: 404 }) : Response.json(body);
  };
  return { fn, calls };
}

const item = (over: Record<string, unknown>) => ({
  feedItemUid: "feed-1",
  amount: { currency: "GBP", minorUnits: 450 },
  direction: "OUT",
  status: "SETTLED",
  transactionTime: "2030-02-01T10:00:00Z",
  settlementTime: "2030-02-02T10:00:00Z",
  source: "MASTER_CARD",
  counterPartyName: "Example Bakery",
  spendingCategory: "EATING_OUT",
  ...over,
});

describe("starlingStatus", () => {
  it("maps feed statuses, dropping items that never moved money", () => {
    expect(starlingStatus({ status: "PENDING" })).toBe("pending");
    expect(starlingStatus({ status: "RETRYING" })).toBe("pending");
    expect(starlingStatus({ status: "SETTLED" })).toBe("booked");
    expect(starlingStatus({ status: "REFUNDED" })).toBe("booked");
    expect(starlingStatus({ status: "REVERSED", settlementTime: "2030-01-01T00:00:00Z" })).toBe("booked");
    for (const s of ["REVERSED", "DECLINED", "ACCOUNT_CHECK", "UPCOMING", "UPCOMING_CANCELLED"]) expect(starlingStatus({ status: s })).toBeNull();
  });
});

describe("StarlingAdapter", () => {
  it("lists accounts keeping only the last four digits, and sends the token as a bearer header", async () => {
    const { fn, calls } = fakeFetch({
      "/accounts": { accounts: [ACCOUNT, { ...ACCOUNT, accountUid: "acc-0002", accountType: "SAVINGS", name: "" }] },
      "/accounts/*": { accountIdentifier: "9995678", bankIdentifier: "000000" },
    });
    const accounts = await new StarlingAdapter(fn, BASE).listAccounts(CREDS);
    expect(accounts).toEqual([
      expect.objectContaining({ externalId: "acc-0001", type: "current", displayName: "Starling Personal", accountNumberLast4: "5678", sortCode: "000000" }),
      expect.objectContaining({ externalId: "acc-0002", type: "savings", displayName: "Starling" }),
    ]);
    expect(calls.every((c) => c.auth === "Bearer fake-starling-token")).toBe(true);
  });

  it("maps signs, foreign amounts and statuses, and skips declined items", async () => {
    const { fn } = fakeFetch({
      "/accounts": { accounts: [ACCOUNT] },
      "/accounts/*": {},
      "/feed/*": {
        feedItems: [
          item({}),
          item({ feedItemUid: "feed-2", direction: "IN", amount: { currency: "GBP", minorUnits: 100000 }, counterPartyName: "Example Employer" }),
          item({ feedItemUid: "feed-3", status: "PENDING", sourceAmount: { currency: "EUR", minorUnits: 520 }, country: "FR" }),
          item({ feedItemUid: "feed-4", status: "DECLINED" }),
          item({ feedItemUid: "feed-5", counterPartyName: " ", reference: "Example ref" }),
        ],
      },
    });
    const adapter = new StarlingAdapter(fn, BASE);
    await adapter.listAccounts(CREDS);
    const { transactions: txs, completeFrom } = await adapter.fetchTransactions(CREDS, "acc-0001", { since: new Date("2030-01-15T00:00:00Z"), until: new Date("2030-02-10T00:00:00Z") });
    expect(completeFrom).toEqual(new Date("2030-01-15T00:00:00Z"));
    expect(txs.map((t) => [t.externalId, t.status, t.amountMinor])).toEqual([
      ["feed-1", "booked", -450],
      ["feed-2", "booked", 100000],
      ["feed-3", "pending", -450],
      ["feed-5", "booked", -450],
    ]);
    expect(txs[2]).toMatchObject({ originalAmountMinor: -520, originalCurrency: "EUR", merchantCountry: "FR" });
    expect(txs[0]!.merchantCountry).toBeUndefined();
    expect(txs[0]).toMatchObject({ description: "Example Bakery", scheme: "MASTER_CARD", providerCategory: "EATING_OUT" });
    expect(txs[3]!.description).toBe("Example ref");
  });

  it("doesn't claim a complete answer for an account it no longer finds", async () => {
    const { fn } = fakeFetch({ "/accounts": { accounts: [] } });
    expect(await new StarlingAdapter(fn, BASE).fetchTransactions(CREDS, "acc-gone", { since: new Date("2030-01-15T00:00:00Z") })).toEqual({ transactions: [], completeFrom: null });
  });

  it("splits long windows into chunks Starling accepts", async () => {
    const { fn, calls } = fakeFetch({ "/accounts": { accounts: [ACCOUNT] }, "/accounts/*": {}, "/feed/*": { feedItems: [] } });
    await new StarlingAdapter(fn, BASE).fetchTransactions(CREDS, "acc-0001", {
      since: new Date("2029-01-01T00:00:00Z"),
      until: new Date("2030-01-01T00:00:00Z"),
    });
    const feedCalls = calls.filter((c) => c.url.includes("/feed/"));
    expect(feedCalls).toHaveLength(5); // 365 days in 90-day chunks
    for (const c of feedCalls) {
      const q = new URL(c.url).searchParams;
      const days = (Date.parse(q.get("maxTransactionTimestamp")!) - Date.parse(q.get("minTransactionTimestamp")!)) / 86_400_000;
      expect(days).toBeLessThanOrEqual(90);
    }
  });

  it("reads cleared and effective balances", async () => {
    const { fn } = fakeFetch({ "/accounts/*": { clearedBalance: { currency: "GBP", minorUnits: 2500 }, effectiveBalance: { currency: "GBP", minorUnits: 2000 } } });
    const [b] = await new StarlingAdapter(fn, BASE).fetchBalances(CREDS, ["acc-0001"]);
    expect(b).toMatchObject({ accountExternalId: "acc-0001", currentMinor: 2500, availableMinor: 2000, currency: "GBP" });
  });

  it("maps auth, permission and rate-limit answers to domain errors without echoing the token", async () => {
    await expect(new StarlingAdapter(fakeFetch({}, 401).fn, BASE).listAccounts(CREDS)).rejects.toBeInstanceOf(ReauthRequiredError);
    await expect(new StarlingAdapter(fakeFetch({}, 403).fn, BASE).listAccounts(CREDS)).rejects.toBeInstanceOf(ReauthRequiredError);
    const limited = await new StarlingAdapter(fakeFetch({}, 429, { "retry-after": "30" }).fn, BASE).listAccounts(CREDS).catch((e) => e);
    expect(limited).toBeInstanceOf(RateLimitedError);
    const other = await new StarlingAdapter(fakeFetch({}, 500).fn, BASE).listAccounts(CREDS).catch((e) => e);
    expect(other).toBeInstanceOf(ProviderHttpError);
    expect(String(other.message)).not.toContain(CREDS.accessToken);
  });
});

describe("Starling spaces", () => {
  it("reads each account's spaces as pots, with their targets", async () => {
    const { fn, calls } = fakeFetch({
      "/account/acc-0001/savings-goals": {
        savingsGoalList: [
          { savingsGoalUid: "goal-1", name: "Example Holiday", target: { currency: "GBP", minorUnits: 100000 }, totalSaved: { currency: "GBP", minorUnits: 25000 }, state: "ACTIVE" },
          { savingsGoalUid: "goal-2", name: " ", totalSaved: { currency: "GBP", minorUnits: 0 }, state: "ARCHIVED" },
        ],
      },
    });
    const pots = await new StarlingAdapter(fn, BASE).fetchPots(CREDS, ["acc-0001"]);
    expect(pots).toEqual([
      { accountExternalId: "acc-0001", externalId: "goal-1", name: "Example Holiday", balanceMinor: 25000, goalMinor: 100000, currency: "GBP", closed: false },
      { accountExternalId: "acc-0001", externalId: "goal-2", name: "Space", balanceMinor: 0, currency: "GBP", closed: true },
    ]);
    expect(calls[0]!.auth).toBe(`Bearer ${CREDS.accessToken}`);
  });

  it("says which permission is missing instead of asking to reconnect", async () => {
    const err = await new StarlingAdapter(fakeFetch({}, 403).fn, BASE).fetchPots(CREDS, ["acc-0001"]).catch((e) => e);
    expect(err).toBeInstanceOf(PotsUnavailableError);
    expect(err.message).toContain("savings-goal:read");
    expect(await new StarlingAdapter(fakeFetch({}, 401).fn, BASE).fetchPots(CREDS, ["acc-0001"]).catch((e) => e)).toBeInstanceOf(ReauthRequiredError);
  });
});
