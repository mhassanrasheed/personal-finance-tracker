import type { ProviderCredentials } from "@/domain/ports/provider-adapter";
import type { EnableBankingClient } from "./client";

/** The banks this app connects through Enable Banking, and how to recognise them in its list (UK only). */
export const ENABLE_BANKING_BANKS = {
  barclays: { label: "Barclays", match: (name: string) => /^barclays( uk)?( personal)?$/i.test(name.trim()) },
  amex_uk: { label: "American Express", match: (name: string) => /^american express/i.test(name.trim()) },
} as const;
export type EnableBankingBank = keyof typeof ENABLE_BANKING_BANKS;

export const isEnableBankingBank = (id: string): id is EnableBankingBank => id in ENABLE_BANKING_BANKS;

interface Aspsp {
  name: string;
  country: string;
  psu_types?: string[];
  maximum_consent_validity?: number; // seconds
}

export class BankNotListedError extends Error {
  override name = "BankNotListedError";
}

const DEFAULT_CONSENT_DAYS = 90;

/** Starts the bank's own sign-in and returns the URL to send the person to. */
export async function startEnableBankingAuth(
  client: EnableBankingClient,
  bank: EnableBankingBank,
  state: string,
  redirectUrl: string,
  now = new Date(),
): Promise<string> {
  const { aspsps } = await client.request<{ aspsps: Aspsp[] }>("GET", "/aspsps?country=GB&psu_type=personal");
  const aspsp = aspsps.find((a) => ENABLE_BANKING_BANKS[bank].match(a.name));
  if (!aspsp) throw new BankNotListedError(`${ENABLE_BANKING_BANKS[bank].label} isn't offered by Enable Banking for personal UK accounts.`);
  const validitySeconds = Math.min(aspsp.maximum_consent_validity ?? Infinity, DEFAULT_CONSENT_DAYS * 86_400);
  const { url } = await client.request<{ url: string }>("POST", "/auth", {
    access: { valid_until: new Date(now.getTime() + validitySeconds * 1000).toISOString() },
    aspsp: { name: aspsp.name, country: aspsp.country },
    state,
    redirect_url: redirectUrl,
    psu_type: "personal",
  });
  return url;
}

export interface SessionAccount {
  uid: string;
  name?: string;
  currency?: string;
  cash_account_type?: string;
  product?: string;
  account_id?: { iban?: string; other?: { identification?: string } };
}

/**
 * Swaps the callback code for a session. The session id is what later calls use; it is stored encrypted
 * like any token. The account list is kept with it, minus full account numbers (only the last 4 digits).
 */
export async function createEnableBankingSession(client: EnableBankingClient, bank: EnableBankingBank, code: string): Promise<ProviderCredentials> {
  const s = await client.request<{ session_id: string; accounts: SessionAccount[]; access?: { valid_until?: string } }>("POST", "/sessions", { code });
  const accounts = s.accounts.map((a) => {
    const digits = (a.account_id?.iban ?? a.account_id?.other?.identification ?? "").replace(/\D/g, "");
    return {
      uid: a.uid,
      name: a.name,
      currency: a.currency,
      cash_account_type: a.cash_account_type,
      product: a.product,
      ...(digits.length >= 4 && { last4: digits.slice(-4) }),
    };
  });
  return {
    accessToken: s.session_id,
    ...(s.access?.valid_until && { expiresAt: new Date(s.access.valid_until) }),
    extra: { bank, accounts: JSON.stringify(accounts) },
  };
}
