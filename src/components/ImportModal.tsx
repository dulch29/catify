import { useState } from "react";
import { FileSpreadsheet, Link2, Loader2, X } from "lucide-react";
import { api } from "@/lib/api";
import type { ImportResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (result: ImportResult) => void;
}

type Tab = "url" | "csv";

function detectSource(url: string): "spotify" | "youtube" | null {
  const lower = url.toLowerCase();
  if (lower.includes("open.spotify.com") || lower.startsWith("spotify:")) {
    return "spotify";
  }
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) {
    return "youtube";
  }
  return null;
}

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [tab, setTab] = useState<Tab>("url");
  const [url, setUrl] = useState("");
  const [csvName, setCsvName] = useState("Spotify CSV Import");
  const [csvText, setCsvText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const detected = detectSource(url);

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.importMediaUrl(trimmed);
      setUrl("");
      onImported(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCsvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.importSpotifyCsv(csvName.trim(), csvText);
      setCsvText("");
      onImported(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const baseName = file.name.replace(/\.csv$/i, "");
    if (baseName) setCsvName(baseName);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Import music"
    >
      <div className="animate-modal-pop liquid-glass-elevated w-full max-w-lg rounded-xl border border-border p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-brand" />
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Import Spotify / YouTube Music
            </h2>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="liquid-pill mb-4 grid grid-cols-2 rounded-lg border border-border p-0.5">
          <button
            type="button"
            onClick={() => {
              setTab("url");
              setError(null);
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-all cursor-pointer",
              tab === "url"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Link2 className="h-3.5 w-3.5" />
            Paste URL
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("csv");
              setError(null);
            }}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-all cursor-pointer",
              tab === "csv"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Import CSV
          </button>
        </div>

        {tab === "url" ? (
          <form onSubmit={handleUrlSubmit} className="flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">
              Paste any public Spotify track/album/playlist URL or YouTube /
              YouTube Music playlist/album/video link.
            </p>
            <div className="flex items-center gap-2">
              <Input
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://open.spotify.com/... or https://music.youtube.com/..."
                disabled={loading}
              />
              {detected && (
                <Badge variant={detected === "spotify" ? "success" : "brand"}>
                  {detected === "spotify" ? "Spotify" : "YouTube"}
                </Badge>
              )}
            </div>

            {error && (
              <div className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="brand"
                size="sm"
                disabled={loading || !url.trim()}
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loading ? "Importing..." : "Import"}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCsvSubmit} className="flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">
              Bulk-import private Spotify playlists or Liked Songs using an
              Exportify CSV file.
            </p>
            <Input
              value={csvName}
              onChange={(e) => setCsvName(e.target.value)}
              placeholder="Playlist name"
              disabled={loading}
            />
            <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-border bg-card/40 px-4 py-3 text-xs font-medium text-muted-foreground transition-colors hover:border-brand/50 hover:text-foreground">
              <FileSpreadsheet className="mr-2 h-4 w-4 text-brand" />
              <span>Choose CSV file</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="...or paste CSV rows here (with Track Name, Artist Name(s) header)"
              rows={4}
              className="studio-scroll w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />

            {error && (
              <div className="rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={onClose}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="brand"
                size="sm"
                disabled={loading || !csvText.trim()}
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {loading ? "Importing..." : "Import CSV"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
