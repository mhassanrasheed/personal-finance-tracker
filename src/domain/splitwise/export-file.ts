import { z } from "zod";
import { parseMoneyToMinor } from "../importing/money";
import { APP_TIME_ZONE } from "../importing/dates";

/** What one expense or settle-up means between you and one friend. */
export interface SplitwiseShare {
  expenseId: number;
  friendId: number;
  friendName: string;
  /** "YYYY-MM-DD" (UK day). */
  date: string;
  /** Above zero, it raised what they owe you (or lowered what you owe them). */
  amountMinor: number;
  currency: string;
  description: string;
  /** A settle-up: money handed over, rather than something bought. */
  isPayment: boolean;
  /** The amount is everything the expense came to, so it may itself be one payment between the two of you. */
  wholeCost: boolean;
}

/** What an expense cost and how much of it was yours, for counting your share as spending. */
export interface SplitwiseBill {
  /** "YYYY-MM-DD" (UK day). */
  date: string;
  costMinor: number;
  currency: string;
  /** What you paid towards it. */
  paidMinor: number;
  /** Your share of it. */
  owedMinor: number;
  /** Splitwise's category, e.g. "Groceries". */
  category: string | null;
  description: string;
}

export interface SplitwiseExpense {
  id: number;
  updatedAt: Date;
  /** Null for settle-ups, deleted expenses and ones you are not part of. */
  bill: SplitwiseBill | null;
  /** Empty when the expense was deleted or leaves you and your friends as they were. */
  shares: SplitwiseShare[];
}

export interface SplitwiseExport {
  expenses: SplitwiseExpense[];
  /** How many expenses couldn't be read. */
  unreadable: number;
}

export class SplitwiseFileError extends Error {
  override name = "SplitwiseFileError";
}

const Person = z.object({ first_name: z.string().nullish(), last_name: z.string().nullish() });

const Expense = z.object({
  id: z.number().int().positive(),
  date: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }),
  deleted_at: z.string().nullish(),
  description: z.string(),
  cost: z.string(),
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  payment: z.boolean(),
  users: z.array(
    z.object({ user_id: z.number().int(), net_balance: z.string(), paid_share: z.string().default("0"), owed_share: z.string().default("0"), user: Person }),
  ),
  category: z.object({ name: z.string() }).nullish(),
  repayments: z.array(z.object({ from: z.number().int(), to: z.number().int(), amount: z.string() })).default([]),
});
type Expense = z.infer<typeof Expense>;

const ExportFile = z.object({
  current_user_id: z.number().int(),
  friends: z.array(Person.extend({ id: z.number().int() })).default([]),
  expenses: z.array(z.unknown()),
});

const fullName = (p: z.infer<typeof Person>) => [p.first_name, p.last_name].map((s) => s?.trim()).filter(Boolean).join(" ");
const ukDay = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE });

function money(s: string): number {
  const minor = parseMoneyToMinor(s);
  if (minor === null) throw new SplitwiseFileError("Unreadable amount.");
  return minor;
}

/** What each friend's balance with you changed by. Splitwise lists who owes whom; failing that, two people are simple. */
function changes(e: Expense, me: number): Map<number, number> {
  const out = new Map<number, number>();
  for (const r of e.repayments) {
    if (r.to === me) out.set(r.from, (out.get(r.from) ?? 0) + money(r.amount));
    else if (r.from === me) out.set(r.to, (out.get(r.to) ?? 0) - money(r.amount));
  }
  if (e.repayments.length > 0) return out;
  const net = money(e.users.find((u) => u.user_id === me)?.net_balance ?? "0");
  if (net === 0) return out;
  const others = e.users.filter((u) => u.user_id !== me);
  if (others.length !== 1) throw new SplitwiseFileError("No way to tell who owes whom.");
  return out.set(others[0]!.user_id, net);
}

function toExpense(e: Expense, me: number, friends: Map<number, string>): SplitwiseExpense {
  if (e.deleted_at) return { id: e.id, updatedAt: new Date(e.updated_at), bill: null, shares: [] };
  const cost = money(e.cost);
  const date = ukDay.format(new Date(e.date));
  const description = e.description.trim().slice(0, 200);
  const mine = e.users.find((u) => u.user_id === me);
  const [paidMinor, owedMinor] = mine ? [money(mine.paid_share), money(mine.owed_share)] : [0, 0];
  const bill: SplitwiseBill | null =
    e.payment || (paidMinor === 0 && owedMinor === 0)
      ? null
      : { date, costMinor: cost, currency: e.currency_code, paidMinor, owedMinor, category: e.category?.name.trim().slice(0, 80) || null, description };
  const expense = { id: e.id, updatedAt: new Date(e.updated_at), bill };
  const names = new Map(e.users.map((u) => [u.user_id, fullName(u.user)]));
  const shares = [...changes(e, me)]
    .filter(([, amountMinor]) => amountMinor !== 0)
    .map(([friendId, amountMinor]): SplitwiseShare => ({
      expenseId: e.id,
      friendId,
      friendName: friends.get(friendId) || names.get(friendId) || "No name",
      date,
      amountMinor,
      currency: e.currency_code,
      description,
      isPayment: e.payment,
      wholeCost: Math.abs(amountMinor) === cost,
    }));
  return { ...expense, shares };
}

/** Reads a Splitwise export: the JSON its API gives, with every expense in one file. */
export function parseSplitwiseExport(content: string): SplitwiseExport {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    throw new SplitwiseFileError("This file isn't valid JSON.");
  }
  const file = ExportFile.safeParse(json);
  if (!file.success) throw new SplitwiseFileError("This doesn't look like a Splitwise export.");
  const friends = new Map(file.data.friends.map((f) => [f.id, fullName(f)]));
  const expenses = new Map<number, SplitwiseExpense>();
  let unreadable = 0;
  for (const raw of file.data.expenses) {
    const e = Expense.safeParse(raw);
    try {
      if (!e.success) throw new SplitwiseFileError("Unreadable expense.");
      expenses.set(e.data.id, toExpense(e.data, file.data.current_user_id, friends));
    } catch (error) {
      if (!(error instanceof SplitwiseFileError)) throw error;
      unreadable += 1;
    }
  }
  return { expenses: [...expenses.values()], unreadable };
}
