/** Made-up Splitwise data, in the shape its API gives. You are user 1; the friend is user 2, Alex Example. */
export const ME = 1;

interface Options {
  cost?: string;
  /** What the other one owes for it. Default: all of it. */
  owed?: string;
  /** Who is owed. Default: you. */
  to?: number;
  date?: string;
  [field: string]: unknown;
}

const user = (id: number) => ({ id, first_name: id === ME ? "Me" : "Alex", last_name: id === ME ? null : "Example" });

export function splitwiseExpense(id: number, { cost = "10.0", owed = cost, to = ME, ...fields }: Options = {}) {
  const from = to === ME ? 2 : ME;
  return {
    id,
    date: "2030-01-01T12:00:00Z",
    updated_at: "2030-01-01T12:00:00Z",
    deleted_at: null,
    description: "Example",
    cost,
    currency_code: "GBP",
    payment: false,
    repayments: [{ from, to, amount: owed }],
    // The one owed paid it all; the other's share is what they owe.
    users: [
      { user_id: to, user: user(to), net_balance: owed, paid_share: cost, owed_share: (Number(cost) - Number(owed)).toFixed(2) },
      { user_id: from, user: user(from), net_balance: `-${owed}`, paid_share: "0.0", owed_share: owed },
    ],
    ...fields,
  };
}

export const splitwiseFile = (expenses: unknown[], extra: object = {}) =>
  JSON.stringify({ current_user_id: ME, friends: [{ id: 2, first_name: "Alex", last_name: "Example" }], expenses, ...extra });
