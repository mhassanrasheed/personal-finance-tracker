import { describe, expect, it } from "vitest";
import { readLemfiStatement, UnsupportedStatementError } from "../../../src/data/importers";

const csv = (lines: string[]) => new TextEncoder().encode(lines.join("\n"));
const HEADER = "ï»¿Date,Description,Details,Money out (GBP),Money in (GBP),Balance (GBP)";

describe("readLemfiStatement", () => {
  it("reads top-ups and transfers, keeping only what the import needs", () => {
    const rows = readLemfiStatement(
      csv([
        HEADER,
        '"17 Jan, 2030 9:05",Received from Example Sender,Via BARCLAYS BANK UK PLC *0000,,500,500.00',
        '"17 Jan, 2030 09:07",Sent money to Example Person,"Example Person, XX00EXAMPLE0000",500.00,,0.00',
        '"2 Feb, 2030 18:30",Received cash,,,1.5,1.50',
      ]),
    );
    expect(rows).toEqual([
      { type: "top_up", at: "2030-01-17T09:05", amountMinor: 50000, bank: "BARCLAYS", last4: "0000" },
      { type: "sent", at: "2030-01-17T09:07", amountMinor: 50000, recipient: "Example Person" },
      { type: "other", at: "2030-02-02T18:30" },
    ]);
  });

  it("refuses other files", () => {
    expect(() => readLemfiStatement(csv(["Date,Amount", "2030-01-01,1"]))).toThrow(UnsupportedStatementError);
    expect(() => readLemfiStatement(csv([HEADER, "yesterday,Sent money to X,,1,,0"]))).toThrow(UnsupportedStatementError);
  });
});
