import { useStore } from "../store/useStore";
import { TransactionList } from "./TransactionList";
import { TransactionForm } from "./TransactionForm";
import { ImportFlow } from "./ImportFlow";

/** Body of the Actuals card: the transaction list, with the editor inline above it, or the import flow. */
export function ActualsPanel() {
  const panel = useStore((s) => s.actualsPanel);
  if (panel === "import") return <ImportFlow />;
  return (
    <>
      {panel === "form" && <div className="border-b border-[color:var(--glass-line)] bg-[color:var(--editor-bg)]"><TransactionForm /></div>}
      <TransactionList />
    </>
  );
}
