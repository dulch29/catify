import { useEffect, useState } from "react";
import { Download, Loader2, Moon, RefreshCw, Sun, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type {
  CacheStats,
  DiscordRpcStatus,
  DspSettings,
  SidecarStatus,
} from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";
import { SpectrumVisualizer } from "@/components/SpectrumVisualizer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface SettingsViewProps {
  theme: "dark" | "light";
  onToggleTheme: (next: "dark" | "light") => void;
  dsp: DspSettings;
  onUpdateDsp: (next: DspSettings) => void;
  autoRadio: boolean;
  onToggleAutoRadio: (enabled: boolean) => void;
  sidecarStatus: SidecarStatus | null;
  onRefreshStatus: () => Promise<void>;
}

type SettingsTab = "general" | "audio" | "advanced";

const CACHE_LIMIT_OPTIONS = [256, 512, 1024, 2048, 5120];
const BAND_LABELS = ["32", "64", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];
const PRESETS: Record<string, { label: string; bands: number[] }> = {
  flat: { label: "Flat", bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bass: { label: "Bass Boost", bands: [6, 5.5, 4, 2, 0, 0, 0, 0, 1, 1.5] },
  vocal: { label: "Vocal Clarity", bands: [-2, -1, 0, 1.5, 3, 4, 3.5, 2, 0, -1] },
  warm: { label: "Studio Warm", bands: [2.5, 2, 1.5, 0.5, 0, -0.5, 0, 1, 1.5, 2] },
  electronic: { label: "Electronic", bands: [5, 4.5, 1.5, 0, -1.5, 1.5, 0.5, 2, 4, 4.5] },
  acoustic: { label: "Acoustic", bands: [3, 2, 1, 0.5, 1, 1, 2, 2.5, 3, 2] },
  night: { label: "Late Night", bands: [-2, -1, 1, 2, 2, 1, 0, -1, -2, -3] },
};
const CROSSFADE_OPTIONS = [0, 2, 4, 6, 8];

export function SettingsView({
  theme,
  onToggleTheme,
  dsp,
  onUpdateDsp,
  autoRadio,
  onToggleAutoRadio,
  sidecarStatus,
  onRefreshStatus,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>("general");
  const [updatingYtdlp, setUpdatingYtdlp] = useState(false);
  const [installingFfmpeg, setInstallingFfmpeg] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [cacheStats, setCacheStats] = useState<CacheStats | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [exportDir, setExportDir] = useState("");
  const [savedExport, setSavedExport] = useState(false);

  const [discordStatus, setDiscordStatus] = useState<DiscordRpcStatus | null>(null);
  const [discordClientId, setDiscordClientId] = useState("");
  const [discordEnabled, setDiscordEnabled] = useState(false);

  useEffect(() => {
    void api.getCacheStats().then(setCacheStats).catch(() => {});
    void api
      .getDiscordStatus()
      .then((s) => {
        setDiscordStatus(s);
        setDiscordEnabled(s.enabled);
        setDiscordClientId(s.clientId);
      })
      .catch(() => {});
    void api
      .getSetting("discord_rpc_enabled")
      .then((v) => {
        if (v === "true") setDiscordEnabled(true);
      })
      .catch(() => {});
    void api
      .getSetting("discord_rpc_client_id")
      .then((v) => {
        if (v) setDiscordClientId(v);
      })
      .catch(() => {});
    void api
      .getSetting("export_dir")
      .then((val) => {
        if (val) setExportDir(val);
        else if (sidecarStatus?.exportsDir) setExportDir(sidecarStatus.exportsDir);
      })
      .catch(() => {});
  }, [sidecarStatus?.exportsDir]);

  const handleUpdateYtdlp = async () => {
    setUpdatingYtdlp(true);
    setMessage(null);
    setError(null);
    try {
      const info = await api.updateYtdlp();
      setMessage(`yt-dlp updated to ${info.version ?? "latest"}`);
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUpdatingYtdlp(false);
    }
  };

  const handleInstallFfmpeg = async () => {
    setInstallingFfmpeg(true);
    setMessage(null);
    setError(null);
    try {
      const info = await api.installFfmpeg();
      setMessage(`ffmpeg installed (${info.version ?? "ready"})`);
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingFfmpeg(false);
    }
  };

  const handleSetCacheLimit = async (mb: number) => {
    try {
      const stats = await api.setCacheLimitMb(mb);
      setCacheStats(stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const stats = await api.clearCache();
      setCacheStats(stats);
      setMessage("Audio cache cleared.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setClearingCache(false);
    }
  };

  const handleSaveExportDir = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.setSetting("export_dir", exportDir.trim());
      setSavedExport(true);
      setTimeout(() => setSavedExport(false), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveDiscord = async (enabled: boolean, clientId: string) => {
    try {
      const s = await api.setDiscordRpc(enabled, clientId);
      setDiscordStatus(s);
      setDiscordEnabled(s.enabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handlePreset = (key: string) => {
    const preset = PRESETS[key];
    if (!preset) return;
    onUpdateDsp({
      ...dsp,
      eq: { enabled: true, preset: key, bandsDb: [...preset.bands] },
    });
  };

  const handleBandChange = (idx: number, val: number) => {
    const nextBands = [...dsp.eq.bandsDb];
    nextBands[idx] = val;
    onUpdateDsp({
      ...dsp,
      eq: { enabled: true, preset: "custom", bandsDb: nextBands },
    });
  };

  const usedPct = cacheStats
    ? Math.min(
        100,
        (cacheStats.totalBytes / Math.max(cacheStats.maxMb * 1024 * 1024, 1)) * 100
      )
    : 0;

  return (
    <section className="flex h-full flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-7">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Settings
        </h1>
        <div
          className="liquid-pill inline-grid grid-cols-3 rounded-lg border border-border p-0.5"
          role="tablist"
          aria-label="Settings sections"
        >
          {(
            [
              ["general", "General"],
              ["audio", "Audio & EQ"],
              ["advanced", "Advanced"],
            ] as [SettingsTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                tab === id
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="studio-scroll flex-1 overflow-y-auto px-4 py-5 pb-36 sm:px-7 sm:py-6 lg:pb-8">
        <div key={tab} className="animate-view-enter flex max-w-2xl flex-col gap-5">
          {tab === "general" && (
            <>
              <Card className="liquid-glass rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-medium text-foreground">Theme</h2>
                    <p className="text-xs text-muted-foreground">
                      Dark studio glass or light frosted surface
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant={theme === "dark" ? "brand" : "secondary"}
                      size="sm"
                      onClick={() => onToggleTheme("dark")}
                    >
                      <Moon className="h-3.5 w-3.5" />
                      Dark
                    </Button>
                    <Button
                      variant={theme === "light" ? "brand" : "secondary"}
                      size="sm"
                      onClick={() => onToggleTheme("light")}
                    >
                      <Sun className="h-3.5 w-3.5" />
                      Light
                    </Button>
                  </div>
                </div>
              </Card>

              <Card className="liquid-glass rounded-xl p-4">
                <h2 className="text-sm font-medium text-foreground">
                  Export Folder
                </h2>
                <p className="mt-0.5 mb-3 text-xs text-muted-foreground">
                  Where exported tracks, playlists, and synced lyrics are saved
                </p>
                <form onSubmit={handleSaveExportDir} className="flex gap-2">
                  <Input
                    value={exportDir}
                    onChange={(e) => setExportDir(e.target.value)}
                    placeholder={sidecarStatus?.exportsDir ?? "Export path"}
                    className="font-mono text-xs"
                  />
                  <Button type="submit" variant="secondary" size="sm">
                    {savedExport ? "Saved" : "Save"}
                  </Button>
                </form>
              </Card>

              <Card className="liquid-glass rounded-xl p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-medium text-foreground">
                      Discord Rich Presence
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {discordStatus?.message ?? "Share what you're listening to on Discord"}
                    </p>
                  </div>
                  <Button
                    variant={discordEnabled ? "brand" : "secondary"}
                    size="sm"
                    onClick={() => void handleSaveDiscord(!discordEnabled, discordClientId)}
                  >
                    {discordEnabled ? "Enabled" : "Disabled"}
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Input
                    value={discordClientId}
                    onChange={(e) => setDiscordClientId(e.target.value)}
                    placeholder="Discord Application Client ID"
                    className="font-mono text-xs"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleSaveDiscord(discordEnabled, discordClientId)}
                  >
                    Apply
                  </Button>
                </div>
              </Card>
            </>
          )}

          {tab === "audio" && (
            <>
              <Card className="liquid-glass rounded-xl p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-medium text-foreground">
                    Live Spectrum
                  </h2>
                  <Button
                    variant={dsp.eq.enabled ? "brand" : "secondary"}
                    size="xs"
                    onClick={() =>
                      onUpdateDsp({
                        ...dsp,
                        eq: { ...dsp.eq, enabled: !dsp.eq.enabled },
                      })
                    }
                  >
                    {dsp.eq.enabled ? "EQ On" : "EQ Off"}
                  </Button>
                </div>
                <SpectrumVisualizer variant="stage" className="h-20" />
              </Card>

              <Card className="liquid-glass rounded-xl p-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-medium text-foreground">
                    Equalizer
                  </h2>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(PRESETS).map(([key, p]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handlePreset(key)}
                        className={cn(
                          "rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
                          dsp.eq.preset === key && dsp.eq.enabled
                            ? "border-brand/60 bg-brand/15 text-brand"
                            : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="studio-scroll overflow-x-auto pb-1">
                  <div className="grid min-w-[480px] grid-cols-10 gap-2 pt-2">
                    {BAND_LABELS.map((label, idx) => {
                      const db = dsp.eq.bandsDb[idx] ?? 0;
                      return (
                        <div key={label} className="flex flex-col items-center gap-2">
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {db > 0 ? `+${db.toFixed(1)}` : db.toFixed(1)}
                          </span>
                          <div className="relative flex h-32 w-8 items-center justify-center">
                            <input
                              type="range"
                              min={-12}
                              max={12}
                              step={0.5}
                              value={db}
                              aria-label={`${label} Hz gain`}
                              onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                              className="h-28 w-6 cursor-pointer accent-[#ff5500]"
                              style={{ writingMode: "vertical-lr", direction: "rtl" }}
                            />
                          </div>
                          <span className="text-xs font-medium text-foreground tabular-nums">
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </Card>

              <Card className="liquid-glass divide-y divide-border rounded-xl p-0">
                <div className="flex items-center justify-between p-4">
                  <div>
                    <h3 className="text-sm font-medium text-foreground">
                      Loudness Normalization
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Keep track volumes balanced automatically
                    </p>
                  </div>
                  <Button
                    variant={dsp.normalizeLoudness ? "brand" : "secondary"}
                    size="sm"
                    onClick={() =>
                      onUpdateDsp({ ...dsp, normalizeLoudness: !dsp.normalizeLoudness })
                    }
                  >
                    {dsp.normalizeLoudness ? "On" : "Off"}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <h3 className="text-sm font-medium text-foreground">
                      Crossfade
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Smooth fade transitions between songs
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {CROSSFADE_OPTIONS.map((sec) => {
                      const active = Math.abs(dsp.crossfadeSec - sec) < 0.1;
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => onUpdateDsp({ ...dsp, crossfadeSec: sec })}
                          className={cn(
                            "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors cursor-pointer",
                            active
                              ? "border-brand/60 bg-brand/15 text-brand"
                              : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {sec === 0 ? "Off" : `${sec}s`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between p-4">
                  <div>
                    <h3 className="text-sm font-medium text-foreground">
                      Autoplay Similar Songs
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Keep music going when your queue finishes
                    </p>
                  </div>
                  <Button
                    variant={autoRadio ? "brand" : "secondary"}
                    size="sm"
                    onClick={() => onToggleAutoRadio(!autoRadio)}
                  >
                    {autoRadio ? "On" : "Off"}
                  </Button>
                </div>
              </Card>
            </>
          )}

          {tab === "advanced" && (
            <>
              <Card className="liquid-glass rounded-xl p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-medium text-foreground">
                      Audio Cache
                    </h2>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {cacheStats
                        ? `${formatBytes(cacheStats.totalBytes)} used · limit ${
                            cacheStats.maxMb >= 1024
                              ? `${cacheStats.maxMb / 1024} GB`
                              : `${cacheStats.maxMb} MB`
                          }`
                        : "Calculating..."}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleClearCache}
                    disabled={clearingCache}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </Button>
                </div>

                <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full bg-brand transition-all duration-300"
                    style={{ width: `${usedPct}%` }}
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {CACHE_LIMIT_OPTIONS.map((mb) => {
                    const active = cacheStats?.maxMb === mb;
                    return (
                      <button
                        key={mb}
                        type="button"
                        onClick={() => handleSetCacheLimit(mb)}
                        className={cn(
                          "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors cursor-pointer",
                          active
                            ? "border-brand/60 bg-brand/15 text-brand"
                            : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`}
                      </button>
                    );
                  })}
                </div>
              </Card>

              <Card className="liquid-glass rounded-xl p-4">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-medium text-foreground">
                    Media Components
                  </h2>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onRefreshStatus()}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleInstallFfmpeg}
                      disabled={installingFfmpeg}
                    >
                      {installingFfmpeg ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {installingFfmpeg ? "Installing..." : "Install ffmpeg"}
                    </Button>
                    <Button
                      variant="brand"
                      size="sm"
                      onClick={handleUpdateYtdlp}
                      disabled={updatingYtdlp}
                    >
                      {updatingYtdlp && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      Update yt-dlp
                    </Button>
                  </div>
                </div>

                {message && (
                  <div className="mb-3 rounded border border-success/20 bg-success/10 px-3 py-2 text-xs text-success">
                    {message}
                  </div>
                )}
                {error && (
                  <div className="mb-3 rounded border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {error}
                  </div>
                )}

                <div className="divide-y divide-border rounded-lg border border-border">
                  <div className="flex items-center justify-between gap-4 p-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        yt-dlp
                      </span>
                      <Badge variant={sidecarStatus?.ytdlp.found ? "success" : "warning"}>
                        {sidecarStatus?.ytdlp.found ? "Ready" : "Missing"}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {sidecarStatus?.ytdlp.version ?? "—"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 p-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-foreground">
                        ffmpeg
                      </span>
                      <Badge variant={sidecarStatus?.ffmpeg.found ? "success" : "warning"}>
                        {sidecarStatus?.ffmpeg.found ? "Ready" : "Missing"}
                      </Badge>
                    </div>
                    <span className="max-w-[200px] truncate text-xs text-muted-foreground tabular-nums">
                      {sidecarStatus?.ffmpeg.version ?? "—"}
                    </span>
                  </div>
                </div>
              </Card>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
