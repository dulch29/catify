import { useState } from "react";
import {
  Clock,
  Compass,
  Disc3,
  Heart,
  Link2,
  ListMusic,
  Plus,
  Settings,
} from "lucide-react";
import type { ActiveView, Playlist } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  playlists: Playlist[];
  onCreatePlaylist: (name: string) => Promise<void>;
  onOpenImport: () => void;
  onOpenNowPlaying: () => void;
  isPlaying: boolean;
}

export function Sidebar({
  activeView,
  onSelectView,
  playlists,
  onCreatePlaylist,
  onOpenImport,
  onOpenNowPlaying,
  isPlaying,
}: SidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    await onCreatePlaylist(trimmed);
    setNewName("");
    setCreating(false);
  };

  const renderLink = (
    label: string,
    view: ActiveView,
    Icon: typeof Compass,
    active: boolean
  ) => (
    <button
      key={label}
      type="button"
      onClick={() => onSelectView(view)}
      className={cn(
        "flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 cursor-pointer",
        active
          ? "liquid-pill text-foreground"
          : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
      )}
    >
      <Icon
        className="h-4 w-4 shrink-0"
        style={active ? { color: "var(--music-accent)" } : undefined}
      />
      <span>{label}</span>
    </button>
  );

  return (
    <aside className="liquid-glass relative z-10 flex h-full w-[184px] shrink-0 flex-col border-r border-border px-3 py-4 lg:w-[204px]">
      {/* Brand with animated head-bobbing cat + circular sound waves when playing */}
      <div className="mb-6 flex items-center gap-3 px-2">
        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
          {isPlaying && (
            <>
              <span
                aria-hidden="true"
                className="cat-wave-1 pointer-events-none absolute inset-0 rounded-full border-2"
                style={{ borderColor: "var(--music-accent)" }}
              />
              <span
                aria-hidden="true"
                className="cat-wave-2 pointer-events-none absolute inset-0 rounded-full border-2"
                style={{ borderColor: "var(--music-accent)" }}
              />
            </>
          )}
          <img
            src="/catify-icon.png"
            alt="Catify"
            className={cn(
              "relative z-10 h-7 w-7 rounded-lg border border-border object-cover shadow-sm",
              isPlaying && "animate-cat-bob"
            )}
          />
        </div>
        <span className="text-base font-semibold tracking-tight text-foreground">
          Catify
        </span>
      </div>

      {/* MENU */}
      <div className="mb-5">
        <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
          Menu
        </div>
        <div className="flex flex-col gap-0.5">
          {renderLink("Explore", { kind: "home" }, Compass, activeView.kind === "home")}
          <button
            type="button"
            onClick={onOpenNowPlaying}
            className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-accent/50 hover:text-foreground cursor-pointer"
          >
            <Disc3 className="h-4 w-4 shrink-0" />
            <span>Now Playing</span>
          </button>
        </div>
      </div>

      {/* LIBRARY */}
      <div className="mb-5">
        <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
          Library
        </div>
        <div className="flex flex-col gap-0.5">
          {renderLink("Recent", { kind: "library" }, Clock, activeView.kind === "library")}
          {renderLink("Favourites", { kind: "liked" }, Heart, activeView.kind === "liked")}
          {renderLink("Settings", { kind: "settings" }, Settings, activeView.kind === "settings")}
        </div>
      </div>

      {/* PLAYLISTS */}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-1.5 flex items-center justify-between px-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
            Playlists
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setCreating((v) => !v)}
            aria-label="New playlist"
            className="h-5 w-5"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>

        <button
          type="button"
          onClick={onOpenImport}
          className="mb-2 flex h-8 w-full items-center gap-2 rounded-lg border border-dashed border-border px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground cursor-pointer"
        >
          <Link2 className="h-3.5 w-3.5" style={{ color: "var(--music-accent)" }} />
          <span>Import Spotify / YT</span>
        </button>

        {creating && (
          <form onSubmit={handleSubmit} className="mb-2 px-1">
            <Input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Playlist name"
              className="h-8 text-xs"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setCreating(false);
                  setNewName("");
                }
              }}
            />
          </form>
        )}

        <div className="studio-scroll flex-1 overflow-y-auto">
          {playlists.length === 0 ? (
            <p className="px-3 py-1 text-xs text-muted-foreground/60">
              No playlists yet
            </p>
          ) : (
            <div className="flex flex-col gap-0.5">
              {playlists.map((pl) => {
                const active =
                  activeView.kind === "playlist" &&
                  activeView.playlistId === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() =>
                      onSelectView({ kind: "playlist", playlistId: pl.id })
                    }
                    className={cn(
                      "flex h-8 w-full items-center gap-2.5 rounded-lg px-3 text-sm transition-colors cursor-pointer",
                      active
                        ? "liquid-pill text-foreground"
                        : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                    )}
                  >
                    <ListMusic className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{pl.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
