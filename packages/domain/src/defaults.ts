import type { Category } from "./category";
import type { Kind } from "./item";
import { newId } from "./id";
import type { Frequency } from "./schedule";

/** The usual categories a new budget starts with. Hues are spread so neighbours differ. */
/** Income sits in the light, positive hues (green to sky); expenses in the warm ones (rose, red, orange, amber). */
export const INCOME_HUES = [150, 185, 165, 200, 135, 210] as const;
export const EXPENSE_HUES = [25, 70, 45, 85, 345, 5, 15, 330, 35, 355, 60, 95, 55] as const;
export const DEFAULT_CATEGORIES: { name: string; kind: Kind; hue: number }[] = [
  { name: "Salary", kind: "income", hue: 150 },
  { name: "Other income", kind: "income", hue: 185 },
  { name: "Housing", kind: "expense", hue: 25 },
  { name: "Groceries", kind: "expense", hue: 70 },
  { name: "Transport", kind: "expense", hue: 45 },
  { name: "Utilities", kind: "expense", hue: 85 },
  { name: "Insurance", kind: "expense", hue: 345 },
  { name: "Medical", kind: "expense", hue: 5 },
  { name: "Debt repayments", kind: "expense", hue: 15 },
  { name: "Subscriptions", kind: "expense", hue: 330 },
  { name: "Eating out", kind: "expense", hue: 35 },
  { name: "Entertainment", kind: "expense", hue: 355 },
  { name: "Clothing", kind: "expense", hue: 60 },
  { name: "Savings", kind: "expense", hue: 95 },
  { name: "Other", kind: "expense", hue: 55 },
];

export function seedCategories(): Category[] {
  return DEFAULT_CATEGORIES.map((c) => ({ id: newId(), ...c }));
}

export interface QuickAdd {
  label: string;
  name: string;
  kind: Kind;
  category: string;
  frequency: Frequency;
  dayOfMonth?: number | "last";
}

/** One-tap presets above the form: the user only types the amount. */
export const QUICK_ADDS: QuickAdd[] = [
  { label: "Salary", name: "Salary", kind: "income", category: "Salary", frequency: "monthly", dayOfMonth: 25 },
  { label: "Rent", name: "Rent", kind: "expense", category: "Housing", frequency: "monthly", dayOfMonth: 1 },
  { label: "Groceries", name: "Groceries", kind: "expense", category: "Groceries", frequency: "monthly" },
  { label: "Transport", name: "Fuel & transport", kind: "expense", category: "Transport", frequency: "monthly" },
  { label: "Utilities", name: "Electricity & water", kind: "expense", category: "Utilities", frequency: "monthly" },
  { label: "Subscriptions", name: "Subscriptions", kind: "expense", category: "Subscriptions", frequency: "monthly" },
  { label: "Insurance", name: "Insurance", kind: "expense", category: "Insurance", frequency: "monthly" },
  { label: "Savings", name: "Savings", kind: "expense", category: "Savings", frequency: "monthly" },
];

/** Words that point at a category when the user types a name. */
const CATEGORY_HINTS: [RegExp, string][] = [
  [/salary|wage|pay(check|cheque)?|income|bonus|commission/i, "Salary"],
  [/freelance|side|dividend|interest|rental income|refund/i, "Other income"],
  [/rent|bond|mortgage|levy|levies|rates|home loan/i, "Housing"],
  [/grocer|food|supermarket|checkers|pick ?n ?pay|woolworths|spar|shoprite|costco|tesco|aldi|lidl/i, "Groceries"],
  [/fuel|petrol|diesel|uber|bolt|taxi|bus|train|car|vehicle|parking|toll/i, "Transport"],
  [/electric|water|gas|wifi|internet|fibre|fiber|cell|phone|mobile|airtime|data/i, "Utilities"],
  [/insur|cover|assurance|life policy/i, "Insurance"],
  [/medical|doctor|dentist|pharmacy|medicine|health|hospital/i, "Medical"],
  [/loan|credit card|debt|repay|instal|installment|instalment|finance/i, "Debt repayments"],
  [/netflix|spotify|disney|showmax|dstv|youtube|icloud|subscription|prime|apple|google one|adobe|gym/i, "Subscriptions"],
  [/restaurant|takeaway|take-out|coffee|lunch|dinner|eating|uber eats|mr d/i, "Eating out"],
  [/movie|cinema|game|concert|entertain|hobby|holiday|travel|vacation/i, "Entertainment"],
  [/cloth|shoe|fashion|apparel/i, "Clothing"],
  [/saving|invest|emergency|tfsa|retire|pension|unit trust|etf/i, "Savings"],
];

export function guessCategoryName(name: string): string | null {
  for (const [re, cat] of CATEGORY_HINTS) if (re.test(name)) return cat;
  return null;
}
