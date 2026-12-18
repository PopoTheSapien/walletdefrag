import { useState } from "react";
import { Check, ChevronDown, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { CURRENCIES } from "@walletdefrag/domain";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, Popover, Select, TextInput, cx } from "./ui";

type Mode = "list" | "new" | "rename" | "delete";

const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }));

export function ProjectMenu() {
  const projects = useStore((s) => s.projects);
  const setActive = useStore((s) => s.setActive);
  const createProject = useStore((s) => s.createProject);
  const duplicateProject = useStore((s) => s.duplicateProject);
  const renameProject = useStore((s) => s.renameProject);
  const deleteProject = useStore((s) => s.deleteProject);
  const active = useActiveProject();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("list");
  const [name, setName] = useState("");
  const [cur, setCur] = useState("ZAR");
  const close = () => { setOpen(false); setMode("list"); };
  if (!active) return null;

  return (
    <Popover open={open} onClose={close} width={320} trigger={
      <button type="button" className="dock-item !text-ink max-w-[300px]" aria-expanded={open} onClick={() => { setOpen((o) => !o); setMode("list"); }} data-testid="project-menu">
        <span className="truncate font-semibold">{active.name}</span>
        <span className="text-muted text-[11px] tracking-wider">{active.currency}</span>
        <ChevronDown size={16} className="text-muted shrink-0" />
      </button>
    }>
      {mode === "list" && (
        <>
          <ul role="listbox">
            {projects.map((p) => (
              <li key={p.id}>
                <button type="button" role="option" aria-selected={p.id === active.id} className={cx("menu-item", p.id === active.id && "is-active")} onClick={() => { setActive(p.id); close(); }}>
                  <span className="flex-1 truncate">{p.name}</span>
                  <span className="text-[11px] text-muted tracking-wider">{p.currency}</span>
                  {p.id === active.id && <Check size={14} />}
                </button>
              </li>
            ))}
          </ul>
          <div className="menu-sep" />
          <button type="button" className="menu-item" onClick={() => { setName(""); setCur(active.currency); setMode("new"); }} data-testid="new-project"><Plus size={14} />New budget</button>
          <button type="button" className="menu-item" onClick={() => { const id = duplicateProject(active.id, `${active.name} (what-if)`); setActive(id); close(); }} data-testid="duplicate-project"><Copy size={14} />Duplicate as a what-if</button>
          <button type="button" className="menu-item" onClick={() => { setName(active.name); setMode("rename"); }}><Pencil size={14} />Rename</button>
          <button type="button" className="menu-item text-neg disabled:opacity-40" disabled={projects.length <= 1} onClick={() => setMode("delete")}><Trash2 size={14} />Delete</button>
        </>
      )}
      {mode === "new" && (
        <form className="p-2 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); createProject(name, cur); close(); }}>
          <p className="text-xs font-medium text-muted">New budget</p>
          <TextInput autoFocus placeholder="Name, e.g. 2027 plan" value={name} onChange={(e) => setName(e.target.value)} data-testid="project-name" />
          <Select value={cur} options={CURRENCY_OPTIONS} onChange={setCur} />
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="ghost" size="sm" onClick={() => setMode("list")}>Back</Button>
            <Button variant="primary" size="sm" type="submit">Create</Button>
          </div>
        </form>
      )}
      {mode === "rename" && (
        <form className="p-2 flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); renameProject(active.id, name); close(); }}>
          <p className="text-xs font-medium text-muted">Rename budget</p>
          <TextInput autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="ghost" size="sm" onClick={() => setMode("list")}>Back</Button>
            <Button variant="primary" size="sm" type="submit">Save</Button>
          </div>
        </form>
      )}
      {mode === "delete" && (
        <div className="p-2 flex flex-col gap-2">
          <p className="text-sm">Delete <strong>{active.name}</strong>? Its items go with it.</p>
          <div className="flex gap-2 justify-end pt-1">
            <Button variant="ghost" size="sm" onClick={() => setMode("list")}>Keep it</Button>
            <Button variant="danger" size="sm" onClick={() => { deleteProject(active.id); close(); }}>Delete</Button>
          </div>
        </div>
      )}
    </Popover>
  );
}
