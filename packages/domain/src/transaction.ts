import type { ISODate } from "./dates";
import type { Kind } from "./item";
import type { Money } from "./money";

export type TxnStatus = "cleared" | "pending";

/** Something that actually happened in an account. amount is signed: in is positive, out is negative. */
export interface Transaction {
  id: string;
  projectId: string;
  accountId: string;
  date: ISODate;
  amount: Money;
  payee: string;
  memo?: string;
  categoryId: string | null;
  /** Optional link to the plan item this fulfils; otherwise shared across the category pro rata. */
  itemId?: string | null;
  status: TxnStatus;
  /** Bank-supplied id (OFX FITID) when imported. */
  fitId?: string;
  /** Stable fingerprint used to skip re-imports: date|amount|normalised payee. */
  hash: string;
}

export function normalisePayee(p: string): string {
  return p.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function txnHash(date: ISODate, amount: Money, payee: string): string {
  return `${date}|${amount}|${normalisePayee(payee)}`;
}

export function txnKind(t: { amount: Money }): Kind {
  return t.amount >= 0 ? "income" : "expense";
}
