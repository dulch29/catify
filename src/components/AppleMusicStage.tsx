import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Download,
  ExternalLink,
  Film,
  Heart,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  X,
} from "lucide-react";
import type { PlaybackState, Track } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";
import { LyricsView } from "@/components/LyricsView";

interface AppleMusicStageProps {
  currentTrack: Track | null;
  playback: PlaybackState;
  queue: Track[];
  shuffle: boolean;
  repeat: boolean;
  onBackToLibrary: () => void;
  onOpenSearch: () => void;
  onToggleMiniPlayer: () => void;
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
  onSwapSource: () => void;
  onStartRadio: () => void;
  onExportCurrent: () => void;
  mvEnabled: boolean;
  onToggleMv: () => void;
}

type StageRightMode = "lyrics" | "queue";
type MobileStageTab = "player" | "lyrics" | "queue";

function formatRemaining(posMs: number, durMs: number): string {
  if (!durMs || durMs <= 0) return "-0:00";
  const rem = Math.max(0, durMs - posMs);
  return `-${formatDuration(rem)}`;
}

export function AppleMusicStage({
  currentTrack,
  playback,
  queue,
  shuffle,
  repeat,
  onBackToLibrary,
  onOpenSearch,
  onToggleMiniPlayer,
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
  onSwapSource,
  onStartRadio,
  onExportCurrent,
  mvEnabled,
  onToggleMv,
}: AppleMusicStageProps) {
  const [rightMode, setRightMode] = useState<StageRightMode>("lyrics");
  const [mobileTab, setMobileTab] = useState<MobileStageTab>("player");
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrubMs, setScrubMs] = useState<number | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setScrubMs(null);
  }, [playback.trackId]);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [menuOpen]);

  const isPlaying = playback.status === "playing";
  const isLoading = playback.status === "loading";
  const duration = playback.durationMs || currentTrack?.durationMs || 0;
  const pos = scrubMs ?? playback.positionMs;
  const progressPct = duration > 0 ? Math.min(100, (pos / duration) * 100) : 0;

  return (
    <div className="animate-stage-enter relative z-10 flex h-full w-full flex-col overflow-hidden text-white select-none">
      {/* Minimal Floating Top Bar */}
      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-2 px-4 sm:px-5 lg:h-14 lg:px-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToLibrary}
            className="flex h-8 items-center gap-1 rounded-full bg-white/10 px-3 text-xs font-medium text-white/90 backdrop-blur-xl transition-colors hover:bg-white/20 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Library</span>
          </button>
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-medium text-white/75 backdrop-blur-xl transition-colors hover:bg-white/20 hover:text-white cursor-pointer sm:flex"
          >
            <Search className="h-3.5 w-3.5" />
            <span>Search</span>
          </button>
        </div>

        {/* Mobile 3-way switcher */}
        <div className="flex items-center rounded-full bg-white/10 p-0.5 backdrop-blur-xl md:hidden">
          {(
            [
              ["player", "Player"],
              ["lyrics", "Lyrics"],
              ["queue", "Queue"],
            ] as [MobileStageTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMobileTab(id);
                if (id === "lyrics" || id === "queue") setRightMode(id);
              }}
              className={cn(
                "rounded-full px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                mobileTab === id ? "bg-white text-zinc-900" : "text-white/70"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMv}
            className={cn(
              "flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium backdrop-blur-xl transition-colors cursor-pointer",
              mvEnabled
                ? "bg-white/25 text-white"
                : "bg-white/10 text-white/75 hover:bg-white/20 hover:text-white"
            )}
            title="Toggle MV Canvas background"
            aria-label="Toggle MV Canvas background"
          >
            <Film className="h-3.5 w-3.5" />
            <span>MV</span>
          </button>
          <button
            type="button"
            onClick={onToggleMiniPlayer}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 backdrop-blur-xl transition-colors hover:bg-white/20 hover:text-white cursor-pointer"
            title="Pop out mini-player"
            aria-label="Pop out mini-player"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main 2-Column Apple Music Layout (switches to single active tab on mobile) */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1340px] flex-1 items-center justify-center gap-8 px-5 pb-6 md:gap-12 md:px-10 lg:gap-24 lg:px-20 xl:gap-32">
        {/* LEFT COLUMN: Artwork + Controls */}
        <div
          className={cn(
            "flex w-full max-w-[360px] shrink-0 flex-col items-center md:w-[min(360px,38vw)]",
            mobileTab !== "player" && "hidden md:flex"
          )}
        >
          {/* Album Artwork */}
          <div
            className="aspect-square w-[min(280px,72vw,36vh)] overflow-hidden rounded-2xl bg-white/5 shadow-[0_24px_60px_rgba(0,0,0,0.45)] transition-transform duration-500 ease-out md:w-[min(320px,36vh,34vw)]"
            style={{ transform: isPlaying ? "scale(1)" : "scale(0.95)" }}
          >
            {currentTrack?.artworkUrl ? (
              <img
                src={currentTrack.artworkUrl}
                alt={currentTrack.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <img
                src="/catify-icon.png"
                alt="Catify"
                className="h-full w-full object-cover opacity-95"
              />
            )}
          </div>

          {/* Title / Artist + Star/Heart + More */}
          <div className="mt-4 flex w-full items-center justify-between gap-3 lg:mt-6">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-bold tracking-tight text-white">
                {currentTrack ? currentTrack.title : "Not Playing"}
              </h1>
              <p className="mt-0.5 truncate text-base text-white/65">
                {currentTrack
                  ? playback.status === "error" && playback.error
                    ? playback.error
                    : currentTrack.artist
                  : "Pick a song from Library"}
              </p>
            </div>

            {currentTrack && (
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleLike(currentTrack.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/12 text-white/85 backdrop-blur-md transition-colors hover:bg-white/22 cursor-pointer"
                  aria-label="Favorite track"
                >
                  <Heart
                    className={cn(
                      "h-4 w-4",
                      currentTrack.liked && "fill-white text-white"
                    )}
                  />
                </button>

                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-white/12 text-white/85 backdrop-blur-md transition-colors hover:bg-white/22 cursor-pointer"
                    aria-label="More options"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                  {menuOpen && (
                    <div className="animate-menu-pop absolute right-0 bottom-10 z-30 w-48 rounded-xl border border-white/15 bg-zinc-900/90 p-1.5 text-xs text-white shadow-2xl backdrop-blur-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          onStartRadio();
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-white/10 cursor-pointer"
                      >
                        <Radio className="h-3.5 w-3.5 text-white/70" />
                        <span>Start Song Radio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSwapSource();
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-white/10 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5 text-white/70" />
                        <span>Swap Audio Source</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onExportCurrent();
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-white/10 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5 text-white/70" />
                        <span>Export Track</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Apple-style Slim Scrubber */}
          <div className="mt-3 w-full lg:mt-5">
            <div className="group relative flex h-4 w-full items-center">
              <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/20 transition-all group-hover:h-[7px]">
                <div
                  className="h-full rounded-full bg-white/85"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={250}
                value={pos}
                disabled={!currentTrack || duration <= 0}
                aria-label="Seek position"
                onChange={(e) => setScrubMs(Number(e.target.value))}
                onMouseUp={(e) => {
                  onSeek(Math.round(Number((e.target as HTMLInputElement).value)));
                  setScrubMs(null);
                }}
                onTouchEnd={(e) => {
                  onSeek(Math.round(Number((e.target as HTMLInputElement).value)));
                  setScrubMs(null);
                }}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>

            <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-white/55 tabular-nums">
              <span>{formatDuration(pos)}</span>
              <span>{formatRemaining(pos, duration)}</span>
            </div>
          </div>

          {/* Big Crisp White Transport Controls */}
          <div className="mt-3 flex w-full items-center justify-center gap-7 lg:mt-5 lg:gap-9">
            <button
              type="button"
              onClick={onPrev}
              disabled={!currentTrack}
              aria-label="Previous track"
              className="text-white/90 transition-transform duration-150 hover:scale-110 active:scale-95 disabled:opacity-35 cursor-pointer"
            >
              <SkipBack className="h-8 w-8 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!currentTrack || isLoading}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="flex h-14 w-14 items-center justify-center text-white transition-transform duration-150 hover:scale-110 active:scale-95 disabled:opacity-35 cursor-pointer"
            >
              {isLoading ? (
                <Loader2 className="h-9 w-9 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-11 w-11 fill-current" />
              ) : (
                <Play className="h-11 w-11 fill-current translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!currentTrack}
              aria-label="Next track"
              className="text-white/90 transition-transform duration-150 hover:scale-110 active:scale-95 disabled:opacity-35 cursor-pointer"
            >
              <SkipForward className="h-8 w-8 fill-current" />
            </button>
          </div>

          {/* Apple-style Volume Bar */}
          <div className="mt-4 flex w-full items-center gap-3 lg:mt-6">
            <Volume1 className="h-4 w-4 shrink-0 text-white/55" />
            <div className="group relative flex h-4 flex-1 items-center">
              <div className="h-[5px] w-full overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-white/80"
                  style={{ width: `${Math.round(playback.volume * 100)}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={playback.volume}
                aria-label="Volume"
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>
            <Volume2 className="h-4 w-4 shrink-0 text-white/55" />
          </div>

          {/* Subtle Shuffle / Repeat row */}
          <div className="mt-3 flex items-center gap-6 lg:mt-4">
            <button
              type="button"
              onClick={onToggleShuffle}
              aria-label="Toggle shuffle"
              className={cn(
                "transition-colors cursor-pointer",
                shuffle ? "text-white" : "text-white/35 hover:text-white/70"
              )}
            >
              <Shuffle className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleRepeat}
              aria-label="Toggle repeat"
              className={cn(
                "transition-colors cursor-pointer",
                repeat ? "text-white" : "text-white/35 hover:text-white/70"
              )}
            >
              <Repeat className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Full Apple Music Synced Lyrics / Queue */}
        <div
          key={rightMode}
          className={cn(
            "animate-view-enter h-full min-w-0 max-w-[680px] flex-1 overflow-hidden",
            mobileTab === "player" && "hidden md:block"
          )}
        >
          {rightMode === "lyrics" ? (
            <LyricsView
              track={currentTrack}
              positionMs={playback.positionMs}
              onSeek={onSeek}
              variant="apple"
            />
          ) : (
            <div className="studio-scroll h-full overflow-y-auto px-4 py-12">
              <div className="mb-4 text-sm font-semibold text-white/70">
                Playing Next
              </div>
              {queue.length === 0 ? (
                <p className="text-sm text-white/45">
                  Queue is empty. Auto-Radio will keep the music going.
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {queue.map((track, idx) => (
                    <div
                      key={`${track.id}-${idx}`}
                      className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => onPlayFromQueue(track, idx)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                      >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/10">
                          {track.artworkUrl ? (
                            <img
                              src={track.artworkUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <Music2 className="h-4 w-4 text-white/40" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-white">
                            {track.title}
                          </div>
                          <div className="truncate text-xs text-white/55">
                            {track.artist}
                          </div>
                        </div>
                      </button>
                      <span className="text-xs text-white/45 tabular-nums group-hover:hidden">
                        {formatDuration(track.durationMs)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveFromQueue(idx)}
                        className="hidden h-7 w-7 items-center justify-center rounded-full text-white/60 hover:bg-white/15 hover:text-white group-hover:flex cursor-pointer"
                        aria-label="Remove from queue"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom-Right Floating Apple Music Pills (tablet & desktop) */}
      <div className="pointer-events-none absolute bottom-5 right-6 hidden items-center gap-2.5 md:flex">
        <button
          type="button"
          onClick={() => setRightMode("lyrics")}
          aria-label="Lyrics"
          aria-pressed={rightMode === "lyrics"}
          className={cn(
            "pointer-events-auto flex h-9 w-9 items-center justify-center rounded-xl backdrop-blur-xl transition-all cursor-pointer",
            rightMode === "lyrics"
              ? "bg-white/90 text-zinc-900 shadow-lg"
              : "bg-white/12 text-white/80 hover:bg-white/22"
          )}
        >
          <MessageSquareQuote className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setRightMode("queue")}
          aria-label="Playing Next"
          aria-pressed={rightMode === "queue"}
          className={cn(
            "pointer-events-auto flex h-9 w-9 items-center justify-center rounded-xl backdrop-blur-xl transition-all cursor-pointer",
            rightMode === "queue"
              ? "bg-white/90 text-zinc-900 shadow-lg"
              : "bg-white/12 text-white/80 hover:bg-white/22"
          )}
        >
          <ListMusic className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
