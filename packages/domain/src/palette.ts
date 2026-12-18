import type { Category } from "./category";
import type { Kind } from "./item";
import type { Project } from "./project";

/** Each side has its own colour ramp, walked in the project's category order (the order the flow stacks them):
 *  income runs cool, green through teal and cyan to blue; spending runs warm, rose through red and orange to
 *  amber and yellow. Hues are OKLCH degrees. */
export const HUE_RAMP: Record<Kind, { from: number; span: number }> = {
  income: { from: 150, span: 115 },
  expense: { from: 352, span: 100 },
};

/** The hue at a point along a side's ramp, t from 0 to 1. */
export function rampHue(kind: Kind, t: number): number {
  const r = HUE_RAMP[kind];
  return Math.round((r.from + r.span * Math.min(1, Math.max(0, t))) % 360);
}

/** Spread the ramp over the categories in use on each side, so a few categories still get the full range and
 *  neighbours in the flow read apart. Categories not in use take the hue of where they would sit. */
export function paletteHues(categories: readonly Category[], usedIds: ReadonlySet<string>): Map<string, number> {
  const out = new Map<string, number>();
  for (const kind of ["income", "expense"] as const) {
    const all = categories.filter((c) => c.kind === kind);
    const used = all.filter((c) => usedIds.has(c.id));
    const n = used.length;
    const tOf = (k: number) => (n <= 1 ? 0.3 : k / (n - 1));
    used.forEach((c, k) => out.set(c.id, rampHue(kind, tOf(k))));
    // Unused ones: just after the last used category above them, so they never clash with a neighbour.
    let last = -1;
    for (const c of all) {
      const k = used.indexOf(c);
      if (k >= 0) { last = k; continue; }
      out.set(c.id, rampHue(kind, n <= 1 ? 0.7 : tOf(Math.max(0, last)) + 0.5 / Math.max(1, n - 1)));
    }
  }
  return out;
}

/** The project with every category coloured from its side's ramp. */
export function withPalette(project: Project): Project {
  const used = new Set(project.items.map((i) => i.categoryId));
  const hues = paletteHues(project.categories, used);
  let changed = false;
  const categories = project.categories.map((c) => {
    const hue = hues.get(c.id) ?? c.hue;
    if (hue === c.hue) return c;
    changed = true;
    return { ...c, hue };
  });
  return changed ? { ...project, categories } : project;
}
