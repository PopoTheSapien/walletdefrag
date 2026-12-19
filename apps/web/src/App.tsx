import { useEffect } from "react";
import { useStore } from "./store/useStore";
import { Header } from "./components/Header";
import { SidePanel } from "./components/SidePanel";
import { BudgetView } from "./components/BudgetView";
import { CompareView } from "./components/CompareView";
import { Timeline } from "./components/Timeline";
import { cx } from "./components/ui";
import { startSync } from "./sync/sync";

/** Width of the cards column on the left. The flow runs underneath it; everything else sits to its right. */
export const PANEL_W = 560;

export function App() {
  const loaded = useStore((s) => s.loaded);
  const load = useStore((s) => s.load);
  const comparing = useStore((s) => s.comparing);
  const style = useStore((s) => s.style);
  const underCards = style === "flow" && !comparing;
  useEffect(() => { void load().then(startSync); }, [load]);
  if (!loaded) return <div className="h-full grid place-items-center text-muted text-sm">Opening your budgets…</div>;
  return (
    <div className="h-full flex flex-col bg-bg text-ink relative">
      {/* One backdrop under everything, the top bar included, so nothing sits on a strip of its own. */}
      <div className="ambient" aria-hidden />
      <Header />
      <main className="flex-1 min-h-0 relative">
        <div className="relative h-full flex flex-col">
          <Timeline />
          <div className="relative flex-1 min-h-0">
            {/* The flow runs the full width and slides under the cards; the square and compare stay beside them. */}
            <div className={cx("h-full min-h-0 pt-2 pb-5", underCards ? "px-0" : "pl-[560px] pr-6")}>{comparing ? <CompareView /> : <BudgetView coverLeft={underCards ? PANEL_W : 0} />}</div>
            <aside className="absolute inset-y-0 left-0 min-h-0 pointer-events-none" style={{ width: PANEL_W }}><SidePanel /></aside>
          </div>
        </div>
      </main>
    </div>
  );
}
