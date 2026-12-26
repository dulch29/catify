import { Minus, Square, X } from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";

interface TitleBarProps {
  immersive?: boolean;
}

export function TitleBar({ immersive = false }: TitleBarProps) {
  const win = getCurrentWindow();

  return (
    <div
      data-tauri-drag-region
      onDoubleClick={() => void win.toggleMaximize()}
      className="relative z-50 flex h-8 w-full shrink-0 items-center justify-end select-none"
    >
      <div
        data-tauri-drag-region
        className="h-full flex-1"
      />
      <div className="flex h-full items-center">
        <button
          type="button"
          onClick={() => void win.minimize()}
          aria-label="Minimize window"
          className={
            immersive
              ? "flex h-full w-11 items-center justify-center text-white/65 transition-colors hover:bg-white/12 hover:text-white cursor-pointer"
              : "flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
          }
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void win.toggleMaximize()}
          aria-label="Maximize window"
          className={
            immersive
              ? "flex h-full w-11 items-center justify-center text-white/65 transition-colors hover:bg-white/12 hover:text-white cursor-pointer"
              : "flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
          }
        >
          <Square className="h-3 w-3" />
        </button>
        <button
          type="button"
          onClick={() => void win.close()}
          aria-label="Close window"
          className={
            immersive
              ? "flex h-full w-11 items-center justify-center text-white/65 transition-colors hover:bg-[#e81123] hover:text-white cursor-pointer"
              : "flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:bg-[#e81123] hover:text-white cursor-pointer"
          }
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
