import { useActiveProject, useStore } from "../store/useStore";
import { Segmented } from "./ui";
import { ItemForm } from "./ItemForm";
import { ItemList } from "./ItemList";

export function ItemsPanel() {
  const panel = useStore((s) => s.panel);
  const setPanel = useStore((s) => s.setPanel);
  const draft = useStore((s) => s.draft);
  const editingId = useStore((s) => s.editingId);
  const startNew = useStore((s) => s.startNew);
  const project = useActiveProject();
  const count = project?.items.length ?? 0;
  return (
    <div className="h-full flex flex-col">
      <div className="px-4 pt-1 pb-3 shrink-0">
        <Segmented size="sm"
          value={panel}
          onChange={(p) => { if (p === "form") { if (draft) setPanel("form"); else startNew(); } else setPanel("items"); }}
          options={[
            { value: "items", label: <>Items <span className="text-muted tnum">{count}</span></> },
            { value: "form", label: editingId ? "Edit item" : "Add item" },
          ]}
        />
      </div>
      <div className="flex-1 min-h-0 overflow-auto">{panel === "form" ? <ItemForm /> : <ItemList />}</div>
    </div>
  );
}
