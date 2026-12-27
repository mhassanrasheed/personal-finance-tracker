import type { PaymentMethod, TxKind } from "../model/values";
import type { KindSignals } from "./signals";

export interface KindResult {
  kind: TxKind;
  paymentMethod: PaymentMethod;
}

/** Payees that mean "one of your own accounts". Pair matching (next step) confirms the other leg. */
const OWN_BANKS = /\b(monzo|starling|barclays)\b/i;
const AMEX = /\b(american express|amex)\b/i;
const LEMFI = /\blemfi\b/i;
const CARD_BILL_PAID = /\b(payment received|thank you)\b/i;

const text = (s: KindSignals) => `${s.description} ${s.counterparty ?? ""}`;
const cat = (s: KindSignals) => (s.providerCategory ?? "").toLowerCase();

/**
 * Decides what a transaction is (purchase, bill, income, transfer between your own accounts, ...),
 * and how it was paid. Pure and deterministic; the first matching rule wins.
 */
export function classifyKind(s: KindSignals): KindResult {
  const out = s.amountMinor < 0;
  const method = paymentMethodOf(s);
  const is = (kind: TxKind): KindResult => ({ kind, paymentMethod: method });

  // Savings: Monzo pots and Starling spaces.
  if (s.channel === "own_savings" || s.accountType === "pot" || s.accountType === "savings") return is("savings_transfer");

  // Monzo Flex: paying it off from the current account, and the matching credit on the Flex account.
  if (s.channel === "flex") {
    if (s.accountType === "flex" ? !out : out) return is("flex_repayment");
    return is("other");
  }

  // Credit cards and Flex: spending goes out; money in is a bill payment or a refund.
  if (s.isLiability) {
    if (out) return is(s.channel === "cash_machine" ? "cash_withdrawal" : "card_purchase");
    return is(CARD_BILL_PAID.test(text(s)) ? "card_repayment" : "refund");
  }

  // Current accounts from here on. Money back from LemFi takes off what was sent, so it is the same kind.
  if (LEMFI.test(text(s))) return is("remittance");
  if (out) {
    if (AMEX.test(text(s))) return is("card_repayment");
    if (s.channel === "cash_machine" || (s.channel === "card" && cat(s) === "cash")) {
      return { kind: "cash_withdrawal", paymentMethod: "cash" };
    }
    if (s.channel === "card") return is("card_purchase");
    if (OWN_BANKS.test(text(s)) || cat(s) === "transfers") return is("internal_transfer");
    if (s.channel === "direct_debit") return is("direct_debit");
    if (s.channel === "standing_order") return is("standing_order");
    if (s.channel === "bank_transfer") return is("bank_transfer_out");
    return is("other");
  }

  // Money in to a current account.
  if (s.channel === "card") return is("refund");
  if (s.channel === "top_up") return is("internal_transfer");
  if (OWN_BANKS.test(text(s)) || cat(s) === "transfers") return is("internal_transfer");
  if (/\bsalary\b/i.test(text(s)) || cat(s) === "income") return is("income");
  if (s.channel === "bank_credit") return is("income");
  return is("other");
}

function paymentMethodOf(s: KindSignals): PaymentMethod {
  if (s.accountType === "flex") return "flex";
  if (s.channel === "cash_machine") return "cash";
  if (s.accountType === "credit_card") return "credit_card";
  switch (s.channel) {
    case "card":
      return "debit_card";
    case "direct_debit":
      return "direct_debit";
    case "standing_order":
    case "bank_transfer":
    case "bank_credit":
    case "own_savings":
    case "flex":
    case "top_up":
      return "bank_transfer";
    default:
      return "other";
  }
}
