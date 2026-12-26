import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api } from "@/lib/api";
import type { Playlist, Track } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { LibraryView } from "./LibraryView";

interface PlaylistViewProps {
  playlist: Playlist;
  playlists: Playlist[];
  currentTrackId: string | null;
  refreshKey: number;
  onPlayTrack: (track: Track, queueContext?: Track[]) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onAddToPlaylist: (playlistId: string, track: Track) => Promise<void>;
  onSwapSource: (track: Track) => void;
  onExportTrack: (track: Track) => void;
  onExportPlaylist: (playlist: Playlist) => void;
  onStartRadio?: (track: Track) => void;
}

export function PlaylistView({
  playlist,
  playlists,
  currentTrackId,
  refreshKey,
  onPlayTrack,
  onToggleLike,
  onAddToQueue,
  onAddToPlaylist,
  onSwapSource,
  onExportTrack,
  onExportPlaylist,
  onStartRadio,
}: PlaylistViewProps) {
  const [tracks, setTracks] = useState<Track[]>([]);

  useEffect(() => {
    let cancelled = false;
    api
      .getPlaylistTracks(playlist.id)
      .then((data) => {
        if (!cancelled) setTracks(data);
      })
      .catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [playlist.id, refreshKey]);

  return (
    <LibraryView
      title={playlist.name}
      subtitle={`${tracks.length} ${tracks.length === 1 ? "track" : "tracks"}${
        playlist.sourceUrl ? " · Spotify import" : ""
      }`}
      tracks={tracks}
      currentTrackId={currentTrackId}
      playlists={playlists}
      onPlayTrack={onPlayTrack}
      onToggleLike={onToggleLike}
      onAddToQueue={onAddToQueue}
      onAddToPlaylist={onAddToPlaylist}
      onSwapSource={onSwapSource}
      onExportTrack={onExportTrack}
      onStartRadio={onStartRadio}
      headerAction={
        tracks.length > 0 ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onExportPlaylist(playlist)}
          >
            <Download className="h-3.5 w-3.5" />
            Export Playlist
          </Button>
        ) : undefined
      }
    />
  );
}
