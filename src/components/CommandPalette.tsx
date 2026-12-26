import { useEffect, useState } from "react";
import { Loader2, Music2, Play, Search } from "lucide-react";
import { api } from "@/lib/api";
import {
  searchResultToTrack,
  type ActiveView,
  type SearchResult,
  type Track,
} from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { Input } from "@/components/ui/input";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  libraryTracks: Track[];
  onPlayTrack: (track: Track) => void;
  onNavigate: (view: ActiveView) => void;
}

export function CommandPalette({
  open,
  onClose,
  libraryTracks,
  onPlayTrack,
  onNavigate,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [remoteResults, setRemoteResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setRemoteResults([]);
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const trimmed = query.trim().toLowerCase();
  const localMatches = trimmed
    ? libraryTracks
        .filter(
          (t) =>
            t.title.toLowerCase().includes(trimmed) ||
            t.artist.toLowerCase().includes(trimmed)
        )
        .slice(0, 5)
    : libraryTracks.slice(0, 4);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;
    setLoading(true);
    setError(null);
    try {
      const results = await api.searchTracks(raw, 8);
      setRemoteResults(results);
      if (raw.startsWith("http") && results.length > 0) {
        onPlayTrack(searchResultToTrack(results[0]));
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/55 pt-24 px-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div className="animate-modal-pop liquid-glass-elevated w-full max-w-xl overflow-hidden rounded-xl border border-border">
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-b border-border px-3 py-2"
        >
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search YouTube Music, filter library, or paste a URL..."
            className="h-8 border-0 bg-transparent px-1 focus-visible:ring-0"
          />
          {loading && (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand" />
          )}
        </form>

        <div className="studio-scroll max-h-96 overflow-y-auto p-2">
          {error && (
            <div className="mb-2 rounded border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          )}

          {remoteResults.length > 0 && (
            <div className="mb-3">
              <div className="px-2 py-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                YouTube Results
              </div>
              {remoteResults.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => {
                    onPlayTrack(searchResultToTrack(res));
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 hover:bg-accent cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Play className="h-3.5 w-3.5 shrink-0 text-brand" />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">
                        {res.title}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {res.artist}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatDuration(res.durationMs)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {localMatches.length > 0 && (
            <div className="mb-3">
              <div className="px-2 py-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Library
              </div>
              {localMatches.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    onPlayTrack(track);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors duration-150 hover:bg-accent cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Music2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">
                        {track.title}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {track.artist}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                    {formatDuration(track.durationMs)}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div>
            <div className="px-2 py-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Navigate
            </div>
            {(
              [
                ["Go to Explore", { kind: "home" }],
                ["Go to Recent", { kind: "library" }],
                ["Go to Favourites", { kind: "liked" }],
                ["Go to Settings", { kind: "settings" }],
              ] as [string, ActiveView][]
            ).map(([label, view]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  onNavigate(view);
                  onClose();
                }}
                className="flex w-full items-center rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border bg-panel px-3 py-1.5 text-xs text-muted-foreground">
          <span>Press Enter to search YouTube Music</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
