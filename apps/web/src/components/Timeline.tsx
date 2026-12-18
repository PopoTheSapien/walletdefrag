import { useMemo, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { actualsForPeriod, addPeriods, defaultHorizon, monthLabel, periodLabel, periodOf, periodParts, periodRange, projectPeriod, todayISO } from "@walletdefrag/domain";
import { LOCALE, fmtMoney } from "../lib/format";
import { useSize } from "../lib/useSize";
import { useEffectiveProject, useStore } from "../store/useStore";
import { Button, IconButton, cx } from "./ui";

const H = 64;
const PAD = 10;

export function Timeline() {
  const project = useEffectiveProject();
  const period = useStore((s) => s.period);
  const setPeriod = useStore((s) => s.setPeriod);
  const reduce = useReducedMotion();
  const today = todayISO();
  const now = periodOf(today);
  const horizon = useMemo(() => (project ? defaultHorizon(project, today) : { from: addPeriods(now, -3), to: addPeriods(now, 24) }), [project, today, now]);
  const periods = useMemo(() => periodRange(horizon.from, horizon.to), [horizon]);
  const projs = useMemo(() => (project ? periods.map((p) => projectPeriod(project, p)) : []), [project, periods]);
  const txns = useStore((s) => s.transactions);
  const actualNet = useMemo(() => periods.map((p) => { const a = actualsForPeriod(txns, p); return a.count > 0 ? a.net : null; }), [txns, periods]);
  const ref = useRef<HTMLDivElement>(null);
  const { width } = useSize(ref);
  if (!project) return null;

  const n = periods.length;
  const step = n > 1 ? (width - PAD * 2) / (n - 1) : 0;
  const xOf = (i: number) => PAD + i * step;
  const maxAbs = Math.max(1, ...projs.map((p) => Math.abs(p.surplus)), ...actualNet.map((v) => Math.abs(v ?? 0)));
  const mid = H / 2 - 2, amp = H / 2 - 16;
  const yOf = (v: number) => mid - (v / maxAbs) * amp;
  const poly = (pick: (v: number) => number) => `M${xOf(0)},${mid} ` + projs.map((p, i) => `L${xOf(i)},${yOf(pick(p.surplus))}`).join(" ") + ` L${xOf(n - 1)},${mid} Z`;
  const line = projs.map((p, i) => `${xOf(i)},${yOf(p.surplus)}`).join(" ");
  let idx = periods.indexOf(period);
  if (idx < 0) idx = 0;
  const todayIdx = periods.indexOf(now);
  const labelEvery = step > 0 ? Math.max(1, Math.ceil(40 / step)) : 1;
  const sel = projs[idx];
  const code = project.currency;

  const pickAt = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || step === 0) return;
    const i = Math.round((clientX - r.left - PAD) / step);
    const p = periods[Math.max(0, Math.min(n - 1, i))];
    if (p && p !== period) setPeriod(p);
  };

  return (
    <div className="shrink-0 border-t border-border bg-surface px-4 py-2.5 flex items-center gap-3" data-testid="timeline">
      <div className="flex items-center gap-0.5">
        <IconButton label="Previous month" onClick={() => setPeriod(addPeriods(period, -1))} data-testid="prev-period"><ChevronLeft size={18} /></IconButton>
        <IconButton label="Next month" onClick={() => setPeriod(addPeriods(period, 1))} data-testid="next-period"><ChevronRight size={18} /></IconButton>
        <Button size="sm" variant="ghost" onClick={() => setPeriod(now)}>Today</Button>
      </div>
      <div ref={ref} className="flex-1 select-none touch-none outline-none focus-visible:ring-2 ring-accent rounded-[8px]" tabIndex={0} role="slider"
        aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={idx} aria-valuetext={periodLabel(period, LOCALE, "long")}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); setPeriod(addPeriods(period, -1)); } if (e.key === "ArrowRight") { e.preventDefault(); setPeriod(addPeriods(period, 1)); } }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pickAt(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons & 1) pickAt(e.clientX); }}
        data-testid="scrubber">
        {width > 0 && (
          <svg width={width} height={H} className="block">
            <path d={poly((v) => Math.max(0, v))} fill="var(--pos)" opacity={0.25} />
            <path d={poly((v) => Math.min(0, v))} fill="var(--neg)" opacity={0.3} />
            <line x1={PAD} x2={width - PAD} y1={mid} y2={mid} stroke="var(--border)" />
            <polyline points={line} fill="none" stroke="var(--muted)" strokeWidth={1.25} strokeLinejoin="round" />
            {actualNet.map((v, i) => v === null ? null : <circle key={periods[i]} cx={xOf(i)} cy={yOf(v)} r={3} fill="var(--ink)" stroke="var(--surface)" strokeWidth={1.5} data-testid="actual-dot" />)}
            {todayIdx >= 0 && <line x1={xOf(todayIdx)} x2={xOf(todayIdx)} y1={4} y2={H - 14} stroke="var(--accent)" strokeDasharray="2 3" opacity={0.7} />}
            {periods.map((p, i) => {
              const { m } = periodParts(p);
              const show = i % labelEvery === 0;
              return (
                <g key={p} onClick={() => setPeriod(p)} className="cursor-pointer">
                  <line x1={xOf(i)} x2={xOf(i)} y1={H - 12} y2={H - 9} stroke="var(--border)" />
                  {show && (
                    <text x={xOf(i)} y={H - 1} fontSize={10} textAnchor="middle" fill={m === 1 ? "var(--ink)" : "var(--muted)"} fontWeight={m === 1 ? 600 : 400} className="tnum">
                      {m === 1 ? periodParts(p).y : monthLabel(p, LOCALE)}
                    </text>
                  )}
                </g>
              );
            })}
            <motion.g animate={{ x: xOf(idx) }} transition={reduce ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0, 0, 1] }} initial={false}>
              <line y1={2} y2={H - 12} stroke="var(--accent)" strokeWidth={2} />
              {sel && <circle cy={yOf(sel.surplus)} r={4.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />}
            </motion.g>
          </svg>
        )}
      </div>
      <div className="w-40 text-right shrink-0">
        <div className="text-xs text-muted">{periodLabel(period, LOCALE)}</div>
        {sel && <div className={cx("tnum font-semibold", sel.surplus < 0 ? "text-neg" : "text-pos")} data-testid="period-surplus">{fmtMoney(sel.surplus, code, { sign: true })}</div>}
      </div>
    </div>
  );
}
