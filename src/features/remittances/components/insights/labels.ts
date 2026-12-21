const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
const long = fmt({ month: "long", year: "numeric" });
const short = fmt({ month: "short" });
const shortYear = fmt({ month: "short", year: "numeric" });
const at = (month: string) => new Date(`${month.slice(0, 7)}-01T00:00:00Z`);

/** "December 2026". */
export const monthName = (m: string) => long.format(at(m));
/** "Dec". */
export const monthShort = (m: string) => short.format(at(m));
/** "Dec 2026". */
export const monthShortYear = (m: string) => shortYear.format(at(m));
/** "23%", or a dash when there's nothing to compare. */
export const percent = (x: number | null, digits = 0) => (x === null ? "–" : `${(x * 100).toFixed(digits)}%`);
/** "+12%" / "−8%" against something, or a dash. */
export const change = (x: number | null) => (x === null ? "–" : `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`);
/** "Rs 372.45 to £1". */
export const rateText = (rate: number) => `Rs ${rate.toFixed(2)} to £1`;
/** "1st", "22nd". */
export const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
