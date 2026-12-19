import { createHash } from "node:crypto";
import { basename } from "node:path";
import { parse } from "csv-parse/sync";
import {
  cleanDescription,
  dedupKeys,
  type ParsedStatement,
  type StatementTransaction,
  ukLocalToInstant,
} from "@/domain/importing";
import { normaliseCountry } from "@/domain/trips";
import { type CsvRow, detectFormat, CSV_FORMATS, type RowResult } from "./csv-formats";

export class UnsupportedStatementError extends Error {
  override name = "UnsupportedStatementError";
}

const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

/** Reads a bank CSV export. Throws UnsupportedStatementError if the layout isn't recognised. */
export function readCsvStatement(fileName: string, bytes: Uint8Array): ParsedStatement {
  let records: string[][];
  try {
    records = parse(Buffer.from(bytes), { bom: true, skip_empty_lines: true, relax_column_count: true, trim: false });
  } catch {
    throw new UnsupportedStatementError("This file could not be read as CSV.");
  }
  const [header, ...body] = records;
  if (!header || body.length === 0) throw new UnsupportedStatementError("This file has no transactions.");

  const format = detectFormat(header);
  if (!format) {
    const known = CSV_FORMATS.map((f) => f.label).join(", ");
    throw new UnsupportedStatementError(
      `Unrecognised CSV layout. Supported: ${known}. Columns found: ${header.map((h) => h.trim()).join(", ")}`,
    );
  }

  const index = new Map(header.map((h, i) => [h.trim().toLowerCase(), i] as const));
  const personal = new Set(format.personalColumns);

  const good: { line: number; r: Extract<RowResult, { ok: true }>; raw: Record<string, string> }[] = [];
  const skipped: ParsedStatement["skipped"] = [];

  body.forEach((cells, i) => {
    const line = i + 2; // 1-based, after the header
    if (cells.every((c) => c.trim() === "")) return;
    const row: CsvRow = { get: (column) => {
      const at = index.get(column);
      return at === undefined ? undefined : cells[at];
    } };
    const result = format.read(row);
    if (result.ok === "ignore") return;
    if (result.ok === false) {
      skipped.push({ line, reason: result.reason });
      return;
    }
    const raw: Record<string, string> = {};
    header.forEach((h, c) => {
      if (!personal.has(h.trim().toLowerCase())) raw[h.trim()] = cells[c] ?? "";
    });
    good.push({ line, r: result, raw });
  });

  const keys = dedupKeys(
    good.map(({ r }) => ({
      localDate: r.date,
      amountMinor: r.amountMinor,
      description: r.descriptionRaw,
      balanceMinor: r.balanceMinor,
    })),
  );

  const transactions: StatementTransaction[] = good.map(({ r, raw }, i) => {
    const merchantCountry = normaliseCountry(r.country);
    return {
      externalId: r.id ?? `hash:${sha256(`${format.id}|${keys[i]}`)}`,
      localDate: r.date,
      occurredAt: ukLocalToInstant(r.date, r.time),
      amountMinor: r.amountMinor,
      currency: r.currency,
      ...(r.originalAmountMinor !== undefined && { originalAmountMinor: r.originalAmountMinor }),
      ...(r.originalCurrency !== undefined && { originalCurrency: r.originalCurrency }),
      descriptionRaw: r.descriptionRaw,
      description: cleanDescription(r.descriptionRaw),
      ...(r.counterparty !== undefined && { counterparty: r.counterparty }),
      ...(r.providerCategory !== undefined && { providerCategory: r.providerCategory }),
      ...(merchantCountry && { merchantCountry }),
      raw,
    };
  });

  return {
    format: format.id,
    formatLabel: format.label,
    account: format.account,
    fileName: basename(fileName),
    fileHash: sha256(bytes),
    transactions,
    skipped,
  };
}
