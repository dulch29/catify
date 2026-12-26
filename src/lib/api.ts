import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  BinaryInfo,
  CacheStats,
  DiscordRpcStatus,
  DspSettings,
  ExportFormat,
  ExportProgress,
  ExportResult,
  ImportResult,
  LyricsData,
  PlaybackState,
  Playlist,
  SearchResult,
  SidecarStatus,
  SpotifyImportResult,
  Track,
} from "./types";

export const api = {
  getSidecarStatus: () => invoke<SidecarStatus>("get_sidecar_status"),
  updateYtdlp: () => invoke<BinaryInfo>("update_ytdlp"),
  installFfmpeg: () => invoke<BinaryInfo>("install_ffmpeg"),
  getCacheStats: () => invoke<CacheStats>("get_cache_stats"),
  setCacheLimitMb: (maxMb: number) =>
    invoke<CacheStats>("set_cache_limit_mb", { maxMb }),
  clearCache: () => invoke<CacheStats>("clear_cache"),
  searchTracks: (query: string, limit = 20) =>
    invoke<SearchResult[]>("search_tracks", { query, limit }),
  playTrack: (track: Track) => invoke<Track>("play_track", { track }),
  playbackToggle: () => invoke<void>("playback_toggle"),
  playbackSeek: (positionMs: number) =>
    invoke<void>("playback_seek", { positionMs }),
  playbackSetVolume: (volume: number) =>
    invoke<void>("playback_set_volume", { volume }),
  playbackGetState: () => invoke<PlaybackState>("playback_get_state"),
  listLibraryTracks: (likedOnly = false) =>
    invoke<Track[]>("list_library_tracks", { likedOnly }),
  toggleLikeTrack: (trackId: string) =>
    invoke<boolean>("toggle_like_track", { trackId }),
  listPlaylists: () => invoke<Playlist[]>("list_playlists"),
  createPlaylist: (name: string, description?: string) =>
    invoke<Playlist>("create_playlist", { name, description }),
  addTrackToPlaylist: (playlistId: string, track: Track) =>
    invoke<void>("add_track_to_playlist", { playlistId, track }),
  getPlaylistTracks: (playlistId: string) =>
    invoke<Track[]>("get_playlist_tracks", { playlistId }),
  getSetting: (key: string) => invoke<string | null>("get_setting", { key }),
  setSetting: (key: string, value: string) =>
    invoke<void>("set_setting", { key, value }),
  importSpotifyUrl: (url: string) =>
    invoke<SpotifyImportResult>("import_spotify_url", { url }),
  findAlternativeSources: (trackId: string) =>
    invoke<SearchResult[]>("find_alternative_sources", { trackId }),
  swapTrackSource: (
    trackId: string,
    newSourceId: string,
    newArtworkUrl?: string | null
  ) =>
    invoke<Track>("swap_track_source", {
      trackId,
      newSourceId,
      newArtworkUrl: newArtworkUrl ?? null,
    }),
  fetchLyrics: (trackId: string) =>
    invoke<LyricsData>("fetch_lyrics", { trackId }),
  exportTrack: (trackId: string, format: ExportFormat) =>
    invoke<ExportResult>("export_track", { trackId, format }),
  exportPlaylist: (playlistId: string, format: ExportFormat) =>
    invoke<ExportResult[]>("export_playlist", { playlistId, format }),

  onPlaybackState: (handler: (state: PlaybackState) => void): Promise<UnlistenFn> =>
    listen<PlaybackState>("catify://playback-state", (e) => handler(e.payload)),

  onTrackEnded: (handler: (trackId: string) => void): Promise<UnlistenFn> =>
    listen<string>("catify://track-ended", (e) => handler(e.payload)),

  onExportProgress: (
    handler: (progress: ExportProgress) => void
  ): Promise<UnlistenFn> =>
    listen<ExportProgress>("catify://export-progress", (e) => handler(e.payload)),

  importMediaUrl: (url: string) =>
    invoke<ImportResult>("import_media_url", { url }),
  importSpotifyCsv: (playlistName: string, csvText: string) =>
    invoke<ImportResult>("import_spotify_csv", { playlistName, csvText }),
  startSongRadio: (trackId: string, limit = 15) =>
    invoke<Track[]>("start_song_radio", { trackId, limit }),
  getDspSettings: () => invoke<DspSettings>("get_dsp_settings"),
  updateDspSettings: (settings: DspSettings) =>
    invoke<DspSettings>("update_dsp_settings", { settings }),
  onAudioSpectrum: (
    handler: (bars: number[]) => void
  ): Promise<UnlistenFn> =>
    listen<number[]>("catify://audio-spectrum", (e) => handler(e.payload)),

  getCurrentTrack: () => invoke<Track | null>("get_current_track"),
  toggleMiniPlayer: () => invoke<boolean>("toggle_mini_player"),
  showMainWindow: () => invoke<void>("show_main_window"),
  getDiscordStatus: () => invoke<DiscordRpcStatus>("get_discord_status"),
  setDiscordRpc: (enabled: boolean, clientId: string) =>
    invoke<DiscordRpcStatus>("set_discord_rpc", { enabled, clientId }),
  getMvStreamUrl: (trackId: string) =>
    invoke<string | null>("get_mv_stream_url", { trackId }),
  getRecommendations: (limit = 10) =>
    invoke<Track[]>("get_recommendations", { limit }),
  onCurrentTrack: (
    handler: (track: Track) => void
  ): Promise<UnlistenFn> =>
    listen<Track>("catify://current-track", (e) => handler(e.payload)),
  onTrayNext: (handler: () => void): Promise<UnlistenFn> =>
    listen<void>("catify://tray-next", () => handler()),
  onMediaPrev: (handler: () => void): Promise<UnlistenFn> =>
    listen<void>("catify://media-prev", () => handler()),
};
