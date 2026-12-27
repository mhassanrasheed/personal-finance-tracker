import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeProtectedHeader, importSPKI, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { applicationJwt, EnableBankingClient } from "../../../src/data/providers/enable-banking/client";
import { enableBankingConfigFromEnv, EnableBankingConfigError } from "../../../src/data/providers/enable-banking/config";
import { BankNotListedError, createEnableBankingSession, startEnableBankingAuth } from "../../../src/data/providers/enable-banking/connect";
import { EnableBankingAdapter, enableBankingStatus } from "../../../src/data/providers/enable-banking/enable-banking-adapter";
import type { FetchLike } from "../../../src/data/providers/http";
import { RateLimitedError, ReauthRequiredError } from "../../../src/domain/ports/provider-adapter";

// A throwaway key made for this test run only; nothing here is real.
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const CONFIG = { appId: "00000000-0000-4000-8000-00000000fake", privateKeyPem: PEM, redirectUri: "http://localhost:3000/api/connect/enable-banking/callback" };
const BASE = "https://eb.test";
const NOW = new Date("2030-06-01T12:00:00Z");

type Call = { path: string; method: string; body: unknown; auth: string | null };
function fakeFetch(handler: (path: string, call: Call) => { status?: number; json?: unknown }) {
  const calls: Call[] = [];
  const fn: FetchLike = async (url, init) => {
    const u = new URL(url);
    const call = { path: u.pathname + u.search, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined, auth: new Headers(init.headers).get("authorization") };
    calls.push(call);
    const r = handler(u.pathname, call);
    return r.status && r.status !== 200 ? new Response("{}", { status: r.status, headers: { "retry-after": "60" } }) : Response.json(r.json ?? {});
  };
  return { fn, calls };
}

const ACCOUNTS = JSON.stringify([{ uid: "uid-fake-current", name: "Current", currency: "GBP", cash_account_type: "CACC", last4: "1234" }]);
const CREDS = { accessToken: "session-fake", extra: { bank: "barclays", accounts: ACCOUNTS } };

describe("Enable Banking config", () => {
  it("is off until set, and reports an unreadable key without echoing it", () => {
    expect(enableBankingConfigFromEnv({})).toBeNull();
    expect(() => enableBankingConfigFromEnv({ ENABLE_BANKING_APP_ID: "x", ENABLE_BANKING_PRIVATE_KEY_PATH: "/nope/missing.pem" })).toThrow(EnableBankingConfigError);
    const dir = mkdtempSync(join(tmpdir(), "eb-"));
    writeFileSync(join(dir, "app.pem"), PEM);
    expect(enableBankingConfigFromEnv({ ENABLE_BANKING_APP_ID: "app", ENABLE_BANKING_PRIVATE_KEY_PATH: join(dir, "app.pem") })).toMatchObject({
      appId: "app",
      redirectUri: "http://localhost:3000/api/connect/enable-banking/callback",
    });
  });
});

describe("applicationJwt", () => {
  it("is an RS256 token for the Enable Banking API, keyed by the application id", async () => {
    const jwt = await applicationJwt(CONFIG, new Date());
    expect(decodeProtectedHeader(jwt)).toMatchObject({ alg: "RS256", kid: CONFIG.appId });
    const spki = publicKey.export({ type: "spki", format: "pem" }).toString();
    const { payload } = await jwtVerify(jwt, await importSPKI(spki, "RS256"), { issuer: "enablebanking.com", audience: "api.enablebanking.com" });
    expect(payload.exp! - payload.iat!).toBe(3600);
  });
});

describe("connecting", () => {
  it("finds the bank in the UK list and caps consent at 90 days", async () => {
    const { fn, calls } = fakeFetch((path) =>
      path === "/aspsps"
        ? { json: { aspsps: [{ name: "Barclays Business", country: "GB" }, { name: "Barclays", country: "GB", maximum_consent_validity: 180 * 86400 }] } }
        : { json: { url: "https://bank.example/consent" } },
    );
    const url = await startEnableBankingAuth(new EnableBankingClient(CONFIG, fn, BASE), "barclays", "barclays.fake-state", CONFIG.redirectUri, NOW);
    expect(url).toBe("https://bank.example/consent");
    expect(calls[1]!.body).toMatchObject({
      aspsp: { name: "Barclays", country: "GB" },
      state: "barclays.fake-state",
      psu_type: "personal",
      access: { valid_until: new Date(NOW.getTime() + 90 * 86_400_000).toISOString() },
    });
    expect(calls.every((c) => c.auth?.startsWith("Bearer "))).toBe(true);
  });

  it("says so when the bank isn't listed", async () => {
    const { fn } = fakeFetch(() => ({ json: { aspsps: [{ name: "Example Bank", country: "GB" }] } }));
    await expect(startEnableBankingAuth(new EnableBankingClient(CONFIG, fn, BASE), "amex_uk", "s", CONFIG.redirectUri)).rejects.toBeInstanceOf(BankNotListedError);
  });

  it("keeps the session id and only the last four digits of account numbers", async () => {
    const { fn } = fakeFetch(() => ({
      json: {
        session_id: "session-fake",
        access: { valid_until: "2030-08-30T00:00:00Z" },
        accounts: [{ uid: "uid-fake-1", name: "Current", currency: "GBP", cash_account_type: "CACC", account_id: { other: { identification: "0000009991234" } } }],
      },
    }));
    const creds = await createEnableBankingSession(new EnableBankingClient(CONFIG, fn, BASE), "barclays", "fake-code");
    expect(creds.accessToken).toBe("session-fake");
    expect(creds.expiresAt).toEqual(new Date("2030-08-30T00:00:00Z"));
    expect(creds.extra?.accounts).not.toContain("0000009991234");
    expect(JSON.parse(creds.extra!.accounts!)).toEqual([{ uid: "uid-fake-1", name: "Current", currency: "GBP", cash_account_type: "CACC", last4: "1234" }]);
  });
});

describe("EnableBankingAdapter", () => {
  it("maps statuses", () => {
    expect(enableBankingStatus("BOOK")).toBe("booked");
    expect(enableBankingStatus(undefined)).toBe("booked");
    expect(enableBankingStatus("PDNG")).toBe("pending");
    for (const s of ["CNCL", "RJCT", "SCHD", "OTHR"]) expect(enableBankingStatus(s)).toBeNull();
  });

  it("lists accounts from the session; Amex accounts are cards owed", async () => {
    const { fn } = fakeFetch(() => ({ json: { status: "AUTHORIZED" } }));
    const adapter = new EnableBankingAdapter(CONFIG, fn, BASE, () => NOW);
    expect(await adapter.listAccounts(CREDS)).toEqual([
      expect.objectContaining({ externalId: "uid-fake-current", type: "current", displayName: "Barclays Current", isLiability: false, accountNumberLast4: "1234" }),
    ]);
    const amex = await adapter.listAccounts({ ...CREDS, extra: { bank: "amex_uk", accounts: ACCOUNTS } });
    expect(amex[0]).toMatchObject({ type: "credit_card", isLiability: true, cardLast4: "1234" });
  });

  it("asks to reconnect when the session is no longer authorised", async () => {
    const { fn } = fakeFetch(() => ({ json: { status: "EXPIRED" } }));
    await expect(new EnableBankingAdapter(CONFIG, fn, BASE, () => NOW).listAccounts(CREDS)).rejects.toBeInstanceOf(ReauthRequiredError);
  });

  it("maps transactions with signs, skips cancelled ones and follows continuation keys", async () => {
    const t = (over: Record<string, unknown>) => ({
      entry_reference: "ref-1",
      transaction_amount: { amount: "12.30", currency: "GBP" },
      credit_debit_indicator: "DBIT",
      status: "BOOK",
      booking_date: "2030-05-20",
      creditor: { name: "Example Shop" },
      creditor_account: { name: "SECRET-COUNTERPARTY-ACCOUNT" },
      remittance_information: ["EXAMPLE SHOP LONDON"],
      ...over,
    });
    const { fn, calls } = fakeFetch((_p, call) =>
      call.path.includes("continuation_key=k2")
        ? { json: { transactions: [t({ entry_reference: "ref-3", status: "CNCL" })], continuation_key: null } }
        : {
            json: {
              transactions: [
                t({}),
                t({ entry_reference: undefined, credit_debit_indicator: "CRDT", transaction_amount: { amount: "1500.00", currency: "GBP" }, debtor: { name: "Example Employer" }, creditor: undefined }),
                t({ entry_reference: "ref-2", status: "PDNG", booking_date: undefined, transaction_date: "2030-05-21" }),
              ],
              continuation_key: "k2",
            },
          },
    );
    const { transactions: txs, completeFrom } = await new EnableBankingAdapter(CONFIG, fn, BASE, () => NOW).fetchTransactions(CREDS, "uid-fake-current", { since: new Date("2030-05-01T00:00:00Z") });
    expect(txs.map((x) => [x.externalId, x.status, x.amountMinor, x.description])).toEqual([
      ["ref-1", "booked", -1230, "Example Shop"],
      [undefined, "booked", 150000, "Example Employer"],
      ["ref-2", "pending", -1230, "Example Shop"],
    ]);
    expect(txs[0]).toMatchObject({ bookedOn: "2030-05-20" });
    expect(JSON.stringify(txs.map((x) => x.raw))).not.toContain("SECRET-COUNTERPARTY-ACCOUNT");
    expect(calls[0]!.path).toContain("date_from=2030-05-01");
    expect(completeFrom).toEqual(new Date("2030-05-01T00:00:00Z"));
    expect(calls).toHaveLength(2);
  });

  it("claims at most 89 days, and nothing when it had to stop before the last page", async () => {
    const one = fakeFetch(() => ({ json: { transactions: [], continuation_key: null } }));
    const far = await new EnableBankingAdapter(CONFIG, one.fn, BASE, () => NOW).fetchTransactions(CREDS, "uid-fake-current", { since: new Date("2029-01-01T00:00:00Z") });
    expect(far.completeFrom).toEqual(new Date(NOW.getTime() - 89 * 86_400_000));
    const endless = fakeFetch(() => ({ json: { transactions: [], continuation_key: "more" } }));
    const cut = await new EnableBankingAdapter(CONFIG, endless.fn, BASE, () => NOW).fetchTransactions(CREDS, "uid-fake-current", { since: new Date("2030-05-01T00:00:00Z") });
    expect(cut.completeFrom).toBeNull();
  });

  it("picks the booked balance", async () => {
    const { fn } = fakeFetch(() => ({
      json: { balances: [{ balance_type: "ITAV", balance_amount: { amount: "50.00", currency: "GBP" } }, { balance_type: "CLBD", balance_amount: { amount: "-20.50", currency: "GBP" } }] },
    }));
    const [b] = await new EnableBankingAdapter(CONFIG, fn, BASE, () => NOW).fetchBalances(CREDS, ["uid-fake-current"]);
    expect(b).toMatchObject({ currentMinor: -2050, currency: "GBP" });
  });

  it("maps 401 to reconnect and 429 to a rate limit", async () => {
    await expect(new EnableBankingAdapter(CONFIG, fakeFetch(() => ({ status: 401 })).fn, BASE).listAccounts(CREDS)).rejects.toBeInstanceOf(ReauthRequiredError);
    await expect(new EnableBankingAdapter(CONFIG, fakeFetch(() => ({ status: 429 })).fn, BASE).fetchBalances(CREDS, ["u"])).rejects.toBeInstanceOf(RateLimitedError);
  });
});
