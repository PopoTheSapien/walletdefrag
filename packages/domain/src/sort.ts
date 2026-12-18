export type SortDir = "asc" | "desc";

export interface SortSpec<K extends string> { key: K; dir: SortDir }

/** Stable sort by an accessor; strings compare case-insensitively, numbers numerically. */
export function sortBy<T>(rows: readonly T[], get: (row: T) => string | number | null | undefined, dir: SortDir): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((row, i) => ({ row, i, v: get(row) }))
    .sort((x, y) => {
      const a = x.v, b = y.v;
      if (a == null && b == null) return x.i - y.i;
      if (a == null) return 1;
      if (b == null) return -1;
      let c: number;
      if (typeof a === "number" && typeof b === "number") c = a - b;
      else c = String(a).localeCompare(String(b), undefined, { sensitivity: "base", numeric: true });
      return c !== 0 ? c * sign : x.i - y.i;
    })
    .map((x) => x.row);
}

export function toggleSort<K extends string>(current: SortSpec<K> | null, key: K): SortSpec<K> {
  if (current && current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: "asc" };
}
