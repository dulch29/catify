import { useEffect, useState } from "react";
import { Loader2, Music2, RefreshCw, X } from "lucide-react";
import { api } from "@/lib/api";
import type { SearchResult, Track } from "@/lib/types";
import { formatDeltaSeconds, formatDuration } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface SwapSourceModalProps {
  track: Track | null;
  onClose: () => void;
  onSwapped: (updated: Track) => void;
}

export function SwapSourceModal({
  track,
  onClose,
  onSwapped,
}: SwapSourceModalProps) {
  const [candidates, setCandidates] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [swappingId, setSwappingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!track) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCandidates([]);

    api
      .findAlternativeSources(track.id)
      .then((res) => {
        if (!cancelled) setCandidates(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [track?.id]);

  if (!track) return null;

  const handleSwap = async (candidate: SearchResult) => {
    setSwappingId(candidate.sourceId);
    setError(null);
    try {
      const updated = await api.swapTrackSource(
        track.id,
        candidate.sourceId,
        candidate.artworkUrl
      );
      onSwapped(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSwappingId(null);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !swappingId) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Swap audio source"
    >
      <div className="animate-modal-pop liquid-glass-elevated flex max-h-[80vh] w-full max-w-xl flex-col rounded-xl border border-border">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-foreground">
              <RefreshCw className="h-4 w-4 text-brand" />
              Swap Audio Source
            </h2>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {track.artist} — {track.title} ({formatDuration(track.durationMs)})
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="studio-scroll flex-1 overflow-y-auto p-3">
          {loading && (
            <div className="flex h-36 items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-brand" />
              Searching YouTube candidates...
            </div>
          )}

          {error && (
            <div className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          {!loading && candidates.length === 0 && !error && (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No alternative audio sources found.
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            {candidates.map((c) => {
              const delta = formatDeltaSeconds(c.durationMs, track.durationMs);
              const isExact = delta === "exact";
              const isSwapping = swappingId === c.sourceId;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card/60 p-2.5 transition-colors duration-150 hover:bg-accent"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-background">
                      {c.artworkUrl ? (
                        <img
                          src={c.artworkUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Music2 className="h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-foreground">
                        {c.title}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {c.artist}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatDuration(c.durationMs)}
                    </span>
                    {delta && (
                      <Badge variant={isExact ? "success" : "default"}>
                        {delta}
                      </Badge>
                    )}
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={Boolean(swappingId)}
                      onClick={() => handleSwap(c)}
                    >
                      {isSwapping && (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      Use
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
