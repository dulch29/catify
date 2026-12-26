import { useEffect, useMemo, useState } from "react";
import {
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { applyMusicTheme, extractMusicTheme } from "@/lib/themeEngine";
import type { LyricsData, PlaybackState, Track } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";

function formatRemaining(posMs: number, durMs: number): string {
  if (!durMs || durMs <= 0) return "-0:00";
  return `-${formatDuration(Math.max(0, durMs - posMs))}`;
}

export function MiniPlayer() {
  const [track, setTrack] = useState<Track | null>(null);
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [playback, setPlayback] = useState<PlaybackState>({
    status: "idle",
    trackId: null,
    positionMs: 0,
    durationMs: 0,
    volume: 0.8,
  });

  useEffect(() => {
    void api.getCurrentTrack().then(setTrack).catch(() => {});
    void api.playbackGetState().then(setPlayback).catch(() => {});

    let unlistenTrack: (() => void) | undefined;
    let unlistenState: (() => void) | undefined;

    api.onCurrentTrack(setTrack).then((fn) => {
      unlistenTrack = fn;
    });
    api.onPlaybackState(setPlayback).then((fn) => {
      unlistenState = fn;
    });

    return () => {
      unlistenTrack?.();
      unlistenState?.();
    };
  }, []);

  useEffect(() => {
    if (!track) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    extractMusicTheme(track.artworkUrl, track.id).then((theme) => {
      if (!cancelled) applyMusicTheme(theme);
    });
    api
      .fetchLyrics(track.id)
      .then((data) => {
        if (!cancelled) setLyrics(data);
      })
      .catch(() => {
        if (!cancelled) setLyrics(null);
      });
    return () => {
      cancelled = true;
    };
  }, [track?.id, track?.artworkUrl]);

  const activeLine = useMemo(() => {
    if (!lyrics || lyrics.synced.length === 0) return null;
    const target = playback.positionMs + 180;
    let text: string | null = null;
    for (const line of lyrics.synced) {
      if (line.timeMs <= target) text = line.text;
      else break;
    }
    return text?.trim() || lyrics.synced[0]?.text?.trim() || null;
  }, [lyrics, playback.positionMs]);

  const isPlaying = playback.status === "playing";
  const duration = playback.durationMs || track?.durationMs || 0;
  const progress =
    duration > 0 ? Math.min(100, (playback.positionMs / duration) * 100) : 0;

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-zinc-950 text-white select-none">
      <AmbientBackdrop artworkUrl={track?.artworkUrl} active={isPlaying} immersive />

      <div
        data-tauri-drag-region
        className="relative z-10 flex h-full w-full items-center gap-5 px-5 py-3.5"
      >
        {/* Left: Art, title, scrubber, controls */}
        <div className="flex w-[225px] shrink-0 flex-col justify-between gap-2">
          <div className="flex items-center gap-3" data-tauri-drag-region>
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10 shadow-lg">
              {track?.artworkUrl ? (
                <img
                  src={track.artworkUrl}
                  alt={track.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <img
                  src="/catify-icon.png"
                  alt="Catify"
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0 flex-1" data-tauri-drag-region>
              <div className="truncate text-sm font-semibold text-white">
                {track ? track.title : "Catify"}
              </div>
              <div className="truncate text-xs text-white/60">
                {track ? track.artist : "Not playing"}
              </div>
            </div>
          </div>

          {/* Progress */}
          <div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-white transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-white/50 tabular-nums">
              <span>{formatDuration(playback.positionMs)}</span>
              <span>{formatRemaining(playback.positionMs, duration)}</span>
            </div>
          </div>

          {/* Transport */}
          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => void api.playbackSeek(0)}
              aria-label="Restart"
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <SkipBack className="h-4 w-4 fill-current" />
            </button>
            <button
              type="button"
              onClick={() => void api.playbackToggle()}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-950 shadow-lg transition-transform hover:scale-105 active:scale-95 cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current translate-x-[0.5px]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => void api.showMainWindow()}
              aria-label="Open player"
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </div>
        </div>

        {/* Right: Live lyric line + window controls */}
        <div
          data-tauri-drag-region
          className="relative flex h-full min-w-0 flex-1 flex-col justify-center"
        >
          <div className="absolute right-0 top-0 flex items-center gap-1">
            <button
              type="button"
              onClick={() => void api.showMainWindow()}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/20 hover:text-white cursor-pointer"
              title="Fullscreen"
              aria-label="Open main window"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => void api.toggleMiniPlayer()}
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/20 hover:text-white cursor-pointer"
              aria-label="Close mini-player"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          <p
            data-tauri-drag-region
            className="line-clamp-2 text-base font-bold leading-snug tracking-tight text-white/95"
            style={{ textShadow: "0 0 20px rgba(255,255,255,0.2)" }}
          >
            {activeLine ?? (track ? "♪" : "Play a song in Catify")}
          </p>
        </div>
      </div>
    </div>
  );
}
