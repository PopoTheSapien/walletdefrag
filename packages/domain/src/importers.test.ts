import { applyCsvMapping, dedupeRows, detectFormat, guessCsvMapping, guessDateOrder, parseCSV, parseDateLoose, parseOFX, parseQIF } from "./importers";
import { txnHash, type Transaction } from "./transaction";

describe("dates", () => {
  it("parses the usual statement shapes", () => {
    expect(parseDateLoose("2026-12-01", "dmy")).toBe("2026-12-01");
    expect(parseDateLoose("01/12/2026", "dmy")).toBe("2026-12-01");
    expect(parseDateLoose("12/01/2026", "mdy")).toBe("2026-12-01");
    expect(parseDateLoose("1/12/26", "dmy")).toBe("2026-12-01");
    expect(parseDateLoose("20261201", "ymd")).toBe("2026-12-01");
    expect(parseDateLoose("1 Dec 2026", "dmy")).toBe("2026-12-01");
    expect(parseDateLoose("Dec 1, 2026", "dmy")).toBe("2026-12-01");
    expect(parseDateLoose("31/02/2026", "dmy")).toBeNull();
    expect(parseDateLoose("hello", "dmy")).toBeNull();
  });
  it("guesses day-first vs month-first", () => {
    expect(guessDateOrder(["13/01/2026", "02/01/2026"])).toBe("dmy");
    expect(guessDateOrder(["01/13/2026", "01/02/2026"])).toBe("mdy");
    expect(guessDateOrder(["2026-01-13"])).toBe("ymd");
    expect(guessDateOrder(["02/01/2026"])).toBe("dmy");
  });
});

describe("OFX", () => {
  const ofx = `OFXHEADER:100
DATA:OFXSGML
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>ZAR
<BANKTRANLIST><DTSTART>20261201<DTEND>20261231
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203120000.000[+2:SAST]<TRNAMT>-1234.56<FITID>A1<NAME>CHECKERS SANDTON<MEMO>POS PURCHASE</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261225<TRNAMT>32000.00<FITID>A2<NAME>SALARY ACME</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  it("detects and parses SGML OFX", () => {
    expect(detectFormat(ofx, "statement.ofx")).toBe("ofx");
    expect(detectFormat(ofx)).toBe("ofx");
    const rows = parseOFX(ofx, "ZAR");
    expect(rows).toEqual([
      { date: "2026-12-03", amount: -123456, payee: "CHECKERS SANDTON", memo: "POS PURCHASE", fitId: "A1" },
      { date: "2026-12-25", amount: 3200000, payee: "SALARY ACME", fitId: "A2" },
    ]);
  });
  it("parses XML-style OFX 2", () => {
    const xml = `<?xml version="1.0"?><OFX><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261203</DTPOSTED><TRNAMT>-50.00</TRNAMT><FITID>X</FITID><NAME>Coffee</NAME></STMTTRN></OFX>`;
    expect(parseOFX(xml, "ZAR")).toEqual([{ date: "2026-12-03", amount: -5000, payee: "Coffee", fitId: "X" }]);
  });
});

describe("QIF", () => {
  it("parses records and guesses the date order", () => {
    const qif = `!Type:Bank
D13/12/2026
T-450.00
PWOOLWORTHS
MGroceries
^
D25/12/2026
T32,000.00
PACME PAYROLL
^`;
    expect(detectFormat(qif)).toBe("qif");
    expect(parseQIF(qif, "ZAR")).toEqual([
      { date: "2026-12-13", amount: -45000, payee: "WOOLWORTHS", memo: "Groceries" },
      { date: "2026-12-25", amount: 3200000, payee: "ACME PAYROLL" },
    ]);
  });
});

describe("CSV", () => {
  it("parses quoted fields and detects delimiter", () => {
    expect(parseCSV('a,"b, c","d ""e"""\n1,2,3\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
    expect(parseCSV("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCSV("\uFEFFa\tb\r\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("maps a headed statement with a single signed amount", () => {
    const rows = parseCSV(`Date,Description,Amount,Balance
01/12/2026,CHECKERS SANDTON,-1234.56,10000.00
25/12/2026,SALARY ACME,32000.00,42000.00
13/12/2026,UBER TRIP,-89.50,41910.50`);
    const m = guessCsvMapping(rows);
    expect(m).toMatchObject({ hasHeader: true, date: 0, payee: 1, amount: 2, debit: null, credit: null, dateOrder: "dmy" });
    const r = applyCsvMapping(rows, m, "ZAR");
    expect(r.skipped).toBe(0);
    expect(r.rows.map((x) => [x.date, x.amount, x.payee])).toEqual([["2026-12-01", -123456, "CHECKERS SANDTON"], ["2026-12-25", 3200000, "SALARY ACME"], ["2026-12-13", -8950, "UBER TRIP"]]);
  });
  it("maps debit/credit columns and a memo", () => {
    const rows = parseCSV(`Transaction Date,Details,Reference,Debit,Credit
2026-12-01,PnP Family,Card 1234,650.00,
2026-12-25,Salary,,,32000.00`);
    const m = guessCsvMapping(rows);
    expect(m).toMatchObject({ hasHeader: true, date: 0, payee: 1, debit: 3, credit: 4, amount: null });
    const r = applyCsvMapping(rows, m, "ZAR");
    expect(r.rows).toEqual([{ date: "2026-12-01", amount: -65000, payee: "PnP Family", memo: "Card 1234" }, { date: "2026-12-25", amount: 3200000, payee: "Salary" }]);
  });
  it("copes with no header and R-prefixed amounts", () => {
    const rows = parseCSV(`13/12/2026,WOOLWORTHS FOOD,"-R 450,00"
25/12/2026,ACME PAYROLL,"R 32 000,00"`);
    const m = guessCsvMapping(rows);
    expect(m).toMatchObject({ hasHeader: false, date: 0, payee: 1, amount: 2, dateOrder: "dmy" });
    const r = applyCsvMapping(rows, m, "ZAR");
    expect(r.rows.map((x) => x.amount)).toEqual([-45000, 3200000]);
  });
  it("flipSign and parenthesised negatives", () => {
    const rows = parseCSV(`Date,Payee,Amount\n2026-12-01,Shop,(12.00)\n2026-12-02,Shop,12.00`);
    const m = { ...guessCsvMapping(rows), flipSign: true };
    expect(applyCsvMapping(rows, m, "ZAR").rows.map((x) => x.amount)).toEqual([1200, -1200]);
  });
});

describe("dedupe", () => {
  it("skips what is already there, by bank id or fingerprint, and repeats in the file", () => {
    const existing: Transaction[] = [
      { id: "1", projectId: "p", accountId: "a", date: "2026-12-01", amount: -1000, payee: "Shop A", categoryId: null, status: "cleared", hash: txnHash("2026-12-01", -1000, "Shop A") },
      { id: "2", projectId: "p", accountId: "a", date: "2026-12-02", amount: -2000, payee: "Shop B", categoryId: null, status: "cleared", fitId: "F2", hash: txnHash("2026-12-02", -2000, "Shop B") },
    ];
    const rows = [
      { date: "2026-12-01", amount: -1000, payee: "SHOP  A" },
      { date: "2026-12-02", amount: -2000, payee: "renamed", fitId: "F2" },
      { date: "2026-12-03", amount: -3000, payee: "Shop C" },
      { date: "2026-12-03", amount: -3000, payee: "Shop C" },
      { date: "2026-12-03", amount: -3000, payee: "Shop C", fitId: "other" },
    ];
    const r = dedupeRows(rows, existing, "a");
    expect(r.duplicates).toBe(4);
    expect(r.fresh).toEqual([{ date: "2026-12-03", amount: -3000, payee: "Shop C" }]);
    expect(dedupeRows(rows.slice(0, 1), existing, "b").fresh.length).toBe(1);
  });
});
