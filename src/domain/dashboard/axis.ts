const NICE = [1, 2, 2.5, 5, 10];
const MAX_STEPS = 5;

/**
 * Round values for a money axis, in pence: from 0 up to the first step at or above `maxMinor`,
 * in at most five equal steps of whole pounds.
 */
export function axisTicks(maxMinor: number): number[] {
  const rough = Math.max(maxMinor / 100, 1) / MAX_STEPS;
  const power = 10 ** Math.floor(Math.log10(rough));
  const pounds = Math.max(1, (NICE.find((n) => n * power >= rough) ?? 10) * power);
  // £2.50 steps would need pence on the labels.
  const step = Math.round((Number.isInteger(pounds) ? pounds : Math.ceil(pounds)) * 100);
  const count = Math.max(1, Math.ceil(maxMinor / step));
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}
