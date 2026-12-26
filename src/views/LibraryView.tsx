import { Music2, Play } from "lucide-react";
import type { Playlist, Track } from "@/lib/types";
import { TrackRow } from "@/components/TrackRow";

interface LibraryViewProps {
  title: string;
  subtitle: string;
  tracks: Track[];
  currentTrackId: string | null;
  playlists: Playlist[];
  onPlayTrack: (track: Track, queueContext?: Track[]) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  onSwapSource: (track: Track) => void;
  onExportTrack: (track: Track) => void;
  onStartRadio?: (track: Track) => void;
  headerAction?: React.ReactNode;
}

export function LibraryView({
  title,
  subtitle,
  tracks,
  currentTrackId,
  playlists,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onSwapSource,
  onExportTrack,
  onStartRadio,
  headerAction,
}: LibraryViewProps) {
  return (
    <section className="flex h-full flex-col">
      <header className="flex items-center justify-between px-4 py-4 sm:px-7 sm:py-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {title}
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {headerAction}
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayTrack(tracks[0], tracks.slice(1))}
              className="flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold text-white transition-transform hover:scale-[1.02] cursor-pointer"
              style={{
                backgroundColor: "var(--music-accent)",
                boxShadow: "0 6px 20px rgba(var(--music-accent-rgb), 0.35)",
              }}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Play All
            </button>
          )}
        </div>
      </header>

      <div className="studio-scroll flex-1 overflow-y-auto px-3 pb-36 sm:px-5 lg:pb-8">
        {tracks.length === 0 ? (
          <div className="mx-2 flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-border text-center">
            <Music2 className="mb-2 h-6 w-6 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">No tracks yet</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Play songs from Explore/Search or import a playlist.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            {tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                index={idx}
                track={track}
                isActive={track.id === currentTrackId}
                playlists={playlists}
                onPlay={() => onPlayTrack(track, tracks.slice(idx + 1))}
                onToggleLike={() => onToggleLike(track.id)}
                onAddToQueue={() => onAddToQueue(track)}
                onStartRadio={onStartRadio ? () => onStartRadio(track) : undefined}
                onSwapSource={() => onSwapSource(track)}
                onExport={() => onExportTrack(track)}
                onAddToPlaylist={(plId) => void onAddToPlaylist(plId, track)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
