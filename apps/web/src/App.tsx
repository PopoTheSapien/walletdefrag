import { useEffect } from "react";
import { useStore } from "./store/useStore";
import { Header } from "./components/Header";
import { ItemsPanel } from "./components/ItemsPanel";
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
      <main className="flex-1 min-h-0 grid grid-cols-[560px_1fr]">
        <aside className="min-h-0 border-r border-border bg-surface"><ItemsPanel /></aside>
        <section className="min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 p-6">{comparing ? <CompareView /> : <BudgetView />}</div>
          <Timeline />
        </section>
      </main>
    </div>
  );
}
