/** The same name however it is typed: case, accents, punctuation and spacing don't matter. */
export function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Stands for entries that came without a name. */
export const NO_NAME = "No name";

/** A bank's capitals made readable: "ALEX EXAMPLE" becomes "Alex Example". Anything else is left alone. */
export function readableName(name: string): string {
  const tidy = name.trim().replace(/\s+/g, " ");
  if (tidy !== tidy.toUpperCase()) return tidy;
  return tidy.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());
}

const AUTO = "name-";

/** Address of a person you haven't saved: made from the name without showing it. */
export function autoPersonId(key: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const ch of key) {
    const c = ch.codePointAt(0)!;
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return AUTO + hex(a ^ (b >>> 15)) + hex(b ^ (a >>> 13));
}

export const isAutoPersonId = (id: string) => /^name-[0-9a-f]{16}$/.test(id);
