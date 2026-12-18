import { useState } from "react";
import { CornerDownRight, Plus, Trash2, X } from "lucide-react";
import {
  FREQUENCIES, QUICK_ADDS, addMonthsOn, findCategoryByName, guessCategoryName, monthlyEquivalent, parseISO, parseMoneyInput,
  type Frequency, type Kind,
} from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { draftAmount, newSplitDraft, type ItemDraft, type Problems, type SplitDraft } from "../store/draft";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, Combobox, DatePicker, Field, IconButton, MoneyInput, Segmented, Select, TextInput, cx, type ComboOption, type ComboPick } from "./ui";
import { QuickAdd } from "./QuickAdd";

const MONTHLY_KINDS: Frequency[] = ["monthly", "quarterly", "yearly"];

export function Swatch({ hue, className }: { hue: number; className?: string }) {
  return <span aria-hidden className={cx("inline-block w-3 h-3 rounded-[3px] shrink-0", className)} style={{ background: `oklch(var(--block-l) var(--block-c) ${hue})` }} />;
}

export function ItemForm() {
  const draft = useStore((s) => s.draft);
  const setDraft = useStore((s) => s.setDraft);
  const cancelDraft = useStore((s) => s.cancelDraft);
  const saveDraft = useStore((s) => s.saveDraft);
  const deleteItem = useStore((s) => s.deleteItem);
  const editingId = useStore((s) => s.editingId);
  const startNew = useStore((s) => s.startNew);
  const project = useActiveProject();
  const [problems, setProblems] = useState<Problems>({});

  if (!project) return null;
  if (!draft) {
    return (
      <div className="p-4 flex flex-col gap-3">
        <p className="text-sm text-muted">Start from a common item, or a blank one.</p>
        <QuickAdd />
        <Button onClick={() => startNew()} className="self-start"><Plus size={14} />Blank item</Button>
      </div>
    );
  }

  const code = project.currency;
  const cats = project.categories.filter((c) => c.kind === draft.kind);
  const catName = (id: string) => project.categories.find((c) => c.id === id)?.name ?? "";
  const catOptions: ComboOption[] = cats.map((c) => ({ value: c.id, label: c.name }));
  const seen = new Set<string>();
  const nameOptions: ComboOption[] = [
    ...QUICK_ADDS.filter((q) => q.kind === draft.kind).map((q) => ({ value: `q:${q.label}`, label: q.name, hint: q.category })),
    ...project.items.filter((i) => i.kind === draft.kind && i.id !== draft.id).map((i) => ({ value: `i:${i.id}`, label: i.name, hint: catName(i.categoryId) })),
  ].filter((o) => { const k = o.label.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });

  const isMonthly = MONTHLY_KINDS.includes(draft.frequency);
  const amount = draftAmount(draft, code);
  const monthlyEq = amount && draft.frequency !== "monthly" ? monthlyEquivalent(amount, draft.frequency) : null;
  const startDay = parseISO(draft.start).d;
  const weekday = new Intl.DateTimeFormat(LOCALE, { weekday: "long", timeZone: "UTC" }).format(new Date(`${draft.start}T00:00:00Z`));
  const selectedCat = project.categories.find((c) => c.id === draft.categoryId);

  const onName = (text: string) => setDraft((d) => {
    const next: ItemDraft = { ...d, name: text };
    if (d.categoryAuto) {
      const g = guessCategoryName(text);
      const c = g ? findCategoryByName(project.categories, g, d.kind) : undefined;
      if (c) { next.categoryId = c.id; next.categoryName = c.name; }
    }
    return next;
  });
  const onNamePick = (pick: ComboPick) => {
    if (pick.kind === "create") { onName(pick.value); return; }
    const v = pick.option.value;
    if (v.startsWith("q:")) {
      const q = QUICK_ADDS.find((x) => x.label === v.slice(2));
      if (!q) return;
      const c = findCategoryByName(project.categories, q.category, q.kind);
      setDraft((d) => ({ ...d, name: q.name, frequency: q.frequency, dayOfMonth: q.dayOfMonth ?? null, categoryId: c?.id ?? null, categoryName: c?.name ?? q.category, categoryAuto: false }));
    } else {
      const it = project.items.find((i) => i.id === v.slice(2));
      if (!it) return;
      setDraft((d) => ({ ...d, name: it.name, frequency: it.schedule.frequency, dayOfMonth: it.schedule.dayOfMonth ?? null, categoryId: it.categoryId, categoryName: catName(it.categoryId), categoryAuto: false }));
    }
  };
  const onCategoryText = (text: string) => setDraft((d) => {
    const exact = findCategoryByName(cats, text);
    return { ...d, categoryName: text, categoryId: exact?.id ?? null, categoryAuto: false };
  });
  const onCategoryPick = (pick: ComboPick) => {
    if (pick.kind === "option") setDraft({ categoryId: pick.option.value, categoryName: pick.option.label, categoryAuto: false });
    else setDraft({ categoryId: null, categoryName: pick.value, categoryAuto: false });
  };
  const onKind = (kind: Kind) => setDraft((d) => {
    const same = project.categories.find((c) => c.id === d.categoryId && c.kind === kind);
    return { ...d, kind, categoryId: same?.id ?? null, categoryName: same?.name ?? "", categoryAuto: true };
  });
  const submit = (e: React.FormEvent) => { e.preventDefault(); setProblems(saveDraft().problems); };

  const dayOptions = [
    { value: "same", label: `Same day as start (${startDay})` },
    ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: `Day ${i + 1}` })),
    { value: "last", label: "Last day of month" },
  ];
  const dayValue = draft.dayOfMonth === null ? "same" : String(draft.dayOfMonth);

  return (
    <form onSubmit={submit} className="p-4 flex flex-col gap-4" data-testid="item-form" noValidate>
      {!editingId && <QuickAdd />}
      <Segmented value={draft.kind} onChange={onKind} className="self-start" options={[{ value: "expense", label: "Expense" }, { value: "income", label: "Income" }]} />

      <Field label="Name" error={problems.name}>
        <Combobox autoFocus value={draft.name} onChange={onName} onPick={onNamePick} options={nameOptions} error={!!problems.name}
          placeholder={draft.kind === "income" ? "e.g. Salary" : "e.g. Rent"} createLabel={(v) => `Use “${v}”`} />
      </Field>

      <Field label="Amount" error={problems.amount} hint={monthlyEq ? `≈ ${fmtMoney(monthlyEq, code)} a month` : undefined}>
        <MoneyInput value={draft.amountText} onChange={(t) => setDraft({ amountText: t })} currency={code} placeholder="0" error={!!problems.amount} data-testid="amount" />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Frequency">
          <Select value={draft.frequency} options={FREQUENCIES.map((f) => ({ value: f.value, label: f.label }))} onChange={(f) => setDraft({ frequency: f })} />
        </Field>
        {isMonthly ? (
          <Field label="On">
            <Select value={dayValue} options={dayOptions} onChange={(v) => setDraft({ dayOfMonth: v === "same" ? null : v === "last" ? "last" : Number(v) })} />
          </Field>
        ) : draft.frequency === "once" ? <div /> : (
          <Field label="On"><div className="ctl flex items-center text-muted">Every {weekday}</div></Field>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label={draft.frequency === "once" ? "Date" : "Starts"} error={problems.start}>
          <DatePicker value={draft.start} onChange={(v) => setDraft({ start: v })} error={!!problems.start} />
        </Field>
        {draft.frequency !== "once" && (
          <Field label="Ends" error={problems.end}>
            {draft.end === null ? (
              <button type="button" className="ctl w-full flex items-center justify-between text-left" onClick={() => setDraft({ end: addMonthsOn(draft.start, 12, startDay) })}>
                <span>Ongoing</span><span className="text-xs text-muted">Set an end</span>
              </button>
            ) : (
              <div className="flex gap-1">
                <DatePicker value={draft.end} onChange={(v) => setDraft({ end: v })} className="flex-1" error={!!problems.end} />
                <IconButton label="Make ongoing" onClick={() => setDraft({ end: null })}><X size={16} /></IconButton>
              </div>
            )}
          </Field>
        )}
      </div>

      <Field label="Category" error={problems.category} hint={!draft.categoryId && draft.categoryName.trim() ? "New category, created when you save" : undefined}>
        <Combobox value={draft.categoryName} onChange={onCategoryText} onPick={onCategoryPick} options={catOptions} error={!!problems.category}
          placeholder="Pick one or type a new one" leading={selectedCat ? <Swatch hue={selectedCat.hue} /> : null} />
      </Field>

      <SplitsEditor splits={draft.splits} onChange={(splits) => setDraft({ splits })} total={amount} code={code} problem={problems.splits} />

      <div className="flex items-center gap-2 pt-3 border-t border-border">
        <Button variant="primary" type="submit" data-testid="save">{editingId ? "Save changes" : "Add to budget"}</Button>
        <Button variant="ghost" onClick={cancelDraft}>Cancel</Button>
        <div className="flex-1" />
        {editingId && <Button variant="danger" onClick={() => deleteItem(editingId)} data-testid="delete"><Trash2 size={14} />Delete</Button>}
      </div>
    </form>
  );
}

/* ---------- Splits ---------- */

function sumSplits(splits: SplitDraft[], code: string): number {
  return splits.reduce((t, s) => t + (parseMoneyInput(s.amountText, code) ?? 0), 0);
}

function SplitsEditor({ splits, onChange, total, code, problem }: { splits: SplitDraft[]; onChange: (s: SplitDraft[]) => void; total: number | null; code: string; problem?: string }) {
  const open = splits.length > 0;
  const rest = (total ?? 0) - sumSplits(splits, code);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted">Split into parts <span className="font-normal">(optional)</span></span>
        {!open && <Button size="sm" variant="ghost" onClick={() => onChange([newSplitDraft()])} data-testid="add-split"><Plus size={14} />Split</Button>}
      </div>
      {open && (
        <div className="card p-2 flex flex-col gap-2">
          <SplitRows splits={splits} onChange={onChange} code={code} depth={0} />
          <div className="flex items-center justify-between pt-1">
            <Button size="sm" variant="ghost" onClick={() => onChange([...splits, newSplitDraft()])} data-testid="add-split"><Plus size={14} />Add part</Button>
            <span className={cx("text-xs tnum", rest < 0 ? "text-neg" : "text-muted")}>
              {rest < 0 ? `Over by ${fmtMoney(-rest, code)}` : `Unsplit ${fmtMoney(rest, code)}`}
            </span>
          </div>
          {problem && <p className="text-xs text-neg">{problem}</p>}
        </div>
      )}
    </div>
  );
}

function SplitRows({ splits, onChange, code, depth }: { splits: SplitDraft[]; onChange: (s: SplitDraft[]) => void; code: string; depth: number }) {
  const update = (id: string, patch: Partial<SplitDraft>) => onChange(splits.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const remove = (id: string) => onChange(splits.filter((s) => s.id !== id));
  return (
    <div className="flex flex-col gap-1.5">
      {splits.map((s) => {
        const childSum = sumSplits(s.splits, code);
        const own = parseMoneyInput(s.amountText, code) ?? 0;
        return (
          <div key={s.id} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              {depth > 0 && <CornerDownRight size={14} className="text-muted shrink-0 ml-1" />}
              <TextInput className="flex-1 !h-[30px] text-[13px]" placeholder={depth > 0 ? "Part of part" : "Part, e.g. Food"} value={s.name} onChange={(e) => update(s.id, { name: e.target.value })} data-testid="split-name" />
              <MoneyInput className="w-36 !h-[30px] text-[13px]" currency={code} value={s.amountText} onChange={(t) => update(s.id, { amountText: t })} placeholder="0" error={s.splits.length > 0 && childSum > own} data-testid="split-amount" />
              {depth < 1 && <IconButton size="sm" label="Split this part further" onClick={() => update(s.id, { splits: [...s.splits, newSplitDraft()] })}><CornerDownRight size={14} /></IconButton>}
              <IconButton size="sm" label="Remove part" onClick={() => remove(s.id)}><X size={14} /></IconButton>
            </div>
            {s.splits.length > 0 && (
              <div className="pl-4">
                <SplitRows splits={s.splits} onChange={(kids) => update(s.id, { splits: kids })} code={code} depth={depth + 1} />
                <div className="flex justify-between items-center pl-5 pt-1">
                  <Button size="sm" variant="ghost" onClick={() => update(s.id, { splits: [...s.splits, newSplitDraft()] })}><Plus size={14} />Add part</Button>
                  <span className={cx("text-xs tnum", own - childSum < 0 ? "text-neg" : "text-muted")}>{own - childSum < 0 ? `Over by ${fmtMoney(childSum - own, code)}` : `Unsplit ${fmtMoney(own - childSum, code)}`}</span>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
