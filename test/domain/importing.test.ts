import { describe, expect, it } from "vitest";
import { dedupKeys, parseMoneyToMinor, parseStatementDate, ukLocalToInstant } from "../../src/domain/importing";

describe("parseMoneyToMinor", () => {
  it.each([
    ["12.34", 1234],
    ["-12.34", -1234],
    ["+12.34", 1234],
    ["1,234.56", 123456],
    ["£12.34", 1234],
    ["-£0.05", -5],
    ["(12.34)", -1234],
    ["12", 1200],
    ["12.3", 1230],
    ["-110000", -11000000],
    [" 7.10 ", 710],
    ["0.1", 10],
  ])("%s -> %d pence", (input, expected) => {
    expect(parseMoneyToMinor(input)).toBe(expected);
  });

  it.each(["", "abc", "12.345", "1.2.3", "--5", undefined])("rejects %s", (input) => {
    expect(parseMoneyToMinor(input)).toBeNull();
  });

  it("never introduces floating-point error", () => {
    // 0.1 + 0.2 style values that break naive parseFloat * 100
    expect(parseMoneyToMinor("1.15")).toBe(115);
    expect(parseMoneyToMinor("4.35")).toBe(435);
    expect(parseMoneyToMinor("1005.99")).toBe(100599);
  });
});

describe("parseStatementDate", () => {
  it("reads UK day-first dates and ISO dates", () => {
    expect(parseStatementDate("01/03/2030")).toBe("2030-03-01");
    expect(parseStatementDate("1/3/2030")).toBe("2030-03-01");
    expect(parseStatementDate("2030-03-01")).toBe("2030-03-01");
  });

  it("rejects impossible dates instead of rolling them over", () => {
    expect(parseStatementDate("31/02/2030")).toBeNull();
    expect(parseStatementDate("13/13/2030")).toBeNull();
    expect(parseStatementDate("yesterday")).toBeNull();
  });
});

describe("ukLocalToInstant", () => {
  it("uses GMT in winter and BST in summer", () => {
    expect(ukLocalToInstant("2030-01-15", "09:00:00").toISOString()).toBe("2030-01-15T09:00:00.000Z");
    expect(ukLocalToInstant("2030-07-15", "09:00:00").toISOString()).toBe("2030-07-15T08:00:00.000Z");
  });

  it("keeps late-evening BST purchases on the right UK day", () => {
    // 31 March 2030 is the day the clocks go forward: 23:30 BST is 22:30 UTC, still the 31st.
    expect(ukLocalToInstant("2030-03-31", "23:30").toISOString()).toBe("2030-03-31T22:30:00.000Z");
  });
});

describe("dedupKeys", () => {
  it("numbers identical rows so two equal coffees are both kept", () => {
    const row = { localDate: "2030-03-02", amountMinor: -300, description: "Example Coffee" };
    const keys = dedupKeys([row, row]);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it("gives the same keys when the same rows are read again", () => {
    const rows = [
      { localDate: "2030-03-02", amountMinor: -300, description: "Example  COFFEE" },
      { localDate: "2030-03-02", amountMinor: -300, description: "example coffee" },
    ];
    expect(dedupKeys(rows)).toEqual(dedupKeys(rows.map((r) => ({ ...r }))));
  });

  it("ignores case and spacing differences in descriptions", () => {
    const [a] = dedupKeys([{ localDate: "2030-03-02", amountMinor: -300, description: "Example\tCoffee " }]);
    const [b] = dedupKeys([{ localDate: "2030-03-02", amountMinor: -300, description: "example coffee" }]);
    expect(a).toBe(b);
  });
});
