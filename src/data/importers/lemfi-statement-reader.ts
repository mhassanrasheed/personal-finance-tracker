import { parse } from "csv-parse/sync";
import { parseMoneyToMinor } from "@/domain/importing";
import type { LemfiStatementRow } from "@/domain/remittances";
import { UnsupportedStatementError } from "./csv-statement-reader";

const HEADER = ["date", "description", "details", "money out (gbp)", "money in (gbp)"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "17 Jan, 2025 9:05" -> "2025-01-17T09:05" (UK time, as LemFi shows it). */
function readDate(v: string): string | null {
  const m = /^(\d{1,2}) ([A-Za-z]{3}),? (\d{4}) (\d{1,2}):(\d{2})$/.exec(v.trim());
  const month = m ? MONTHS.indexOf(m[2]!.toLowerCase()) + 1 : 0;
  if (!m || month === 0) return null;
  const pad = (s: string | number) => String(s).padStart(2, "0");
  return `${m[3]}-${pad(month)}-${pad(m[1]!)}T${pad(m[4]!)}:${m[5]}`;
}

/** "Via BARCLAYS *1234" -> bank "BARCLAYS", last4 "1234". */
function readFundingDetails(details: string): { bank: string | null; last4: string | null } {
  const m = /^via\s+(.*?)\s*\*(\d{4})\s*$/i.exec(details.trim());
  if (!m) return { bank: null, last4: null };
  const bank = m[1]!.replace(/\b(bank|uk|plc)\b/gi, "").trim().split(/\s+/)[0] ?? "";
  return { bank: bank || null, last4: m[2]! };
}

/**
 * Reads a LemFi account statement (GBP wallet, CSV). Only what the import needs is kept: no balances,
 * and for transfers only the recipient's name (never their account details).
 */
export function readLemfiStatement(bytes: Uint8Array): LemfiStatementRow[] {
  let records: string[][];
  try {
    // LemFi writes the byte-order mark twice-encoded ("ï»¿"), so strip that by hand as well.
    const text = Buffer.from(bytes).toString("utf8").replace(/^(\uFEFF|ï»¿)+/, "");
    records = parse(text, { skip_empty_lines: true, relax_column_count: true });
  } catch {
    throw new UnsupportedStatementError("This file could not be read as CSV.");
  }
  const [header, ...body] = records;
  const cols = (header ?? []).map((h) => h.trim().toLowerCase());
  if (!HEADER.every((h, i) => cols[i] === h)) throw new UnsupportedStatementError("This doesn't look like a LemFi account statement (CSV from the GBP account).");

  return body.map((r, i) => {
    const at = readDate(r[0] ?? "");
    if (!at) throw new UnsupportedStatementError(`Row ${i + 2}: the date couldn't be read.`);
    const description = (r[1] ?? "").trim();
    const out = parseMoneyToMinor(r[3]);
    const inn = parseMoneyToMinor(r[4]);
    const sent = /^sent money(?: to (.+))?$/i.exec(description);
    if (sent && out && out > 0) return { type: "sent", at, amountMinor: out, recipient: sent[1]?.trim().slice(0, 80) || null };
    if (/^received from\b/i.test(description) && inn && inn > 0) return { type: "top_up", at, amountMinor: inn, ...readFundingDetails(r[2] ?? "") };
    return { type: "other", at };
  });
}
