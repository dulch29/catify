import { useState } from "react";
import {
  ChevronUp,
  Download,
  ExternalLink,
  Film,
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { PlaybackState, Track } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { WaveformScrubber } from "@/components/WaveformScrubber";

interface PlayerCardProps {
  currentTrack: Track | null;
  playback: PlaybackState;
  queue: Track[];
  shuffle: boolean;
  repeat: boolean;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (positionMs: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleLike: (trackId: string) => void;
  onPlayFromQueue: (track: Track, idx: number) => void;
  onRemoveFromQueue: (idx: number) => void;
  onClearQueue: () => void;
  onOpenLyricsStage: () => void;
  onToggleMiniPlayer: () => void;
  onSwapSource: () => void;
  onStartRadio: () => void;
  onExportCurrent: () => void;
  mvEnabled: boolean;
  onToggleMv: () => void;
}

export function PlayerCard({
  currentTrack,
  playback,
  queue,
  shuffle,
  repeat,
  onToggleShuffle,
  onToggleRepeat,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleLike,
  onPlayFromQueue,
  onRemoveFromQueue,
  onClearQueue,
  onOpenLyricsStage,
  onToggleMiniPlayer,
  onSwapSource,
  onStartRadio,
  onExportCurrent,
  mvEnabled,
  onToggleMv,
}: PlayerCardProps) {
  const [showQueue, setShowQueue] = useState(false);
  const [mutedPrev, setMutedPrev] = useState(0.8);

  const isPlaying = playback.status === "playing";
  const isLoading = playback.status === "loading";
  const duration = playback.durationMs || currentTrack?.durationMs || 0;

  const toggleMute = () => {
    if (playback.volume > 0) {
      setMutedPrev(playback.volume);
      onVolumeChange(0);
    } else {
      onVolumeChange(mutedPrev || 0.8);
    }
  };

  return (
    <aside className="liquid-glass-elevated relative z-10 hidden h-full w-[280px] shrink-0 flex-col border-l border-border lg:flex xl:w-[320px]">
      {/* Header */}
      <div className="flex h-12 items-center justify-between px-5">
        <span className="text-sm font-semibold tracking-tight text-foreground">
          {showQueue ? "Up Next" : "Player"}
        </span>
        <div className="flex items-center gap-1">
          {showQueue && queue.length > 0 && (
            <Button variant="ghost" size="xs" onClick={onClearQueue}>
              Clear
            </Button>
          )}
          <Button
            variant={mvEnabled ? "secondary" : "ghost"}
            size="icon-sm"
            onClick={onToggleMv}
            title={mvEnabled ? "Hide MV background" : "Show MV background"}
            aria-label="Toggle MV background"
          >
            <Film
              className="h-3.5 w-3.5"
              style={mvEnabled ? { color: "var(--music-accent)" } : undefined}
            />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onToggleMiniPlayer}
            title="Pop out mini-player"
            aria-label="Pop out mini-player"
          >
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
          <Button
            variant={showQueue ? "secondary" : "ghost"}
            size="icon-sm"
            onClick={() => setShowQueue((v) => !v)}
            title={showQueue ? "Back to player" : "Show queue"}
            aria-label={showQueue ? "Back to player" : "Show queue"}
          >
            <ListMusic
              className="h-4 w-4"
              style={showQueue ? { color: "var(--music-accent)" } : undefined}
            />
          </Button>
        </div>
      </div>

      <div
        key={showQueue ? "queue" : "player"}
        className="animate-view-enter flex min-h-0 flex-1 flex-col"
      >
      {showQueue ? (
        <div className="studio-scroll flex-1 overflow-y-auto px-4 pb-4">
          {queue.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              Queue is empty. Songs you play next or start via Song Radio appear here.
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {queue.map((track, idx) => (
                <div
                  key={`${track.id}-${idx}`}
                  className="group flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-accent/60"
                >
                  <button
                    type="button"
                    onClick={() => onPlayFromQueue(track, idx)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span className="w-4 shrink-0 text-xs text-muted-foreground tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-foreground">
                        {track.title}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {track.artist}
                      </div>
                    </div>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemoveFromQueue(idx)}
                    className="hidden h-6 w-6 group-hover:inline-flex"
                    aria-label="Remove from queue"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between px-6 pb-4 pt-2">
          {/* Album Art */}
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={onOpenLyricsStage}
              disabled={!currentTrack}
              className="group relative aspect-square w-full max-w-[236px] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl cursor-pointer disabled:cursor-default"
              style={{
                boxShadow: currentTrack
                  ? "0 18px 42px rgba(var(--music-accent-rgb), 0.24)"
                  : undefined,
              }}
              aria-label="Open full-stage lyrics"
            >
              {currentTrack?.artworkUrl ? (
                <img
                  src={currentTrack.artworkUrl}
                  alt={currentTrack.title}
                  className={cn(
                    "h-full w-full object-cover transition-transform duration-700",
                    isPlaying && "scale-[1.03]"
                  )}
                />
              ) : (
                <img
                  src="/catify-icon.png"
                  alt="Catify"
                  className="h-full w-full object-cover opacity-90"
                />
              )}
            </button>

            {/* Title / Artist / Like */}
            <div className="mt-5 flex w-full items-center justify-between gap-2">
              <div className="min-w-0 flex-1 text-center">
                <div className="truncate text-lg font-semibold tracking-tight text-foreground">
                  {currentTrack ? currentTrack.title : "Nothing playing"}
                </div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">
                  {currentTrack
                    ? playback.status === "error" && playback.error
                      ? playback.error
                      : currentTrack.artist
                    : "Pick a song to start"}
                </div>
              </div>
            </div>

            {currentTrack && (
              <div className="mt-3 flex items-center justify-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => onToggleLike(currentTrack.id)}
                  aria-label="Like track"
                >
                  <Heart
                    className={cn("h-4 w-4", currentTrack.liked && "fill-current")}
                    style={
                      currentTrack.liked
                        ? { color: "var(--music-accent)" }
                        : undefined
                    }
                  />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onStartRadio}
                  title="Start Song Radio"
                  aria-label="Start Song Radio"
                >
                  <Radio className="h-4 w-4 text-muted-foreground" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onSwapSource}
                  title="Swap Audio Source"
                  aria-label="Swap Audio Source"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={onExportCurrent}
                  title="Export Track"
                  aria-label="Export Track"
                >
                  <Download className="h-4 w-4 text-muted-foreground" />
                </Button>
              </div>
            )}
          </div>

          {/* Waveform Scrubber + Controls */}
          <div className="mt-4 flex flex-col gap-3">
            <div>
              <WaveformScrubber
                trackId={currentTrack?.id}
                positionMs={playback.positionMs}
                durationMs={duration}
                disabled={!currentTrack || duration <= 0}
                onSeek={onSeek}
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                <span>{formatDuration(playback.positionMs)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            {/* Transport Row */}
            <div className="flex items-center justify-between px-1">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onToggleShuffle}
                aria-label="Toggle shuffle"
                style={shuffle ? { color: "var(--music-accent)" } : undefined}
              >
                <Shuffle className="h-4 w-4" />
              </Button>

              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onPrev}
                disabled={!currentTrack}
                aria-label="Previous track"
              >
                <SkipBack className="h-4.5 w-4.5 fill-current" />
              </Button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={!currentTrack || isLoading}
                aria-label={isPlaying ? "Pause" : "Play"}
                className="flex h-12 w-12 items-center justify-center rounded-full text-white transition-transform duration-150 hover:scale-105 active:scale-95 disabled:opacity-45 cursor-pointer"
                style={{
                  backgroundColor: "var(--music-accent)",
                  boxShadow: "0 8px 24px rgba(var(--music-accent-rgb), 0.42)",
                }}
              >
                {isLoading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Play className="h-5 w-5 fill-current translate-x-[1px]" />
                )}
              </button>

              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onNext}
                disabled={!currentTrack}
                aria-label="Next track"
              >
                <SkipForward className="h-4.5 w-4.5 fill-current" />
              </Button>

              <Button
                variant="ghost"
                size="icon-sm"
                onClick={onToggleRepeat}
                aria-label="Toggle repeat"
                style={repeat ? { color: "var(--music-accent)" } : undefined}
              >
                <Repeat className="h-4 w-4" />
              </Button>
            </div>

            {/* Volume */}
            <div className="flex items-center gap-2 px-1">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={toggleMute}
                aria-label="Toggle mute"
              >
                {playback.volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-muted-foreground" />
                )}
              </Button>
              <Slider
                value={playback.volume}
                min={0}
                max={1}
                step={0.01}
                ariaLabel="Volume"
                onChange={onVolumeChange}
              />
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Bottom Lyrics Bar (Groovvy inspired, tinted with song theme) */}
      <button
        type="button"
        onClick={onOpenLyricsStage}
        disabled={!currentTrack}
        className="flex h-12 w-full shrink-0 items-center justify-center gap-1.5 border-t border-border text-xs font-semibold uppercase tracking-[0.14em] transition-colors disabled:opacity-40 cursor-pointer"
        style={{
          backgroundColor: "rgba(var(--music-accent-rgb), 0.14)",
          color: "var(--music-accent)",
        }}
      >
        <ChevronUp className="h-3.5 w-3.5" />
        <span>Lyrics</span>
      </button>
    </aside>
  );
}
