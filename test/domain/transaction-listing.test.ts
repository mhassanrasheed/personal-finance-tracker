import { describe, expect, it } from "vitest";
import { filterToQuery, groupByDay, isFiltered, monthRange, parseNote, parseTransactionFilter, type TransactionListItem } from "../../src/domain/transactions";

const ACC = "0b6a8e5e-7f8e-4c1a-9a2b-1c2d3e4f5a6b";

describe("parseNote", () => {
  it("trims a note, takes an empty one as none and refuses a very long one", () => {
    expect(parseNote("  for mum ")).toBe("for mum");
    expect(parseNote("  ")).toBeNull();
    expect(parseNote(null)).toBeNull();
    expect(() => parseNote("x".repeat(501))).toThrow("under 500");
  });
});

describe("parseTransactionFilter", () => {
  it("keeps a rule's id", () => {
    const f = parseTransactionFilter({ rule: ACC });
    expect(f).toEqual({ ruleId: ACC, page: 1 });
    expect(isFiltered(f)).toBe(true);
    expect(filterToQuery(f)).toBe(`?rule=${ACC}`);
    expect(parseTransactionFilter({ rule: "x" })).toEqual({ page: 1 });
  });

  it("keeps valid values", () => {
    expect(parseTransactionFilter({ q: " coffee ", account: ACC, month: "2030-03", direction: "out", page: "2" })).toEqual({
      search: "coffee",
      accountId: ACC,
      month: "2030-03",
      direction: "out",
      page: 2,
    });
  });

  it("drops malformed values instead of passing them on", () => {
    expect(parseTransactionFilter({ account: "1; drop table", month: "2030-13", direction: "sideways", page: "-4" })).toEqual({ page: 1 });
    expect(parseTransactionFilter({ page: "abc" }).page).toBe(1);
    expect(parseTransactionFilter({ q: "x".repeat(500) }).search).toHaveLength(100);
  });

  it("keeps a range of days and a figure from another page, dropping malformed ones", () => {
    expect(parseTransactionFilter({ from: "2030-04-06", to: "2031-04-05", figure: "income.other" })).toEqual({
      from: "2030-04-06",
      to: "2031-04-05",
      figure: "income.other",
      page: 1,
    });
    expect(parseTransactionFilter({ from: "2030-4-6", to: "2030-13-01", figure: "income.bonus" })).toEqual({ page: 1 });
    expect(parseTransactionFilter({ figure: "sent-home.holiday" })).toEqual({ page: 1 });
    expect(parseTransactionFilter({ ids: "x" } as never)).toEqual({ page: 1 });
    expect(isFiltered(parseTransactionFilter({ figure: "invested" }))).toBe(true);
    expect(filterToQuery(parseTransactionFilter({ from: "2030-04-06", to: "2031-04-05", figure: "spending.groceries" }), { page: 2 })).toBe(
      "?from=2030-04-06&to=2031-04-05&figure=spending.groceries&page=2",
    );
  });

  it("uses the first value when a parameter repeats", () => {
    expect(parseTransactionFilter({ q: ["a", "b"] }).search).toBe("a");
  });
});

describe("filterToQuery", () => {
  it("round-trips and leaves out defaults", () => {
    const f = parseTransactionFilter({ q: "tea & cake", month: "2030-03" });
    expect(filterToQuery(f)).toBe("?q=tea+%26+cake&month=2030-03");
    expect(filterToQuery(f, { page: 3 })).toBe("?q=tea+%26+cake&month=2030-03&page=3");
    expect(filterToQuery({ page: 1 })).toBe("");
  });
});

describe("monthRange", () => {
  it("knows month lengths, including leap years", () => {
    expect(monthRange("2030-02")).toEqual({ from: "2030-02-01", to: "2030-02-28" });
    expect(monthRange("2032-02")).toEqual({ from: "2032-02-01", to: "2032-02-29" });
    expect(monthRange("2030-12")).toEqual({ from: "2030-12-01", to: "2030-12-31" });
  });
});

describe("type filter", () => {
  it("accepts known kind groups only and round-trips through the query string", () => {
    expect(parseTransactionFilter({ type: "moving" }).type).toBe("moving");
    expect(parseTransactionFilter({ type: "constructor" }).type).toBeUndefined();
    expect(filterToQuery({ page: 1, type: "spending" })).toBe("?type=spending");
  });
});

describe("category filter and sort", () => {
  it("keeps a valid category and sort, drops bad ones, and round-trips", () => {
    const f = parseTransactionFilter({ category: ACC, sort: "amount" });
    expect(f).toEqual({ categoryId: ACC, sort: "amount", page: 1 });
    expect(filterToQuery(f)).toBe(`?category=${ACC}&sort=amount`);
    expect(parseTransactionFilter({ category: "groceries", sort: "random" })).toEqual({ page: 1 });
    expect(parseTransactionFilter({ sort: "date" })).toEqual({ page: 1 });
    expect(parseTransactionFilter({ sort: "toString" })).toEqual({ page: 1 });
  });
});

describe("groupByDay", () => {
  const item = (id: string, localDate: string) => ({ id, localDate }) as TransactionListItem;

  it("puts rows under their day in the order given, with the day's own total and count", () => {
    const groups = groupByDay(
      [item("a", "2030-03-02"), item("b", "2030-03-02"), item("c", "2030-03-01")],
      [
        { day: "2030-03-01", totalMinor: -900, count: 4 },
        { day: "2030-03-02", totalMinor: 150, count: 2 },
      ],
    );
    expect(groups.map((g) => [g.day, g.totalMinor, g.count, g.items.map((t) => t.id)])).toEqual([
      ["2030-03-02", 150, 2, ["a", "b"]],
      ["2030-03-01", -900, 4, ["c"]],
    ]);
  });

  it("has nothing to show for an empty page", () => {
    expect(groupByDay([], [])).toEqual([]);
  });
});

describe("isFiltered", () => {
  it("ignores sorting and paging", () => {
    expect(isFiltered({ page: 3, sort: "amount" })).toBe(false);
    expect(isFiltered({ page: 1, month: "2030-03" })).toBe(true);
  });
});
