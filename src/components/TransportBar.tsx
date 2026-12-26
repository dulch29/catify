import { useEffect, useState } from "react";
import {
  Download,
  Heart,
  ListMusic,
  Loader2,
  Mic2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { PlaybackState, Track } from "@/lib/types";
import { cn, formatDuration, formatSampleRate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { SpectrumVisualizer } from "@/components/SpectrumVisualizer";

interface TransportBarProps {
  currentTrack: Track | null;
  playback: PlaybackState;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (positionMs: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleLike: (trackId: string) => void;
  queueOpen: boolean;
  onToggleQueue: () => void;
  lyricsStageOpen: boolean;
  onToggleLyricsStage: () => void;
  onExportCurrent: () => void;
}

export function TransportBar({
  currentTrack,
  playback,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleLike,
  queueOpen,
  onToggleQueue,
  lyricsStageOpen,
  onToggleLyricsStage,
  onExportCurrent,
}: TransportBarProps) {
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [mutedPrev, setMutedPrev] = useState(0.8);

  useEffect(() => {
    setScrubValue(null);
  }, [playback.trackId]);

  const effectivePos = scrubValue ?? playback.positionMs;
  const duration = playback.durationMs || currentTrack?.durationMs || 0;
  const isPlaying = playback.status === "playing";
  const isLoading = playback.status === "loading";

  const codecLabel = playback.codec || currentTrack?.codec;
  const rateLabel = formatSampleRate(
    playback.sampleRateHz || currentTrack?.sampleRateHz
  );
  const telemetry = [codecLabel, rateLabel].filter(Boolean).join(" · ");

  const toggleMute = () => {
    if (playback.volume > 0) {
      setMutedPrev(playback.volume);
      onVolumeChange(0);
    } else {
      onVolumeChange(mutedPrev || 0.8);
    }
  };

  return (
    <footer className="liquid-glass-elevated relative z-20 flex h-[74px] shrink-0 items-center justify-between gap-4 border-t border-border px-4">
      {/* Left: Active track info */}
      <div className="flex w-72 min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleLyricsStage}
          disabled={!currentTrack}
          className="group relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-card cursor-pointer disabled:cursor-default"
          aria-label="Toggle full-stage lyrics"
        >
          {currentTrack?.artworkUrl ? (
            <img
              src={currentTrack.artworkUrl}
              alt={currentTrack.title}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <Music2 className="h-4 w-4 text-muted-foreground" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-foreground">
            {currentTrack ? currentTrack.title : "No track loaded"}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {currentTrack
              ? playback.status === "error" && playback.error
                ? playback.error
                : currentTrack.artist
              : "Press Ctrl+K to search"}
          </div>
        </div>
        {currentTrack && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onToggleLike(currentTrack.id)}
            aria-label={currentTrack.liked ? "Unlike track" : "Like track"}
          >
            <Heart
              className={cn(
                "h-4 w-4 transition-transform duration-150",
                currentTrack.liked
                  ? "fill-brand text-brand scale-110"
                  : "text-muted-foreground"
              )}
            />
          </Button>
        )}
      </div>

      {/* Center: Transport controls + scrub bar */}
      <div className="flex max-w-xl flex-1 flex-col items-center gap-1">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onPrev}
            disabled={!currentTrack}
            aria-label="Previous track"
          >
            <SkipBack className="h-4 w-4" />
          </Button>
          <Button
            variant="brand"
            size="icon"
            onClick={onTogglePlay}
            disabled={!currentTrack || isLoading}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="h-8 w-8 rounded-full shadow-[0_0_20px_rgba(255,85,0,0.35)]"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="h-4 w-4 fill-current translate-x-[0.5px]" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onNext}
            disabled={!currentTrack}
            aria-label="Next track"
          >
            <SkipForward className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex w-full items-center gap-2">
          <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
            {formatDuration(effectivePos)}
          </span>
          <Slider
            value={effectivePos}
            max={duration || 1}
            step={250}
            disabled={!currentTrack || duration <= 0}
            ariaLabel="Seek position"
            onChange={(val) => setScrubValue(val)}
            onCommit={(val) => {
              onSeek(Math.round(val));
              setScrubValue(null);
            }}
          />
          <span className="w-10 text-xs text-muted-foreground tabular-nums">
            {formatDuration(duration)}
          </span>
        </div>
      </div>

      {/* Right: Visualizer, Telemetry, Lyrics Stage, Export, Queue, Volume */}
      <div className="flex w-80 shrink-0 items-center justify-end gap-1.5">
        {isPlaying && <SpectrumVisualizer variant="compact" className="hidden lg:flex" />}
        {telemetry && <Badge className="hidden 2xl:inline-flex">{telemetry}</Badge>}
        {currentTrack && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onExportCurrent}
            aria-label="Export current track"
            title="Export track"
          >
            <Download className="h-4 w-4 text-muted-foreground" />
          </Button>
        )}
        <Button
          variant={lyricsStageOpen ? "secondary" : "ghost"}
          size="icon-sm"
          onClick={onToggleLyricsStage}
          aria-label="Toggle full-stage lyrics"
          aria-pressed={lyricsStageOpen}
          title="Lyrics stage"
        >
          <Mic2
            className={cn(
              "h-4 w-4",
              lyricsStageOpen ? "text-brand" : "text-muted-foreground"
            )}
          />
        </Button>
        <Button
          variant={queueOpen ? "secondary" : "ghost"}
          size="icon-sm"
          onClick={onToggleQueue}
          aria-label="Toggle right panel"
          aria-expanded={queueOpen}
          title="Queue & Lyrics"
        >
          <ListMusic className={cn("h-4 w-4", queueOpen && "text-brand")} />
        </Button>
        <div className="flex w-28 items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleMute}
            aria-label={playback.volume === 0 ? "Unmute" : "Mute"}
          >
            {playback.volume === 0 ? (
              <VolumeX className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Volume2 className="h-4 w-4 text-muted-foreground" />
            )}
          </Button>
          <Slider
            value={playback.volume}
            min={0}
            max={1}
            step={0.01}
            ariaLabel="Volume"
            onChange={(val) => onVolumeChange(val)}
          />
        </div>
      </div>
    </footer>
  );
}
