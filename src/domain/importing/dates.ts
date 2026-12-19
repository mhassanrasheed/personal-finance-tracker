export const APP_TIME_ZONE = "Europe/London";

/** Today in the UK, "YYYY-MM-DD". */
export const todayUk = () => new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE }).format(new Date());

/** "31/01/2030" (UK, day first) or "2030-01-31" -> "2030-01-31". Returns null if not a real date. */
export function parseStatementDate(input: string | undefined): string | null {
  if (!input) return null;
  const s = input.trim();
  let y: number, mo: number, d: number;
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) {
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else {
    return null;
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/**
 * Converts a wall-clock date and time in the UK to the exact instant, handling GMT/BST.
 * `time` is "HH:MM" or "HH:MM:SS"; without a time, midnight UK time is used.
 */
export function ukLocalToInstant(date: string, time = "00:00:00", timeZone = APP_TIME_ZONE): Date {
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const [h = 0, mi = 0, se = 0] = time.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi, se);
  let utc = wall - zoneOffsetMs(wall, timeZone);
  const second = zoneOffsetMs(utc, timeZone);
  utc = wall - second;
  return new Date(utc);
}
