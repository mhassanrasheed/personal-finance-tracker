const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" });
const long = fmt({ month: "long", year: "numeric" });
const short = fmt({ month: "short" });
const shortYear = fmt({ month: "short", year: "numeric" });
const at = (month: string) => new Date(`${month}-01T00:00:00Z`);

/** "December 2026". */
export const monthName = (m: string) => long.format(at(m));
/** "Dec". */
export const monthShort = (m: string) => short.format(at(m));
/** "Dec 2026". */
export const monthShortYear = (m: string) => shortYear.format(at(m));
/** "23%", or a dash with no income. */
export const rateText = (rate: number | null) => (rate === null ? "–" : `${Math.round(rate * 100)}%`);
