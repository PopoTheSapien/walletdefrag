import { Plus } from "lucide-react";
import { QUICK_ADDS } from "@walletdefrag/domain";
import { useStore } from "../store/useStore";
import { Button } from "./ui";

export function QuickAdd() {
  const startNew = useStore((s) => s.startNew);
  return (
    <div className="flex flex-wrap gap-1.5">
      {QUICK_ADDS.map((q) => (
        <Button key={q.label} size="sm" onClick={() => startNew(q)} data-testid={`quick-${q.label}`}>
          <Plus size={14} className="text-muted" />
          {q.label}
        </Button>
      ))}
    </div>
  );
}
