import { X } from "lucide-react";
import { useStore } from "../store/useStore";
import { IconButton } from "./ui";
import { ItemsPanel } from "./ItemsPanel";
import { ActualsPanel } from "./ActualsPanel";

export function SidePanel() {
  const section = useStore((s) => s.section);
  const setSection = useStore((s) => s.setSection);
  if (section === "plan") return <ItemsPanel />;
  return (
    <div className="h-full min-h-0 overflow-auto flex flex-col pl-10 pr-4 py-4">
      <div className="sheet my-auto flex flex-col pointer-events-auto" data-testid="actuals-sheet">
        <div className="flex items-center gap-3 px-3 pt-3 pb-2">
          <span className="font-medium flex-1">Actuals</span>
          <IconButton size="sm" label="Back to the plan" onClick={() => setSection("plan")} data-testid="close-actuals"><X size={16} /></IconButton>
        </div>
        <ActualsPanel />
      </div>
    </div>
  );
}
