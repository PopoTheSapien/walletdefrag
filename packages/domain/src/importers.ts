import { type ISODate, daysInMonth, toISO } from "./dates";
import { type Money, parseMoneyInput } from "./money";
import { type Transaction, txnHash } from "./transaction";

export interface ImportedRow {
  date: ISODate;
  /** Signed, minor units: in is positive, out is negative. */
  amount: Money;
  payee: string;
  memo?: string;
  fitId?: string;
}

export type ImportFormat = "csv" | "ofx" | "qif";

export function detectFormat(text: string, filename = ""): ImportFormat | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (ext === "ofx" || ext === "qfx" || /<OFX>|OFXHEADER/i.test(text.slice(0, 2000))) return "ofx";
  if (ext === "qif" || /^!Type:/im.test(text.slice(0, 200))) return "qif";
  if (ext === "csv" || ext === "tsv" || ext === "txt" || text.includes(",") || text.includes(";")) return "csv";
  return null;
}

/* ---------- dates ---------- */

export type DateOrder = "ymd" | "dmy" | "mdy";

/** Parses the common statement date shapes: 2026-12-01, 01/12/2026, 12/01/26, 1 Dec 2026, 20261201. */
export function parseDateLoose(s: string, order: DateOrder): ISODate | null {
  const t = s.trim().replace(/'/g, "/");
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (m) return valid(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{8})$/.exec(t);
  if (m) return valid(Number(t.slice(0, 4)), Number(t.slice(4, 6)), Number(t.slice(6, 8)));
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/.exec(t);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    return order === "mdy" ? valid(y, a, b) : valid(y, b, a);
  }
  m = /^(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{2,4})$/.exec(t);
  if (m) { const mo = monthIndex(m[2]!); let y = Number(m[3]); if (y < 100) y += 2000; return mo ? valid(y, mo, Number(m[1])) : null; }
  m = /^([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/.exec(t);
  if (m) { const mo = monthIndex(m[1]!); let y = Number(m[3]); if (y < 100) y += 2000; return mo ? valid(y, mo, Number(m[2])) : null; }
  return null;
}

function valid(y: number, m: number, d: number): ISODate | null {
  if (m < 1 || m > 12 || d < 1 || y < 1900 || y > 2200 || d > daysInMonth(y, m)) return null;
  return toISO(y, m, d);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function monthIndex(name: string): number | null {
  const i = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return i < 0 ? null : i + 1;
}

/** Looks at the numeric dates in a sample and decides day-first or month-first. */
export function guessDateOrder(samples: readonly string[]): DateOrder {
  let dmy = 0, mdy = 0, ymd = 0;
  for (const s of samples) {
    const t = s.trim();
    if (/^\d{4}[-/.]/.test(t) || /^\d{8}$/.test(t)) { ymd++; continue; }
    const m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}$/.exec(t);
    if (!m) continue;
    const a = Number(m[1]), b = Number(m[2]);
    if (a > 12) dmy++;
    else if (b > 12) mdy++;
  }
  if (ymd >= dmy && ymd >= mdy && ymd > 0) return "ymd";
  if (mdy > dmy) return "mdy";
  return "dmy";
}

/* ---------- OFX / QFX ---------- */

function ofxTag(block: string, tag: string): string | undefined {
  const m = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(block);
  return m?.[1]?.trim();
}

export function parseOFX(text: string, code: string): ImportedRow[] {
  const rows: ImportedRow[] = [];
  const re = /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|<\/CCSTMTRS>|<\/STMTRS>|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const b = m[1]!;
    const dt = ofxTag(b, "DTPOSTED") ?? ofxTag(b, "DTUSER") ?? "";
    const date = parseDateLoose(dt.slice(0, 8), "ymd");
    const amt = ofxTag(b, "TRNAMT");
    const amount = amt ? parseMoneyInput(amt, code) : null;
    if (!date || amount === null) continue;
    const name = ofxTag(b, "NAME") ?? ofxTag(b, "PAYEE") ?? "";
    const memo = ofxTag(b, "MEMO");
    const row: ImportedRow = { date, amount, payee: name || memo || "Unknown" };
    if (memo && memo !== name) row.memo = memo;
    const fit = ofxTag(b, "FITID");
    if (fit) row.fitId = fit;
    rows.push(row);
  }
  return rows;
}

/* ---------- QIF ---------- */

export function parseQIF(text: string, code: string, order?: DateOrder): ImportedRow[] {
  const records = text.replace(/\r/g, "").split(/^\^\s*$/m);
  const dates: string[] = [];
  for (const r of records) for (const line of r.split("\n")) if (line.startsWith("D")) dates.push(line.slice(1));
  const ord = order ?? guessDateOrder(dates);
  const rows: ImportedRow[] = [];
  for (const r of records) {
    let d = "", t = "", p = "", mo = "", n = "";
    for (const line of r.split("\n")) {
      const c = line[0], v = line.slice(1).trim();
      if (c === "D") d = v; else if (c === "T" || c === "U") t = t || v; else if (c === "P") p = v; else if (c === "M") mo = v; else if (c === "N") n = v;
    }
    if (!d || !t) continue;
    const date = parseDateLoose(d, ord);
    const amount = parseMoneyInput(t, code);
    if (!date || amount === null) continue;
    const row: ImportedRow = { date, amount, payee: p || mo || "Unknown" };
    if (mo && mo !== p) row.memo = mo;
    if (n) row.fitId = n;
    rows.push(row);
  }
  return rows;
}

/* ---------- CSV ---------- */

export function detectDelimiter(text: string): string {
  const head = text.split(/\r?\n/).slice(0, 5).join("\n");
  const counts = [",", ";", "\t", "|"].map((d) => ({ d, n: (head.match(new RegExp(d === "|" ? "\\|" : d, "g")) ?? []).length }));
  counts.sort((a, b) => b.n - a.n);
  return counts[0]!.n > 0 ? counts[0]!.d : ",";
}

/** RFC 4180-ish: quoted fields, doubled quotes, CRLF or LF. */
export function parseCSV(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", inQ = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (inQ) {
      if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === delimiter) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

export interface CsvMapping {
  hasHeader: boolean;
  date: number;
  /** One signed amount column… */
  amount: number | null;
  /** …or separate money-out and money-in columns. */
  debit: number | null;
  credit: number | null;
  payee: number;
  memo: number | null;
  dateOrder: DateOrder;
  /** Some banks show money out as positive in the single amount column. */
  flipSign: boolean;
}

const H = {
  date: /date|posted|booking|value date|trans.*date|when/i,
  amount: /^amount|amt|value$|transaction amount|^sum/i,
  debit: /debit|withdraw|money out|paid out|out$|dr$|expense/i,
  credit: /credit|deposit|money in|paid in|in$|cr$|income/i,
  payee: /payee|description|narrative|details|merchant|name|reference|particulars|memo|transaction$/i,
  memo: /memo|note|category|type|remarks|reference|^ref/i,
  balance: /balance|running/i,
};

function looksLikeDate(s: string): boolean { return parseDateLoose(s, "dmy") !== null || parseDateLoose(s, "ymd") !== null; }
function looksLikeNumber(s: string): boolean { return /^[-+(]?\s*[A-Z]{0,3}\s*[\d\s.,']+\)?$/.test(s.trim()) && /\d/.test(s); }

/** Works out which column is which, from the header when there is one, else from the data. */
export function guessCsvMapping(rows: readonly string[][]): CsvMapping {
  const first = rows[0] ?? [];
  const width = Math.max(...rows.slice(0, 10).map((r) => r.length), 1);
  const headerish = first.length > 0 && first.every((c) => !looksLikeNumber(c) && !looksLikeDate(c)) && first.some((c) => /[a-z]/i.test(c));
  const body = rows.slice(headerish ? 1 : 0, (headerish ? 1 : 0) + 25);
  const col = (i: number) => body.map((r) => (r[i] ?? "").trim()).filter(Boolean);
  const isDateCol = (i: number) => { const c = col(i); return c.length > 0 && c.filter(looksLikeDate).length / c.length > 0.8; };
  const isNumCol = (i: number) => { const c = col(i); return c.length > 0 && c.filter(looksLikeNumber).length / c.length > 0.8; };
  const idx = Array.from({ length: width }, (_, i) => i);

  let date = -1, amount: number | null = null, debit: number | null = null, credit: number | null = null, payee = -1, memo: number | null = null;
  if (headerish) {
    const h = first.map((c) => c.trim());
    const find = (re: RegExp, ok: (i: number) => boolean = () => true) => h.findIndex((c, i) => re.test(c) && ok(i));
    date = find(H.date, isDateCol); if (date < 0) date = find(H.date);
    debit = opt(find(H.debit, (i) => !H.balance.test(h[i]!)));
    credit = opt(find(H.credit, (i) => !H.balance.test(h[i]!) && i !== debit));
    if (debit === null || credit === null) { amount = opt(find(H.amount, (i) => !H.balance.test(h[i]!) && isNumCol(i))); if (amount !== null) { debit = null; credit = null; } }
    payee = find(H.payee, (i) => i !== date && i !== amount && i !== debit && i !== credit && !isNumCol(i));
    memo = opt(find(H.memo, (i) => i !== payee && i !== date && !isNumCol(i)));
  }
  if (date < 0) date = idx.find(isDateCol) ?? 0;
  if (amount === null && debit === null && credit === null) {
    const nums = idx.filter((i) => i !== date && isNumCol(i) && !(headerish && H.balance.test(first[i] ?? "")));
    // Two numeric columns where each row fills only one → debit/credit pair.
    if (nums.length >= 2) {
      const a = nums[0]!, b = nums[1]!;
      const exclusive = body.every((r) => !((r[a] ?? "").trim() && (r[b] ?? "").trim()) || r.length === 0);
      if (exclusive) { debit = a; credit = b; }
    }
    if (debit === null) amount = nums[0] ?? null;
  }
  if (payee < 0) {
    const texts = idx.filter((i) => i !== date && i !== amount && i !== debit && i !== credit && !isNumCol(i));
    payee = texts.sort((x, y) => avgLen(col(y)) - avgLen(col(x)))[0] ?? 0;
  }
  const dateOrder = guessDateOrder(col(date));
  return { hasHeader: headerish, date, amount, debit, credit, payee, memo, dateOrder, flipSign: false };
}

function opt(i: number): number | null { return i < 0 ? null : i; }
function avgLen(xs: string[]): number { return xs.length ? xs.reduce((t, s) => t + s.length, 0) / xs.length : 0; }

export interface CsvResult { rows: ImportedRow[]; skipped: number }

export function applyCsvMapping(rows: readonly string[][], m: CsvMapping, code: string): CsvResult {
  const out: ImportedRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(m.hasHeader ? 1 : 0)) {
    const date = parseDateLoose(r[m.date] ?? "", m.dateOrder);
    let amount: Money | null = null;
    if (m.amount !== null) {
      amount = parseMoneyInput(r[m.amount] ?? "", code);
      if (amount !== null && /^\(.*\)$/.test((r[m.amount] ?? "").trim())) amount = -Math.abs(amount);
      if (amount !== null && m.flipSign) amount = -amount;
    } else {
      const d = m.debit !== null ? parseMoneyInput(r[m.debit] ?? "", code) : null;
      const c = m.credit !== null ? parseMoneyInput(r[m.credit] ?? "", code) : null;
      if (d !== null && d !== 0) amount = -Math.abs(d);
      else if (c !== null) amount = Math.abs(c);
      else if (d === 0) amount = 0;
    }
    if (!date || amount === null) { skipped++; continue; }
    const payee = (r[m.payee] ?? "").trim() || "Unknown";
    const row: ImportedRow = { date, amount, payee };
    const memo = m.memo !== null ? (r[m.memo] ?? "").trim() : "";
    if (memo && memo !== payee) row.memo = memo;
    out.push(row);
  }
  return { rows: out, skipped };
}

/* ---------- de-duplication ---------- */

export interface DedupeResult { fresh: ImportedRow[]; duplicates: number }

/** Drops rows already in the account (same bank id, or same date + amount + payee) and repeats within the file. */
export function dedupeRows(rows: readonly ImportedRow[], existing: readonly Transaction[], accountId: string): DedupeResult {
  const fit = new Set<string>(), hashes = new Set<string>();
  for (const t of existing) {
    if (t.accountId !== accountId) continue;
    if (t.fitId) fit.add(t.fitId);
    hashes.add(t.hash);
  }
  const fresh: ImportedRow[] = [];
  let duplicates = 0;
  for (const r of rows) {
    const h = txnHash(r.date, r.amount, r.payee);
    if ((r.fitId && fit.has(r.fitId)) || hashes.has(h)) { duplicates++; continue; }
    if (r.fitId) fit.add(r.fitId);
    hashes.add(h);
    fresh.push(r);
  }
  return { fresh, duplicates };
}
