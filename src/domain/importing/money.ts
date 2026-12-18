/**
 * Parses an amount as written in a bank export into integer minor units (pence), using string
 * arithmetic only, so no floating-point rounding can creep in.
 *
 * Accepts: "12.34", "-12.34", "+12.34", "1,234.56", "£12.34", "-£12.34", "(12.34)" (negative),
 * "12", "12.3", " 12.34 ". Returns null for anything else.
 */
export function parseMoneyToMinor(input: string | undefined): number | null {
  if (input === undefined) return null;
  let s = input.trim().replace(/[£$€\s]/g, "").replace(/,/g, "");
  if (s === "") return null;
  let negative = false;
  if (s.startsWith("(") && s.endsWith(")")) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const pounds = Number(m[1]);
  const pence = Number((m[2] ?? "").padEnd(2, "0"));
  const minor = pounds * 100 + pence;
  if (!Number.isSafeInteger(minor)) return null;
  return negative ? -minor : minor;
}
