import {
  type Category, type ISODate, type Transaction, type TxnStatus, compareISO, isISODate, newId, parseMoneyInput, txnHash,
} from "@walletdefrag/domain";
import { minorToText } from "./draft";

export interface TxnDraft {
  id: string | null;
  accountId: string | null;
  date: ISODate;
  direction: "out" | "in";
  amountText: string;
  payee: string;
  categoryId: string | null;
  categoryName: string;
  /** True until the user picks a category by hand; suggestions may overwrite it. */
  categoryAuto: boolean;
  itemId: string | null;
  memo: string;
  status: TxnStatus;
}

export const DRAFT_TXN_ID = "__draft_txn__";
export const DRAFT_ACCOUNT_ID = "__draft_account__";

export function emptyTxnDraft(today: ISODate, accountId: string | null): TxnDraft {
  return { id: null, accountId, date: today, direction: "out", amountText: "", payee: "", categoryId: null, categoryName: "", categoryAuto: true, itemId: null, memo: "", status: "cleared" };
}

export function txnDraftFromTxn(t: Transaction, categories: Category[], code: string): TxnDraft {
  const cat = categories.find((c) => c.id === t.categoryId);
  return {
    id: t.id, accountId: t.accountId, date: t.date, direction: t.amount >= 0 ? "in" : "out",
    amountText: minorToText(Math.abs(t.amount), code), payee: t.payee, categoryId: cat?.id ?? null, categoryName: cat?.name ?? "",
    categoryAuto: false, itemId: t.itemId ?? null, memo: t.memo ?? "", status: t.status,
  };
}

export type TxnProblems = Partial<Record<"account" | "date" | "amount" | "payee" | "category", string>>;

export function txnDraftToTxn(d: TxnDraft, projectId: string, code: string, categoryId: string | null, today: ISODate): { txn: Transaction | null; problems: TxnProblems } {
  const problems: TxnProblems = {};
  if (!d.accountId) problems.account = "Pick an account";
  const amount = parseMoneyInput(d.amountText, code);
  if (amount === null || amount <= 0) problems.amount = "Enter an amount above zero";
  if (!isISODate(d.date)) problems.date = "Pick a date";
  else if (compareISO(d.date, today) > 0 && d.status === "cleared") problems.date = "A cleared transaction cannot be in the future";
  const payee = d.payee.trim();
  if (!payee) problems.payee = "Who was it paid to, or from?";
  if (Object.keys(problems).length > 0 || amount === null || !d.accountId) return { txn: null, problems };
  const signed = d.direction === "in" ? amount : -amount;
  const txn: Transaction = {
    id: d.id ?? newId(), projectId, accountId: d.accountId, date: d.date, amount: signed, payee, categoryId, itemId: categoryId ? d.itemId : null,
    status: d.status, hash: txnHash(d.date, signed, payee),
  };
  if (d.memo.trim()) txn.memo = d.memo.trim();
  return { txn, problems };
}

/** Lenient version for the live picture: needs only an amount. */
export function previewTxn(d: TxnDraft, projectId: string, code: string): Transaction | null {
  const amount = parseMoneyInput(d.amountText, code);
  if (amount === null || amount <= 0 || !isISODate(d.date)) return null;
  const signed = d.direction === "in" ? amount : -amount;
  return {
    id: d.id ?? DRAFT_TXN_ID, projectId, accountId: d.accountId ?? DRAFT_ACCOUNT_ID, date: d.date, amount: signed, payee: d.payee.trim() || "New transaction",
    categoryId: d.categoryId, itemId: d.categoryId ? d.itemId : null, status: d.status, hash: "",
  };
}
