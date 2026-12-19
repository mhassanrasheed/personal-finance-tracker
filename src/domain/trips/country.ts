/**
 * Countries for trip spending. Providers report a shop's country in different shapes
 * ("GB", "GBR", "UNITED KINGDOM"); everything is stored as ISO 3166 alpha-2.
 */

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

/** Name for an alpha-2 code, e.g. "PK" -> "Pakistan". "EU" is the euro area. */
export function countryName(code: string): string {
  if (code === EURO_AREA) return "Euro area";
  const name = regionNames.of(code);
  return name && name !== code ? name : code;
}

/** Region codes Intl names that aren't countries. */
const NOT_COUNTRIES = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ"]);

/** The current code for an alpha-2 region ("UK" -> "GB", "FX" -> "FR"), or null if it isn't a country. */
function canonicalAlpha2(code: string): string | null {
  if (!/^[A-Z]{2}$/.test(code)) return null;
  let canonical: string;
  try {
    canonical = Intl.getCanonicalLocales(`und-${code}`)[0]!.slice(4);
  } catch {
    return null;
  }
  if (!/^[A-Z]{2}$/.test(canonical) || NOT_COUNTRIES.has(canonical)) return null;
  const name = regionNames.of(canonical);
  return name && name !== canonical && name !== "Unknown Region" ? canonical : null;
}

/** Common alpha-3 codes (Intl has no alpha-3 lookup). */
const ALPHA3: Record<string, string> = {
  GBR: "GB", IRL: "IE", PAK: "PK", TUR: "TR", USA: "US", CAN: "CA", ARE: "AE", SAU: "SA", QAT: "QA", OMN: "OM",
  BHR: "BH", KWT: "KW", EGY: "EG", MAR: "MA", IND: "IN", BGD: "BD", LKA: "LK", NPL: "NP", MDV: "MV", CHN: "CN",
  HKG: "HK", JPN: "JP", KOR: "KR", SGP: "SG", MYS: "MY", THA: "TH", IDN: "ID", AUS: "AU", NZL: "NZ", ZAF: "ZA",
  KEN: "KE", MEX: "MX", BRA: "BR", FRA: "FR", DEU: "DE", ESP: "ES", PRT: "PT", ITA: "IT", NLD: "NL", BEL: "BE",
  LUX: "LU", CHE: "CH", AUT: "AT", DNK: "DK", SWE: "SE", NOR: "NO", FIN: "FI", ISL: "IS", POL: "PL", CZE: "CZ",
  SVK: "SK", HUN: "HU", ROU: "RO", BGR: "BG", GRC: "GR", CYP: "CY", MLT: "MT", HRV: "HR", SVN: "SI", EST: "EE",
  LVA: "LV", LTU: "LT", GEO: "GE", AZE: "AZ", ALB: "AL", MNE: "ME", BIH: "BA", SRB: "RS", MKD: "MK",
};

/** Names banks use that differ from the standard English ones. */
const ALIASES: Record<string, string> = {
  "united kingdom": "GB", uk: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB",
  "northern ireland": "GB", turkey: "TR", turkiye: "TR", usa: "US", "united states of america": "US",
  uae: "AE", "czech republic": "CZ", holland: "NL", "south korea": "KR", "korea, republic of": "KR",
};

const fold = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

let byName: Map<string, string> | null = null;
function nameIndex(): Map<string, string> {
  if (byName) return byName;
  byName = new Map(Object.entries(ALIASES));
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (canonicalAlpha2(code) === code) byName.set(fold(regionNames.of(code)!), code);
    }
  }
  return byName;
}

/** Turns "GB", "gbr", "United Kingdom" or "TÜRKİYE" into an alpha-2 code. Null when unrecognised. */
export function normaliseCountry(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  const upper = v.toUpperCase();
  const alpha2 = canonicalAlpha2(upper);
  if (alpha2) return alpha2;
  if (ALPHA3[upper]) return ALPHA3[upper];
  return nameIndex().get(fold(v)) ?? null;
}

/** Marks euro spend whose country is unknown. Not a real country code. */
export const EURO_AREA = "EU";

/** Currencies used in one country (or the euro area), so foreign spend in them places itself. */
const CURRENCY_COUNTRY: Record<string, string> = {
  EUR: EURO_AREA, PKR: "PK", TRY: "TR", USD: "US", AED: "AE", SAR: "SA", QAR: "QA", OMR: "OM", BHD: "BH",
  KWD: "KW", EGP: "EG", MAD: "MA", INR: "IN", BDT: "BD", LKR: "LK", NPR: "NP", MVR: "MV", CNY: "CN", HKD: "HK",
  JPY: "JP", KRW: "KR", SGD: "SG", MYR: "MY", THB: "TH", IDR: "ID", AUD: "AU", NZD: "NZ", ZAR: "ZA", KES: "KE",
  CAD: "CA", MXN: "MX", BRL: "BR", CHF: "CH", DKK: "DK", SEK: "SE", NOK: "NO", ISK: "IS", PLN: "PL", CZK: "CZ",
  HUF: "HU", RON: "RO", BGN: "BG", GEL: "GE", AZN: "AZ", ALL: "AL", RSD: "RS", MKD: "MK", BAM: "BA",
};

export function countryOfCurrency(currency: string | null | undefined): string | null {
  return currency ? (CURRENCY_COUNTRY[currency.toUpperCase()] ?? null) : null;
}

/**
 * Where a payment was made: the provider's country first, then the foreign currency it was paid in.
 * Null when there's no sign (most pound payments without a country).
 */
export function placeOf(t: { merchantCountry: string | null; originalCurrency: string | null }): string | null {
  return t.merchantCountry ?? countryOfCurrency(t.originalCurrency);
}
