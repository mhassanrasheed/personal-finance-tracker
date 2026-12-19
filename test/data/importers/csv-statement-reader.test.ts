import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readCsvStatement, UnsupportedStatementError } from "../../../src/data/importers/csv-statement-reader";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "..", "..", "fixtures", "synthetic", name));
const read = (name: string) => readCsvStatement(name, fixture(name));

describe("readCsvStatement (synthetic exports)", () => {
  it("reads Monzo, keeping its own ids, times and foreign amounts", () => {
    const s = read("monzo.csv");
    expect(s.format).toBe("monzo_csv");
    expect(s.account.institutionId).toBe("monzo");
    expect(s.transactions).toHaveLength(4);
    const [coffee, , paris, salary] = s.transactions;
    expect(coffee).toMatchObject({ externalId: "tx_synthetic_0001", localDate: "2030-03-01", amountMinor: -320, providerCategory: "Eating out" });
    expect(coffee!.occurredAt.toISOString()).toBe("2030-03-01T08:15:00.000Z");
    expect(paris).toMatchObject({ amountMinor: -860, currency: "GBP", originalAmountMinor: -1000, originalCurrency: "EUR" });
    expect(salary!.amountMinor).toBe(185000);
  });

  it("drops personal columns from the stored raw row", () => {
    const [coffee] = read("monzo.csv").transactions;
    expect(coffee!.raw).not.toHaveProperty("Address");
    expect(coffee!.raw).toHaveProperty("Name", "Example Coffee Co");
    for (const t of read("barclays.csv").transactions) expect(t.raw).not.toHaveProperty("Account");
    for (const t of read("amex.csv").transactions) {
      for (const col of ["Card Member", "Account #", "Address", "Postcode"]) expect(t.raw).not.toHaveProperty(col);
    }
  });

  it("reads Starling and keeps two identical coffees apart", () => {
    const s = read("starling.csv");
    expect(s.format).toBe("starling_csv");
    const [a, b] = s.transactions;
    expect(a!.amountMinor).toBe(-300);
    expect(a!.externalId).toMatch(/^hash:/);
    expect(a!.externalId).not.toBe(b!.externalId);
    expect(s.transactions[3]!.amountMinor).toBe(25000);
  });

  it("reads Barclays, tidies tab-padded memos, and reports unreadable rows by line only", () => {
    const s = read("barclays.csv");
    expect(s.format).toBe("barclays_csv");
    expect(s.transactions).toHaveLength(4);
    expect(s.transactions[0]).toMatchObject({ amountMinor: -4500, description: "EXAMPLE ENERGY DDR", providerCategory: "Direct Debit" });
    expect(s.skipped).toEqual([{ line: 6, reason: "unreadable amount" }]);
  });

  it("reads Amex with purchases as money out and payments as money in", () => {
    const s = read("amex.csv");
    expect(s.format).toBe("amex_csv");
    expect(s.account).toMatchObject({ institutionId: "amex_uk", type: "credit_card", isLiability: true });
    expect(s.transactions.map((t) => t.amountMinor)).toEqual([-5999, 20000, 1999]);
    // The country is kept (as a code) even though the address columns are dropped.
    expect(s.transactions.map((t) => t.merchantCountry)).toEqual(["GB", undefined, undefined]);
    expect(JSON.stringify(s.transactions.map((t) => t.raw))).not.toMatch(/UNITED KINGDOM|Example Road/);
  });

  it("gives the same ids when the same file is read twice", () => {
    expect(read("starling.csv").transactions.map((t) => t.externalId)).toEqual(
      read("starling.csv").transactions.map((t) => t.externalId),
    );
  });

  it("keeps ids stable when a later export overlaps an earlier one", () => {
    const full = fixture("barclays.csv").toString();
    const lines = full.trim().split("\n");
    const firstHalf = [lines[0], ...lines.slice(1, 3)].join("\n");
    const a = readCsvStatement("a.csv", Buffer.from(firstHalf)).transactions.map((t) => t.externalId);
    const b = readCsvStatement("b.csv", Buffer.from(full)).transactions.map((t) => t.externalId);
    expect(b.slice(0, 2)).toEqual(a);
  });

  it("leaves out £0 rows, such as card checks, without reporting them as unreadable", () => {
    const header = fixture("monzo.csv").toString("utf8").split("\n")[0];
    const csv = Buffer.from(
      `${header}\ntx_synthetic_0100,02/03/2030,10:00:00,Card payment,Example Transit,,Transport,0.00,GBP,0.00,GBP,,,,CARD CHECK,,,\n` +
        `tx_synthetic_0101,02/03/2030,11:00:00,Card payment,Sample Grocer,,Groceries,-5.00,GBP,-5.00,GBP,,,,SAMPLE GROCER,,-5.00,\n`,
    );
    const s = readCsvStatement("zero.csv", csv);
    expect(s.transactions).toHaveLength(1);
    expect(s.skipped).toEqual([]);
  });

  it("refuses an unknown layout and says which columns it found", () => {
    const csv = Buffer.from("When,What,How much\n01/03/2030,Thing,1.00\n");
    expect(() => readCsvStatement("x.csv", csv)).toThrow(UnsupportedStatementError);
    expect(() => readCsvStatement("x.csv", csv)).toThrow(/Columns found: When, What, How much/);
  });

  it("refuses empty files", () => {
    expect(() => readCsvStatement("x.csv", Buffer.from(""))).toThrow(UnsupportedStatementError);
  });

  it("handles a byte-order mark and Windows line endings", () => {
    const text = "\uFEFF" + fixture("barclays.csv").toString().replace(/\n/g, "\r\n");
    expect(readCsvStatement("x.csv", Buffer.from(text)).format).toBe("barclays_csv");
  });
});
