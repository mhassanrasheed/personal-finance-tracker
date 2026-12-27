import { describe, expect, it } from "vitest";
import type { FetchLike } from "../../../src/data/providers/http";
import { MonzoAdapter, monzoAccountKind } from "../../../src/data/providers/monzo/monzo-adapter";
import { exchangeMonzoCode, monzoAuthorizeUrl, refreshMonzoToken } from "../../../src/data/providers/monzo/monzo-oauth";
import { ReauthRequiredError } from "../../../src/domain/ports/provider-adapter";

// Everything below is invented: fake client, fake tokens, fake ids, fake merchants.
const BASE = "https://monzo.test";
const CONFIG = { clientId: "oauth2client_fake", clientSecret: "fake-secret", redirectUri: "http://localhost:3000/api/connect/monzo/callback" };
const NOW = new Date("2030-06-01T12:00:00Z");
const CREDS = { accessToken: "fake-access", refreshToken: "fake-refresh", extra: { authorisedAt: "2030-01-01T00:00:00Z" } };

type Call = { url: string; method: string; body: string };
function fakeFetch(handler: (url: URL, call: Call) => { status?: number; json?: unknown }) {
  const calls: Call[] = [];
  const fn: FetchLike = async (url, init) => {
    const call = { url, method: init.method ?? "GET", body: String(init.body ?? "") };
    calls.push(call);
    const r = handler(new URL(url), call);
    return r.status && r.status !== 200 ? new Response("{}", { status: r.status }) : Response.json(r.json ?? {});
  };
  return { fn, calls };
}

const tx = (over: Record<string, unknown>) => ({
  id: "tx_fake_1",
  created: "2030-05-20T09:00:00Z",
  amount: -350,
  currency: "GBP",
  description: "EXAMPLE CAFE LONDON GBR",
  settled: "2030-05-21T09:00:00Z",
  category: "eating_out",
  scheme: "mastercard",
  merchant: { name: "Example Cafe", address: { address: "1 Example Street", postcode: "AB1 2CD", country: "GBR" } },
  ...over,
});

describe("monzoAccountKind", () => {
  it("tracks current, joint and Flex accounts and skips the rest", () => {
    expect(monzoAccountKind("uk_retail")).toMatchObject({ type: "current", isLiability: false });
    expect(monzoAccountKind("uk_retail_joint")).toMatchObject({ type: "current", displayName: "Monzo Joint" });
    expect(monzoAccountKind("uk_monzo_flex")).toMatchObject({ type: "flex", isLiability: true, displayName: "Monzo Flex" });
    expect(monzoAccountKind("uk_prepaid")).toBeNull();
    expect(monzoAccountKind(undefined)).toBeNull();
  });
});

describe("MonzoAdapter", () => {
  it("lists open accounts, keeping only the last four digits", async () => {
    const { fn } = fakeFetch(() => ({
      json: {
        accounts: [
          { id: "acc_fake_current", type: "uk_retail", currency: "GBP", account_number: "9991234", sort_code: "000000" },
          { id: "acc_fake_flex", type: "uk_monzo_flex", currency: "GBP" },
          { id: "acc_fake_old", type: "uk_retail", closed: true },
          { id: "acc_fake_prepaid", type: "uk_prepaid" },
        ],
      },
    }));
    const list = await new MonzoAdapter(CONFIG, fn, BASE, () => NOW).listAccounts(CREDS);
    expect(list.map((a) => [a.externalId, a.type])).toEqual([
      ["acc_fake_current", "current"],
      ["acc_fake_flex", "flex"],
    ]);
    expect(list[0]).toMatchObject({ accountNumberLast4: "1234", sortCode: "000000" });
  });

  it("maps transactions: declines skipped, pending vs settled, foreign amounts, merchant names, trimmed raw", async () => {
    const { fn } = fakeFetch(() => ({
      json: {
        transactions: [
          tx({}),
          tx({ id: "tx_fake_2", settled: "", amount: -1200, local_amount: -1400, local_currency: "EUR" }),
          tx({ id: "tx_fake_3", decline_reason: "INSUFFICIENT_FUNDS" }),
          tx({ id: "tx_fake_4", amount: 50000, merchant: null, counterparty: { name: "Example Employer", account_number: "9990000", sort_code: "000000" } }),
        ],
      },
    }));
    const { transactions: txs } = await new MonzoAdapter(CONFIG, fn, BASE, () => NOW).fetchTransactions(CREDS, "acc_fake_current", { since: new Date("2030-05-01T00:00:00Z") });
    expect(txs.map((t) => [t.externalId, t.status, t.amountMinor, t.description])).toEqual([
      ["tx_fake_1", "booked", -350, "Example Cafe"],
      ["tx_fake_2", "pending", -1200, "Example Cafe"],
      ["tx_fake_4", "booked", 50000, "Example Employer"],
    ]);
    expect(txs[1]).toMatchObject({ originalAmountMinor: -1400, originalCurrency: "EUR" });
    expect(txs[0]).toMatchObject({ merchantName: "Example Cafe", providerCategory: "eating_out", scheme: "mastercard" });
    const raw = JSON.stringify(txs.map((t) => t.raw));
    expect(raw).not.toContain("Example Street");
    expect(raw).not.toContain("9990000");
    // Only the country survives from the merchant's address (for trips).
    expect(txs[0]).toMatchObject({ merchantCountry: "GBR" });
    expect(txs[2]!.merchantCountry).toBeUndefined();
    expect((txs[0]!.raw as { merchant: unknown }).merchant).toEqual({ name: "Example Cafe", address: { country: "GBR" } });
    expect(raw).not.toContain("AB1 2CD");
  });

  it("pages forward from the last transaction id", async () => {
    const page = (n: number, from: number) => Array.from({ length: n }, (_, i) => tx({ id: `tx_fake_${from + i}` }));
    const { fn, calls } = fakeFetch((url) => ({ json: { transactions: url.searchParams.get("since") === "tx_fake_99" ? page(3, 100) : page(100, 0) } }));
    const { transactions: txs } = await new MonzoAdapter(CONFIG, fn, BASE, () => NOW).fetchTransactions(CREDS, "acc_fake_current", { since: new Date("2030-05-01T00:00:00Z") });
    expect(txs).toHaveLength(103);
    expect(calls).toHaveLength(2);
    expect(new URL(calls[0]!.url).searchParams.getAll("expand[]")).toEqual(["merchant"]);
  });

  it("asks for at most 89 days unless access was approved in the last few minutes", async () => {
    const since = (creds: typeof CREDS) => {
      const { fn, calls } = fakeFetch(() => ({ json: { transactions: [] } }));
      return new MonzoAdapter(CONFIG, fn, BASE, () => NOW)
        .fetchTransactions(creds, "acc_fake_current", { since: new Date("2029-06-01T00:00:00Z") })
        .then(() => new URL(calls[0]!.url).searchParams.get("since"));
    };
    expect(await since(CREDS)).toBe(new Date(NOW.getTime() - 89 * 86_400_000).toISOString());
    expect(await since({ ...CREDS, extra: { authorisedAt: new Date(NOW.getTime() - 60_000).toISOString() } })).toBe("2029-06-01T00:00:00.000Z");
  });

  it("says how far back its answer is complete, so older rows aren't taken for released", async () => {
    const { fn } = fakeFetch(() => ({ json: { transactions: [] } }));
    const adapter = new MonzoAdapter(CONFIG, fn, BASE, () => NOW);
    const recent = new Date("2030-05-01T00:00:00Z");
    expect((await adapter.fetchTransactions(CREDS, "acc_fake_current", { since: recent })).completeFrom).toEqual(recent);
    expect((await adapter.fetchTransactions(CREDS, "acc_fake_current", { since: new Date("2029-06-01T00:00:00Z") })).completeFrom).toEqual(
      new Date(NOW.getTime() - 89 * 86_400_000),
    );
  });

  it("reads the balance", async () => {
    const { fn } = fakeFetch(() => ({ json: { balance: 4321, total_balance: 9999, currency: "GBP" } }));
    const [b] = await new MonzoAdapter(CONFIG, fn, BASE, () => NOW).fetchBalances(CREDS, ["acc_fake_current"]);
    expect(b).toMatchObject({ accountExternalId: "acc_fake_current", currentMinor: 4321, currency: "GBP" });
  });

  it("treats 401 and 403 (not yet approved in the app) as needing the person", async () => {
    for (const status of [401, 403]) {
      const { fn } = fakeFetch(() => ({ status }));
      await expect(new MonzoAdapter(CONFIG, fn, BASE, () => NOW).listAccounts(CREDS)).rejects.toBeInstanceOf(ReauthRequiredError);
    }
  });
});

describe("Monzo pots", () => {
  it("reads each account's pots, keeping deleted ones marked closed", async () => {
    const { fn, calls } = fakeFetch((url) =>
      url.pathname === "/pots"
        ? {
            json: {
              pots: [
                { id: "pot_fake_1", name: "Example Rainy Day", balance: 12000, currency: "GBP", goal_amount: 50000, deleted: false },
                { id: "pot_fake_2", name: "Example Old Pot", balance: 0, currency: "GBP", goal_amount: null, deleted: true },
              ],
            },
          }
        : { status: 404 },
    );
    const pots = await new MonzoAdapter(CONFIG, fn, BASE, () => NOW).fetchPots(CREDS, ["acc_fake_current"]);
    expect(new URL(calls[0]!.url).searchParams.get("current_account_id")).toBe("acc_fake_current");
    expect(pots).toEqual([
      { accountExternalId: "acc_fake_current", externalId: "pot_fake_1", name: "Example Rainy Day", balanceMinor: 12000, goalMinor: 50000, currency: "GBP", closed: false },
      { accountExternalId: "acc_fake_current", externalId: "pot_fake_2", name: "Example Old Pot", balanceMinor: 0, currency: "GBP", closed: true },
    ]);
  });
});

describe("Monzo OAuth", () => {
  it("builds the sign-in URL with the state", () => {
    const url = new URL(monzoAuthorizeUrl(CONFIG, "fake-state"));
    expect(url.origin).toBe("https://auth.monzo.com");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: CONFIG.clientId,
      redirect_uri: CONFIG.redirectUri,
      response_type: "code",
      state: "fake-state",
    });
  });

  it("exchanges the code and records when access was granted", async () => {
    const { fn, calls } = fakeFetch(() => ({ json: { access_token: "fake-a", refresh_token: "fake-r", expires_in: 21600 } }));
    const creds = await exchangeMonzoCode(CONFIG, "fake-code", fn, NOW);
    expect(creds).toEqual({ accessToken: "fake-a", refreshToken: "fake-r", expiresAt: new Date(NOW.getTime() + 21600_000), extra: { authorisedAt: NOW.toISOString() } });
    expect(Object.fromEntries(new URLSearchParams(calls[0]!.body))).toMatchObject({ grant_type: "authorization_code", code: "fake-code" });
  });

  it("refreshes with the refresh token and keeps the original approval time", async () => {
    const { fn, calls } = fakeFetch(() => ({ json: { access_token: "fake-a2", refresh_token: "fake-r2", expires_in: 100 } }));
    const next = await refreshMonzoToken(CONFIG, CREDS, fn, NOW);
    expect(next).toMatchObject({ accessToken: "fake-a2", refreshToken: "fake-r2", extra: { authorisedAt: CREDS.extra.authorisedAt } });
    expect(new URLSearchParams(calls[0]!.body).get("refresh_token")).toBe("fake-refresh");
  });

  it("asks to reconnect when Monzo refuses the refresh", async () => {
    const { fn } = fakeFetch(() => ({ status: 401 }));
    await expect(refreshMonzoToken(CONFIG, CREDS, fn, NOW)).rejects.toBeInstanceOf(ReauthRequiredError);
    await expect(refreshMonzoToken(CONFIG, { accessToken: "x" }, fn, NOW)).rejects.toBeInstanceOf(ReauthRequiredError);
  });
});
