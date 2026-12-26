import { useEffect, useState } from "react";
import { Check, Download, Loader2, X } from "lucide-react";
import { api } from "@/lib/api";
import type {
  ExportFormat,
  ExportProgress,
  Playlist,
  Track,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type ExportTarget =
  | { kind: "track"; track: Track }
  | { kind: "playlist"; playlist: Playlist };

interface ExportModalProps {
  target: ExportTarget | null;
  onClose: () => void;
}

const FORMATS: { id: ExportFormat; label: string; desc: string }[] = [
  { id: "mp3", label: "MP3 320k", desc: "Universal · ID3v2 tags + cover + .lrc" },
  { id: "flac", label: "FLAC", desc: "Lossless · embedded cover + .lrc" },
  { id: "m4a", label: "M4A AAC", desc: "256k · Apple friendly + cover + .lrc" },
  { id: "opus", label: "Opus 192k", desc: "Compact high-efficiency + .lrc" },
];

export function ExportModal({ target, onClose }: ExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>("mp3");
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDoneMsg(null);
    setError(null);
    setProgress(null);
  }, [target]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    api.onExportProgress((p) => setProgress(p)).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  if (!target) return null;

  const title =
    target.kind === "track" ? target.track.title : target.playlist.name;

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    setDoneMsg(null);
    try {
      if (target.kind === "track") {
        const res = await api.exportTrack(target.track.id, format);
        setDoneMsg(
          res.lyricsPath
            ? `Saved to ${res.outputPath} (+ synced .lrc)`
            : `Saved to ${res.outputPath}`
        );
      } else {
        const results = await api.exportPlaylist(target.playlist.id, format);
        setDoneMsg(
          `Exported ${results.length} ${
            results.length === 1 ? "track" : "tracks"
          } + .m3u8 playlist`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !exporting) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Export audio"
    >
      <div className="animate-modal-pop liquid-glass-elevated w-full max-w-md rounded-xl border border-border p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-foreground">
              <Download className="h-4 w-4 text-brand" />
              Export {target.kind === "playlist" ? "Playlist" : "Track"}
            </h2>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {title}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            disabled={exporting}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {FORMATS.map((f) => {
            const active = format === f.id;
            return (
              <button
                key={f.id}
                type="button"
                disabled={exporting}
                onClick={() => setFormat(f.id)}
                className={cn(
                  "rounded-lg border p-3 text-left transition-colors duration-150 cursor-pointer",
                  active
                    ? "border-brand/60 bg-brand/10"
                    : "border-border bg-card/50 hover:bg-accent"
                )}
              >
                <div className="text-sm font-medium text-foreground">
                  {f.label}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {f.desc}
                </div>
              </button>
            );
          })}
        </div>

        {progress && exporting && (
          <div className="mt-4 rounded-md border border-border bg-card/60 p-3 text-xs">
            <div className="flex items-center justify-between text-foreground">
              <span className="truncate font-medium">
                {progress.trackTitle}
              </span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {progress.current}/{progress.total}
              </span>
            </div>
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full bg-brand transition-all duration-300"
                style={{
                  width: `${(progress.current / Math.max(progress.total, 1)) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        {doneMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-md border border-success/20 bg-success/10 px-3 py-2 text-xs text-success">
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="break-all">{doneMsg}</span>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-md border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={exporting}
          >
            {doneMsg ? "Done" : "Cancel"}
          </Button>
          {!doneMsg && (
            <Button
              variant="brand"
              size="sm"
              onClick={handleExport}
              disabled={exporting}
            >
              {exporting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {exporting ? "Exporting..." : `Export ${format.toUpperCase()}`}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
