import { useState } from "react";
import { Heart, Link2, ListMusic, Loader2, Play, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { api } from "@/lib/api";
import {
  searchResultToTrack,
  type Playlist,
  type Track,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TrackRow } from "@/components/TrackRow";

interface HomeViewProps {
  libraryTracks: Track[];
  playlists: Playlist[];
  currentTrack: Track | null;
  onPlayTrack: (track: Track, queueContext?: Track[]) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  onStartRadio: (track: Track) => void;
  onSwapSource: (track: Track) => void;
  onExportTrack: (track: Track) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onOpenImport: () => void;
}

const GENRES: { name: string; bg: string; image: string }[] = [
  {
    name: "Lo-Fi Beats",
    bg: "rgba(56, 114, 138, 0.55)",
    image:
      "https://images.unsplash.com/photo-1518609878373-06d740f60d8b?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Synthwave",
    bg: "rgba(104, 82, 166, 0.55)",
    image:
      "https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Pop Hits",
    bg: "rgba(191, 98, 64, 0.55)",
    image:
      "https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Hip-Hop",
    bg: "rgba(62, 120, 92, 0.55)",
    image:
      "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "J-Pop",
    bg: "rgba(168, 76, 128, 0.55)",
    image:
      "https://images.unsplash.com/photo-1540959733332-eab4deabeeaf?auto=format&fit=crop&w=800&q=80",
  },
  {
    name: "Electronic",
    bg: "rgba(74, 108, 178, 0.55)",
    image:
      "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&w=800&q=80",
  },
];

export function HomeView({
  libraryTracks,
  playlists,
  currentTrack,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onStartRadio,
  onSwapSource,
  onExportTrack,
  onOpenPlaylist,
  onOpenImport,
}: HomeViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  const [activeGenre, setActiveGenre] = useState<string | null>(null);
  const [genreTracks, setGenreTracks] = useState<Track[]>([]);
  const [loadingGenre, setLoadingGenre] = useState(false);

  const [recommended, setRecommended] = useState<Track[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const heroTrack = currentTrack ?? libraryTracks[0] ?? null;
  const displayedTracks =
    activeGenre && genreTracks.length > 0
      ? genreTracks
      : libraryTracks.slice(0, 8);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setHasSearched(false);
      setSearchResults([]);
      return;
    }
    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    try {
      const results = await api.searchTracks(trimmed, 20);
      setSearchResults(results.map(searchResultToTrack));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const clearSearch = () => {
    setSearchQuery("");
    setSearchResults([]);
    setSearchError(null);
    setHasSearched(false);
  };

  const handleSelectGenre = async (name: string) => {
    setActiveGenre(name);
    setLoadingGenre(true);
    try {
      const results = await api.searchTracks(`${name} music`, 10);
      setGenreTracks(results.map(searchResultToTrack));
    } catch (err) {
      console.error("Failed to fetch genre tracks:", err);
      setGenreTracks([]);
    } finally {
      setLoadingGenre(false);
    }
  };

  const loadRecommendations = async () => {
    if (libraryTracks.length === 0) return;
    setLoadingRecs(true);
    try {
      const tracks = await api.getRecommendations(8);
      setRecommended(tracks);
    } catch {
      setRecommended([]);
    } finally {
      setLoadingRecs(false);
    }
  };

  return (
    <section className="flex h-full flex-col overflow-hidden">
      {/* Inline search right on Explore */}
      <header className="flex h-14 shrink-0 items-center gap-2 px-4 sm:px-7">
        <form
          onSubmit={handleSearch}
          className="liquid-pill flex h-9 min-w-0 flex-1 max-w-md items-center gap-2.5 rounded-full border border-border px-3.5 transition-colors focus-within:border-foreground/25"
        >
          {searching ? (
            <Loader2
              className="h-3.5 w-3.5 shrink-0 animate-spin"
              style={{ color: "var(--music-accent)" }}
            />
          ) : (
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search songs, artists, or paste URL..."
            className="h-full w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
        <Button
          variant="secondary"
          size="icon"
          onClick={onOpenImport}
          aria-label="Import Spotify or YouTube Music"
          className="h-9 w-9 shrink-0 rounded-full md:hidden"
        >
          <Link2 className="h-4 w-4" style={{ color: "var(--music-accent)" }} />
        </Button>
      </header>

      <div className="studio-scroll flex-1 overflow-y-auto px-4 pb-36 pt-2 sm:px-7 lg:pb-8">
        {hasSearched ? (
          <div className="animate-view-enter">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                Results for "{searchQuery}"
              </h2>
              <button
                type="button"
                onClick={clearSearch}
                className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Back to Explore
              </button>
            </div>

            {searchError && (
              <div className="mb-4 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-xs text-destructive">
                {searchError}
              </div>
            )}

            {!searching && searchResults.length === 0 && !searchError ? (
              <div className="flex h-48 items-center justify-center rounded-2xl border border-dashed border-border text-sm text-muted-foreground">
                No songs found. Try another search.
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {searchResults.map((track, idx) => (
                  <TrackRow
                    key={track.id}
                    index={idx}
                    track={track}
                    isActive={track.id === currentTrack?.id}
                    playlists={playlists}
                    onPlay={() => onPlayTrack(track, searchResults.slice(idx + 1))}
                    onAddToQueue={() => onAddToQueue(track)}
                    onAddToPlaylist={(plId) => void onAddToPlaylist(plId, track)}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Hero Feature */}
            <div className="relative mb-6 flex items-center justify-between gap-4 overflow-hidden rounded-2xl border border-border liquid-glass px-5 py-5 sm:mb-8 sm:gap-6 sm:px-8 sm:py-7">
              <div className="z-10 max-w-md">
                <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
                  {heroTrack ? heroTrack.title : "Your Music, Your Theme"}
                </h1>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {heroTrack
                    ? heroTrack.artist
                    : "Search above or import a playlist from Spotify or YouTube Music."}
                </p>
                <div className="mt-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (heroTrack) onPlayTrack(heroTrack, libraryTracks);
                      else onOpenImport();
                    }}
                    className="flex h-10 items-center gap-2 rounded-full px-5 text-sm font-medium text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
                    style={{
                      backgroundColor: "var(--music-accent)",
                      boxShadow: "0 8px 24px rgba(var(--music-accent-rgb), 0.38)",
                    }}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>{heroTrack ? "Listen Now" : "Import Music"}</span>
                  </button>

                  {heroTrack && (
                    <Button
                      variant="secondary"
                      size="icon"
                      onClick={() => onToggleLike(heroTrack.id)}
                      className="h-10 w-10 rounded-full"
                      aria-label="Like featured track"
                    >
                      <Heart
                        className={cn("h-4 w-4", heroTrack.liked && "fill-current")}
                        style={
                          heroTrack.liked
                            ? { color: "var(--music-accent)" }
                            : undefined
                        }
                      />
                    </Button>
                  )}
                </div>
              </div>

              {heroTrack?.artworkUrl ? (
                <div className="hidden h-40 w-40 shrink-0 overflow-hidden rounded-2xl border border-border shadow-2xl sm:block">
                  <img
                    src={heroTrack.artworkUrl}
                    alt={heroTrack.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="hidden h-40 w-40 shrink-0 overflow-hidden rounded-2xl border border-border shadow-2xl sm:block">
                  <img
                    src="/catify-icon.png"
                    alt="Catify"
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
            </div>

            {/* Lower Split: Genres + Track List */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
              {/* Genres + Playlists */}
              <div className="flex flex-col gap-6 xl:col-span-2">
                <div>
                  <h2 className="mb-3 text-sm font-semibold tracking-tight text-foreground">
                    Genres
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5">
                    {GENRES.map((g) => {
                      const active = activeGenre === g.name;
                      return (
                        <button
                          key={g.name}
                          type="button"
                          onClick={() => handleSelectGenre(g.name)}
                          className={cn(
                            "group relative flex h-24 items-end overflow-hidden rounded-xl border p-3 text-left text-sm font-semibold text-white transition-transform duration-200 hover:scale-[1.02] cursor-pointer",
                            active ? "border-white/60 ring-1 ring-white/40" : "border-white/10"
                          )}
                          style={{ background: g.bg }}
                        >
                          <img
                            src={g.image}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/10" />
                          <span className="relative z-10 drop-shadow-sm">
                            {g.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {playlists.length > 0 && (
                  <div>
                    <h2 className="mb-3 text-sm font-semibold tracking-tight text-foreground">
                      Your Playlists
                    </h2>
                    <div className="flex flex-col gap-1.5">
                      {playlists.slice(0, 5).map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => onOpenPlaylist(pl.id)}
                          className="liquid-glass flex items-center justify-between rounded-xl border border-border px-3 py-2.5 text-left transition-colors hover:bg-accent/50 cursor-pointer"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <ListMusic
                              className="h-4 w-4 shrink-0"
                              style={{ color: "var(--music-accent)" }}
                            />
                            <span className="truncate text-sm font-medium text-foreground">
                              {pl.name}
                            </span>
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {pl.trackCount}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Tracks list */}
              <div className="xl:col-span-3">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold tracking-tight text-foreground">
                    {activeGenre ? activeGenre : "Recently Played"}
                  </h2>
                  {activeGenre && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveGenre(null);
                        setGenreTracks([]);
                      }}
                      className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Show recent
                    </button>
                  )}
                </div>

                {loadingGenre ? (
                  <div className="flex h-40 items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" style={{ color: "var(--music-accent)" }} />
                    Loading {activeGenre}...
                  </div>
                ) : displayedTracks.length === 0 ? (
                  <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">
                    Pick a genre or import a playlist to fill your feed.
                  </div>
                ) : (
                  <div
                    key={activeGenre ?? "recent"}
                    className="animate-view-enter flex flex-col gap-1"
                  >
                    {displayedTracks.map((track, idx) => (
                      <TrackRow
                        key={track.id}
                        index={idx}
                        track={track}
                        isActive={track.id === currentTrack?.id}
                        playlists={playlists}
                        onPlay={() => onPlayTrack(track, displayedTracks.slice(idx + 1))}
                        onToggleLike={() => onToggleLike(track.id)}
                        onAddToQueue={() => onAddToQueue(track)}
                        onStartRadio={() => onStartRadio(track)}
                        onSwapSource={() => onSwapSource(track)}
                        onExport={() => onExportTrack(track)}
                        onAddToPlaylist={(plId) => void onAddToPlaylist(plId, track)}
                      />
                    ))}
                  </div>
                )}

                {/* Made For You */}
                {libraryTracks.length > 0 && (
                  <div className="mt-8">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground">
                        <Sparkles className="h-4 w-4" style={{ color: "var(--music-accent)" }} />
                        Made For You
                      </h2>
                      <button
                        type="button"
                        onClick={() => void loadRecommendations()}
                        disabled={loadingRecs}
                        className="flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={cn("h-3 w-3", loadingRecs && "animate-spin")} />
                        <span>{recommended.length > 0 ? "Refresh" : "Generate Mix"}</span>
                      </button>
                    </div>

                    {recommended.length > 0 ? (
                      <div className="animate-view-enter flex flex-col gap-1">
                        {recommended.map((track, idx) => (
                          <TrackRow
                            key={track.id}
                            index={idx}
                            track={track}
                            isActive={track.id === currentTrack?.id}
                            playlists={playlists}
                            onPlay={() => onPlayTrack(track, recommended.slice(idx + 1))}
                            onToggleLike={() => onToggleLike(track.id)}
                            onAddToQueue={() => onAddToQueue(track)}
                            onStartRadio={() => onStartRadio(track)}
                            onSwapSource={() => onSwapSource(track)}
                            onExport={() => onExportTrack(track)}
                            onAddToPlaylist={(plId) => void onAddToPlaylist(plId, track)}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
                        Click <strong>Generate Mix</strong> to discover songs tailored to your taste.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
