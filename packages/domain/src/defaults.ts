import type { Category } from "./category";
import type { Kind } from "./item";
import { newId } from "./id";
import type { Frequency } from "./schedule";

/** The usual categories a new budget starts with. Hues are spread so neighbours differ. */
export const DEFAULT_CATEGORIES: { name: string; kind: Kind; hue: number }[] = [
  { name: "Salary", kind: "income", hue: 150 },
  { name: "Other income", kind: "income", hue: 180 },
  { name: "Housing", kind: "expense", hue: 215 },
  { name: "Groceries", kind: "expense", hue: 95 },
  { name: "Transport", kind: "expense", hue: 35 },
  { name: "Utilities", kind: "expense", hue: 195 },
  { name: "Insurance", kind: "expense", hue: 255 },
  { name: "Medical", kind: "expense", hue: 350 },
  { name: "Debt repayments", kind: "expense", hue: 10 },
  { name: "Subscriptions", kind: "expense", hue: 285 },
  { name: "Eating out", kind: "expense", hue: 20 },
  { name: "Entertainment", kind: "expense", hue: 320 },
  { name: "Clothing", kind: "expense", hue: 60 },
  { name: "Savings", kind: "expense", hue: 165 },
  { name: "Other", kind: "expense", hue: 230 },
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
