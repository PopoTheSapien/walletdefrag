import { GitCompareArrows, X } from "lucide-react";
import { APP_NAME, useStore } from "../store/useStore";
import { Button } from "./ui";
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
  return (
    <header className="h-14 shrink-0 flex items-center gap-3 px-4 border-b border-border bg-surface">
      <div className="flex items-center gap-2 pr-1">
        <Logo />
        <span className="font-semibold tracking-tight">{APP_NAME}</span>
      </div>
      <div className="w-px h-5 bg-border" />
      <ProjectMenu />
      <div className="flex-1" />
      <Button variant={comparing ? "primary" : "default"} onClick={() => setComparing(!comparing)} data-testid="compare-toggle">
        {comparing ? <X size={16} /> : <GitCompareArrows size={16} />}
        {comparing ? "Exit compare" : "Compare"}
      </Button>
    </header>
  );
}
