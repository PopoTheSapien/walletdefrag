import type { ISODate } from "./dates";
import type { Money } from "./money";

export type AccountType = "cheque" | "savings" | "credit" | "cash" | "other";

export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: "cheque", label: "Cheque / current" },
  { value: "savings", label: "Savings" },
  { value: "credit", label: "Credit card" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

/** A real-world account that transactions land in. Uses the project's currency. */
export interface Account {
  id: string;
  name: string;
  type: AccountType;
  openingBalance: Money;
  openingDate: ISODate;
}
