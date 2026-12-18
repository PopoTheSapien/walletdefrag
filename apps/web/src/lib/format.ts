import { currencySymbol, formatMoney, parseISO, type ISODate } from "@walletdefrag/domain";

export const LOCALE = typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-ZA";

export function fmtMoney(minor: number, code: string, opts: { compact?: boolean; sign?: boolean } = {}): string {
  return formatMoney(minor, code, LOCALE, opts);
}

export function sym(code: string): string {
  return currencySymbol(code, LOCALE);
}

export function fmtDate(iso: ISODate, style: "short" | "long" = "short"): string {
  const { y, m, d } = parseISO(iso);
  return new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: style, year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

const REGION_CURRENCY: Record<string, string> = {
  ZA: "ZAR", US: "USD", GB: "GBP", AU: "AUD", CA: "CAD", NZ: "NZD", CH: "CHF", JP: "JPY", CN: "CNY", IN: "INR",
  SG: "SGD", AE: "AED", BR: "BRL", SE: "SEK", NO: "NOK", DK: "DKK", KE: "KES", NG: "NGN", BW: "BWP", NA: "NAD",
  DE: "EUR", FR: "EUR", NL: "EUR", ES: "EUR", IT: "EUR", PT: "EUR", IE: "EUR", BE: "EUR", AT: "EUR", FI: "EUR",
};

export function defaultCurrency(): string {
  try {
    const region = new Intl.Locale(LOCALE).maximize().region;
    if (region && REGION_CURRENCY[region]) return REGION_CURRENCY[region];
  } catch { /* fall through */ }
  return "USD";
}
