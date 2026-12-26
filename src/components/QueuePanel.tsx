import { Maximize2, Music2, X } from "lucide-react";
import type { Track } from "@/lib/types";
import { cn, formatDuration } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LyricsView } from "@/components/LyricsView";

export type RightPanelTab = "queue" | "lyrics";

interface QueuePanelProps {
  tab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  currentTrack: Track | null;
  positionMs: number;
  queue: Track[];
  onPlayFromQueue: (track: Track, index: number) => void;
  onRemoveFromQueue: (index: number) => void;
  onClearQueue: () => void;
  onSeek: (positionMs: number) => void;
  onOpenLyricsStage: () => void;
}

export function QueuePanel({
  tab,
  onTabChange,
  currentTrack,
  positionMs,
  queue,
  onPlayFromQueue,
  onRemoveFromQueue,
  onClearQueue,
  onSeek,
  onOpenLyricsStage,
}: QueuePanelProps) {
  return (
    <aside className="liquid-glass relative z-10 flex h-full w-[296px] shrink-0 flex-col border-l border-border">
      <div className="flex h-12 items-center justify-between gap-2 border-b border-border px-3">
        <div
          className="liquid-pill grid flex-1 grid-cols-2 rounded-lg border border-border p-0.5"
          role="tablist"
          aria-label="Right panel view"
        >
          {(["queue", "lyrics"] as RightPanelTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => onTabChange(t)}
              className={cn(
                "apple-transition rounded-md py-1 text-xs font-medium capitalize transition-all cursor-pointer",
                tab === t
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === "queue" && queue.length > 0 && (
          <Button variant="ghost" size="xs" onClick={onClearQueue}>
            Clear
          </Button>
        )}
        {tab === "lyrics" && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onOpenLyricsStage}
            aria-label="Expand lyrics stage"
            title="Full-stage Lyrics"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {tab === "lyrics" ? (
        <div className="min-h-0 flex-1 overflow-hidden">
          <LyricsView
            track={currentTrack}
            positionMs={positionMs}
            onSeek={onSeek}
            variant="rail"
          />
        </div>
      ) : (
        <div className="studio-scroll flex-1 overflow-y-auto p-3">
          {currentTrack && (
            <div className="mb-4">
              <div className="mb-2 text-xs font-medium text-muted-foreground">
                Now Playing
              </div>
              <Card className="flex items-center gap-2.5 p-2 liquid-pill">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-background">
                  {currentTrack.artworkUrl ? (
                    <img
                      src={currentTrack.artworkUrl}
                      alt={currentTrack.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Music2 className="h-4 w-4 text-muted-foreground" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-foreground">
                    {currentTrack.title}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {currentTrack.artist}
                  </div>
                </div>
              </Card>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Up Next</span>
              <span className="tabular-nums">{queue.length}</span>
            </div>

            {queue.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                Queue is empty. Play a track or add songs from Search or Library.
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {queue.map((track, index) => (
                  <div
                    key={`${track.id}-${index}`}
                    className="group flex items-center gap-2 rounded-lg border border-transparent px-2 py-1.5 transition-colors duration-150 hover:border-border hover:bg-card/70"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayFromQueue(track, index)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                    >
                      <span className="w-4 shrink-0 text-xs text-muted-foreground tabular-nums">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm text-foreground">
                          {track.title}
                        </div>
                        <div className="truncate text-xs text-muted-foreground">
                          {track.artist}
                        </div>
                      </div>
                    </button>
                    <span className="text-xs text-muted-foreground tabular-nums group-hover:hidden">
                      {formatDuration(track.durationMs)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => onRemoveFromQueue(index)}
                      className="hidden h-6 w-6 group-hover:inline-flex"
                      aria-label={`Remove ${track.title} from queue`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
