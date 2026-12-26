import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface SpectrumVisualizerProps {
  variant?: "compact" | "stage";
  className?: string;
}

const EMPTY_BARS = Array.from({ length: 24 }, () => 0);

export function SpectrumVisualizer({
  variant = "compact",
  className,
}: SpectrumVisualizerProps) {
  const [bars, setBars] = useState<number[]>(EMPTY_BARS);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    api.onAudioSpectrum((next) => {
      if (Array.isArray(next) && next.length > 0) {
        setBars(next);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  if (variant === "compact") {
    // Downsample 24 -> 12 crisp bars for the transport bar
    const compact = bars.filter((_, i) => i % 2 === 0);
    return (
      <div
        aria-hidden="true"
        className={cn(
          "flex h-5 w-14 items-end gap-[2px] px-1",
          className
        )}
      >
        {compact.map((val, i) => {
          const h = Math.max(12, Math.round(val * 100));
          return (
            <div
              key={i}
              className="flex-1 rounded-[1px] bg-brand/85 transition-[height] duration-75 ease-out"
              style={{
                height: `${h}%`,
                opacity: val > 0.08 ? 0.55 + val * 0.45 : 0.25,
              }}
            />
          );
        })}
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-24 w-full items-end gap-1.5 rounded-xl border border-border bg-background/40 px-4 py-3",
        className
      )}
    >
      {bars.map((val, i) => {
        const h = Math.max(6, Math.round(val * 100));
        const hot = val > 0.65;
        return (
          <div
            key={i}
            className={cn(
              "flex-1 rounded-t-sm transition-[height,opacity] duration-75 ease-out",
              hot
                ? "bg-brand shadow-[0_0_14px_rgba(255,85,0,0.55)]"
                : "bg-foreground/75"
            )}
            style={{
              height: `${h}%`,
              opacity: val > 0.04 ? 0.35 + val * 0.65 : 0.16,
            }}
          />
        );
      })}
    </div>
  );
}
