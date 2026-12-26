import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Music2 } from "lucide-react";
import { api } from "@/lib/api";
import type { LyricsData, Track } from "@/lib/types";
import { cn } from "@/lib/utils";

interface LyricsViewProps {
  track: Track | null;
  positionMs: number;
  onSeek: (positionMs: number) => void;
  variant?: "rail" | "stage" | "apple";
}

function InterludeDots() {
  return (
    <div
      className="flex items-center gap-2.5 py-2"
      aria-label="Instrumental interlude"
    >
      <span className="apple-dot-1 h-3 w-3 rounded-full bg-white/80" />
      <span className="apple-dot-2 h-3 w-3 rounded-full bg-white/80" />
      <span className="apple-dot-3 h-3 w-3 rounded-full bg-white/80" />
    </div>
  );
}

export function LyricsView({
  track,
  positionMs,
  onSeek,
  variant = "rail",
}: LyricsViewProps) {
  const [lyrics, setLyrics] = useState<LyricsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const isApple = variant === "apple";

  useEffect(() => {
    if (!track) {
      setLyrics(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .fetchLyrics(track.id)
      .then((data) => {
        if (!cancelled) setLyrics(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLyrics(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [track?.id]);

  const activeIndex = useMemo(() => {
    if (!lyrics || lyrics.synced.length === 0) return -1;
    const target = positionMs + 180;
    let idx = -1;
    for (let i = 0; i < lyrics.synced.length; i++) {
      if (lyrics.synced[i].timeMs <= target) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, positionMs]);

  const showIntroDots = useMemo(() => {
    if (!lyrics || lyrics.synced.length === 0) return false;
    return activeIndex === -1 && lyrics.synced[0].timeMs > 1500;
  }, [lyrics, activeIndex]);

  useEffect(() => {
    if (activeIndex >= 0 && activeRef.current) {
      activeRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [activeIndex]);

  if (!track) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center text-muted-foreground">
        <Music2 className="mb-2 h-6 w-6 opacity-60" />
        <p className="text-sm font-medium text-foreground">No track playing</p>
        <p className="mt-1 text-xs">Play a song to view live synced lyrics.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div
        className={cn(
          "flex h-full items-center justify-center gap-2 text-xs",
          isApple ? "text-white/60" : "text-muted-foreground"
        )}
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Fetching lyrics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center">
        <p
          className={cn(
            "text-xs",
            isApple ? "text-white/60" : "text-muted-foreground"
          )}
        >
          {error}
        </p>
      </div>
    );
  }

  if (lyrics?.instrumental) {
    return (
      <div className="flex h-full flex-col items-start justify-center px-8">
        <InterludeDots />
        <p
          className={cn(
            "mt-3 font-bold tracking-tight",
            isApple ? "text-3xl text-white/90" : "text-base text-foreground"
          )}
        >
          Instrumental
        </p>
      </div>
    );
  }

  if (lyrics && lyrics.synced.length > 0) {
    return (
      <div
        className={cn(
          "studio-scroll h-full overflow-y-auto",
          isApple
            ? "lyrics-mask px-4 py-[28vh] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : variant === "stage"
              ? "lyrics-mask px-8 py-[34vh]"
              : "px-4 py-[28vh]"
        )}
      >
        <div
          className={cn(
            "flex flex-col",
            isApple ? "gap-7" : variant === "stage" ? "gap-6" : "gap-3.5"
          )}
        >
          {isApple && showIntroDots && <InterludeDots />}

          {lyrics.synced.map((line, i) => {
            const isActive = i === activeIndex;
            const dist = activeIndex >= 0 ? Math.abs(i - activeIndex) : i;
            const isNear = dist === 1;
            const text = line.text.trim() || "♪";

            if (isApple) {
              return (
                <button
                  key={`${line.timeMs}-${i}`}
                  ref={isActive ? activeRef : null}
                  type="button"
                  onClick={() => onSeek(line.timeMs)}
                  className={cn(
                    "lyric-apple-line w-full cursor-pointer text-left text-2xl font-bold leading-[1.28] tracking-tight md:text-3xl xl:text-[38px] focus-visible:outline-none",
                    isActive
                      ? "lyric-apple-active"
                      : isNear
                        ? "lyric-apple-near"
                        : "lyric-apple-far"
                  )}
                >
                  {text}
                </button>
              );
            }

            return (
              <button
                key={`${line.timeMs}-${i}`}
                ref={isActive ? activeRef : null}
                type="button"
                onClick={() => onSeek(line.timeMs)}
                className={cn(
                  "lyric-line w-full cursor-pointer rounded text-left font-semibold leading-snug tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  variant === "stage"
                    ? "lyric-line-stage text-2xl lg:text-4xl"
                    : "text-base",
                  isActive
                    ? "lyric-line-active"
                    : isNear
                      ? "lyric-line-near"
                      : "lyric-line-inactive"
                )}
              >
                {text}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (lyrics?.plain) {
    return (
      <div
        className={cn(
          "studio-scroll h-full overflow-y-auto whitespace-pre-wrap leading-relaxed",
          isApple
            ? "lyrics-mask px-4 py-16 text-2xl font-semibold text-white/80"
            : variant === "stage"
              ? "px-8 py-12 text-xl text-foreground/85"
              : "px-4 py-6 text-sm text-foreground/85"
        )}
      >
        {lyrics.plain}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-full flex-col items-center justify-center px-6 text-center",
        isApple ? "text-white/60" : "text-muted-foreground"
      )}
    >
      <Music2 className="mb-2 h-6 w-6 opacity-60" />
      <p
        className={cn(
          "text-sm font-medium",
          isApple ? "text-white" : "text-foreground"
        )}
      >
        No lyrics found
      </p>
      <p className="mt-1 text-xs">
        LRCLIB doesn't have lyrics for this track yet.
      </p>
    </div>
  );
}
