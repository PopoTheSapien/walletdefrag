import { useState } from "react";
import { Plus } from "lucide-react";
import { ACCOUNT_TYPES, type AccountType, parseMoneyInput, todayISO } from "@walletdefrag/domain";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, DatePicker, Field, MoneyInput, Select, TextInput } from "./ui";

/** Account picker with inline creation, so the first transaction never dead-ends. */
export function AccountField({ value, onChange, error }: { value: string | null; onChange: (id: string) => void; error?: string }) {
  const project = useActiveProject();
  const addAccount = useStore((s) => s.addAccount);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("cheque");
  const [opening, setOpening] = useState("");
  const [date, setDate] = useState(todayISO());
  if (!project) return null;
  const none = project.accounts.length === 0;

  if (none || creating) {
    const create = () => {
      const acc = addAccount(name || "Main account", type, parseMoneyInput(opening, project.currency) ?? 0, date);
      onChange(acc.id);
      setCreating(false); setName(""); setOpening("");
    };
    return (
      <div className="card p-3 flex flex-col gap-3" data-testid="new-account">
        <p className="text-xs font-medium text-muted">{none ? "First, an account for transactions to land in" : "New account"}</p>
        <Field label="Name"><TextInput autoFocus placeholder="e.g. FNB cheque" value={name} onChange={(e) => setName(e.target.value)} data-testid="account-name" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><Select value={type} options={ACCOUNT_TYPES} onChange={setType} /></Field>
          <Field label="Opening balance"><MoneyInput value={opening} onChange={setOpening} currency={project.currency} placeholder="0" /></Field>
        </div>
        <Field label="Balance as at"><DatePicker value={date} onChange={setDate} /></Field>
        <div className="flex gap-2">
          <Button variant="primary" size="sm" onClick={create} data-testid="create-account"><Plus size={14} />Create account</Button>
          {!none && <Button variant="ghost" size="sm" onClick={() => setCreating(false)}>Cancel</Button>}
        </div>
      </div>
    );
  }

  return (
    <Field label="Account" error={error}>
      <Select value={value} onChange={onChange} placeholder="Pick an account"
        options={project.accounts.map((a) => ({ value: a.id, label: a.name, hint: ACCOUNT_TYPES.find((t) => t.value === a.type)?.label }))}
        footer={<button type="button" className="menu-item" onClick={() => setCreating(true)}><Plus size={14} className="text-accent" />New account</button>} />
    </Field>
  );
}
