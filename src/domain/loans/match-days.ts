/** How many days apart two records of the same money can be. */
export const MATCH_DAYS = 3;

const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

export const daysApart = (a: string, b: string) => Math.abs(day(a) - day(b));
