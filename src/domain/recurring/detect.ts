import type { Cadence } from "../model/values";
import { cadenceOf } from "./cadence";
import { comparablePrices, isBillPayment, isSubscriptionPayment, type RecurringPayment } from "./payment";

/** Payments to one payee that repeat. */
export interface Series {
  cadence: Cadence;
  /** Oldest first. */
  payments: RecurringPayment[];
}

/** Further apart than this, two amounts in a row are a different thing rather than a new price. */
const PRICE_STEP = 1.5;
/** Amounts this close are one price: exact prices first, then pounds that move with an exchange rate. */
const SAME_PRICE = [1.02, 1.12];

const ratio = (a: number, b: number) => Math.max(a, b) / Math.min(a, b);
const byDate = (a: RecurringPayment, b: RecurringPayment) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

/** Two payments are enough for something you filed as a subscription: the category is proof in itself. */
const enoughFor = (payments: readonly RecurringPayment[]) => (payments.every(isSubscriptionPayment) ? 2 : undefined);

/** The payments as one series, if their dates repeat and, unless they are bills, their amounts are alike. */
function asSeries(list: readonly RecurringPayment[]): Series | null {
  const payments = [...list].sort(byDate);
  const cadence = cadenceOf(payments.map((p) => p.date), enoughFor(payments));
  if (!cadence) return null;
  if (!payments.every(isBillPayment)) {
    const prices = comparablePrices(payments).map((p) => p.amountMinor);
    if (prices.slice(1).some((p, i) => ratio(p, prices[i]!) > PRICE_STEP)) return null;
  }
  return { cadence, payments };
}

/** Splits payments into groups of about the same price, largest group first. */
function byPrice(payments: readonly RecurringPayment[], closeness: number): RecurringPayment[][] {
  const prices = comparablePrices(payments);
  const sorted = payments.map((payment, i) => ({ payment, price: prices[i]!.amountMinor })).sort((a, b) => a.price - b.price);
  const groups: { from: number; payments: RecurringPayment[] }[] = [];
  for (const { payment, price } of sorted) {
    const group = groups.at(-1);
    if (group && price <= group.from * closeness) group.payments.push(payment);
    else groups.push({ from: price, payments: [payment] });
  }
  return groups.map((g) => g.payments).sort((a, b) => b.length - a.length);
}

const overlaps = (a: readonly RecurringPayment[], b: readonly RecurringPayment[]) => {
  const [x, y] = [[...a].sort(byDate), [...b].sort(byDate)];
  return x[0]!.date <= y.at(-1)!.date && y[0]!.date <= x.at(-1)!.date;
};

/** Finds series among payments to one payee, which may also hold one-off purchases or several subscriptions. */
function seriesOf(payments: readonly RecurringPayment[]): Series[] {
  const whole = asSeries(payments);
  if (whole) return [whole];
  const found: Series[] = [];
  let left = [...payments];
  for (const closeness of SAME_PRICE) {
    let groups = byPrice(left, closeness);
    for (const group of groups) {
      if (!groups.includes(group)) continue; // already joined to another as its earlier or later price
      let series = asSeries(group);
      if (!series) continue;
      for (const other of groups) {
        if (other === group || overlaps(series.payments, other)) continue;
        const joined = asSeries([...series.payments, ...other]);
        if (joined?.cadence !== series.cadence) continue;
        series = joined;
        groups = groups.filter((g) => g !== other);
      }
      found.push(series);
      const used = new Set(series.payments);
      left = left.filter((p) => !used.has(p));
    }
  }
  return found;
}

/** Every repeating payment, and what is filed under Subscriptions without repeating yet. */
export function detectSeries(payments: readonly RecurringPayment[]): { series: Series[]; noPattern: RecurringPayment[] } {
  const payees = new Map<string, RecurringPayment[]>();
  for (const p of payments) payees.set(p.payeeKey, [...(payees.get(p.payeeKey) ?? []), p]);
  const series = [...payees.values()].flatMap(seriesOf);
  const used = new Set(series.flatMap((s) => s.payments));
  return { series, noPattern: payments.filter((p) => !used.has(p) && isSubscriptionPayment(p)).sort(byDate).reverse() };
}
