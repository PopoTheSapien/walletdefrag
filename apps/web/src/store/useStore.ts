import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { withPalette,
  type Account, type AccountType, type Category, type ImportedRow, type ISODate, type Item, type Kind, type PeriodKey, type Project, type QuickAdd, type Transaction,
  createProject as mkProject, duplicateProject as dupProject, learnRules, newId, periodOf, suggestCategory, todayISO, touch, txnHash, INCOME_HUES, EXPENSE_HUES,
} from "@walletdefrag/domain";
import { db } from "./db";
import { removeProject, removeTxn, saveProject, saveTxns } from "./local";
import { defaultCurrency } from "../lib/format";
import { DRAFT_CATEGORY_ID, draftFromItem, draftFromQuickAdd, draftToItem, emptyDraft, previewItem, type ItemDraft, type Problems } from "./draft";
import { emptyTxnDraft, previewTxn, txnDraftFromTxn, txnDraftToTxn, type TxnDraft, type TxnProblems } from "./txnDraft";
import type { View } from "../lib/treemap";

export type ViewStyle = "square" | "flow";

/** The public name. The codename WalletDefrag stays in the repo and package names only. */
export const APP_NAME = "Defrag My Budget";

export type Panel = "items" | "form";
export type Section = "plan" | "actuals";
export type ActualsPanel = "list" | "form" | "import";

interface State {
  loaded: boolean;
  projects: Project[];
  activeId: string | null;
  comparing: boolean;
  compareId: string | null;
  period: PeriodKey;
  view: View;
  style: ViewStyle;
  /** Months on screen in the flow view, for the view finder. */
  flowWindow: { from: PeriodKey; to: PeriodKey } | null;
  section: Section;
  panel: Panel;
  draft: ItemDraft | null;
  /** The draft is a quick one-off being typed in the flow's popover, not in the card's editor. */
  quick: boolean;
  editingId: string | null;
  hoverItemId: string | null;

  transactions: Transaction[];
  actualsPanel: ActualsPanel;
  txnScope: "period" | "all";
  txnDraft: TxnDraft | null;
  editingTxnId: string | null;
  lastImport: { added: number; duplicates: number; categorised: number } | null;

  load: () => Promise<void>;
  /** Re-read everything from this browser's database, after sync has brought in changes. */
  reload: () => Promise<void>;
  createProject: (name: string, currencyCode: string) => string;
  duplicateProject: (id: string, name: string) => string;
  renameProject: (id: string, name: string) => void;
  deleteProject: (id: string) => void;
  setActive: (id: string) => void;
  setComparing: (on: boolean) => void;
  setCompareId: (id: string | null) => void;
  setPeriod: (p: PeriodKey) => void;
  setView: (v: View) => void;
  setStyle: (s: ViewStyle) => void;
  setFlowWindow: (w: { from: PeriodKey; to: PeriodKey } | null) => void;
  setStartingBalance: (minor: number) => void;
  setSection: (s: Section) => void;
  setPanel: (p: Panel) => void;
  setHover: (id: string | null) => void;

  startNew: (preset?: QuickAdd, kind?: Kind) => void;
  /** A once-off item landing in the given month: a quick draft with frequency "once" and a date in that month. */
  startOneOff: (period: PeriodKey, kind: Kind) => void;
  /** Move the quick draft into the full editor in its card. */
  expandDraft: () => void;
  startEdit: (itemId: string) => void;
  setDraft: (patch: Partial<ItemDraft> | ((d: ItemDraft) => ItemDraft)) => void;
  cancelDraft: () => void;
  saveDraft: () => { ok: boolean; problems: Problems };
  deleteItem: (itemId: string) => void;
  setItemEnabled: (itemId: string, on: boolean) => void;
  addCategory: (name: string, kind: Kind) => Category;

  addAccount: (name: string, type: AccountType, openingBalance: number, openingDate: ISODate) => Account;
  renameAccount: (id: string, name: string) => void;
  setActualsPanel: (p: ActualsPanel) => void;
  setTxnScope: (s: "period" | "all") => void;
  startNewTxn: () => void;
  startEditTxn: (id: string) => void;
  setTxnDraft: (patch: Partial<TxnDraft> | ((d: TxnDraft) => TxnDraft)) => void;
  cancelTxn: () => void;
  saveTxn: () => { ok: boolean; problems: TxnProblems };
  deleteTxn: (id: string) => void;
  setTxnCategory: (id: string, categoryId: string | null, itemId?: string | null) => void;
  importRows: (rows: ImportedRow[], accountId: string) => { added: number; categorised: number };
}

function persist(p: Project): void { void saveProject(p); }
function setting(key: string, value: unknown): void { void db.settings.put({ key, value }); }

function migrate(p: Project): Project {
  return withPalette({ ...p, accounts: p.accounts ?? [], startingBalance: p.startingBalance ?? 0 });
}

/** A hue from the kind's range (warm for expenses, light positive for income), as far as possible from the ones already in use. */
export function pickHue(existing: Category[], kind: Kind): number {
  const used = existing.filter((c) => c.kind === kind).map((c) => c.hue);
  const pool: readonly number[] = kind === "income" ? INCOME_HUES : EXPENSE_HUES;
  let best: number = pool[0] ?? 0, bestD = -1;
  for (const h of pool) {
    const d = Math.min(360, ...used.map((u) => Math.min(Math.abs(u - h), 360 - Math.abs(u - h))));
    if (d > bestD) { bestD = d; best = h; }
  }
  return best;
}

let loading: Promise<void> | null = null;

async function loadTransactions(projectId: string): Promise<Transaction[]> {
  const rows = await db.transactions.where("projectId").equals(projectId).toArray();
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.payee.localeCompare(b.payee));
}

function readStyle(): ViewStyle {
  try { const v = localStorage.getItem("wd.style"); if (v === "square" || v === "flow") return v; } catch { /* no storage */ }
  return "flow";
}

export const useStore = create<State>()((set, get) => {
  const mutate = (id: string, fn: (p: Project) => Project): Project | null => {
    let out: Project | null = null;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        // Colours follow the categories in use, so they are re-spread on every change.
        out = touch(withPalette(fn(p)));
        return out;
      }),
    }));
    if (out) persist(out);
    return out;
  };
  const active = () => get().projects.find((p) => p.id === get().activeId) ?? null;

  return {
    loaded: false,
    projects: [],
    activeId: null,
    comparing: false,
    compareId: null,
    period: periodOf(todayISO()),
    view: "both",
    style: readStyle(),
    flowWindow: null,
    section: "plan",
    panel: "items",
    draft: null,
    quick: false,
    editingId: null,
    hoverItemId: null,
    transactions: [],
    actualsPanel: "list",
    txnScope: "period",
    txnDraft: null,
    editingTxnId: null,
    lastImport: null,

    // Idempotent: StrictMode and fast remounts may call this twice before the first finishes.
    load: () => {
      if (!loading) loading = (async () => {
        let projects = (await db.projects.toArray()).map(migrate);
        if (projects.length === 0) {
          const p = mkProject("My budget", defaultCurrency());
          await db.projects.put(p);
          await db.settings.put({ key: "activeId", value: p.id });
          projects = [p];
        }
        projects.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const saved = (await db.settings.get("activeId"))?.value;
        const activeId = projects.find((p) => p.id === saved)?.id ?? projects[0]!.id;
        const transactions = await loadTransactions(activeId);
        set({ projects, activeId, transactions, loaded: true, period: periodOf(todayISO()) });
      })();
      return loading;
    },

    reload: async () => {
      let projects = (await db.projects.toArray()).map(migrate);
      if (projects.length === 0) {
        const p = mkProject("My budget", defaultCurrency());
        await db.projects.put(p);
        projects = [p];
      }
      projects.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const cur = get().activeId;
      const activeId = projects.find((p) => p.id === cur)?.id ?? projects[0]!.id;
      const transactions = await loadTransactions(activeId);
      const s = get();
      // An item or transaction being edited that another device deleted closes its editor.
      const gone = (s.editingId && !projects.find((p) => p.id === activeId)?.items.some((i) => i.id === s.editingId))
        || (s.editingTxnId && !transactions.some((t) => t.id === s.editingTxnId));
      set({
        projects, activeId, transactions,
        compareId: projects.some((p) => p.id === s.compareId) ? s.compareId : null,
        ...(activeId !== cur || gone ? { draft: null, quick: false, editingId: null, panel: "items" as const, txnDraft: null, editingTxnId: null } : {}),
      });
      if (activeId !== cur) setting("activeId", activeId);
    },

    createProject: (name, currencyCode) => {
      const p = mkProject(name.trim() || "Untitled budget", currencyCode);
      set((s) => ({ projects: [...s.projects, p], activeId: p.id, transactions: [], draft: null, editingId: null, panel: "items", txnDraft: null, editingTxnId: null }));
      persist(p);
      setting("activeId", p.id);
      return p.id;
    },

    duplicateProject: (id, name) => {
      const src = get().projects.find((p) => p.id === id);
      if (!src) return id;
      const p = dupProject(src, name.trim() || `${src.name} (copy)`);
      set((s) => ({ projects: [...s.projects, p] }));
      persist(p);
      // Actuals are the same reality for a what-if: copy them across.
      void db.transactions.where("projectId").equals(id).toArray().then((rows) =>
        saveTxns(rows.map((t) => ({ ...t, id: newId(), projectId: p.id }))),
      );
      return p.id;
    },

    renameProject: (id, name) => { mutate(id, (p) => ({ ...p, name: name.trim() || p.name })); },

    deleteProject: (id) => {
      const { projects, activeId, compareId } = get();
      if (projects.length <= 1) return;
      const rest = projects.filter((p) => p.id !== id);
      const nextActive = activeId === id ? rest[0]!.id : activeId;
      set({ projects: rest, activeId: nextActive, compareId: compareId === id ? null : compareId, draft: null, editingId: null, panel: "items", txnDraft: null, editingTxnId: null });
      void removeProject(id);
      setting("activeId", nextActive);
      if (activeId === id && nextActive) void loadTransactions(nextActive).then((transactions) => set({ transactions }));
    },

    setActive: (id) => {
      set({ activeId: id, draft: null, editingId: null, panel: "items", txnDraft: null, editingTxnId: null, compareId: get().compareId === id ? null : get().compareId, transactions: [] });
      setting("activeId", id);
      void loadTransactions(id).then((transactions) => { if (get().activeId === id) set({ transactions }); });
    },
    setComparing: (on) => set({ comparing: on }),
    setCompareId: (id) => set({ compareId: id }),
    setPeriod: (period) => set({ period }),
    setView: (view) => set({ view }),
    setStyle: (style) => { try { localStorage.setItem("wd.style", style); } catch { /* private mode */ } set({ style, flowWindow: style === "flow" ? get().flowWindow : null }); },
    setFlowWindow: (flowWindow) => { const cur = get().flowWindow; if (cur?.from !== flowWindow?.from || cur?.to !== flowWindow?.to) set({ flowWindow }); },
    setStartingBalance: (minor) => { const p = active(); if (p) mutate(p.id, (x) => ({ ...x, startingBalance: minor })); },
    setSection: (section) => set({ section }),
    setPanel: (panel) => set({ panel }),
    setHover: (hoverItemId) => set({ hoverItemId }),

    startNew: (preset, kind) => {
      const project = active();
      const today = todayISO();
      const draft = preset && project ? draftFromQuickAdd(preset, project.categories, today) : emptyDraft(today, kind ?? "expense");
      set({ draft, quick: false, editingId: null, panel: "form", section: "plan", view: get().view === "both" ? "both" : draft.kind });
    },

    startOneOff: (period, kind) => {
      const today = todayISO();
      const date = periodOf(today) === period ? today : `${period}-15`;
      const draft: ItemDraft = { ...emptyDraft(today, kind), frequency: "once", start: date };
      set({ draft, quick: true, editingId: null, section: "plan", period, view: get().view === "both" ? "both" : kind });
    },

    expandDraft: () => { if (get().draft) set({ quick: false, panel: "form", section: "plan" }); },

    startEdit: (itemId) => {
      const project = active();
      const item = project?.items.find((i) => i.id === itemId);
      if (!project || !item) return;
      set({ draft: draftFromItem(item, project.categories, project.currency), quick: false, editingId: itemId, panel: "form", section: "plan", view: get().view === "both" ? "both" : item.kind });
    },

    setDraft: (patch) => {
      const d = get().draft;
      if (!d) return;
      const next = typeof patch === "function" ? patch(d) : { ...d, ...patch };
      set({ draft: next, view: get().view === "both" ? "both" : next.kind });
    },

    cancelDraft: () => set({ draft: null, quick: false, editingId: null, panel: "items" }),

    saveDraft: () => {
      const { draft } = get();
      const project = active();
      if (!draft || !project) return { ok: false, problems: {} };
      const problems: Problems = {};
      let categoryId = draft.categoryId;
      const catName = draft.categoryName.trim();
      if (!categoryId && !catName) problems.category = "Pick or create a category";
      const res = draftToItem(draft, project.currency, categoryId ?? "pending");
      Object.assign(problems, res.problems);
      if (Object.keys(problems).length > 0 || !res.item) return { ok: false, problems };
      const item = res.item;
      let newCat: Category | null = null;
      if (!categoryId) {
        newCat = { id: newId(), name: catName, kind: draft.kind, hue: pickHue(project.categories, draft.kind) };
        categoryId = newCat.id;
      }
      item.categoryId = categoryId;
      mutate(project.id, (p) => ({
        ...p,
        categories: newCat ? [...p.categories, newCat] : p.categories,
        items: p.items.some((i) => i.id === item.id) ? p.items.map((i) => (i.id === item.id ? item : i)) : [...p.items, item],
      }));
      set({ draft: null, quick: false, editingId: null, panel: "items" });
      return { ok: true, problems: {} };
    },

    setItemEnabled: (itemId, on) => {
      const id = get().activeId; if (!id) return;
      mutate(id, (p) => ({ ...p, items: p.items.map((i) => (i.id === itemId ? { ...i, enabled: on ? undefined : false } : i)) }));
    },

    deleteItem: (itemId) => {
      const id = get().activeId;
      if (!id) return;
      mutate(id, (p) => ({ ...p, items: p.items.filter((i) => i.id !== itemId) }));
      if (get().editingId === itemId) set({ draft: null, editingId: null, panel: "items" });
    },

    addCategory: (name, kind) => {
      const project = active()!;
      const cat: Category = { id: newId(), name: name.trim(), kind, hue: pickHue(project.categories, kind) };
      mutate(project.id, (p) => ({ ...p, categories: [...p.categories, cat] }));
      return cat;
    },

    /* ---------- accounts & actuals ---------- */

    addAccount: (name, type, openingBalance, openingDate) => {
      const project = active()!;
      const acc: Account = { id: newId(), name: name.trim() || "Account", type, openingBalance, openingDate };
      mutate(project.id, (p) => ({ ...p, accounts: [...p.accounts, acc] }));
      return acc;
    },
    renameAccount: (id, name) => {
      const project = active();
      if (project) mutate(project.id, (p) => ({ ...p, accounts: p.accounts.map((a) => (a.id === id ? { ...a, name: name.trim() || a.name } : a)) }));
    },
    setActualsPanel: (actualsPanel) => set({ actualsPanel }),
    setTxnScope: (txnScope) => set({ txnScope }),

    startNewTxn: () => {
      const project = active();
      const accountId = project?.accounts[0]?.id ?? null;
      set({ txnDraft: emptyTxnDraft(todayISO(), accountId), editingTxnId: null, actualsPanel: "form", section: "actuals", lastImport: null });
    },
    startEditTxn: (id) => {
      const project = active();
      const t = get().transactions.find((x) => x.id === id);
      if (!project || !t) return;
      set({ txnDraft: txnDraftFromTxn(t, project.categories, project.currency), editingTxnId: id, actualsPanel: "form", section: "actuals", lastImport: null });
    },
    setTxnDraft: (patch) => {
      const d = get().txnDraft;
      if (!d) return;
      set({ txnDraft: typeof patch === "function" ? patch(d) : { ...d, ...patch } });
    },
    cancelTxn: () => set({ txnDraft: null, editingTxnId: null, actualsPanel: "list" }),

    saveTxn: () => {
      const d = get().txnDraft;
      const project = active();
      if (!d || !project) return { ok: false, problems: {} };
      const kind: Kind = d.direction === "in" ? "income" : "expense";
      let categoryId = d.categoryId;
      const catName = d.categoryName.trim();
      const res = txnDraftToTxn(d, project.id, project.currency, categoryId, todayISO());
      if (!res.txn) return { ok: false, problems: res.problems };
      let newCat: Category | null = null;
      if (!categoryId && catName) {
        newCat = { id: newId(), name: catName, kind, hue: pickHue(project.categories, kind) };
        categoryId = newCat.id;
        res.txn.categoryId = categoryId;
      }
      if (newCat) mutate(project.id, (p) => ({ ...p, categories: [...p.categories, newCat!] }));
      const txn = res.txn;
      set((s) => ({
        transactions: [txn, ...s.transactions.filter((t) => t.id !== txn.id)],
        txnDraft: null, editingTxnId: null, actualsPanel: "list",
      }));
      void saveTxns([txn]);
      return { ok: true, problems: {} };
    },

    deleteTxn: (id) => {
      set((s) => ({ transactions: s.transactions.filter((t) => t.id !== id), ...(s.editingTxnId === id ? { txnDraft: null, editingTxnId: null, actualsPanel: "list" as const } : {}) }));
      void removeTxn(id);
    },

    setTxnCategory: (id, categoryId, itemId = null) => {
      let updated: Transaction | null = null;
      set((s) => ({
        transactions: s.transactions.map((t) => {
          if (t.id !== id) return t;
          updated = { ...t, categoryId, itemId: categoryId ? itemId : null };
          return updated;
        }),
      }));
      if (updated) void saveTxns([updated]);
    },

    importRows: (rows, accountId) => {
      const project = active();
      if (!project) return { added: 0, categorised: 0 };
      const rules = learnRules(get().transactions);
      let categorised = 0;
      const txns: Transaction[] = rows.map((r) => {
        const kind: Kind = r.amount >= 0 ? "income" : "expense";
        const s = suggestCategory(r.payee, kind, rules, project.categories);
        if (s) categorised++;
        const t: Transaction = {
          id: newId(), projectId: project.id, accountId, date: r.date, amount: r.amount, payee: r.payee, categoryId: s?.categoryId ?? null,
          itemId: s?.itemId ?? null, status: "cleared", hash: txnHash(r.date, r.amount, r.payee),
        };
        if (r.memo) t.memo = r.memo;
        if (r.fitId) t.fitId = r.fitId;
        return t;
      });
      set((s) => ({ transactions: [...txns, ...s.transactions].sort((a, b) => b.date.localeCompare(a.date) || a.payee.localeCompare(b.payee)), actualsPanel: "list" }));
      void saveTxns(txns);
      return { added: txns.length, categorised };
    },
  };
});

export function useActiveProject(): Project | null {
  const projects = useStore((s) => s.projects);
  const activeId = useStore((s) => s.activeId);
  return useMemo(() => projects.find((p) => p.id === activeId) ?? null, [projects, activeId]);
}

export function useProject(id: string | null): Project | null {
  const projects = useStore((s) => s.projects);
  return useMemo(() => projects.find((p) => p.id === id) ?? null, [projects, id]);
}

/** The value, settled for `ms` while it is being typed. When `key` changes (a different draft opens) the new
 *  value is taken at once: a stale value from before would make the edited item vanish for a moment. */
function useDebounced<T>(value: T, ms: number, key: string = ""): T {
  const [s, setS] = useState({ v: value, key });
  const fresh = s.key !== key;
  if (fresh) setS({ v: value, key });
  useEffect(() => {
    const t = setTimeout(() => setS((cur) => (cur.key === key ? { v: value, key } : cur)), ms);
    return () => clearTimeout(t);
  }, [value, ms, key]);
  return fresh ? value : s.v;
}

/** The active project with the in-progress item draft applied, so the picture is live. */
export function useEffectiveProject(): Project | null {
  const project = useActiveProject();
  const draft = useStore((s) => s.draft);
  const amountText = useDebounced(draft?.amountText ?? "", 150, draft ? draft.id ?? "new" : "none");
  return useMemo(() => {
    if (!project) return null;
    if (!draft) return project;
    const item: Item | null = previewItem({ ...draft, amountText }, project.currency);
    if (!item) return draft.id ? { ...project, items: project.items.filter((i) => i.id !== draft.id) } : project;
    const categories = draft.categoryId
      ? project.categories
      : [...project.categories, { id: DRAFT_CATEGORY_ID, name: draft.categoryName.trim() || "New category", kind: draft.kind, hue: pickHue(project.categories, draft.kind) }];
    const items = draft.id ? project.items.map((i) => (i.id === draft.id ? item : i)) : [...project.items, item];
    return withPalette({ ...project, categories, items });
  }, [project, draft, amountText]);
}

/** The active project's transactions with the in-progress transaction draft applied. */
export function useEffectiveTransactions(): Transaction[] {
  const txns = useStore((s) => s.transactions);
  const d = useStore((s) => s.txnDraft);
  const project = useActiveProject();
  const amountText = useDebounced(d?.amountText ?? "", 150, d ? d.id ?? "new" : "none");
  return useMemo(() => {
    if (!d || !project) return txns;
    const t = previewTxn({ ...d, amountText }, project.id, project.currency);
    const base = d.id ? txns.filter((x) => x.id !== d.id) : txns;
    return t ? [t, ...base] : base;
  }, [txns, d, amountText, project]);
}
