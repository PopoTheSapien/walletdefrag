import { useEffect } from "react";
import { useStore } from "./store/useStore";
import { Header } from "./components/Header";
import { SidePanel } from "./components/SidePanel";
import { BudgetView } from "./components/BudgetView";
import { CompareView } from "./components/CompareView";
import { Timeline } from "./components/Timeline";

export function App() {
  const loaded = useStore((s) => s.loaded);
  const load = useStore((s) => s.load);
  const comparing = useStore((s) => s.comparing);
  useEffect(() => { void load(); }, [load]);
  if (!loaded) return <div className="h-full grid place-items-center text-muted text-sm">Opening your budgets…</div>;
  return (
    <div className="h-full flex flex-col bg-bg text-ink">
      <Header />
      <main className="flex-1 min-h-0 relative">
        <div className="ambient" aria-hidden><i className="a1" /><i className="a2" /><i className="a3" /></div>
        <div className="relative h-full grid grid-cols-[560px_minmax(0,1fr)]">
          <aside className="min-h-0"><SidePanel /></aside>
          <section className="min-h-0 min-w-0 flex flex-col">
            <Timeline />
            <div className="flex-1 min-h-0 px-6 pt-3 pb-5">{comparing ? <CompareView /> : <BudgetView />}</div>
          </section>
        </div>
      </main>
    </div>
  );
}
