import { GitCompareArrows, Receipt, X } from "lucide-react";
import { APP_NAME, useStore } from "../store/useStore";
import { Button, Segmented } from "./ui";
import { ProjectMenu } from "./ProjectMenu";
import { Mark } from "./Mark";
import { AccountMenu } from "./AccountMenu";


export function Header() {
  const comparing = useStore((s) => s.comparing);
  const setComparing = useStore((s) => s.setComparing);
  const section = useStore((s) => s.section);
  const setSection = useStore((s) => s.setSection);
  const uncategorised = useStore((s) => s.transactions.reduce((n, t) => n + (t.categoryId === null ? 1 : 0), 0));
  const style = useStore((s) => s.style);
  const setStyle = useStore((s) => s.setStyle);
  return (
    <header className="h-14 shrink-0 flex items-center gap-3 px-6 pt-2 relative z-20 [&>*+*]:ml-1">
      <div className="flex items-center gap-2 pr-2">
        <Mark size={22} />
        {/* The wordmark: "defrag" leads, "my budget" sits lighter. */}
        <span className="text-[15px] tracking-[-0.02em] lowercase whitespace-nowrap" aria-label={APP_NAME}>
          <span className="font-semibold">defrag</span> <span className="text-muted">my budget</span>
        </span>
      </div>
      {/* The budget and how it is shown, on one frosted sheet like the figures line. The view switch is anchored
          here so it sits in the same spot whichever view is up. */}
      <div className="sheet dock">
        <ProjectMenu />
        {!comparing && <><span className="dock-sep" aria-hidden /><Segmented value={style} onChange={setStyle} options={[{ value: "flow", label: "Flow" }, { value: "square", label: "Square" }]} /></>}
      </div>
      <div className="flex-1" />
      <div className="sheet dock">
        <button type="button" className="dock-item" aria-pressed={section === "actuals"} onClick={() => setSection(section === "actuals" ? "plan" : "actuals")} data-testid="toggle-actuals">
          <Receipt size={15} />
          Actuals
          {uncategorised > 0 && <span className="text-[11px] tnum px-1.5 py-0.5 rounded-[5px] bg-accent text-accent-ink" title="Uncategorised transactions">{uncategorised}</span>}
        </button>
        <button type="button" className="dock-item" aria-pressed={comparing} onClick={() => setComparing(!comparing)} data-testid="compare-toggle">
          {comparing ? <X size={15} /> : <GitCompareArrows size={15} />}
          {comparing ? "Exit compare" : "Compare"}
        </button>
        <AccountMenu />
      </div>
    </header>
  );
}
