import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import {
  applyMusicTheme,
  DEFAULT_MUSIC_THEME,
  extractMusicTheme,
} from "@/lib/themeEngine";
import type {
  ActiveView,
  DspSettings,
  ImportResult,
  PlaybackState,
  Playlist,
  SidecarStatus,
  Track,
} from "@/lib/types";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { AppleMusicStage } from "@/components/AppleMusicStage";
import { CommandPalette } from "@/components/CommandPalette";
import { ExportModal, type ExportTarget } from "@/components/ExportModal";
import { ImportModal } from "@/components/ImportModal";
import { MobileMiniBar } from "@/components/MobileMiniBar";
import { MobileTabBar } from "@/components/MobileTabBar";
import { PlayerCard } from "@/components/PlayerCard";
import { Sidebar } from "@/components/Sidebar";
import { SwapSourceModal } from "@/components/SwapSourceModal";
import { TitleBar } from "@/components/TitleBar";
import { HomeView } from "@/views/HomeView";
import { LibraryView } from "@/views/LibraryView";
import { PlaylistView } from "@/views/PlaylistView";
import { SettingsView } from "@/views/SettingsView";

const INITIAL_PLAYBACK: PlaybackState = {
  status: "idle",
  trackId: null,
  positionMs: 0,
  durationMs: 0,
  volume: 0.8,
};

const INITIAL_DSP: DspSettings = {
  eq: {
    enabled: false,
    preset: "flat",
    bandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  crossfadeSec: 0,
  normalizeLoudness: false,
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>({ kind: "home" });
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [sidecarStatus, setSidecarStatus] = useState<SidecarStatus | null>(null);
  const [libraryTracks, setLibraryTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [playlistRefreshKey, setPlaylistRefreshKey] = useState(0);

  const [playback, setPlayback] = useState<PlaybackState>(INITIAL_PLAYBACK);
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [history, setHistory] = useState<Track[]>([]);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [lyricsStageOpen, setLyricsStageOpen] = useState(false);

  const [dsp, setDsp] = useState<DspSettings>(INITIAL_DSP);
  const [autoRadio, setAutoRadio] = useState(true);
  const [mvEnabled, setMvEnabled] = useState(true);
  const [mvStreamUrl, setMvStreamUrl] = useState<string | null>(null);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [swapTarget, setSwapTarget] = useState<Track | null>(null);
  const [exportTarget, setExportTarget] = useState<ExportTarget | null>(null);

  const queueRef = useRef<Track[]>(queue);
  queueRef.current = queue;
  const currentTrackRef = useRef<Track | null>(currentTrack);
  currentTrackRef.current = currentTrack;
  const autoRadioRef = useRef(autoRadio);
  autoRadioRef.current = autoRadio;
  const shuffleRef = useRef(shuffle);
  shuffleRef.current = shuffle;
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;

  // Dynamic music-reactive theme extraction whenever the active track changes
  useEffect(() => {
    if (!currentTrack) {
      applyMusicTheme(DEFAULT_MUSIC_THEME);
      return;
    }
    let cancelled = false;
    extractMusicTheme(currentTrack.artworkUrl, currentTrack.id).then(
      (musicTheme) => {
        if (!cancelled) applyMusicTheme(musicTheme);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.artworkUrl]);

  // Spotify Canvas-style MV stream resolver (non-blocking)
  useEffect(() => {
    if (!currentTrack || !mvEnabled) {
      setMvStreamUrl(null);
      return;
    }
    let cancelled = false;
    setMvStreamUrl(null);
    api
      .getMvStreamUrl(currentTrack.id)
      .then((url) => {
        if (!cancelled) setMvStreamUrl(url);
      })
      .catch(() => {
        if (!cancelled) setMvStreamUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, mvEnabled]);

  const refreshLibrary = useCallback(async () => {
    try {
      const tracks = await api.listLibraryTracks(false);
      setLibraryTracks(tracks);
    } catch (err) {
      console.error("Failed to load library:", err);
    }
  }, []);

  const refreshPlaylists = useCallback(async () => {
    try {
      const list = await api.listPlaylists();
      setPlaylists(list);
    } catch (err) {
      console.error("Failed to load playlists:", err);
    }
  }, []);

  const refreshSidecarStatus = useCallback(async () => {
    try {
      const status = await api.getSidecarStatus();
      setSidecarStatus(status);
    } catch (err) {
      console.error("Failed to fetch sidecar status:", err);
    }
  }, []);

  const playTrack = useCallback(
    async (track: Track, queueContext?: Track[]) => {
      if (currentTrackRef.current && currentTrackRef.current.id !== track.id) {
        const prev = currentTrackRef.current;
        setHistory((h) => [prev, ...h.slice(0, 49)]);
      }
      if (queueContext) {
        setQueue(queueContext);
      }
      setCurrentTrack(track);
      try {
        const updated = await api.playTrack(track);
        setCurrentTrack(updated);
        await refreshLibrary();
      } catch (err) {
        console.error("Playback failed:", err);
      }
    },
    [refreshLibrary]
  );

  const handleStartRadio = useCallback(async (track: Track) => {
    try {
      const radioTracks = await api.startSongRadio(track.id, 15);
      if (radioTracks.length > 0) {
        setQueue(radioTracks);
      }
    } catch (err) {
      console.error("Failed to start Song Radio:", err);
    }
  }, []);

  const handleNext = useCallback(
    async (endedTrackId?: string) => {
      if (repeatRef.current && currentTrackRef.current && endedTrackId) {
        void api.playbackSeek(0);
        return;
      }

      const q = queueRef.current;
      if (q.length > 0) {
        if (shuffleRef.current && q.length > 1) {
          const pick = Math.floor(Math.random() * q.length);
          const next = q[pick];
          setQueue(q.filter((_, i) => i !== pick));
          void playTrack(next);
          return;
        }
        const [next, ...rest] = q;
        setQueue(rest);
        void playTrack(next);
        return;
      }

      const seedId = endedTrackId ?? currentTrackRef.current?.id;
      if (autoRadioRef.current && seedId) {
        try {
          const radioTracks = await api.startSongRadio(seedId, 12);
          if (radioTracks.length > 0) {
            const [first, ...rest] = radioTracks;
            setQueue(rest);
            void playTrack(first);
          }
        } catch (err) {
          console.error("Auto-Radio failed:", err);
        }
      }
    },
    [playTrack]
  );

  const handlePrev = useCallback(() => {
    if (playback.positionMs > 3000 || history.length === 0) {
      void api.playbackSeek(0);
      return;
    }
    const [prev, ...rest] = history;
    setHistory(rest);
    if (currentTrack) {
      setQueue((q) => [currentTrack, ...q]);
    }
    setCurrentTrack(prev);
    void api.playTrack(prev).then((updated) => {
      setCurrentTrack(updated);
      void refreshLibrary();
    });
  }, [currentTrack, history, playback.positionMs, refreshLibrary]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    void refreshSidecarStatus();
    void refreshLibrary();
    void refreshPlaylists();
    void api.playbackGetState().then(setPlayback).catch(() => {});
    void api.getDspSettings().then(setDsp).catch(() => {});
    void api
      .getSetting("theme")
      .then((val) => {
        if (val === "light" || val === "dark") setTheme(val);
      })
      .catch(() => {});
    void api
      .getSetting("auto_radio")
      .then((val) => {
        if (val === "false") setAutoRadio(false);
      })
      .catch(() => {});
    void api
      .getSetting("mv_bg_enabled")
      .then((val) => {
        if (val === "false") setMvEnabled(false);
      })
      .catch(() => {});

    let unlistenState: (() => void) | undefined;
    let unlistenEnded: (() => void) | undefined;
    let unlistenTrayNext: (() => void) | undefined;
    let unlistenMediaPrev: (() => void) | undefined;

    api.onPlaybackState((state) => setPlayback(state)).then((fn) => {
      unlistenState = fn;
    });
    api.onTrackEnded((endedId) => void handleNext(endedId)).then((fn) => {
      unlistenEnded = fn;
    });
    api.onTrayNext(() => void handleNext()).then((fn) => {
      unlistenTrayNext = fn;
    });
    api.onMediaPrev(() => handlePrev()).then((fn) => {
      unlistenMediaPrev = fn;
    });

    return () => {
      unlistenState?.();
      unlistenEnded?.();
      unlistenTrayNext?.();
      unlistenMediaPrev?.();
    };
  }, [handleNext, refreshLibrary, refreshPlaylists, refreshSidecarStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }

      if (e.key === "Escape" && lyricsStageOpen) {
        setLyricsStageOpen(false);
        return;
      }

      if (
        e.code === "Space" &&
        !paletteOpen &&
        !importModalOpen &&
        !swapTarget &&
        !exportTarget
      ) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName.toLowerCase();
        if (tag === "input" || tag === "textarea" || target?.isContentEditable) {
          return;
        }
        if (currentTrackRef.current) {
          e.preventDefault();
          void api.playbackToggle();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, importModalOpen, swapTarget, exportTarget, lyricsStageOpen]);

  const handleToggleLike = async (trackId: string) => {
    try {
      const liked = await api.toggleLikeTrack(trackId);
      setLibraryTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, liked } : t))
      );
      setCurrentTrack((cur) =>
        cur && cur.id === trackId ? { ...cur, liked } : cur
      );
    } catch (err) {
      console.error("Failed to toggle like:", err);
    }
  };

  const handleCreatePlaylist = async (name: string) => {
    try {
      const pl = await api.createPlaylist(name);
      await refreshPlaylists();
      setActiveView({ kind: "playlist", playlistId: pl.id });
    } catch (err) {
      console.error("Failed to create playlist:", err);
    }
  };

  const handleAddToPlaylist = async (playlistId: string, track: Track) => {
    try {
      await api.addTrackToPlaylist(playlistId, track);
      await refreshPlaylists();
      await refreshLibrary();
      setPlaylistRefreshKey((k) => k + 1);
    } catch (err) {
      console.error("Failed to add track to playlist:", err);
    }
  };

  const handleImported = async (result: ImportResult) => {
    await refreshLibrary();
    await refreshPlaylists();
    setPlaylistRefreshKey((k) => k + 1);
    if (result.playlist) {
      setActiveView({ kind: "playlist", playlistId: result.playlist.id });
    } else if (result.tracks.length > 0) {
      void playTrack(result.tracks[0]);
    }
  };

  const handleSourceSwapped = async (updated: Track) => {
    await refreshLibrary();
    setPlaylistRefreshKey((k) => k + 1);
    if (currentTrack?.id === updated.id) {
      setCurrentTrack(updated);
      void playTrack(updated);
    }
  };

  const handleUpdateDsp = (next: DspSettings) => {
    setDsp(next);
    void api.updateDspSettings(next).catch(console.error);
  };

  const handleToggleAutoRadio = (enabled: boolean) => {
    setAutoRadio(enabled);
    void api.setSetting("auto_radio", String(enabled)).catch(() => {});
  };

  const handleToggleMv = () => {
    setMvEnabled((prev) => {
      const next = !prev;
      void api.setSetting("mv_bg_enabled", String(next)).catch(() => {});
      return next;
    });
  };

  const handleToggleTheme = (next: "dark" | "light") => {
    setTheme(next);
    void api.setSetting("theme", next).catch(() => {});
  };

  const handleAddToQueue = (track: Track) => {
    setQueue((q) => [...q, track]);
  };

  const likedTracks = libraryTracks.filter((t) => t.liked);
  const activePlaylist =
    activeView.kind === "playlist"
      ? playlists.find((p) => p.id === activeView.playlistId) ?? null
      : null;
  const viewKey =
    activeView.kind === "playlist"
      ? `playlist-${activeView.playlistId}`
      : activeView.kind;

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <AmbientBackdrop
        artworkUrl={currentTrack?.artworkUrl}
        videoUrl={mvStreamUrl}
        showVideo={mvEnabled}
        active={playback.status === "playing"}
        immersive={lyricsStageOpen}
      />

      <TitleBar immersive={lyricsStageOpen} />

      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
      {lyricsStageOpen ? (
        <AppleMusicStage
          currentTrack={currentTrack}
          playback={playback}
          queue={queue}
          shuffle={shuffle}
          repeat={repeat}
          onBackToLibrary={() => setLyricsStageOpen(false)}
          onOpenSearch={() => setPaletteOpen(true)}
          onToggleMiniPlayer={() => void api.toggleMiniPlayer()}
          onToggleShuffle={() => setShuffle((v) => !v)}
          onToggleRepeat={() => setRepeat((v) => !v)}
          onTogglePlay={() => void api.playbackToggle()}
          onPrev={handlePrev}
          onNext={() => void handleNext()}
          onSeek={(ms) => void api.playbackSeek(ms)}
          onVolumeChange={(vol) => {
            setPlayback((p) => ({ ...p, volume: vol }));
            void api.playbackSetVolume(vol);
          }}
          onToggleLike={handleToggleLike}
          onPlayFromQueue={(track, idx) => {
            const remaining = queue.slice(idx + 1);
            void playTrack(track, remaining);
          }}
          onRemoveFromQueue={(idx) =>
            setQueue((q) => q.filter((_, i) => i !== idx))
          }
          onSwapSource={() => {
            if (currentTrack) setSwapTarget(currentTrack);
          }}
          onStartRadio={() => {
            if (currentTrack) void handleStartRadio(currentTrack);
          }}
          onExportCurrent={() => {
            if (currentTrack) {
              setExportTarget({ kind: "track", track: currentTrack });
            }
          }}
          mvEnabled={mvEnabled}
          onToggleMv={handleToggleMv}
        />
      ) : (
        <>
          <Sidebar
            activeView={activeView}
            onSelectView={(v) => {
              setLyricsStageOpen(false);
              setActiveView(v);
            }}
            playlists={playlists}
            onCreatePlaylist={handleCreatePlaylist}
            onOpenImport={() => setImportModalOpen(true)}
            onOpenNowPlaying={() => setLyricsStageOpen(true)}
            isPlaying={playback.status === "playing"}
          />

          <main className="relative z-10 min-w-0 flex-1 overflow-hidden">
            <div key={viewKey} className="h-full w-full animate-view-enter">
            {activeView.kind === "home" && (
              <HomeView
                libraryTracks={libraryTracks}
                playlists={playlists}
                currentTrack={currentTrack}
                onPlayTrack={playTrack}
                onToggleLike={handleToggleLike}
                onAddToQueue={handleAddToQueue}
                onAddToPlaylist={handleAddToPlaylist}
                onStartRadio={handleStartRadio}
                onSwapSource={(t) => setSwapTarget(t)}
                onExportTrack={(t) => setExportTarget({ kind: "track", track: t })}
                onOpenPlaylist={(playlistId) =>
                  setActiveView({ kind: "playlist", playlistId })
                }
                onOpenImport={() => setImportModalOpen(true)}
              />
            )}

            {activeView.kind === "library" && (
              <LibraryView
                title="Recently Played"
                subtitle={`${libraryTracks.length} ${
                  libraryTracks.length === 1 ? "track" : "tracks"
                }`}
                tracks={libraryTracks}
                currentTrackId={currentTrack?.id ?? null}
                playlists={playlists}
                onPlayTrack={playTrack}
                onToggleLike={handleToggleLike}
                onAddToQueue={handleAddToQueue}
                onAddToPlaylist={handleAddToPlaylist}
                onSwapSource={(t) => setSwapTarget(t)}
                onExportTrack={(t) => setExportTarget({ kind: "track", track: t })}
                onStartRadio={handleStartRadio}
              />
            )}

            {activeView.kind === "liked" && (
              <LibraryView
                title="Favourites"
                subtitle={`${likedTracks.length} ${
                  likedTracks.length === 1 ? "track" : "tracks"
                }`}
                tracks={likedTracks}
                currentTrackId={currentTrack?.id ?? null}
                playlists={playlists}
                onPlayTrack={playTrack}
                onToggleLike={handleToggleLike}
                onAddToQueue={handleAddToQueue}
                onAddToPlaylist={handleAddToPlaylist}
                onSwapSource={(t) => setSwapTarget(t)}
                onExportTrack={(t) => setExportTarget({ kind: "track", track: t })}
                onStartRadio={handleStartRadio}
              />
            )}

            {activeView.kind === "playlist" && activePlaylist && (
              <PlaylistView
                playlist={activePlaylist}
                playlists={playlists}
                currentTrackId={currentTrack?.id ?? null}
                refreshKey={playlistRefreshKey}
                onPlayTrack={playTrack}
                onToggleLike={handleToggleLike}
                onAddToQueue={handleAddToQueue}
                onAddToPlaylist={handleAddToPlaylist}
                onSwapSource={(t) => setSwapTarget(t)}
                onExportTrack={(t) => setExportTarget({ kind: "track", track: t })}
                onExportPlaylist={(pl) =>
                  setExportTarget({ kind: "playlist", playlist: pl })
                }
                onStartRadio={handleStartRadio}
              />
            )}

            {activeView.kind === "settings" && (
              <SettingsView
                theme={theme}
                onToggleTheme={handleToggleTheme}
                dsp={dsp}
                onUpdateDsp={handleUpdateDsp}
                autoRadio={autoRadio}
                onToggleAutoRadio={handleToggleAutoRadio}
                sidecarStatus={sidecarStatus}
                onRefreshStatus={refreshSidecarStatus}
              />
            )}
            </div>
          </main>

          <PlayerCard
            currentTrack={currentTrack}
            playback={playback}
            queue={queue}
            shuffle={shuffle}
            repeat={repeat}
            onToggleShuffle={() => setShuffle((v) => !v)}
            onToggleRepeat={() => setRepeat((v) => !v)}
            onTogglePlay={() => void api.playbackToggle()}
            onPrev={handlePrev}
            onNext={() => void handleNext()}
            onSeek={(ms) => void api.playbackSeek(ms)}
            onVolumeChange={(vol) => {
              setPlayback((p) => ({ ...p, volume: vol }));
              void api.playbackSetVolume(vol);
            }}
            onToggleLike={handleToggleLike}
            onPlayFromQueue={(track, idx) => {
              const remaining = queue.slice(idx + 1);
              void playTrack(track, remaining);
            }}
            onRemoveFromQueue={(idx) =>
              setQueue((q) => q.filter((_, i) => i !== idx))
            }
            onClearQueue={() => setQueue([])}
            onOpenLyricsStage={() => setLyricsStageOpen(true)}
            onToggleMiniPlayer={() => void api.toggleMiniPlayer()}
            onSwapSource={() => {
              if (currentTrack) setSwapTarget(currentTrack);
            }}
            onStartRadio={() => {
              if (currentTrack) void handleStartRadio(currentTrack);
            }}
            onExportCurrent={() => {
              if (currentTrack) {
                setExportTarget({ kind: "track", track: currentTrack });
              }
            }}
            mvEnabled={mvEnabled}
            onToggleMv={handleToggleMv}
          />

          <MobileMiniBar
            currentTrack={currentTrack}
            playback={playback}
            onOpenStage={() => setLyricsStageOpen(true)}
            onTogglePlay={() => void api.playbackToggle()}
            onNext={() => void handleNext()}
          />

          <MobileTabBar
            activeView={activeView}
            onSelectView={(v) => {
              setLyricsStageOpen(false);
              setActiveView(v);
            }}
          />
        </>
      )}
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        libraryTracks={libraryTracks}
        onPlayTrack={(t) => void playTrack(t)}
        onNavigate={(v) => {
          setLyricsStageOpen(false);
          setActiveView(v);
        }}
      />

      <ImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={handleImported}
      />

      <SwapSourceModal
        track={swapTarget}
        onClose={() => setSwapTarget(null)}
        onSwapped={handleSourceSwapped}
      />

      <ExportModal
        target={exportTarget}
        onClose={() => setExportTarget(null)}
      />
    </div>
  );
}
