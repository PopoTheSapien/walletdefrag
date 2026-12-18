import { useStore } from "../store/useStore";
import { Segmented } from "./ui";
import { TransactionList } from "./TransactionList";
import { TransactionForm } from "./TransactionForm";
import { ImportFlow } from "./ImportFlow";

export function ActualsPanel() {
  const panel = useStore((s) => s.actualsPanel);
  const setPanel = useStore((s) => s.setActualsPanel);
  const draft = useStore((s) => s.txnDraft);
  const editing = useStore((s) => s.editingTxnId);
  const startNewTxn = useStore((s) => s.startNewTxn);
  const count = useStore((s) => s.transactions.length);
  return (
    <div className="h-full flex flex-col">
      <div className="px-4 pt-1 pb-3 shrink-0">
        <Segmented size="sm" value={panel}
          onChange={(p) => { if (p === "form") { if (draft) setPanel("form"); else startNewTxn(); } else setPanel(p); }}
          options={[
            { value: "list", label: <>Transactions <span className="text-muted tnum">{count}</span></> },
            { value: "form", label: editing ? "Edit" : "Add" },
            { value: "import", label: "Import" },
          ]} />
      </div>
      <div className="flex-1 min-h-0 overflow-auto">
        {panel === "form" ? <TransactionForm /> : panel === "import" ? <ImportFlow /> : <TransactionList />}
      </div>
    </div>
  );
}
