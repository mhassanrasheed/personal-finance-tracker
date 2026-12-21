import { type DashboardRow, isMoneyIn, spendOf } from "../dashboard/spending";
import { type LedgerEntry, balanceChange, isMoneyOut } from "../loans";
import { REMITTANCE_PURPOSES, type RemittancePurpose } from "../model/values";
import { PURPOSE_CATEGORY, PURPOSE_LABELS, type Remittance, totalPaidMinor } from "../remittances/remittance";
import { investedOf, type SavingsMonth, sentHomeOf } from "../savings/savings";
import { REMITTANCE_KINDS } from "../transactions/kinds";

/** A UK tax year runs from 6 April to 5 April. A tax year is named by the year it starts in. */
export const TAX_YEAR_START = "04-06";

export interface TaxYear {
  /** The year it starts in, e.g. 2025 for 6 April 2025 to 5 April 2026. */
  start: number;
  /** "2025/26". */
  label: string;
  /** "YYYY-MM-DD", inclusive. */
  from: string;
  to: string;
}

export function taxYear(start: number): TaxYear {
  return { start, label: `${start}/${String((start + 1) % 100).padStart(2, "0")}`, from: `${start}-${TAX_YEAR_START}`, to: `${start + 1}-04-05` };
}

/** The tax year a UK day falls in. */
export const taxYearOf = (day: string): TaxYear => taxYear(day.slice(5) >= TAX_YEAR_START ? Number(day.slice(0, 4)) : Number(day.slice(0, 4)) - 1);

const DAY_MS = 86_400_000;
const dayNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / DAY_MS;
const shiftYear = (d: string, years: number) => `${Number(d.slice(0, 4)) + years}${d.slice(4) === "-02-29" ? "-02-28" : d.slice(4)}`;
const daysBetween = (from: string, to: string) => (to < from ? 0 : dayNum(to) - dayNum(from) + 1);

export interface Line {
  key: string;
  label: string;
  minor: number;
}

export interface Coverage {
  /** Days of the year so far (the whole year once it has ended). */
  days: number;
  /** Of those, days your bank history covers. */
  bankDays: number;
  /** bankDays ÷ days. */
  share: number;
  /** First day of the year your bank history covers; null when it covers none of it. */
  bankFrom: string | null;
  /** Transfers home are recorded for this year (LemFi statements, ones added by hand) even before bank history. */
  transfersRecorded: boolean;
}

export interface TaxYearSummary {
  year: TaxYear;
  /** The last day counted: today for the current year, else the year's last day. */
  through: string;
  soFar: boolean;
  income: { totalMinor: number; lines: Line[] };
  /** Interest received (already part of income). */
  interestMinor: number;
  spending: { totalMinor: number; byCategory: Line[] };
  /** Sent home as the Overview and Savings count it: bank payments to transfer services, loans left out. */
  sentHome: { totalMinor: number; byPurpose: Line[]; loansAbroadMinor: number };
  /** What your recorded transfers add up to for the year (all purposes, fees included), bank history or not. */
  recordedTransfersMinor: number;
  recordedTransfers: number;
  /** Into investments less what came out. Part of what you kept. */
  investedMinor: number;
  /** Income less spending and money sent home. */
  keptMinor: number;
  rate: number | null;
  /** Loans in pounds from the Loans page: money out (lent, paying back) and in (paid back, borrowed). */
  loans: { outMinor: number; inMinor: number; netMinor: number };
  /** Months of the year (6th to 5th), labelled by the month they start in. */
  months: SavingsMonth[];
  coverage: Coverage;
}

export interface TaxYearInput {
  /** Dashboard rows (shared bills at your share) covering at least the year up to `through`. */
  rows: readonly DashboardRow[];
  remittances: readonly Remittance[];
  loans: readonly LedgerEntry[];
  /** First day of your bank history; null with none. */
  bankFrom: string | null;
}

const PURPOSE_OF = new Map<string, RemittancePurpose>(Object.entries(PURPOSE_CATEGORY).map(([p, slug]) => [slug, p as RemittancePurpose]));
const isLoanRow = (r: DashboardRow) => r.categorySlug === "loans" || r.categoryLeafSlug === PURPOSE_CATEGORY.loan;

function incomeLine(r: DashboardRow): { key: string; label: string } {
  if (r.kind === "interest_earned") return { key: "interest", label: "Interest" };
  if (r.categoryLeafSlug === "income.salary") return { key: "salary", label: "Salary" };
  return { key: "other", label: "Other income" };
}

const addTo = (map: Map<string, Line>, key: string, label: string, minor: number) => {
  if (minor === 0) return;
  const l = map.get(key) ?? { key, label, minor: 0 };
  l.minor += minor;
  map.set(key, l);
};
const sorted = (map: Map<string, Line>) => [...map.values()].filter((l) => l.minor !== 0).sort((a, b) => b.minor - a.minor || a.label.localeCompare(b.label));

/** Month k of a tax year (0 = 6 April to 5 May). */
function monthsOf(year: TaxYear): { key: string; from: string; to: string }[] {
  return Array.from({ length: 12 }, (_, k) => {
    const start = new Date(Date.UTC(year.start, 3 + k, 6));
    const end = new Date(Date.UTC(year.start, 4 + k, 5));
    return { key: start.toISOString().slice(0, 7), from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  });
}

/**
 * One tax year, counted by the same rules as the rest of the app: income and spending as on the Overview
 * (shared bills at your share), sent home and invested as on Savings, transfers as on Remittances and
 * loans as on the Loans page. Only days up to `through` count. A summary of your records, not tax advice.
 */
export function summariseTaxYear(input: TaxYearInput, year: TaxYear, through: string): TaxYearSummary {
  const last = through < year.to ? through : year.to;
  const inYear = (d: string) => d >= year.from && d <= last;
  const rows = input.rows.filter((r) => inYear(r.localDate));

  const income = new Map<string, Line>();
  const spending = new Map<string, Line>();
  const purposes = new Map<string, Line>();
  let interestMinor = 0;
  let loansAbroadMinor = 0;
  let investedMinor = 0;
  for (const r of rows) {
    if (isMoneyIn(r)) {
      const { key, label } = incomeLine(r);
      addTo(income, key, label, r.amountMinor);
      if (key === "interest") interestMinor += r.amountMinor;
    }
    addTo(spending, r.categorySlug ?? "uncategorised", r.categoryName ?? "Not categorised", spendOf(r));
    const home = sentHomeOf(r);
    if (home !== 0) {
      const p = PURPOSE_OF.get(r.categoryLeafSlug ?? "") ?? "other";
      addTo(purposes, p, PURPOSE_LABELS[p], home);
    } else if (REMITTANCE_KINDS.has(r.kind) && isLoanRow(r)) loansAbroadMinor -= r.amountMinor;
    investedMinor += investedOf(r);
  }
  const sum = (m: Map<string, Line>) => [...m.values()].reduce((s, l) => s + l.minor, 0);
  const incomeMinor = sum(income);
  const spentMinor = sum(spending);
  const sentHomeMinor = sum(purposes);
  const keptMinor = incomeMinor - spentMinor - sentHomeMinor;

  const recorded = input.remittances.filter((r) => inYear(r.sentOn));
  const loans = input.loans.filter((e) => e.currency === "GBP" && inYear(e.date));
  const outMinor = loans.filter((e) => isMoneyOut(e.type)).reduce((s, e) => s + e.amountMinor, 0);
  const inMinor = loans.filter((e) => !isMoneyOut(e.type)).reduce((s, e) => s + e.amountMinor, 0);

  const months: SavingsMonth[] = monthsOf(year)
    .filter((m) => m.from <= last)
    .map((m) => {
      const own = rows.filter((r) => r.localDate >= m.from && r.localDate <= m.to);
      const inc = own.filter(isMoneyIn).reduce((s, r) => s + r.amountMinor, 0);
      const spent = own.reduce((s, r) => s + spendOf(r), 0);
      const home = own.reduce((s, r) => s + sentHomeOf(r), 0);
      const invested = own.reduce((s, r) => s + investedOf(r), 0);
      const kept = inc - spent - home;
      return {
        month: m.key,
        incomeMinor: inc,
        spentMinor: spent,
        sentHomeMinor: home,
        investedMinor: invested,
        keptMinor: kept,
        leftMinor: kept - invested,
        rate: inc > 0 ? kept / inc : null,
        finished: m.to < through,
      };
    });

  const days = daysBetween(year.from, last);
  const bankStart = input.bankFrom && input.bankFrom > year.from ? input.bankFrom : year.from;
  const bankDays = input.bankFrom && input.bankFrom <= last ? daysBetween(bankStart, last) : 0;

  return {
    year,
    through: last,
    soFar: through < year.to,
    income: { totalMinor: incomeMinor, lines: sorted(income) },
    interestMinor,
    spending: { totalMinor: spentMinor, byCategory: sorted(spending) },
    sentHome: {
      totalMinor: sentHomeMinor,
      byPurpose: REMITTANCE_PURPOSES.map((p) => purposes.get(p)).filter((l): l is Line => Boolean(l && l.minor !== 0)),
      loansAbroadMinor,
    },
    recordedTransfersMinor: recorded.reduce((s, r) => s + totalPaidMinor(r), 0),
    recordedTransfers: recorded.length,
    investedMinor,
    keptMinor,
    rate: incomeMinor > 0 ? keptMinor / incomeMinor : null,
    loans: { outMinor, inMinor, netMinor: loans.reduce((s, e) => s + balanceChange(e), 0) },
    months,
    coverage: { days, bankDays, share: days > 0 ? bankDays / days : 0, bankFrom: bankDays > 0 ? bankStart : null, transfersRecorded: recorded.length > 0 },
  };
}

export interface TaxYears {
  today: string;
  /** Every tax year with any data, newest first. */
  years: TaxYear[];
  selected: TaxYearSummary;
  /** For the current year: last tax year up to the same day. */
  lastYearSoFar: TaxYearSummary | null;
  /** Each year's summary (the current one so far), newest first, for side by side. */
  all: TaxYearSummary[];
}

/** Port: what the tax-year summary reads. */
export interface TaxYearSource {
  /** Dashboard rows between two days (shared bills at your share). */
  rowsBetween(from: string, to: string): Promise<DashboardRow[]>;
  remittances(): Promise<Remittance[]>;
  /** Loan entries as the Loans page counts them. */
  loanEntries(): Promise<LedgerEntry[]>;
  bankFrom(): Promise<string | null>;
}

/** Tax years with any data, and the chosen one (the current one by default). */
export async function loadTaxYears(source: TaxYearSource, today: string, chosen: number | null): Promise<TaxYears> {
  const [remittances, loans, bankFrom] = await Promise.all([source.remittances(), source.loanEntries(), source.bankFrom()]);
  const current = taxYearOf(today);
  const firsts = [bankFrom, ...remittances.map((r) => r.sentOn), ...loans.map((e) => e.date)].filter((d): d is string => Boolean(d) && d! <= today);
  const first = firsts.length ? taxYearOf(firsts.sort()[0]!).start : current.start;
  const years = Array.from({ length: current.start - first + 1 }, (_, i) => taxYear(current.start - i));
  const rows = await source.rowsBetween(taxYear(first).from, today);
  const input = { rows, remittances, loans, bankFrom };
  const all = years.map((y) => summariseTaxYear(input, y, today));
  const selected = all.find((s) => s.year.start === chosen) ?? all[0]!;
  const previous = taxYear(selected.year.start - 1);
  const lastYearSoFar = selected.soFar && years.some((y) => y.start === previous.start) ? summariseTaxYear(input, previous, shiftYear(today, -1)) : null;
  return { today, years, selected, lastYearSoFar, all };
}

export interface CsvRow {
  section: string;
  item: string;
  minor: number;
}

/** The year's summary as rows for a CSV: totals only, no transactions. */
export function taxYearRows(s: TaxYearSummary): CsvRow[] {
  return [
    ...s.income.lines.map((l) => ({ section: "Income", item: l.label, minor: l.minor })),
    { section: "Income", item: "Total", minor: s.income.totalMinor },
    ...s.spending.byCategory.map((l) => ({ section: "Spending", item: l.label, minor: l.minor })),
    { section: "Spending", item: "Total", minor: s.spending.totalMinor },
    ...s.sentHome.byPurpose.map((l) => ({ section: "Sent home", item: l.label, minor: l.minor })),
    { section: "Sent home", item: "Total, loans left out", minor: s.sentHome.totalMinor },
    { section: "Sent home", item: "Loans sent abroad", minor: s.sentHome.loansAbroadMinor },
    { section: "Kept", item: "Income less spending and sent home", minor: s.keptMinor },
    { section: "Kept", item: "Of which invested", minor: s.investedMinor },
    { section: "Loans", item: "Money out (lent, paying back)", minor: s.loans.outMinor },
    { section: "Loans", item: "Money in (paid back, borrowed)", minor: s.loans.inMinor },
  ];
}

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** CSV text: a header, the period, then one line per figure in pounds. */
export function taxYearCsv(s: TaxYearSummary): string {
  const lines = [
    ["Section", "Item", "Amount (GBP)"],
    ["Tax year", s.year.label, ""],
    ["Period", `${s.year.from} to ${s.through}${s.soFar ? " (so far)" : ""}`, ""],
    ["Bank history", `${Math.round(s.coverage.share * 100)}% of days`, ""],
    ...taxYearRows(s).map((r) => [r.section, r.item, (r.minor / 100).toFixed(2)]),
    ["Note", "A summary of your records, not tax advice", ""],
  ];
  return `${lines.map((l) => l.map(cell).join(",")).join("\n")}\n`;
}
