import { useMemo } from "react";
import { cn } from "@/lib/utils";

interface WaveformScrubberProps {
  trackId?: string | null;
  positionMs: number;
  durationMs: number;
  onSeek: (positionMs: number) => void;
  disabled?: boolean;
  className?: string;
}

const BAR_COUNT = 44;

function generateWaveform(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= i * 374761393;
    h = Math.imul(h, 668265263);
    const rand = ((h >>> 0) % 1000) / 1000;
    // Organic envelope: fuller in the middle, tapered edges
    const pos = i / (BAR_COUNT - 1);
    const env = 0.35 + 0.65 * Math.sin(pos * Math.PI);
    bars.push(Math.max(0.14, Math.min(1, (0.28 + rand * 0.72) * env)));
  }
  return bars;
}

export function WaveformScrubber({
  trackId,
  positionMs,
  durationMs,
  onSeek,
  disabled = false,
  className,
}: WaveformScrubberProps) {
  const bars = useMemo(
    () => generateWaveform(trackId || "catify-idle-wave"),
    [trackId]
  );

  const progress =
    durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  const playedCount = Math.floor(progress * BAR_COUNT);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (disabled || durationMs <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(Math.round(ratio * durationMs));
  };

  return (
    <div
      role="slider"
      aria-label="Waveform seek bar"
      aria-valuemin={0}
      aria-valuemax={durationMs}
      aria-valuenow={positionMs}
      tabIndex={disabled ? -1 : 0}
      onClick={handleClick}
      onKeyDown={(e) => {
        if (disabled || durationMs <= 0) return;
        if (e.key === "ArrowRight") onSeek(Math.min(durationMs, positionMs + 5000));
        if (e.key === "ArrowLeft") onSeek(Math.max(0, positionMs - 5000));
      }}
      className={cn(
        "group flex h-12 w-full items-center gap-[3px] select-none",
        disabled ? "opacity-40 cursor-default" : "cursor-pointer",
        className
      )}
    >
      {bars.map((amp, i) => {
        const played = i < playedCount;
        const isHead = i === playedCount && progress > 0 && progress < 1;
        return (
          <div
            key={i}
            className={cn(
              "flex-1 rounded-full transition-all duration-150",
              !played && !isHead && "bg-foreground/18 group-hover:bg-foreground/28"
            )}
            style={{
              height: `${Math.round(amp * 100)}%`,
              backgroundColor:
                played || isHead ? "var(--music-accent)" : undefined,
              boxShadow: isHead
                ? "0 0 10px rgba(var(--music-accent-rgb), 0.7)"
                : undefined,
            }}
          />
        );
      })}
    </div>
  );
}
