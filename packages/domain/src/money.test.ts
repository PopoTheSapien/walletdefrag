import { currencySymbol, formatMoney, parseMoneyInput, toMajor, toMinor } from "./money";

describe("money", () => {
  it("converts major/minor with currency digits", () => {
    expect(toMinor(12.34, "ZAR")).toBe(1234);
    expect(toMinor(1000, "JPY")).toBe(1000);
    expect(toMajor(1234, "ZAR")).toBe(12.34);
    expect(toMinor(0.1 + 0.2, "USD")).toBe(30);
  });
  it("parses what people type", () => {
    expect(parseMoneyInput("6 000", "ZAR")).toBe(600000);
    expect(parseMoneyInput("6,000.50", "ZAR")).toBe(600050);
    expect(parseMoneyInput("6.000,50", "EUR")).toBe(600050);
    expect(parseMoneyInput("R6000", "ZAR")).toBe(600000);
    expect(parseMoneyInput("-120", "ZAR")).toBe(-12000);
    expect(parseMoneyInput("12,5", "ZAR")).toBe(1250);
    expect(parseMoneyInput("", "ZAR")).toBeNull();
    expect(parseMoneyInput("abc", "ZAR")).toBeNull();
  });
  it("formats with a symbol", () => {
    expect(formatMoney(600000, "ZAR", "en-ZA")).toMatch(/R\s?6[\s,\u00a0\u202f]000[.,]00/);
    expect(formatMoney(-12050, "USD", "en-US")).toBe("-$120.50");
    expect(formatMoney(600000, "ZAR", "en-ZA", { compact: true })).toMatch(/R\s?6[\s,\u00a0\u202f]000$/);
    expect(currencySymbol("ZAR", "en-ZA")).toBe("R");
  });
});
