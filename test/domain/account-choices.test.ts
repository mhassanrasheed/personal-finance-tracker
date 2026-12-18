import { describe, expect, it } from "vitest";
import { AccountChoiceError, applyAccountChoice, type ParsedStatement } from "../../src/domain/importing";

const monzoFile: ParsedStatement = {
  format: "monzo_csv",
  formatLabel: "Monzo CSV",
  account: { institutionId: "monzo", type: "current", displayName: "Monzo", isLiability: false },
  fileName: "export.csv",
  fileHash: "abc",
  transactions: [],
  skipped: [],
};

describe("applyAccountChoice", () => {
  it("keeps the account the format implies when nothing is chosen", () => {
    expect(applyAccountChoice(monzoFile, undefined).account.displayName).toBe("Monzo");
  });

  it("puts a Monzo file into Monzo Flex, as a liability with its own product", () => {
    const account = applyAccountChoice(monzoFile, "monzo:flex").account;
    expect(account).toMatchObject({ product: "flex", type: "flex", displayName: "Monzo Flex", isLiability: true });
  });

  it("refuses a choice for another bank", () => {
    const barclays = { ...monzoFile, formatLabel: "Barclays CSV", account: { ...monzoFile.account, institutionId: "barclays" } };
    expect(() => applyAccountChoice(barclays, "monzo:flex")).toThrow(AccountChoiceError);
    expect(() => applyAccountChoice(barclays, "monzo:flex")).toThrow(/Barclays CSV file, not Monzo Flex/);
  });

  it("refuses an unknown choice", () => {
    expect(() => applyAccountChoice(monzoFile, "monzo:pot")).toThrow(AccountChoiceError);
  });
});
