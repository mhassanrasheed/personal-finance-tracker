import type { ParsedStatement, StatementAccount } from "./statement";

/**
 * Some banks export different products in the same CSV layout, so the file alone can't say which
 * account it belongs to (a Monzo current account and Monzo Flex look identical). The person picks.
 */
export interface ImportAccountChoice {
  /** Value sent by the import form, e.g. "monzo:flex". */
  id: string;
  label: string;
  account: StatementAccount;
}

export const IMPORT_ACCOUNT_CHOICES: readonly ImportAccountChoice[] = [
  {
    id: "monzo:current",
    label: "Monzo current account",
    account: { institutionId: "monzo", type: "current", displayName: "Monzo", isLiability: false },
  },
  {
    id: "monzo:flex",
    label: "Monzo Flex",
    account: { institutionId: "monzo", product: "flex", type: "flex", displayName: "Monzo Flex", isLiability: true },
  },
];

export class AccountChoiceError extends Error {
  override name = "AccountChoiceError";
}

/**
 * Applies the account the person picked. No choice keeps the account the file format implies.
 * A choice for another bank than the file is from is refused, so a Barclays file can't land in Monzo Flex.
 */
export function applyAccountChoice(statement: ParsedStatement, choiceId: string | undefined): ParsedStatement {
  if (!choiceId) return statement;
  const choice = IMPORT_ACCOUNT_CHOICES.find((c) => c.id === choiceId);
  if (!choice) throw new AccountChoiceError("Unknown account choice.");
  if (choice.account.institutionId !== statement.account.institutionId) {
    throw new AccountChoiceError(`This looks like a ${statement.formatLabel} file, not ${choice.label}.`);
  }
  return { ...statement, account: choice.account };
}
