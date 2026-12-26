import { useEffect, useRef, useState } from "react";
import {
  Download,
  Heart,
  ListPlus,
  MoreHorizontal,
  Music2,
  Plus,
  Radio,
  RefreshCw,
} from "lucide-react";
import type { Playlist, Track } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface TrackRowProps {
  index: number;
  track: Track;
  isActive: boolean;
  playlists?: Playlist[];
  onPlay: () => void;
  onToggleLike?: () => void;
  onAddToQueue?: () => void;
  onStartRadio?: () => void;
  onSwapSource?: () => void;
  onExport?: () => void;
  onAddToPlaylist?: (playlistId: string) => void;
}

export function TrackRow({
  index,
  track,
  isActive,
  playlists = [],
  onPlay,
  onToggleLike,
  onAddToQueue,
  onStartRadio,
  onSwapSource,
  onExport,
  onAddToPlaylist,
}: TrackRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showPlaylists, setShowPlaylists] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setShowPlaylists(false);
      }
    };
    window.addEventListener("mousedown", onClickOutside);
    return () => window.removeEventListener("mousedown", onClickOutside);
  }, [menuOpen]);

  return (
    <div
      className={cn(
        "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all duration-150 active:scale-[0.995]",
        isActive
          ? "liquid-pill border border-border shadow-sm"
          : "border border-transparent hover:bg-accent/50"
      )}
    >
      {/* Index or live playing bars */}
      <button
        type="button"
        onClick={onPlay}
        className="flex w-6 shrink-0 items-center justify-center cursor-pointer"
        aria-label={`Play ${track.title}`}
      >
        {isActive ? (
          <div className="flex h-3.5 items-end gap-[2px]">
            <span
              className="playing-bar-1 h-full w-[2.5px] rounded-full"
              style={{ backgroundColor: "var(--music-accent)" }}
            />
            <span
              className="playing-bar-2 h-full w-[2.5px] rounded-full"
              style={{ backgroundColor: "var(--music-accent)" }}
            />
            <span
              className="playing-bar-3 h-full w-[2.5px] rounded-full"
              style={{ backgroundColor: "var(--music-accent)" }}
            />
          </div>
        ) : (
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {String(index + 1).padStart(2, "0")}
          </span>
        )}
      </button>

      {/* Main click area */}
      <button
        type="button"
        onClick={onPlay}
        className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-card">
          {track.artworkUrl ? (
            <img
              src={track.artworkUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <Music2 className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="truncate text-sm font-medium text-foreground"
            style={isActive ? { color: "var(--music-accent)" } : undefined}
          >
            {track.title}
          </div>
          <div className="truncate text-xs text-muted-foreground tabular-nums">
            {track.artist}
            {track.durationMs > 0 ? ` · ${formatDuration(track.durationMs)}` : ""}
          </div>
        </div>
      </button>

      {/* Single overflow menu button */}
      <div className="relative shrink-0" ref={menuRef}>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Track options"
          className="text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100"
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>

        {menuOpen && (
          <div className="animate-menu-pop liquid-glass-elevated absolute right-0 top-9 z-30 w-48 rounded-xl border border-border p-1.5 text-xs">
            {onToggleLike && (
              <button
                type="button"
                onClick={() => {
                  onToggleLike();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-accent cursor-pointer"
              >
                <Heart
                  className={cn(
                    "h-3.5 w-3.5",
                    track.liked && "fill-current"
                  )}
                  style={track.liked ? { color: "var(--music-accent)" } : undefined}
                />
                <span>{track.liked ? "Remove Like" : "Like Song"}</span>
              </button>
            )}
            {onAddToQueue && (
              <button
                type="button"
                onClick={() => {
                  onAddToQueue();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-accent cursor-pointer"
              >
                <ListPlus className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Add to Queue</span>
              </button>
            )}
            {onStartRadio && (
              <button
                type="button"
                onClick={() => {
                  onStartRadio();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-accent cursor-pointer"
              >
                <Radio className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Start Song Radio</span>
              </button>
            )}
            {onSwapSource && (
              <button
                type="button"
                onClick={() => {
                  onSwapSource();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-accent cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Swap Audio Source</span>
              </button>
            )}
            {onExport && (
              <button
                type="button"
                onClick={() => {
                  onExport();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-accent cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Export Track</span>
              </button>
            )}
            {onAddToPlaylist && playlists.length > 0 && (
              <>
                <div className="my-1 border-t border-border" />
                <button
                  type="button"
                  onClick={() => setShowPlaylists((v) => !v)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-foreground hover:bg-accent cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Add to Playlist</span>
                </button>
                {showPlaylists && (
                  <div className="mt-0.5 max-h-32 overflow-y-auto pl-2">
                    {playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => {
                          onAddToPlaylist(pl.id);
                          setMenuOpen(false);
                          setShowPlaylists(false);
                        }}
                        className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                      >
                        <span className="truncate">{pl.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
