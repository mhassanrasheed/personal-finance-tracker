import { cleanDescription, parseMoneyToMinor, parseStatementDate, type StatementAccount } from "@/domain/importing";

/**
 * Column layouts of the CSV exports we understand. Detection is by header names, so column order
 * does not matter and extra columns are ignored. If a bank changes its export, detection fails
 * with a clear message listing the headers it found, rather than importing wrong numbers.
 */
export interface CsvRow {
  get(column: string): string | undefined;
}

export type RowResult =
  | {
      ok: true;
      date: string;
      time?: string;
      amountMinor: number;
      currency: string;
      originalAmountMinor?: number;
      originalCurrency?: string;
      descriptionRaw: string;
      counterparty?: string;
      providerCategory?: string;
      /** Country column as written in the file (normalised by the reader). */
      country?: string;
      balanceMinor?: number | null;
      /** The bank's own transaction id, when the file has one. */
      id?: string;
    }
  | { ok: false; reason: string }
  /** A row that is fine but carries no money, such as a £0 card check. Left out without a warning. */
  | { ok: "ignore" };

export interface CsvFormat {
  id: string;
  label: string;
  account: StatementAccount;
  /** Lower-case header names that must all be present. */
  required: string[];
  /** Columns with personal details: never stored, not even in the raw copy. */
  personalColumns: string[];
  read(row: CsvRow): RowResult;
}

const fail = (reason: string): RowResult => ({ ok: false, reason });
const IGNORE: RowResult = { ok: "ignore" };

function base(row: CsvRow, amountColumn: string, { negate = false } = {}) {
  const date = parseStatementDate(row.get("date"));
  if (!date) return fail("unreadable date");
  const amount = parseMoneyToMinor(row.get(amountColumn));
  if (amount === null) return fail("unreadable amount");
  if (amount === 0) return IGNORE;
  return { date, amountMinor: negate ? -amount : amount };
}

export const MONZO_CSV: CsvFormat = {
  id: "monzo_csv",
  label: "Monzo CSV",
  account: { institutionId: "monzo", type: "current", displayName: "Monzo", isLiability: false },
  required: ["transaction id", "date", "time", "type", "name", "amount", "currency"],
  personalColumns: ["address", "receipt", "notes and #tags"],
  read(row) {
    const b = base(row, "amount");
    if ("ok" in b) return b;
    const id = row.get("transaction id")?.trim();
    if (!id) return fail("missing transaction id");
    const currency = (row.get("currency") || "GBP").trim().toUpperCase();
    const localCurrency = row.get("local currency")?.trim().toUpperCase();
    const localAmount = parseMoneyToMinor(row.get("local amount"));
    const foreign = localCurrency && localCurrency !== currency && localAmount !== null;
    const name = row.get("name")?.trim() ?? "";
    return {
      ok: true,
      ...b,
      id,
      time: row.get("time")?.trim() || undefined,
      currency,
      ...(foreign && { originalAmountMinor: localAmount, originalCurrency: localCurrency }),
      descriptionRaw: name || row.get("description")?.trim() || row.get("type")?.trim() || "Monzo transaction",
      counterparty: name || undefined,
      providerCategory: row.get("category")?.trim() || undefined,
    };
  },
};

export const STARLING_CSV: CsvFormat = {
  id: "starling_csv",
  label: "Starling CSV",
  account: { institutionId: "starling", type: "current", displayName: "Starling", isLiability: false },
  required: ["date", "counter party", "reference", "type", "amount (gbp)"],
  personalColumns: [],
  read(row) {
    const b = base(row, "amount (gbp)");
    if ("ok" in b) return b;
    const party = row.get("counter party")?.trim() ?? "";
    const ref = row.get("reference")?.trim() ?? "";
    return {
      ok: true,
      ...b,
      currency: "GBP",
      descriptionRaw: [party, ref].filter(Boolean).join(" ") || row.get("type")?.trim() || "Starling transaction",
      counterparty: party || undefined,
      providerCategory: row.get("spending category")?.trim() || undefined,
      balanceMinor: parseMoneyToMinor(row.get("balance (gbp)")),
    };
  },
};

export const BARCLAYS_CSV: CsvFormat = {
  id: "barclays_csv",
  label: "Barclays CSV",
  account: { institutionId: "barclays", type: "current", displayName: "Barclays", isLiability: false },
  required: ["date", "account", "amount", "memo"],
  // "Account" holds the sort code and account number.
  personalColumns: ["account"],
  read(row) {
    const b = base(row, "amount");
    if ("ok" in b) return b;
    const memo = cleanDescription(row.get("memo") ?? "");
    return {
      ok: true,
      ...b,
      currency: "GBP",
      descriptionRaw: memo || row.get("subcategory")?.trim() || "Barclays transaction",
      providerCategory: row.get("subcategory")?.trim() || undefined,
    };
  },
};

export const AMEX_CSV: CsvFormat = {
  id: "amex_csv",
  label: "American Express CSV",
  account: { institutionId: "amex_uk", type: "credit_card", displayName: "American Express", isLiability: true },
  required: ["date", "description", "amount"],
  personalColumns: ["card member", "account #", "address", "town/city", "postcode", "country"],
  read(row) {
    // Amex lists purchases as positive and payments/refunds as negative; we store money spent as negative.
    const b = base(row, "amount", { negate: true });
    if ("ok" in b) return b;
    const desc = row.get("description")?.trim() ?? "";
    return {
      ok: true,
      ...b,
      currency: "GBP",
      descriptionRaw: desc || row.get("appears on your statement as")?.trim() || "American Express transaction",
      providerCategory: row.get("category")?.trim() || undefined,
      // The address columns are dropped; only the country is kept, for trips.
      country: row.get("country")?.trim() || undefined,
    };
  },
};

/** Most specific first: Amex's three columns would also match other banks' files. */
export const CSV_FORMATS: CsvFormat[] = [MONZO_CSV, STARLING_CSV, BARCLAYS_CSV, AMEX_CSV];

export function detectFormat(headers: string[]): CsvFormat | null {
  const have = new Set(headers.map((h) => h.trim().toLowerCase()));
  return CSV_FORMATS.find((f) => f.required.every((c) => have.has(c))) ?? null;
}
