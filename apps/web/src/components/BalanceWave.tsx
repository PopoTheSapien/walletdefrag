import { useMemo, useRef } from "react";
import { addPeriods, defaultHorizon, diffPeriods, periodOf, periodRange, runway, todayISO } from "@walletdefrag/domain";
import { useSize } from "../lib/useSize";
import { useEffectiveProject } from "../store/useStore";

/** The sketch's "background changes as data does": the projected running balance as a soft
 *  landscape behind the main area. Decorative only; the numbers live in the timeline and header. */
export function BalanceWave() {
  const project = useEffectiveProject();
  const ref = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(ref);
  const today = todayISO();
  const now = periodOf(today);
  const path = useMemo(() => {
    if (!project || width === 0 || height === 0) return null;
    const h = defaultHorizon(project, today);
    const periods = periodRange(h.from, h.to);
    const rw = runway(project, project.startingBalance ?? 0, now, Math.max(1, diffPeriods(now, h.to) + 1));
    const byPeriod = new Map(rw.points.map((p) => [p.period, p.balance]));
    const vals = periods.map((p) => (p < now ? rw.opening : byPeriod.get(p) ?? rw.points[rw.points.length - 1]?.balance ?? rw.opening));
    const maxAbs = Math.max(1, ...vals.map((v) => Math.abs(v)));
    const base = height * 0.72, amp = height * 0.38;
    const n = vals.length;
    const xs = vals.map((_, i) => (n > 1 ? (i / (n - 1)) * width : width / 2));
    const ys = vals.map((v) => base - (v / maxAbs) * amp);
    // Catmull-Rom → cubic Bézier for a soft line.
    let d = `M${xs[0]},${ys[0]}`;
    for (let i = 0; i < n - 1; i++) {
      const p0 = i > 0 ? i - 1 : i, p3 = i + 2 < n ? i + 2 : i + 1;
      const c1x = xs[i]! + (xs[i + 1]! - xs[p0]!) / 6, c1y = ys[i]! + (ys[i + 1]! - ys[p0]!) / 6;
      const c2x = xs[i + 1]! - (xs[p3]! - xs[i]!) / 6, c2y = ys[i + 1]! - (ys[p3]! - ys[i]!) / 6;
      d += ` C${c1x},${c1y} ${c2x},${c2y} ${xs[i + 1]},${ys[i + 1]}`;
    }
    const area = `${d} L${width},${height} L0,${height} Z`;
    const nowIdx = Math.max(0, periods.indexOf(now));
    return { line: d, area, base, nowX: xs[nowIdx] ?? 0, zero: ys.some((y) => y > base) };
  }, [project, width, height, today, now]);

  return (
    <div ref={ref} className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden data-testid="balance-wave">
      {path && (
        <svg width={width} height={height} className="block">
          <defs>
            <clipPath id="wave-above"><rect x={0} y={0} width={width} height={path.base} /></clipPath>
            <clipPath id="wave-below"><rect x={0} y={path.base} width={width} height={Math.max(0, height - path.base)} /></clipPath>
          </defs>
          <path d={path.area} fill="var(--accent)" opacity={0.07} clipPath="url(#wave-above)" />
          <rect x={0} y={path.base} width={width} height={Math.max(0, height - path.base)} fill="var(--neg)" opacity={0.05} clipPath="url(#wave-below)" />
          <path d={path.area} fill="var(--bg)" opacity={1} clipPath="url(#wave-below)" />
          <path d={path.line} fill="none" stroke="var(--accent)" strokeWidth={1.5} opacity={0.22} />
          <line x1={0} x2={width} y1={path.base} y2={path.base} stroke="var(--border)" strokeDasharray="2 4" opacity={0.8} />
        </svg>
      )}
    </div>
  );
}
