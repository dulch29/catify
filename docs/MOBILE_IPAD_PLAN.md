# Catify — Responsive, Mobile & iPad Architecture Plan

This document outlines the plan for bringing **Catify** cleanly from Windows desktop to **Responsive Web/Desktop**, **iPadOS**, **iOS**, and **Android** using **Tauri v2 Mobile**.

---

## 1. Responsive Layout Breakpoints

| Target | Width | Navigation | Player | Lyrics / Queue |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile** | `< 640px` | Bottom tab bar (`Explore`, `Recent`, `Favourites`, `Settings`) with safe-area padding | Compact floating mini-bar docked above tabs; tap to swipe up full-screen Now Playing sheet | Segmented toggle inside Now Playing sheet (`Artwork` / `Lyrics` / `Queue`) |
| **Tablet / iPad** | `640px – 1024px` | Collapsible slim rail (`72px` icon-only in portrait, `204px` expanded in landscape) | Bottom mini-bar in portrait; docked `280px` right card in landscape | Slide-over sheet in portrait; side-by-side 2-column Apple Music stage in landscape |
| **Desktop** | `> 1024px` | Full `204px` left sidebar | Docked `280–320px` right `PlayerCard` + detachable Mini-Player | Full-bleed 2-column Apple Music stage |

---

## 2. Touch, Safe Areas & Input Adaptation

- **Safe Area Insets**:
  - Apply `padding-top: env(safe-area-inset-top)` and `padding-bottom: env(safe-area-inset-bottom)` on shell headers, bottom tab bars, and full-screen sheets (for iPhone notch/Dynamic Island and home indicator).
  - Add `viewport-fit=cover` to `index.html`'s `<meta name="viewport">`.
- **Tap Targets (Apple HIG)**:
  - Minimum `44×44px` hit area for transport controls, track row menus, and tab bar buttons on touch devices (`@media (pointer: coarse)`).
- **Pointer-Aware Cursors**:
  - Custom cat SVG cursors are already gated behind `@media (pointer: fine)` in `src/index.css` so touch devices stay completely clean.
- **Gestures**:
  - Swipe down on mobile Now Playing sheet to collapse to mini-bar.
  - Swipe left/right on album art to skip to Next / Previous track.
  - Hide desktop `TitleBar` and window minimize/maximize/close controls on mobile platforms.

---

## 3. Mobile Audio & Media Extraction Strategy

Desktop Catify spawns `yt-dlp` and `ffmpeg` as subprocesses, which are **not allowed / unavailable** inside iOS/Android app sandboxes. Recommended path:

1. **Abstract `MediaSource` trait in Rust (`src-tauri/src/sources/provider.rs`)**:
   - Desktop implementation: `YtDlpProvider` (existing `sidecar/mod.rs`).
   - Mobile implementation: Pure-Rust HTTPS **InnerTube / Piped / Invidious API** client (zero subprocesses, returns direct AAC/MP4 stream URLs) OR optional **Catify Companion Server** running on the user's home PC.
2. **Background Audio & Lock Screen Controls**:
   - **iOS / iPadOS**: Configure `AVAudioSession` category `.playback`, enable `UIBackgroundModes: audio` in `Info.plist`, and bridge `MPNowPlayingInfoCenter` + `MPRemoteCommandCenter` (AirPods, Lock Screen, Dynamic Island).
   - **Android**: Foreground `MediaSessionService` with media notification controls and headset button handling.
   - **Desktop**: Already powered by `souvlaki` (Windows SMTC, macOS `MPNowPlayingInfoCenter`, Linux MPRIS).
3. **Offline Storage & Export**:
   - Use Tauri's `app_data_dir()` / mobile Documents directory for the bounded LRU cache.
   - Replace `ffmpeg` CLI transcoding on mobile with raw `.m4a` download + native share sheet export.

---

## 4. Phased Implementation Checklist

- [ ] **Phase 1 — Responsive Web UI**: Add `MobileTabBar`, `MobileMiniPlayer`, collapsible iPad sidebar, `viewport-fit=cover`, and `safe-area-inset` utilities.
- [ ] **Phase 2 — Touch Gestures & Polish**: 44pt touch targets, swipe-to-dismiss Now Playing sheet, swipe-to-skip artwork, hide `TitleBar` on mobile builds.
- [ ] **Phase 3 — Pure-Rust `MediaSource` Provider**: Extract `YtDlpProvider` behind a trait and implement `InnerTubeProvider` for sandboxed platforms.
- [ ] **Phase 4 — Tauri v2 Mobile Init**: Run `npx tauri android init` and `npx tauri ios init` (macOS required for Xcode/iPad builds), wire background audio session and native lock-screen controls.
- [ ] **Phase 5 — CI & Open-Source Releases**: Add GitHub Actions workflows for `npm run build`, `cargo test`, Windows `.msi`/`.exe` release artifacts, and Android `.apk` builds.
