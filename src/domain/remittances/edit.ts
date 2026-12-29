import { parseMoneyToMinor } from "../importing/money";
import { REF_PREFIX } from "./lemfi-statement";
import { effectiveRateOf, findFunding, parseRemittanceInput, type Remittance, type RemittanceInput, RemittanceInputError, totalPaidMinor, type WaitingPayment } from "./remittance";

/** What an edit can change. The purpose has its own control, and notes are left alone. */
export type RemittanceEdit = Pick<RemittanceInput, "sentOn" | "sendAmountMinor" | "feeMinor" | "receiveAmountMinor" | "recipientName" | "reference" | "fundingTransactionId">;

/** The rupees and fee of one transfer that had no rupees entered. */
export type RemittanceFill = Pick<Remittance, "id" | "sendAmountMinor" | "feeMinor" | "receiveAmountMinor">;

/** Port: part of the remittance storage. Implemented in src/data/remittances. */
export interface RemittanceEditRepository {
  list(): Promise<Remittance[]>;
  waitingPayments(): Promise<WaitingPayment[]>;
  /** False when the transfer no longer exists. */
  update(id: string, edit: RemittanceEdit): Promise<boolean>;
  /** Saves all of them or none. Leaves a transfer alone if its rupees were entered meanwhile. Returns how many changed. */
  fill(rows: readonly RemittanceFill[]): Promise<number>;
}

/** Recorded from LemFi's statement, so its date, amount and name are LemFi's own. */
export const isFromStatement = (r: Pick<Remittance, "reference">) => r.reference?.startsWith(REF_PREFIX) ?? false;

/** What you paid is settled by LemFi's statement or by the bank payment behind the transfer. */
export const isPaidSettled = (r: Pick<Remittance, "reference" | "fundingTransactionId">) => isFromStatement(r) || r.fundingTransactionId !== null;

/** Transfers that arrived but have no rupees entered, in the order given. */
export const missingRupees = (rows: readonly Remittance[]) => rows.filter((r) => r.receiveAmountMinor === null && !r.refunded);

/** Rupees per pound, fee included, for an amount still being typed; null until it reads as one. */
export function typedRate(paidMinor: number, received: string): number | null {
  const receiveAmountMinor = parseMoneyToMinor(received);
  return receiveAmountMinor !== null && receiveAmountMinor > 0 ? effectiveRateOf({ sendAmountMinor: paidMinor, feeMinor: 0, receiveAmountMinor }) : null;
}

const pounds = (minor: number) => (minor / 100).toFixed(2);

/**
 * Changes one transfer. What the statement or the bank payment settles stays as it was, whatever the form says,
 * and so do the reference and the link that later imports go by. A transfer added by hand that had no bank
 * payment is matched again, in case the change makes one fit.
 */
export async function editRemittance(repo: RemittanceEditRepository, id: string, form: Record<string, unknown>, today: string): Promise<{ linkedNow: boolean }> {
  const current = (await repo.list()).find((r) => r.id === id);
  if (!current) throw new RemittanceInputError("That transfer no longer exists.");
  const fromStatement = isFromStatement(current);
  const input = parseRemittanceInput(
    {
      ...form,
      ...(fromStatement && { sentOn: current.sentOn }),
      ...(isPaidSettled(current) && { paid: pounds(totalPaidMinor(current)) }),
    },
    today,
  );
  const { sentOn, sendAmountMinor, feeMinor, receiveAmountMinor } = input;
  const found = isPaidSettled(current) ? null : findFunding(input, await repo.waitingPayments());
  const saved = await repo.update(id, {
    sentOn,
    sendAmountMinor,
    feeMinor,
    receiveAmountMinor,
    recipientName: fromStatement ? current.recipientName : input.recipientName,
    reference: fromStatement ? current.reference : input.reference,
    fundingTransactionId: current.fundingTransactionId ?? found,
  });
  if (!saved) throw new RemittanceInputError("That transfer no longer exists.");
  return { linkedNow: found !== null };
}

export interface FillEntry {
  id: string;
  received: string;
  fee: string;
}

/** What is wrong with each row, by transfer id. Nothing was saved. */
export class FillError extends Error {
  override name = "FillError";
  constructor(readonly rows: Record<string, string>) {
    super("Some amounts need another look.");
  }
}

/**
 * Enters the rupees (and fees) of many transfers at once. Rows left as they were are skipped, and so are
 * transfers deleted or filled in elsewhere since the page opened. One bad row stops the save.
 */
export async function fillRemittances(repo: RemittanceEditRepository, entries: readonly FillEntry[], today: string): Promise<number> {
  const waiting = new Map(missingRupees(await repo.list()).map((r) => [r.id, r]));
  const problems: Record<string, string> = {};
  const rows: RemittanceFill[] = [];
  for (const e of entries) {
    const r = waiting.get(e.id);
    if (!r) continue;
    try {
      const { sendAmountMinor, feeMinor, receiveAmountMinor } = parseRemittanceInput({ sentOn: r.sentOn, paid: pounds(totalPaidMinor(r)), fee: e.fee.trim(), received: e.received }, today);
      if (receiveAmountMinor !== null || feeMinor !== r.feeMinor) rows.push({ id: r.id, sendAmountMinor, feeMinor, receiveAmountMinor });
    } catch (error) {
      if (!(error instanceof RemittanceInputError)) throw error;
      problems[r.id] = error.message;
    }
  }
  if (Object.keys(problems).length > 0) throw new FillError(problems);
  return rows.length > 0 ? repo.fill(rows) : 0;
}
