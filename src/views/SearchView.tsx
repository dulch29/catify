import { useState } from "react";
import { Loader2, Music2, Search } from "lucide-react";
import { api } from "@/lib/api";
import {
  searchResultToTrack,
  type Playlist,
  type SearchResult,
  type Track,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TrackRow } from "@/components/TrackRow";

interface SearchViewProps {
  currentTrackId: string | null;
  playlists: Playlist[];
  onPlayTrack: (track: Track, queueContext?: Track[]) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlistId: string, track: Track) => Promise<void>;
}

export function SearchView({
  currentTrackId,
  playlists,
  onPlayTrack,
  onAddToQueue,
  onAddToPlaylist,
}: SearchViewProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const data = await api.searchTracks(trimmed, 20);
      setResults(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const resultTracks = results.map(searchResultToTrack);

  return (
    <section className="flex h-full flex-col">
      <header className="px-7 py-5">
        <h1 className="mb-3 text-2xl font-bold tracking-tight text-foreground">
          Search
        </h1>
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tracks, artists, or paste a YouTube URL..."
              className="h-10 rounded-full pl-10"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            disabled={loading}
            className="h-10 rounded-full px-5"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Search
          </Button>
        </form>
      </header>

      <div className="studio-scroll flex-1 overflow-y-auto px-5 pb-8">
        {error && (
          <div className="mx-2 mb-4 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {!searched && !loading && (
          <div className="mx-2 flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-border text-center">
            <Music2 className="mb-2 h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              Search anything on YouTube Music
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Playback streams and caches locally in pure Rust.
            </p>
          </div>
        )}

        {searched && !loading && results.length === 0 && !error && (
          <div className="mx-2 flex h-48 items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
            No results found for "{query}".
          </div>
        )}

        {resultTracks.length > 0 && (
          <div className="animate-view-enter flex flex-col gap-1">
            {resultTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                index={idx}
                track={track}
                isActive={track.id === currentTrackId}
                playlists={playlists}
                onPlay={() => onPlayTrack(track, resultTracks.slice(idx + 1))}
                onAddToQueue={() => onAddToQueue(track)}
                onAddToPlaylist={(plId) => void onAddToPlaylist(plId, track)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
