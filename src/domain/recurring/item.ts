import type { Cadence, RecurringKind } from "../model/values";
import { addDays, CADENCE_RULES, daysBetween, nextDate } from "./cadence";
import { detectSeries, type Series } from "./detect";
import { comparablePrices, isBillPayment, isSubscriptionPayment, type Price, type RecurringPayment } from "./payment";

/** What you decided about a recurring payment. It belongs to whichever series holds its payment. */
export interface RecurringChoice {
  paymentId: string;
  /** Null when only the name was changed. */
  kind: RecurringKind | null;
  name: string | null;
}

/** "late": the expected date has passed by more than a few days. "stopped": so has the one after it. */
export type RecurringStatus = "active" | "late" | "stopped";

export interface PriceChange {
  from: Price;
  to: Price;
  /** When the new price was first paid. */
  date: string;
}

export interface RecurringItem {
  /** Its oldest payment. */
  id: string;
  name: string;
  /** The payee as your bank gave it. */
  payee: string;
  /** "unsure" when it repeats but nothing says it is a bill or subscription. */
  kind: RecurringKind | "unsure";
  /** True when the kind is your decision. */
  decided: boolean;
  cadence: Cadence;
  /** What to expect next, in pounds: the latest price, or the middle of recent ones when it changes each time. */
  amountMinor: number;
  /** The price in the currency it is charged in, when that isn't pounds. */
  foreignPrice: Price | null;
  varies: boolean;
  monthlyMinor: number;
  lastDate: string;
  nextDate: string;
  status: RecurringStatus;
  priceChange: PriceChange | null;
  account: string;
  category: string | null;
  /** Finds these payments on the Transactions page. */
  search: string;
  /** Newest first. */
  payments: RecurringPayment[];
}

export interface DetectInput {
  payments: readonly RecurringPayment[];
  choices: readonly RecurringChoice[];
  today: string;
  /** The last day each account has any transaction for, so an account you haven't imported lately isn't called late. */
  accountsThrough: ReadonlyMap<string, string>;
}

/** How long an account may go without news before silence counts as a missed payment. */
const STALE_DAYS = 35;

const median = (n: readonly number[]) => [...n].sort((a, b) => a - b)[Math.floor((n.length - 1) / 2)]!;
const alike = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.01;

export const monthlyCost = (amountMinor: number, cadence: Cadence) => Math.round((amountMinor * CADENCE_RULES[cadence].perYear) / 12);

/** The last time a fixed price changed. Amounts that move every time (energy, exchange rates) have no price to change. */
function pricing(payments: readonly RecurringPayment[]): { varies: boolean; change: PriceChange | null } {
  const prices = comparablePrices(payments);
  const steps = prices.slice(1).flatMap((p, i) => (alike(p.amountMinor, prices[i]!.amountMinor) ? [] : [i + 1]));
  if (steps.length * 2 > prices.length - 1) return { varies: true, change: null };
  const at = steps.at(-1);
  return { varies: false, change: at === undefined ? null : { from: prices[at - 1]!, to: prices[at]!, date: payments[at]!.date } };
}

function statusOf(next: string, cadence: Cadence, asOf: string): RecurringStatus {
  const late = addDays(next, CADENCE_RULES[cadence].grace);
  if (asOf <= late) return "active";
  return asOf <= nextDate(late, cadence) ? "late" : "stopped";
}

/** The words every description starts with, or the latest description when they share none. */
function searchFor(payments: readonly RecurringPayment[]): string {
  const all = payments.map((p) => p.description.split(/\s+/));
  const latest = all.at(-1)!;
  const differ = latest.findIndex((w, i) => all.some((words) => words[i]?.toLowerCase() !== w.toLowerCase()));
  return latest.slice(0, differ === -1 ? undefined : differ).join(" ") || latest.join(" ");
}

function kindOf(payments: readonly RecurringPayment[]): RecurringItem["kind"] {
  const latest = payments.at(-1)!;
  if (isSubscriptionPayment(latest)) return "subscription";
  return isBillPayment(latest) ? "bill" : "unsure";
}

function toItem({ cadence, payments }: Series, choice: RecurringChoice | undefined, { today, accountsThrough }: DetectInput): RecurringItem {
  const latest = payments.at(-1)!;
  const { varies, change } = pricing(payments);
  const amountMinor = varies ? median(payments.slice(-6).map((p) => p.amountMinor)) : latest.amountMinor;
  const next = nextDate(latest.date, cadence, cadence === "monthly" ? median(payments.slice(-6).map((p) => Number(p.date.slice(8)))) : undefined);
  const through = accountsThrough.get(latest.accountId) ?? latest.date;
  const oldest = addDays(today, -STALE_DAYS);
  const price = comparablePrices(payments).at(-1)!;
  return {
    id: payments[0]!.id,
    name: choice?.name ?? latest.payee,
    payee: latest.payee,
    kind: choice?.kind ?? kindOf(payments),
    decided: Boolean(choice?.kind),
    cadence,
    amountMinor,
    foreignPrice: price.currency === "GBP" || varies ? null : price,
    varies,
    monthlyMinor: monthlyCost(amountMinor, cadence),
    lastDate: latest.date,
    nextDate: next,
    status: statusOf(next, cadence, through > today ? today : through > oldest ? through : oldest),
    priceChange: change,
    account: latest.account,
    category: latest.category,
    search: searchFor(payments),
    payments: [...payments].reverse(),
  };
}

export interface Recurring {
  /** Dearest by month first. */
  items: RecurringItem[];
  /** Filed under Subscriptions, but with no pattern to go on. Newest first. */
  noPattern: RecurringPayment[];
}

/** Finds your recurring payments and applies what you decided about them. `choices` go oldest first: the latest wins. */
export function findRecurring(input: DetectInput): Recurring {
  const { series, noPattern } = detectSeries(input.payments);
  const choices = new Map(input.choices.map((c, i) => [c.paymentId, { ...c, order: i }]));
  const items = series.map((s) => {
    const own = s.payments.flatMap((p) => choices.get(p.id) ?? []).sort((a, b) => b.order - a.order)[0];
    return toItem(s, own, input);
  });
  return { items: items.sort((a, b) => b.monthlyMinor - a.monthlyMinor || a.name.localeCompare(b.name)), noPattern };
}

export interface UpcomingPayment {
  item: RecurringItem;
  date: string;
  /** Its date has passed, and it hasn't shown up yet. */
  overdue: boolean;
}

/** What should leave your accounts from today through `days` days ahead, soonest first. */
export function upcoming(items: readonly RecurringItem[], today: string, days = 30): UpcomingPayment[] {
  const until = addDays(today, days);
  const out: UpcomingPayment[] = [];
  for (const item of items) {
    if (item.status !== "active") continue;
    for (let date = item.nextDate; date <= until; date = nextDate(date, item.cadence, Number(item.nextDate.slice(8)))) {
      out.push({ item, date, overdue: daysBetween(date, today) > 0 });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.item.name.localeCompare(b.item.name));
}

export interface RecurringSummary {
  subscriptions: RecurringItem[];
  bills: RecurringItem[];
  /** Repeating payments to say yes or no to. Not counted anywhere until then. */
  unsure: RecurringItem[];
  stopped: RecurringItem[];
  dismissed: RecurringItem[];
  subscriptionsMonthlyMinor: number;
  subscriptionsYearlyMinor: number;
  billsMonthlyMinor: number;
  upcoming: UpcomingPayment[];
  upcomingMinor: number;
}

/** Sorts items into the parts of the page. Late ones still count: you are probably still paying for them. */
export function summariseRecurring(items: readonly RecurringItem[], today: string): RecurringSummary {
  const going = items.filter((i) => i.status !== "stopped");
  const subscriptions = going.filter((i) => i.kind === "subscription");
  const bills = going.filter((i) => i.kind === "bill");
  const monthly = (list: readonly RecurringItem[]) => list.reduce((sum, i) => sum + i.monthlyMinor, 0);
  const soon = upcoming([...subscriptions, ...bills], today);
  return {
    subscriptions,
    bills,
    unsure: going.filter((i) => i.kind === "unsure"),
    stopped: items.filter((i) => i.status === "stopped" && (i.kind === "subscription" || i.kind === "bill")),
    dismissed: items.filter((i) => i.kind === "dismissed"),
    subscriptionsMonthlyMinor: monthly(subscriptions),
    subscriptionsYearlyMinor: subscriptions.reduce((sum, i) => sum + i.amountMinor * CADENCE_RULES[i.cadence].perYear, 0),
    billsMonthlyMinor: monthly(bills),
    upcoming: soon,
    upcomingMinor: soon.reduce((sum, u) => sum + u.item.amountMinor, 0),
  };
}
