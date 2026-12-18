import { describe, expect, it } from "vitest";
import { createProject } from "./project";
import { paletteHues, rampHue, withPalette } from "./palette";

const warm = (h: number) => h >= 352 || h <= 92;
const cool = (h: number) => h >= 150 && h <= 265;

describe("palette", () => {
  it("keeps income cool and spending warm", () => {
    for (let t = 0; t <= 1; t += 0.1) { expect(cool(rampHue("income", t))).toBe(true); expect(warm(rampHue("expense", t))).toBe(true); }
  });

  it("spreads the ramp over the categories in use, in project order", () => {
    const p = createProject("x", "ZAR", "2026-12-18");
    const inc = p.categories.filter((c) => c.kind === "income");
    const exp = p.categories.filter((c) => c.kind === "expense");
    const used = new Set([inc[0]!.id, inc[1]!.id, exp[0]!.id, exp[3]!.id, exp[7]!.id]);
    const h = paletteHues(p.categories, used);
    expect(h.get(inc[0]!.id)).toBe(rampHue("income", 0));
    expect(h.get(inc[1]!.id)).toBe(rampHue("income", 1));
    expect(h.get(exp[0]!.id)).toBe(rampHue("expense", 0));
    expect(h.get(exp[3]!.id)).toBe(rampHue("expense", 0.5));
    expect(h.get(exp[7]!.id)).toBe(rampHue("expense", 1));
    for (const c of p.categories) expect(c.kind === "income" ? cool(h.get(c.id)!) : warm(h.get(c.id)!)).toBe(true);
  });

  it("returns the same project when nothing changes", () => {
    const p = withPalette(createProject("x", "ZAR", "2026-12-18"));
    expect(withPalette(p)).toBe(p);
  });
});
