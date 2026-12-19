function format(d: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...options });
}

export const formatDay = (d: string, withYear = true): string => format(d, withYear ? { year: "numeric" } : {});

/** "Fri, 5 Dec 2030" */
export const formatWeekday = (d: string): string => format(d, { weekday: "short", year: "numeric" });

export function formatRange(start: string, end: string): string {
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${formatDay(start, !sameYear)} to ${formatDay(end)}`;
}

/** "1 day", "3 trips" */
export const plural = (n: number, one: string): string => `${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;
