import { GitCompareArrows, Receipt, X } from "lucide-react";
import { APP_NAME, useStore } from "../store/useStore";
import { Button, Segmented } from "./ui";
import { ProjectMenu } from "./ProjectMenu";

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden className="text-accent">
      <rect x="1" y="1" width="9" height="9" rx="2.5" fill="currentColor" />
      <rect x="12" y="1" width="9" height="9" rx="2.5" fill="currentColor" opacity="0.6" />
      <rect x="1" y="12" width="9" height="9" rx="2.5" fill="currentColor" opacity="0.6" />
      <rect x="12.5" y="12.5" width="8" height="8" rx="2" fill="none" stroke="currentColor" strokeDasharray="2 2" />
    </svg>
  );
}

export function Header() {
  const comparing = useStore((s) => s.comparing);
  const setComparing = useStore((s) => s.setComparing);
  const section = useStore((s) => s.section);
  const setSection = useStore((s) => s.setSection);
  const uncategorised = useStore((s) => s.transactions.reduce((n, t) => n + (t.categoryId === null ? 1 : 0), 0));
  const style = useStore((s) => s.style);
  const setStyle = useStore((s) => s.setStyle);
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  return (
    <header className="h-14 shrink-0 flex items-center gap-3 px-4 border-b border-border glass-bar relative z-10">
      <div className="flex items-center gap-2 pr-1">
        <Logo />
        <span className="font-semibold tracking-tight">{APP_NAME}</span>
      </div>
      <div className="w-px h-5 bg-border" />
      <ProjectMenu />
      <div className="w-px h-5 bg-border" />
      {/* Anchored left so the switches sit in the same spot whichever view is up. */}
      {!comparing && <Segmented size="sm" value={style} onChange={setStyle} options={[{ value: "flow", label: "Flow" }, { value: "square", label: "Square" }]} />}
      {(style === "square" || comparing) && <Segmented size="sm" value={view} onChange={setView} options={[{ value: "expense", label: "Spending" }, { value: "income", label: "Income" }, { value: "both", label: "Both" }]} />}
      <div className="flex-1" />
      <Button variant={section === "actuals" ? "primary" : "default"} onClick={() => setSection(section === "actuals" ? "plan" : "actuals")} data-testid="toggle-actuals">
        <Receipt size={16} />
        Actuals
        {uncategorised > 0 && <span className="text-[11px] tnum px-1.5 py-0.5 rounded-[4px] bg-accent text-accent-ink" title="Uncategorised transactions">{uncategorised}</span>}
      </Button>
      <Button variant={comparing ? "primary" : "default"} onClick={() => setComparing(!comparing)} data-testid="compare-toggle">
        {comparing ? <X size={16} /> : <GitCompareArrows size={16} />}
        {comparing ? "Exit compare" : "Compare"}
      </Button>
    </header>
  );
}
