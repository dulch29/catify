export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string | null;
  durationMs: number;
  sourceType: string;
  sourceId: string;
  artworkUrl?: string | null;
  codec?: string | null;
  bitrateKbps?: number | null;
  sampleRateHz?: number | null;
  cachedPath?: string | null;
  liked: boolean;
  playCount: number;
  createdAt: string;
  lastPlayedAt?: string | null;
}

export interface SearchResult {
  id: string;
  title: string;
  artist: string;
  album?: string | null;
  durationMs: number;
  sourceType: string;
  sourceId: string;
  artworkUrl?: string | null;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string | null;
  sourceUrl?: string | null;
  artworkUrl?: string | null;
  trackCount: number;
  createdAt: string;
}

export type PlaybackStatus = "idle" | "loading" | "playing" | "paused" | "error";

export interface PlaybackState {
  status: PlaybackStatus;
  trackId: string | null;
  positionMs: number;
  durationMs: number;
  volume: number;
  codec?: string | null;
  sampleRateHz?: number | null;
  error?: string | null;
}

export interface BinaryInfo {
  found: boolean;
  path?: string | null;
  version?: string | null;
  managed: boolean;
}

export interface SidecarStatus {
  ytdlp: BinaryInfo;
  ffmpeg: BinaryInfo;
  binDir: string;
  cacheDir: string;
  exportsDir: string;
  dbPath: string;
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsData {
  synced: LyricLine[];
  plain?: string | null;
  instrumental: boolean;
}

export interface CacheStats {
  totalBytes: number;
  fileCount: number;
  maxMb: number;
}

export type ExportFormat = "mp3" | "opus" | "flac" | "m4a";

export interface ExportResult {
  outputPath: string;
  lyricsPath?: string | null;
  format: string;
}

export interface ExportProgress {
  current: number;
  total: number;
  trackTitle: string;
  status: string;
}

export interface SpotifyImportResult {
  playlist?: Playlist | null;
  tracks: Track[];
  matchedCount: number;
}

export interface ImportResult {
  source: string;
  playlist?: Playlist | null;
  tracks: Track[];
  importedCount: number;
}

export interface EqSettings {
  enabled: boolean;
  preset: string;
  bandsDb: number[];
}

export interface DspSettings {
  eq: EqSettings;
  crossfadeSec: number;
  normalizeLoudness: boolean;
}

export interface DiscordRpcStatus {
  enabled: boolean;
  connected: boolean;
  clientId: string;
  message: string;
}

export type ActiveView =
  | { kind: "home" }
  | { kind: "library" }
  | { kind: "liked" }
  | { kind: "playlist"; playlistId: string }
  | { kind: "settings" };

export function searchResultToTrack(r: SearchResult): Track {
  return {
    id: r.id,
    title: r.title,
    artist: r.artist,
    album: r.album ?? null,
    durationMs: r.durationMs,
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    artworkUrl: r.artworkUrl ?? null,
    codec: null,
    bitrateKbps: null,
    sampleRateHz: null,
    cachedPath: null,
    liked: false,
    playCount: 0,
    createdAt: "",
    lastPlayedAt: null,
  };
}
