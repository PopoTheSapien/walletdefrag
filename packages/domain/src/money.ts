/** Money is always an integer count of minor units (cents). */
export type Money = number;

export interface Currency {
  code: string;
  minorDigits: number;
  name: string;
}

export const CURRENCIES: Currency[] = [
  { code: "ZAR", minorDigits: 2, name: "South African rand" },
  { code: "USD", minorDigits: 2, name: "US dollar" },
  { code: "EUR", minorDigits: 2, name: "Euro" },
  { code: "GBP", minorDigits: 2, name: "Pound sterling" },
  { code: "AUD", minorDigits: 2, name: "Australian dollar" },
  { code: "CAD", minorDigits: 2, name: "Canadian dollar" },
  { code: "NZD", minorDigits: 2, name: "New Zealand dollar" },
  { code: "CHF", minorDigits: 2, name: "Swiss franc" },
  { code: "JPY", minorDigits: 0, name: "Japanese yen" },
  { code: "CNY", minorDigits: 2, name: "Chinese yuan" },
  { code: "INR", minorDigits: 2, name: "Indian rupee" },
  { code: "SGD", minorDigits: 2, name: "Singapore dollar" },
  { code: "AED", minorDigits: 2, name: "UAE dirham" },
  { code: "BRL", minorDigits: 2, name: "Brazilian real" },
  { code: "SEK", minorDigits: 2, name: "Swedish krona" },
  { code: "NOK", minorDigits: 2, name: "Norwegian krone" },
  { code: "DKK", minorDigits: 2, name: "Danish krone" },
  { code: "KES", minorDigits: 2, name: "Kenyan shilling" },
  { code: "NGN", minorDigits: 2, name: "Nigerian naira" },
  { code: "BWP", minorDigits: 2, name: "Botswana pula" },
  { code: "NAD", minorDigits: 2, name: "Namibian dollar" },
];

export function currency(code: string): Currency {
  return CURRENCIES.find((c) => c.code === code) ?? { code, minorDigits: 2, name: code };
}

export function minorFactor(code: string): number {
  return 10 ** currency(code).minorDigits;
}

export function toMinor(major: number, code: string): Money {
  return Math.round(major * minorFactor(code));
}

export function toMajor(minor: Money, code: string): number {
  return minor / minorFactor(code);
}

export function currencySymbol(code: string, locale = "en"): string {
  const parts = new Intl.NumberFormat(locale, { style: "currency", currency: code, currencyDisplay: "narrowSymbol" })
    .formatToParts(0);
  return parts.find((p) => p.type === "currency")?.value ?? code;
}

export function formatMoney(minor: Money, code: string, locale = "en", opts: { compact?: boolean; sign?: boolean } = {}): string {
  const major = toMajor(minor, code);
  const digits = currency(code).minorDigits;
  const f = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: opts.compact ? 0 : digits,
    maximumFractionDigits: opts.compact ? (Math.abs(major) >= 1000 ? 0 : digits) : digits,
    ...(opts.compact && Math.abs(major) >= 100000 ? { notation: "compact" as const } : {}),
    ...(opts.sign ? { signDisplay: "exceptZero" as const } : {}),
  });
  return f.format(major);
}

/** Tolerant parse of what a person types into a money box: "6 000", "6,000.50",
 *  "R6000", "-120". Returns null if nothing numeric is there. */
export function parseMoneyInput(text: string, code: string): Money | null {
  const cleaned = text.replace(/[^\d.,\-]/g, "");
  if (!cleaned || !/\d/.test(cleaned)) return null;
  // Decide the decimal separator: the last of "." or "," if followed by 1–2 digits.
  const lastSep = Math.max(cleaned.lastIndexOf("."), cleaned.lastIndexOf(","));
  let intPart = cleaned, fracPart = "";
  if (lastSep >= 0 && cleaned.length - lastSep - 1 <= 2) {
    intPart = cleaned.slice(0, lastSep);
    fracPart = cleaned.slice(lastSep + 1);
  }
  const negative = intPart.startsWith("-");
  const digits = intPart.replace(/[^\d]/g, "") || "0";
  const major = Number(`${digits}.${fracPart || "0"}`);
  if (!Number.isFinite(major)) return null;
  return toMinor(negative ? -major : major, code);
}

export function sum(values: Iterable<Money>): Money {
  let t = 0;
  for (const v of values) t += v;
  return t;
}
