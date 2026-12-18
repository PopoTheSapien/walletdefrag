import { useState } from "react";
import { findCategoryByName, guessCategoryName, periodLabel, periodOf, type Kind } from "@walletdefrag/domain";
import { LOCALE } from "../lib/format";
import type { ItemDraft, Problems } from "../store/draft";
import { useActiveProject, useStore } from "../store/useStore";
import { Swatch } from "./ItemForm";
import { Button, Combobox, DatePicker, Field, MoneyInput, cx, type ComboOption, type ComboPick } from "./ui";

/** Names people commonly give one-offs, offered until the project has its own. */
const COMMON: Record<Kind, string[]> = {
  expense: ["Car service", "Holiday", "Gift", "Medical bill", "School fees", "Repairs", "Licence renewal", "Furniture"],
  income: ["Bonus", "Tax refund", "Gift", "Sale", "Freelance job", "Interest"],
};

/** The quick one-off, right where it was asked for: kind, amount, what for, category, day. The flow redraws as
 *  you type; Enter adds it; "More options" moves the same draft into the full editor in the card. */
export function OneOffForm({ onDone }: { onDone: () => void }) {
  const draft = useStore((s) => s.draft);
  const setDraft = useStore((s) => s.setDraft);
  const saveDraft = useStore((s) => s.saveDraft);
  const expandDraft = useStore((s) => s.expandDraft);
  const project = useActiveProject();
  const [problems, setProblems] = useState<Problems>({});
  if (!project || !draft) return null;

  const code = project.currency;
  const kind = draft.kind;
  const cats = project.categories.filter((c) => c.kind === kind);
  const catName = (id: string) => project.categories.find((c) => c.id === id)?.name ?? "";
  const selectedCat = project.categories.find((c) => c.id === draft.categoryId);
  const seen = new Set<string>();
  const nameOptions: ComboOption[] = [
    ...project.items.filter((i) => i.kind === kind && i.schedule.frequency === "once").map((i) => ({ value: `i:${i.id}`, label: i.name, hint: catName(i.categoryId) })),
    ...COMMON[kind].map((n) => ({ value: `c:${n}`, label: n, hint: guessCategoryName(n) ?? undefined })),
  ].filter((o) => { const k = o.label.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });

  const guess = (d: ItemDraft, name: string, k: Kind): Partial<ItemDraft> => {
    const g = guessCategoryName(name);
    const c = g ? findCategoryByName(project.categories, g, k) : undefined;
    return c ? { categoryId: c.id, categoryName: c.name } : d.categoryAuto ? { categoryId: null, categoryName: "" } : {};
  };
  const setKind = (k: Kind) => {
    if (k === kind) return;
    // A category belongs to one side, so switching sides re-guesses it from the name.
    setDraft((d) => ({ ...d, kind: k, categoryAuto: true, categoryId: null, categoryName: "", ...guess({ ...d, categoryAuto: true }, d.name, k) }));
    setProblems({});
  };
  const onName = (text: string) => setDraft((d) => ({ ...d, name: text, ...(d.categoryAuto ? guess(d, text, d.kind) : {}) }));
  const onNamePick = (pick: ComboPick) => {
    if (pick.kind === "create") { onName(pick.value); return; }
    const v = pick.option.value;
    if (v.startsWith("i:")) {
      const it = project.items.find((i) => i.id === v.slice(2));
      if (it) setDraft((d) => ({ ...d, name: it.name, categoryId: it.categoryId, categoryName: catName(it.categoryId), categoryAuto: false }));
    } else onName(pick.option.label);
  };
  const onCategoryText = (text: string) => setDraft((d) => ({ ...d, categoryName: text, categoryId: findCategoryByName(cats, text)?.id ?? null, categoryAuto: false }));
  const onCategoryPick = (pick: ComboPick) => {
    if (pick.kind === "option") setDraft({ categoryId: pick.option.value, categoryName: pick.option.label, categoryAuto: false });
    else setDraft({ categoryId: null, categoryName: pick.value, categoryAuto: false });
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = saveDraft();
    if (r.ok) onDone(); else setProblems(r.problems);
  };

  return (
    <form onSubmit={submit} noValidate className="p-2 flex flex-col gap-3" data-testid="one-off-form">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold whitespace-nowrap">One-off <span className="font-normal text-muted">· {periodLabel(periodOf(draft.start), LOCALE)}</span></span>
        <div className="seg seg-sm" role="group">
          {(["expense", "income"] as const).map((k) => (
            <button key={k} type="button" className="seg-item" aria-pressed={kind === k} onClick={() => setKind(k)} data-testid={`one-off-${k}`}>
              <i className={cx("inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle", k === "expense" ? "bg-neg" : "bg-pos")} />
              {k === "expense" ? "Expense" : "Income"}
            </button>
          ))}
        </div>
      </div>

      <Field label="Amount" error={problems.amount}>
        <MoneyInput autoFocus value={draft.amountText} onChange={(t) => setDraft({ amountText: t })} currency={code} placeholder="0" error={!!problems.amount} data-testid="amount" />
      </Field>

      <Field label={kind === "expense" ? "For" : "From"} error={problems.name}>
        <Combobox testId="name" value={draft.name} onChange={onName} onPick={onNamePick} options={nameOptions} error={!!problems.name}
          placeholder={kind === "expense" ? "e.g. Car service" : "e.g. Bonus"} createLabel={(v) => `Use “${v}”`} />
      </Field>

      <div className="grid grid-cols-2 gap-2">
        <Field label="Category" error={problems.category}>
          <Combobox testId="category" value={draft.categoryName} onChange={onCategoryText} onPick={onCategoryPick} options={cats.map((c) => ({ value: c.id, label: c.name }))}
            error={!!problems.category} placeholder="Pick or type" leading={selectedCat ? <Swatch hue={selectedCat.hue} /> : null} />
        </Field>
        <Field label="On" error={problems.start}>
          <DatePicker value={draft.start} onChange={(v) => setDraft({ start: v })} error={!!problems.start} />
        </Field>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Button variant="primary" type="submit" data-testid="save">Add</Button>
        <Button variant="ghost" onClick={() => { expandDraft(); onDone(); }} data-testid="one-off-more">More options</Button>
      </div>
    </form>
  );
}
