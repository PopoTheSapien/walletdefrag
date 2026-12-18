import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import {
  type Category, type Item, type Kind, type PeriodKey, type Project, type QuickAdd,
  createProject as mkProject, duplicateProject as dupProject, newId, periodOf, todayISO, touch,
} from "@walletdefrag/domain";
import { db } from "./db";
import { defaultCurrency } from "../lib/format";
import {
  DRAFT_CATEGORY_ID, draftFromItem, draftFromQuickAdd, draftToItem, emptyDraft, previewItem, type ItemDraft, type Problems,
} from "./draft";

export const APP_NAME = "WalletDefrag";

export type Panel = "items" | "form";

interface State {
  loaded: boolean;
  projects: Project[];
  activeId: string | null;
  comparing: boolean;
  compareId: string | null;
  period: PeriodKey;
  view: Kind;
  panel: Panel;
  draft: ItemDraft | null;
  editingId: string | null;
  hoverItemId: string | null;

  load: () => Promise<void>;
  createProject: (name: string, currencyCode: string) => string;
  duplicateProject: (id: string, name: string) => string;
  renameProject: (id: string, name: string) => void;
  deleteProject: (id: string) => void;
  setActive: (id: string) => void;
  setComparing: (on: boolean) => void;
  setCompareId: (id: string | null) => void;
  setPeriod: (p: PeriodKey) => void;
  setView: (v: Kind) => void;
  setPanel: (p: Panel) => void;
  setHover: (id: string | null) => void;

  startNew: (preset?: QuickAdd, kind?: Kind) => void;
  startEdit: (itemId: string) => void;
  setDraft: (patch: Partial<ItemDraft> | ((d: ItemDraft) => ItemDraft)) => void;
  cancelDraft: () => void;
  saveDraft: () => { ok: boolean; problems: Problems };
  deleteItem: (itemId: string) => void;
  addCategory: (name: string, kind: Kind) => Category;
}

function persist(p: Project): void {
  void db.projects.put(p);
}

function setting(key: string, value: unknown): void {
  void db.settings.put({ key, value });
}

/** A hue as far as possible from the ones already in use. */
export function pickHue(existing: Category[]): number {
  const used = existing.map((c) => c.hue);
  let best = 230, bestD = -1;
  for (let h = 0; h < 360; h += 15) {
    const d = Math.min(360, ...used.map((u) => Math.min(Math.abs(u - h), 360 - Math.abs(u - h))));
    if (d > bestD) { bestD = d; best = h; }
  }
  return best;
}

export const useStore = create<State>()((set, get) => {
  const mutate = (id: string, fn: (p: Project) => Project): Project | null => {
    let out: Project | null = null;
    set((s) => ({
      projects: s.projects.map((p) => {
        if (p.id !== id) return p;
        out = touch(fn(p));
        return out;
      }),
    }));
    if (out) persist(out);
    return out;
  };

  return {
    loaded: false,
    projects: [],
    activeId: null,
    comparing: false,
    compareId: null,
    period: periodOf(todayISO()),
    view: "expense",
    panel: "items",
    draft: null,
    editingId: null,
    hoverItemId: null,

    load: async () => {
      let projects = await db.projects.toArray();
      if (projects.length === 0) {
        const p = mkProject("My budget", defaultCurrency());
        await db.projects.put(p);
        projects = [p];
      }
      projects.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const saved = (await db.settings.get("activeId"))?.value;
      const activeId = projects.find((p) => p.id === saved)?.id ?? projects[0]!.id;
      set({ projects, activeId, loaded: true, period: periodOf(todayISO()) });
    },

    createProject: (name, currencyCode) => {
      const p = mkProject(name.trim() || "Untitled budget", currencyCode);
      set((s) => ({ projects: [...s.projects, p], activeId: p.id, draft: null, editingId: null, panel: "items" }));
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
      return p.id;
    },

    renameProject: (id, name) => {
      mutate(id, (p) => ({ ...p, name: name.trim() || p.name }));
    },

    deleteProject: (id) => {
      const { projects, activeId, compareId } = get();
      if (projects.length <= 1) return;
      const rest = projects.filter((p) => p.id !== id);
      const nextActive = activeId === id ? rest[0]!.id : activeId;
      set({ projects: rest, activeId: nextActive, compareId: compareId === id ? null : compareId, draft: null, editingId: null, panel: "items" });
      void db.projects.delete(id);
      setting("activeId", nextActive);
    },

    setActive: (id) => {
      set({ activeId: id, draft: null, editingId: null, panel: "items", compareId: get().compareId === id ? null : get().compareId });
      setting("activeId", id);
    },
    setComparing: (on) => set({ comparing: on }),
    setCompareId: (id) => set({ compareId: id }),
    setPeriod: (period) => set({ period }),
    setView: (view) => set({ view }),
    setPanel: (panel) => set({ panel }),
    setHover: (hoverItemId) => set({ hoverItemId }),

    startNew: (preset, kind) => {
      const project = get().projects.find((p) => p.id === get().activeId);
      const today = todayISO();
      const draft = preset && project ? draftFromQuickAdd(preset, project.categories, today) : emptyDraft(today, kind ?? "expense");
      set({ draft, editingId: null, panel: "form", view: draft.kind });
    },

    startEdit: (itemId) => {
      const project = get().projects.find((p) => p.id === get().activeId);
      const item = project?.items.find((i) => i.id === itemId);
      if (!project || !item) return;
      set({ draft: draftFromItem(item, project.categories, project.currency), editingId: itemId, panel: "form", view: item.kind });
    },

    setDraft: (patch) => {
      const d = get().draft;
      if (!d) return;
      const next = typeof patch === "function" ? patch(d) : { ...d, ...patch };
      set({ draft: next, view: next.kind });
    },

    cancelDraft: () => set({ draft: null, editingId: null, panel: "items" }),

    saveDraft: () => {
      const { draft, activeId, projects } = get();
      const project = projects.find((p) => p.id === activeId);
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
        newCat = { id: newId(), name: catName, kind: draft.kind, hue: pickHue(project.categories) };
        categoryId = newCat.id;
      }
      item.categoryId = categoryId;
      mutate(project.id, (p) => ({
        ...p,
        categories: newCat ? [...p.categories, newCat] : p.categories,
        items: p.items.some((i) => i.id === item.id) ? p.items.map((i) => (i.id === item.id ? item : i)) : [...p.items, item],
      }));
      set({ draft: null, editingId: null, panel: "items" });
      return { ok: true, problems: {} };
    },

    deleteItem: (itemId) => {
      const id = get().activeId;
      if (!id) return;
      mutate(id, (p) => ({ ...p, items: p.items.filter((i) => i.id !== itemId) }));
      if (get().editingId === itemId) set({ draft: null, editingId: null, panel: "items" });
    },

    addCategory: (name, kind) => {
      const id = get().activeId!;
      const project = get().projects.find((p) => p.id === id)!;
      const cat: Category = { id: newId(), name: name.trim(), kind, hue: pickHue(project.categories) };
      mutate(id, (p) => ({ ...p, categories: [...p.categories, cat] }));
      return cat;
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

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The active project with the in-progress draft applied, so the picture is live. */
export function useEffectiveProject(): Project | null {
  const project = useActiveProject();
  const draft = useStore((s) => s.draft);
  const amountText = useDebounced(draft?.amountText ?? "", 150);
  return useMemo(() => {
    if (!project) return null;
    if (!draft) return project;
    const item: Item | null = previewItem({ ...draft, amountText }, project.currency);
    if (!item) {
      // Editing an existing item with the amount cleared: hide it so the square reflects what is typed.
      return draft.id ? { ...project, items: project.items.filter((i) => i.id !== draft.id) } : project;
    }
    const categories = draft.categoryId
      ? project.categories
      : [...project.categories, { id: DRAFT_CATEGORY_ID, name: draft.categoryName.trim() || "New category", kind: draft.kind, hue: pickHue(project.categories) }];
    const items = draft.id ? project.items.map((i) => (i.id === draft.id ? item : i)) : [...project.items, item];
    return { ...project, categories, items };
  }, [project, draft, amountText]);
}
