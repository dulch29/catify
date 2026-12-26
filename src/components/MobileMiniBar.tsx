import { Loader2, Pause, Play, SkipForward } from "lucide-react";
import type { PlaybackState, Track } from "@/lib/types";

interface MobileMiniBarProps {
  currentTrack: Track | null;
  playback: PlaybackState;
  onOpenStage: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
}

export function MobileMiniBar({
  currentTrack,
  playback,
  onOpenStage,
  onTogglePlay,
  onNext,
}: MobileMiniBarProps) {
  const isPlaying = playback.status === "playing";
  const isLoading = playback.status === "loading";
  const duration = playback.durationMs || currentTrack?.durationMs || 0;
  const progress =
    duration > 0 ? Math.min(100, (playback.positionMs / duration) * 100) : 0;

  return (
    <div className="fixed inset-x-3 bottom-[68px] z-30 md:bottom-3 md:left-[84px] lg:hidden">
      <div className="liquid-glass-elevated relative overflow-hidden rounded-2xl border border-border shadow-2xl">
        <div className="flex h-14 items-center gap-2.5 px-2.5">
          <button
            type="button"
            onClick={onOpenStage}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
            aria-label="Open Now Playing"
          >
            <div className="flex h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-border bg-card">
              <img
                src={currentTrack?.artworkUrl || "/catify-icon.png"}
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-foreground">
                {currentTrack ? currentTrack.title : "Catify"}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {currentTrack ? currentTrack.artist : "Pick a song to play"}
              </div>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!currentTrack || isLoading}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="flex h-10 w-10 items-center justify-center rounded-full text-white disabled:opacity-45 cursor-pointer"
              style={{ backgroundColor: "var(--music-accent)" }}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current translate-x-[0.5px]" />
              )}
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={!currentTrack}
              aria-label="Next track"
              className="flex h-10 w-10 items-center justify-center rounded-full text-foreground/80 hover:bg-accent disabled:opacity-35 cursor-pointer"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </div>
        </div>

        {/* Hairline progress bar */}
        <div className="h-[2px] w-full bg-white/10">
          <div
            className="h-full transition-[width] duration-200"
            style={{
              width: `${progress}%`,
              backgroundColor: "var(--music-accent)",
            }}
          />
        </div>
      </div>
    </div>
  );
}
