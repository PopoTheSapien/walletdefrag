import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { findCategoryByName, learnRules, suggestCategory, type Kind } from "@walletdefrag/domain";
import { type TxnDraft, type TxnProblems } from "../store/txnDraft";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, Combobox, DatePicker, Field, MoneyInput, Segmented, Select, TextInput, type ComboOption, type ComboPick } from "./ui";
import { AccountField } from "./AccountField";
import { Swatch } from "./ItemForm";

export function TransactionForm() {
  const project = useActiveProject();
  const d = useStore((s) => s.txnDraft);
  const setDraft = useStore((s) => s.setTxnDraft);
  const transactions = useStore((s) => s.transactions);
  const save = useStore((s) => s.saveTxn);
  const cancel = useStore((s) => s.cancelTxn);
  const del = useStore((s) => s.deleteTxn);
  const editingId = useStore((s) => s.editingTxnId);
  const [problems, setProblems] = useState<TxnProblems>({});
  const rules = useMemo(() => learnRules(transactions), [transactions]);
  const payeeOptions = useMemo<ComboOption[]>(() => {
    const seen = new Map<string, ComboOption>();
    for (const t of transactions) {
      const k = t.payee.toLowerCase();
      if (!seen.has(k)) seen.set(k, { value: t.payee, label: t.payee, hint: project?.categories.find((c) => c.id === t.categoryId)?.name });
    }
    return [...seen.values()];
  }, [transactions, project]);
  if (!project || !d) return null;

  const code = project.currency;
  const kind: Kind = d.direction === "in" ? "income" : "expense";
  const cats = project.categories.filter((c) => c.kind === kind);
  const selectedCat = project.categories.find((c) => c.id === d.categoryId);
  const itemsInCat = project.items.filter((i) => i.kind === kind && i.categoryId === d.categoryId);

  const applySuggestion = (payee: string, next: TxnDraft): TxnDraft => {
    if (!next.categoryAuto) return next;
    const s = suggestCategory(payee, kind, rules, project.categories);
    if (!s) return next;
    const c = project.categories.find((x) => x.id === s.categoryId);
    return { ...next, categoryId: s.categoryId, categoryName: c?.name ?? "", itemId: s.itemId };
  };
  const onPayee = (text: string) => setDraft((cur) => applySuggestion(text, { ...cur, payee: text }));
  const onPayeePick = (pick: ComboPick) => { const v = pick.kind === "option" ? pick.option.label : pick.value; onPayee(v); };
  const onCategoryText = (text: string) => setDraft((cur) => {
    const exact = findCategoryByName(cats, text);
    return { ...cur, categoryName: text, categoryId: exact?.id ?? null, categoryAuto: false, itemId: null };
  });
  const onCategoryPick = (pick: ComboPick) =>
    pick.kind === "option"
      ? setDraft({ categoryId: pick.option.value, categoryName: pick.option.label, categoryAuto: false, itemId: null })
      : setDraft({ categoryId: null, categoryName: pick.value, categoryAuto: false, itemId: null });
  const onDirection = (direction: "in" | "out") => setDraft((cur) => {
    const k: Kind = direction === "in" ? "income" : "expense";
    const same = project.categories.find((c) => c.id === cur.categoryId && c.kind === k);
    return applySuggestion(cur.payee, { ...cur, direction, categoryId: same?.id ?? null, categoryName: same?.name ?? "", categoryAuto: !same, itemId: null });
  });

  return (
    <form className="p-4 flex flex-col gap-4" noValidate onSubmit={(e) => { e.preventDefault(); setProblems(save().problems); }} data-testid="txn-form">
      <AccountField value={d.accountId} onChange={(id) => setDraft({ accountId: id })} error={problems.account} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" error={problems.date}><DatePicker value={d.date} onChange={(v) => setDraft({ date: v })} error={!!problems.date} /></Field>
        <Field label="Status"><Segmented className="w-full" value={d.status} onChange={(status) => setDraft({ status })} options={[{ value: "cleared", label: "Cleared" }, { value: "pending", label: "Pending" }]} /></Field>
      </div>
      <Field label="Amount" error={problems.amount}>
        <div className="flex gap-2">
          <Segmented value={d.direction} onChange={onDirection} options={[{ value: "out", label: "Out" }, { value: "in", label: "In" }]} />
          <MoneyInput className="flex-1" value={d.amountText} onChange={(t) => setDraft({ amountText: t })} currency={code} placeholder="0" error={!!problems.amount} autoFocus data-testid="txn-amount" />
        </div>
      </Field>
      <Field label={d.direction === "in" ? "From" : "Paid to"} error={problems.payee}>
        <Combobox value={d.payee} onChange={onPayee} onPick={onPayeePick} options={payeeOptions} placeholder={d.direction === "in" ? "e.g. Acme payroll" : "e.g. Checkers"} createLabel={(v) => `Use “${v}”`} error={!!problems.payee} />
      </Field>
      <Field label="Category" hint={d.categoryAuto && d.categoryId ? "Suggested; change it if it is wrong" : !d.categoryId && d.categoryName.trim() ? "New category, created when you save" : "Leave empty to sort out later"}>
        <Combobox value={d.categoryName} onChange={onCategoryText} onPick={onCategoryPick} options={cats.map((c) => ({ value: c.id, label: c.name }))}
          placeholder="Pick one or type a new one" leading={selectedCat ? <Swatch hue={selectedCat.hue} /> : null} />
      </Field>
      {itemsInCat.length > 0 && (
        <Field label="Counts against" hint="Which planned item this fulfils">
          <Select value={d.itemId ?? "__share"} onChange={(v) => setDraft({ itemId: v === "__share" ? null : v })}
            options={[{ value: "__share", label: `Shared across ${selectedCat?.name ?? "the category"}` }, ...itemsInCat.map((i) => ({ value: i.id, label: i.name }))]} />
        </Field>
      )}
      <Field label="Memo"><TextInput value={d.memo} onChange={(e) => setDraft({ memo: e.target.value })} placeholder="Optional" /></Field>
      <div className="flex items-center gap-2 pt-3 border-t border-border">
        <Button variant="primary" type="submit" data-testid="txn-save">{editingId ? "Save changes" : "Add transaction"}</Button>
        <Button variant="ghost" onClick={cancel}>Cancel</Button>
        <div className="flex-1" />
        {editingId && <Button variant="danger" onClick={() => del(editingId)}><Trash2 size={14} />Delete</Button>}
      </div>
    </form>
  );
}
