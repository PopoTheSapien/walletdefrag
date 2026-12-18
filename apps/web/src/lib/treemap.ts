import { hierarchy, treemap, treemapSlice, treemapSquarify, type HierarchyRectangularNode } from "d3-hierarchy";
import { type Item, type Kind, type PeriodProjection, type Project, type Split, splitTotal } from "@walletdefrag/domain";

export type NodeType = "root" | "side" | "category" | "item" | "split" | "unsplit" | "free";

export type View = Kind | "both";

export interface TNode {
  id: string;
  type: NodeType;
  name: string;
  value?: number;
  hue: number;
  itemId?: string;
  categoryId?: string;
  children?: TNode[];
}

const FREE_HUE = 0;

function splitNodes(parentId: string, itemId: string, hue: number, splits: Split[], total: number, scale: number): TNode[] {
  const out: TNode[] = splits.filter((s) => s.amount > 0).map((s) => {
    const n: TNode = { id: s.id, type: "split", name: s.name || "Split", hue, itemId };
    if (s.splits && s.splits.length > 0 && splitTotal(s.splits) > 0) {
      n.children = splitNodes(s.id, itemId, hue, s.splits, s.amount, scale);
    } else {
      n.value = s.amount * scale;
    }
    return n;
  });
  const rest = total - splitTotal(splits);
  if (rest > 0) out.push({ id: `${parentId}:rest`, type: "unsplit", name: "Unsplit", hue, itemId, value: rest * scale });
  return out;
}

function itemNode(it: Item, hue: number, occurrences: number, amount: number): TNode {
  const n: TNode = { id: it.id, type: "item", name: it.name, hue, itemId: it.id, categoryId: it.categoryId };
  if (it.splits.length > 0 && splitTotal(it.splits) > 0) n.children = splitNodes(it.id, it.id, hue, it.splits, it.amount, occurrences);
  else n.value = amount;
  return n;
}

function sideChildren(project: Project, proj: PeriodProjection, view: Kind): TNode[] {
  const byCat = new Map<string, TNode>();
  for (const ia of proj.items) {
    if (ia.kind !== view || ia.amount <= 0) continue;
    const item = project.items.find((i) => i.id === ia.itemId);
    const cat = project.categories.find((c) => c.id === ia.categoryId);
    if (!item) continue;
    const catId = cat?.id ?? "uncategorised";
    const node = byCat.get(catId) ?? {
      id: `cat:${catId}`, type: "category", name: cat?.name ?? "Uncategorised", hue: cat?.hue ?? 230, categoryId: catId, children: [],
    };
    node.children!.push(itemNode(item, node.hue, ia.occurrences, ia.amount));
    byCat.set(catId, node);
  }
  const children = [...byCat.values()];
  if (view === "expense" && proj.surplus > 0) {
    children.push({ id: "free", type: "free", name: "Free", hue: FREE_HUE, value: proj.surplus });
  }
  return children;
}

/** Category → item → split hierarchy for one period. "expense" fills the income square and shows
 *  free space; "income" shows the sources; "both" stacks a where-from band above a where-to area. */
export function buildTree(project: Project, proj: PeriodProjection, view: View): TNode {
  if (view === "both") {
    return {
      id: "root", type: "root", name: "Budget", hue: 0, children: [
        { id: "side:in", type: "side", name: "Income", hue: 0, children: sideChildren(project, proj, "income") },
        { id: "side:out", type: "side", name: "Spending", hue: 0, children: sideChildren(project, proj, "expense") },
      ],
    };
  }
  return { id: "root", type: "root", name: "Budget", hue: 0, children: sideChildren(project, proj, view) };
}

export type LaidNode = HierarchyRectangularNode<TNode>;

const ORDER: Record<string, number> = { "side:in": 0, "side:out": 1 };

function sorted(root: TNode) {
  return hierarchy(root)
    .sum((d) => d.value ?? 0)
    .sort((a, b) =>
      (ORDER[a.data.id] ?? 0) - (ORDER[b.data.id] ?? 0)
      || Number(a.data.type === "free") - Number(b.data.type === "free")
      || (b.value ?? 0) - (a.value ?? 0));
}

/** Sides stack top-to-bottom; everything inside is squarified. */
const tile: Parameters<ReturnType<typeof treemap<TNode>>["tile"]>[0] = (node, x0, y0, x1, y1) => {
  if (node.data.type === "root" && node.children?.some((c) => c.data.type === "side")) treemapSlice(node, x0, y0, x1, y1);
  else treemapSquarify.ratio(1)(node, x0, y0, x1, y1);
};

export function layoutTree(root: TNode, size: number): LaidNode[] {
  const h = sorted(root);
  const tm = treemap<TNode>()
    .size([size, size])
    .tile(tile)
    .paddingInner(3)
    .paddingOuter(0)
    // A side (income or spending, in Both) is no group of its own: no heading, no frame, the colours tell them
    // apart. Only a small gap separates the two halves.
    .paddingTop((d) => (d.data.type === "side" ? 0 : d.depth >= 1 && d.children && d.y1 - d.y0 > 44 && d.x1 - d.x0 > 56 ? (d.depth === 1 ? 22 : 18) : d.depth >= 1 && d.children ? 3 : 0))
    .paddingLeft((d) => (d.data.type === "side" ? 0 : d.depth >= 1 && d.children ? 3 : 0))
    .paddingRight((d) => (d.data.type === "side" ? 0 : d.depth >= 1 && d.children ? 3 : 0))
    .paddingBottom((d) => (d.data.id === "side:in" ? 5 : d.data.type === "side" ? 0 : d.depth >= 1 && d.children ? 3 : 0));
  const laid = tm(h);
  return laid.descendants().filter((d) => d.depth >= 1);
}

/** Leaves only, tight gaps, no headers: for the filmstrip's thumbnail squares. */
export function layoutMini(root: TNode, size: number): LaidNode[] {
  const h = sorted(root);
  const tm = treemap<TNode>().size([size, size]).tile(tile).paddingInner(1).paddingOuter(0);
  return tm(h).descendants().filter((d) => d.depth >= 1 && !d.children);
}

export function totalOf(root: TNode): number {
  return hierarchy(root).sum((d) => d.value ?? 0).value ?? 0;
}
