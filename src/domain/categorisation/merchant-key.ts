/** Words that say nothing about who the merchant is. */
const NOISE = new Set([
  "ltd", "limited", "plc", "llp", "uk", "gb", "london", "card", "payment", "purchase", "contactless",
  "online", "www", "com", "co", "the", "pos", "visa", "debit", "ref", "via", "store", "stores",
]);

/**
 * A stable key for "the same merchant", e.g. "TESCO STORES 3291 LONDON" and "Tesco Stores 1182"
 * both become "tesco". Digits, store numbers, punctuation and noise words are dropped; the first
 * two meaningful words are kept. Returns null when nothing meaningful is left.
 */
export function merchantKey(description: string): string | null {
  const words = description
    .toLowerCase()
    .replace(/\*.*$/, (m) => m.replace(/\*/g, " ")) // "AMZN Mktp*AB12" -> "amzn mktp ab12"
    .replace(/[^a-z&' ]+/g, " ")
    .replace(/'/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !NOISE.has(w));
  return words.length ? words.slice(0, 2).join(" ") : null;
}
