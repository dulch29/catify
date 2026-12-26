import { Clock, Compass, Heart, Settings } from "lucide-react";
import type { ActiveView } from "@/lib/types";
import { cn } from "@/lib/utils";

interface MobileTabBarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
}

const TABS: { label: string; view: ActiveView; icon: typeof Compass; kind: ActiveView["kind"] }[] = [
  { label: "Explore", view: { kind: "home" }, icon: Compass, kind: "home" },
  { label: "Recent", view: { kind: "library" }, icon: Clock, kind: "library" },
  { label: "Favourites", view: { kind: "liked" }, icon: Heart, kind: "liked" },
  { label: "Settings", view: { kind: "settings" }, icon: Settings, kind: "settings" },
];

export function MobileTabBar({ activeView, onSelectView }: MobileTabBarProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="liquid-glass-elevated safe-pb fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border pt-1.5 md:hidden"
    >
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = activeView.kind === tab.kind;
        return (
          <button
            key={tab.label}
            type="button"
            onClick={() => onSelectView(tab.view)}
            className={cn(
              "flex min-h-[44px] min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer",
              active ? "text-foreground" : "text-muted-foreground"
            )}
          >
            <Icon
              className="h-5 w-5"
              style={active ? { color: "var(--music-accent)" } : undefined}
            />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
