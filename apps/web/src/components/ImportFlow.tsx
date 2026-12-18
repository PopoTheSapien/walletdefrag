import { useMemo, useRef, useState } from "react";
import { FileUp, Upload } from "lucide-react";
import {
  applyCsvMapping, dedupeRows, detectFormat, guessCsvMapping, parseCSV, parseOFX, parseQIF,
  type CsvMapping, type DateOrder, type ImportedRow, type ImportFormat,
} from "@walletdefrag/domain";
import { fmtDate, fmtMoney } from "../lib/format";
import { useActiveProject, useStore } from "../store/useStore";
import { Button, Segmented, Select, cx } from "./ui";
import { AccountField } from "./AccountField";

type Role = "ignore" | "date" | "payee" | "memo" | "amount" | "debit" | "credit";
const ROLES: { value: Role; label: string }[] = [
  { value: "ignore", label: "Ignore" }, { value: "date", label: "Date" }, { value: "payee", label: "Payee" }, { value: "memo", label: "Memo" },
  { value: "amount", label: "Amount (signed)" }, { value: "debit", label: "Money out" }, { value: "credit", label: "Money in" },
];

function roleOf(m: CsvMapping, i: number): Role {
  if (m.date === i) return "date";
  if (m.payee === i) return "payee";
  if (m.memo === i) return "memo";
  if (m.amount === i) return "amount";
  if (m.debit === i) return "debit";
  if (m.credit === i) return "credit";
  return "ignore";
}

function setRole(m: CsvMapping, i: number, role: Role): CsvMapping {
  const n: CsvMapping = { ...m };
  if (n.date === i) n.date = -1;
  if (n.payee === i) n.payee = -1;
  if (n.memo === i) n.memo = null;
  if (n.amount === i) n.amount = null;
  if (n.debit === i) n.debit = null;
  if (n.credit === i) n.credit = null;
  switch (role) {
    case "date": n.date = i; break;
    case "payee": n.payee = i; break;
    case "memo": n.memo = i; break;
    case "amount": n.amount = i; n.debit = null; n.credit = null; break;
    case "debit": n.debit = i; n.amount = null; break;
    case "credit": n.credit = i; n.amount = null; break;
    case "ignore": break;
  }
  return n;
}

export function ImportFlow() {
  const project = useActiveProject();
  const transactions = useStore((s) => s.transactions);
  const importRows = useStore((s) => s.importRows);
  const fileRef = useRef<HTMLInputElement>(null);
  const [accountId, setAccountId] = useState<string | null>(project?.accounts[0]?.id ?? null);
  const [fileName, setFileName] = useState("");
  const [format, setFormat] = useState<ImportFormat | null>(null);
  const [csv, setCsv] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<CsvMapping | null>(null);
  const [fixed, setFixed] = useState<ImportedRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  if (!project) return null;
  const code = project.currency;

  const onFile = async (file: File) => {
    const text = await file.text();
    const f = detectFormat(text, file.name);
    setFileName(file.name); setError(null); setFormat(f); setCsv([]); setMapping(null); setFixed([]);
    if (f === "csv") {
      const rows = parseCSV(text);
      if (rows.length === 0) { setError("That file looks empty."); return; }
      setCsv(rows); setMapping(guessCsvMapping(rows));
    } else if (f === "ofx") setFixed(parseOFX(text, code));
    else if (f === "qif") setFixed(parseQIF(text, code));
    else setError("Could not tell what kind of file that is. CSV, OFX, QFX and QIF work.");
  };

  const parsed = useMemo(() => {
    if (format === "csv" && mapping) return applyCsvMapping(csv, mapping, code);
    return { rows: fixed, skipped: 0 };
  }, [format, mapping, csv, fixed, code]);
  const dedup = useMemo(() => (accountId ? dedupeRows(parsed.rows, transactions, accountId) : { fresh: parsed.rows, duplicates: 0 }), [parsed, transactions, accountId]);
  const width = Math.max(0, ...csv.slice(0, 8).map((r) => r.length));

  const doImport = () => {
    if (!accountId) return;
    const r = importRows(dedup.fresh, accountId);
    useStore.setState({ lastImport: { added: r.added, duplicates: dedup.duplicates, categorised: r.categorised } });
  };

  return (
    <div className="p-4 flex flex-col gap-4" data-testid="import-flow">
      <AccountField value={accountId} onChange={setAccountId} />
      <div className="flex items-center gap-3">
        <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.ofx,.qfx,.qif" className="hidden" data-testid="import-file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ""; }} />
        <Button onClick={() => fileRef.current?.click()}><FileUp size={14} />{fileName ? "Choose another file" : "Choose a statement file"}</Button>
        {fileName && <span className="text-sm text-muted truncate">{fileName}{format && <span className="uppercase text-[11px] tracking-wider ml-2">{format}</span>}</span>}
      </div>
      {!fileName && <p className="text-xs text-muted">Download a statement from your bank as CSV, OFX/QFX or QIF. Columns are matched automatically; you can correct them before importing. Nothing is sent anywhere.</p>}
      {error && <p className="text-sm text-neg">{error}</p>}

      {format === "csv" && mapping && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3 items-end">
            <Segmented size="sm" value={mapping.hasHeader ? "header" : "data"} onChange={(v) => setMapping({ ...mapping, hasHeader: v === "header" })}
              options={[{ value: "header", label: "First row is a header" }, { value: "data", label: "First row is data" }]} />
            <Segmented size="sm" value={mapping.dateOrder} onChange={(dateOrder: DateOrder) => setMapping({ ...mapping, dateOrder })}
              options={[{ value: "dmy", label: "Day first" }, { value: "mdy", label: "Month first" }, { value: "ymd", label: "Year first" }]} />
            {mapping.amount !== null && (
              <Segmented size="sm" value={mapping.flipSign ? "flip" : "keep"} onChange={(v) => setMapping({ ...mapping, flipSign: v === "flip" })}
                options={[{ value: "keep", label: "Money out is negative" }, { value: "flip", label: "Money out is positive" }]} />
            )}
          </div>
          <div className="card overflow-auto">
            <table className="list">
              <thead>
                <tr>{Array.from({ length: width }, (_, i) => (
                  <th key={i} className="p-1.5 align-top">
                    <Select size="sm" value={roleOf(mapping, i)} options={ROLES} onChange={(r) => setMapping(setRole(mapping, i, r))} className="min-w-[132px]" />
                  </th>
                ))}</tr>
              </thead>
              <tbody>
                {csv.slice(0, 6).map((r, ri) => (
                  <tr key={ri} className={cx(ri === 0 && mapping.hasHeader && "text-muted italic")}>
                    {Array.from({ length: width }, (_, i) => <td key={i} className="max-w-[180px] truncate text-xs">{r[i] ?? ""}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {fileName && !error && (
        <div className="card p-3 flex flex-col gap-2" data-testid="import-preview">
          <div className="flex items-center gap-3 text-sm">
            <span><strong className="tnum">{dedup.fresh.length}</strong> new</span>
            {dedup.duplicates > 0 && <span className="text-muted tnum">{dedup.duplicates} already in this account</span>}
            {parsed.skipped > 0 && <span className="text-neg tnum">{parsed.skipped} rows could not be read</span>}
          </div>
          {dedup.fresh.length > 0 && (
            <table className="list text-xs">
              <tbody>
                {dedup.fresh.slice(0, 5).map((r, i) => (
                  <tr key={i}><td className="text-muted tnum">{fmtDate(r.date)}</td><td className="max-w-[200px] truncate">{r.payee}</td><td className={cx("text-right tnum", r.amount > 0 && "text-pos")}>{fmtMoney(r.amount, code, { sign: true })}</td></tr>
                ))}
                {dedup.fresh.length > 5 && <tr><td colSpan={3} className="text-muted text-center">… and {dedup.fresh.length - 5} more</td></tr>}
              </tbody>
            </table>
          )}
          <div className="pt-1">
            <Button variant="primary" disabled={dedup.fresh.length === 0 || !accountId} onClick={doImport} data-testid="import-go"><Upload size={14} />Import {dedup.fresh.length} transaction{dedup.fresh.length === 1 ? "" : "s"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
