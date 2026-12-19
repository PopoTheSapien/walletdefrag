import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

/** Scattered blocks packing themselves into order, again and again: a defrag, while sign-in is checked. */
const COLS = 8, ROWS = 3, CELL = 14, GAP = 3;
const TONES = ["var(--income)", "var(--income)", "var(--income)", "var(--expense)", "var(--expense)", "var(--expense)", "var(--expense)", "var(--flow-carry)"];
// 24 slots: 16 blocks, 8 free. Sorted, the blocks fill the first 16 slots in colour order.
const BLOCKS = Array.from({ length: 16 }, (_, i) => ({ id: i, tone: TONES[i % TONES.length]! })).sort((a, b) => a.tone.localeCompare(b.tone));

function scattered(): number[] {
  const slots = Array.from({ length: COLS * ROWS }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [slots[i], slots[j]] = [slots[j]!, slots[i]!]; }
  return slots.slice(0, BLOCKS.length);
}

export function DefragWait({ label }: { label: string }) {
  const reduce = useReducedMotion();
  const [slots, setSlots] = useState<number[]>(scattered);
  useEffect(() => {
    if (reduce) return;
    let step = 0;
    const t = setInterval(() => {
      setSlots((cur) => {
        // Move the first block that is out of place into its home slot, swapping with whoever is there.
        const home = cur.findIndex((s, i) => s !== i);
        if (home === -1) { step++; return step % 2 ? cur : scattered(); }
        const next = [...cur];
        const holder = next.indexOf(home);
        if (holder !== -1) next[holder] = next[home]!;
        next[home] = home;
        return next;
      });
    }, 110);
    return () => clearInterval(t);
  }, [reduce]);
  const w = COLS * CELL + (COLS - 1) * GAP, h = ROWS * CELL + (ROWS - 1) * GAP;
  return (
    <div className="flex flex-col items-center gap-3 py-6" role="status" aria-live="polite" data-testid="defrag-wait">
      <div className="relative" style={{ width: w, height: h }} aria-hidden>
        {Array.from({ length: COLS * ROWS }, (_, s) => (
          <span key={`slot-${s}`} className="absolute rounded-[3px] bg-border/70" style={{ width: CELL, height: CELL, left: (s % COLS) * (CELL + GAP), top: Math.floor(s / COLS) * (CELL + GAP) }} />
        ))}
        {BLOCKS.map((b, i) => {
          const s = slots[i]!;
          return (
            <motion.span key={b.id} className="absolute rounded-[3px]" style={{ width: CELL, height: CELL, background: b.tone }}
              initial={false} animate={{ left: (s % COLS) * (CELL + GAP), top: Math.floor(s / COLS) * (CELL + GAP) }} transition={{ duration: 0.18, ease: "easeOut" }} />
          );
        })}
      </div>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}
