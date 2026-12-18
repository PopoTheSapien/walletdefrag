import { useMemo } from "react";
import { useStore } from "../store/useStore";
import { Segmented } from "./ui";
import { ItemsPanel } from "./ItemsPanel";
import { ActualsPanel } from "./ActualsPanel";

export function SidePanel() {
  const section = useStore((s) => s.section);
  const setSection = useStore((s) => s.setSection);
  const transactions = useStore((s) => s.transactions);
  const uncategorised = useMemo(() => transactions.filter((t) => t.categoryId === null).length, [transactions]);
  return (
    <div className="h-full flex flex-col">
      <div className="px-4 pt-4 pb-2 shrink-0 flex items-center justify-between">
        <Segmented value={section} onChange={setSection} options={[
          { value: "plan", label: "Plan" },
          { value: "actuals", label: <>Actuals{uncategorised > 0 && <span className="ml-1 text-[11px] tnum px-1.5 py-0.5 rounded-[4px] bg-accent text-accent-ink" title="Uncategorised transactions">{uncategorised}</span>}</> },
        ]} />
      </div>
      <div className="flex-1 min-h-0">{section === "plan" ? <ItemsPanel /> : <ActualsPanel />}</div>
    </div>
  );
}
