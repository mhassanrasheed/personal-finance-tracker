import { addDays } from "../dashboard";

const DAY_MS = 86_400_000;
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const isWeekend = (day: string) => weekday(day) === 0 || weekday(day) === 6;

/** Easter Sunday (the usual Gregorian calculation). */
function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1)).toISOString().slice(0, 10);
}

/** The usual bank holidays in England and Wales. One-off ones (a coronation) aren't known. */
export function bankHolidays(year: number): Set<string> {
  const out = new Set<string>([addDays(easter(year), -2), addDays(easter(year), 1)]);
  // On a weekend, the next free weekday is the holiday instead.
  for (const fixed of [`${year}-01-01`, `${year}-12-25`, `${year}-12-26`]) {
    let day = fixed;
    while (isWeekend(day) || out.has(day)) day = addDays(day, 1);
    out.add(day);
  }
  const mondayFrom = (day: string) => addDays(day, (8 - weekday(day)) % 7);
  out.add(mondayFrom(`${year}-05-01`)).add(mondayFrom(`${year}-05-25`)).add(mondayFrom(`${year}-08-25`));
  return out;
}

/** Pay due on a weekend or bank holiday arrives on the working day before. */
export function workingDayOnOrBefore(day: string): string {
  let d = day;
  while (isWeekend(d) || bankHolidays(Number(d.slice(0, 4))).has(d)) d = addDays(d, -1);
  return d;
}

/** The payday in the month `n` months after the one `day` is in, for pay due on day `due` of the month (or its last day). */
function paydayIn(day: string, n: number, due: number): string {
  const [y, m] = day.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return workingDayOnOrBefore(new Date(Date.UTC(y, m - 1 + n, Math.min(due, last))).toISOString().slice(0, 10));
}

/** The day of the month that explains the most of these paydays, once weekends and bank holidays are allowed for. */
export function usualPayDay(days: readonly string[]): number {
  let best = { due: 1, hits: -1 };
  for (let due = 1; due <= 31; due++) {
    // Pay due on the 1st can arrive at the end of the month before.
    const hits = days.filter((d) => paydayIn(d, 0, due) === d || paydayIn(d, 1, due) === d).length;
    if (hits >= best.hits) best = { due, hits };
  }
  return best.due;
}

/** Payments this many days apart or closer are for the same month. */
export const SAME_MONTH_DAYS = 10;

/** One payment for each time: of any close together, the biggest (a bonus or correction can come beside the pay). Oldest first. */
export function onePerMonth<T extends { date: string; amountMinor: number }>(payments: readonly T[]): T[] {
  const out: T[] = [];
  for (const p of [...payments].sort((a, b) => a.date.localeCompare(b.date))) {
    const last = out.at(-1);
    if (!last || daysBetween(last.date, p.date) > SAME_MONTH_DAYS) out.push(p);
    else if (p.amountMinor > last.amountMinor) out[out.length - 1] = p;
  }
  return out;
}

/** How long after its day pay that hasn't shown up still counts as on its way. */
export const PAY_GRACE_DAYS = 5;

export interface NextPay {
  /** The next payday that hasn't been paid yet. */
  date: string;
  /** Its day has come and the account shows no pay yet. */
  due: boolean;
  /** An earlier payday the app has seen no pay for. */
  unseen: string | null;
}

/** When pay is next expected. `coveredTo` is the last day the account's transactions are known for. Null with fewer than two paydays to go on. */
export function nextPay(paydays: readonly string[], today: string, coveredTo: string): NextPay | null {
  if (paydays.length < 2) return null;
  const due = usualPayDay(paydays.slice(-12));
  const paid = (day: string) => paydays.some((p) => Math.abs(daysBetween(p, day)) <= SAME_MONTH_DAYS);
  let unseen: string | null = null;
  for (let n = -1; ; n++) {
    const date = paydayIn(today, n, due);
    if (paid(date)) continue;
    if (date > today) return { date, due: false, unseen };
    if (coveredTo >= date && daysBetween(date, today) <= PAY_GRACE_DAYS) return { date, due: true, unseen };
    unseen = date;
  }
}
