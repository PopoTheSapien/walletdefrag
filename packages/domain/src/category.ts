import type { Kind } from "./item";

export interface Category {
  id: string;
  name: string;
  kind: Kind;
  /** Hue 0–360 on the app's palette; the view derives the actual colours. */
  hue: number;
}

export function findCategoryByName(categories: Category[], name: string, kind?: Kind): Category | undefined {
  const n = name.trim().toLowerCase();
  return categories.find((c) => c.name.toLowerCase() === n && (!kind || c.kind === kind));
}
