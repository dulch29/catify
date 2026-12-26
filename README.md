<p align="center">
  <strong><a href="#features">Features</a></strong> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="docs/MOBILE_IPAD_PLAN.md">Mobile &amp; iPad Plan</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  <img src="docs/assets/hero-banner.jpg" alt="CATIFY — Rust Music Player · Apple Music Stage · Live Lyrics" width="100%">
</p>

<p align="center">
  <img src="public/catify-icon.png" alt="Catify Cat Icon" width="88" height="88" style="border-radius: 20px;">
</p>

<h1 align="center">CATIFY</h1>

<p align="center">
  <b>A lightweight, Rust-powered desktop music player that blends Apple Music elegance, Spotify Canvas MV backgrounds, and universal media import — fronted by one unbothered headphone cat.</b>
</p>

<p align="center">
  <img alt="Rust" src="https://img.shields.io/badge/RUST-Core_Audio_Engine-ff5500?style=flat-square&logo=rust&logoColor=white&labelColor=18181b">
  <img alt="Tauri v2" src="https://img.shields.io/badge/TAURI-v2-ff5500?style=flat-square&logo=tauri&logoColor=white&labelColor=18181b">
  <img alt="React 19" src="https://img.shields.io/badge/REACT-19-6e56cf?style=flat-square&logo=react&logoColor=white&labelColor=18181b">
  <img alt="Windows SMTC" src="https://img.shields.io/badge/WINDOWS-SMTC_%2F_Notch_%2F_Taskbar-10b981?style=flat-square&labelColor=18181b">
  <img alt="Symphonia + CPAL" src="https://img.shields.io/badge/AUDIO-Symphonia_%2B_CPAL-f59e0b?style=flat-square&labelColor=18181b">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/LICENSE-MIT-ff5500?style=flat-square&labelColor=18181b"></a>
</p>

<br>

<h2 align="center">APPLE MUSIC STAGE &amp; LIVE SYNCED LYRICS</h2>

<p align="center">
  Full-bleed dynamic color mesh extracted from the playing artwork, optional muted looping <b>MV Canvas</b> background, dissolved <b>LRCLIB</b> synced lyrics with intro dots, and a subtle beat-reactive Catify watermark.
</p>

<p align="center">
  <img src="docs/assets/preview-stage.jpg" alt="Catify Apple Music Now Playing Stage with synced lyrics and beat-reactive cat watermark" width="100%">
</p>

<br>

<h2 align="center">CLEAN LIQUID GLASS WORKSPACE &amp; WAVEFORM PLAYER</h2>

<p align="center">
  Frameless custom titlebar, custom cat cursors (ear pointer, paw hover, orange-pad click, cat-ear typing I-beam), inline music-filtered search, head-bobbing sidebar icon with circular sound waves, and click-to-seek waveform scrubbing.
</p>

<p align="center">
  <img src="docs/assets/preview-browse.jpg" alt="Catify clean Liquid Glass browse view with dynamic background and waveform player card" width="100%">
</p>

<br>

<h2 id="features" align="center">FEATURES</h2>

<table align="center">
  <tr>
    <td width="50%" valign="top">
      <h3>PURE RUST AUDIO &amp; DSP</h3>
      <p>Zero-lag native decoding via <b>Symphonia</b> + <b>CPAL</b> + lock-free <code>ringbuf</code> with automatic stereo linear resampling (44.1 kHz &rarr; 48 kHz WASAPI).</p>
      <ul>
        <li><b>10-Band Biquad EQ</b> (32 Hz – 16 kHz) with 7 studio presets</li>
        <li><b>Loudness Normalization</b> (-14 LUFS target + soft limiter)</li>
        <li><b>Crossfade Envelope</b> (Off / 2s / 4s / 6s / 8s)</li>
        <li><b>Real-Time FFT Spectrum</b> powered by <code>rustfft</code></li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>UNIVERSAL IMPORT &amp; EXPORT</h3>
      <p>Bring your entire library from anywhere with zero API keys required.</p>
      <ul>
        <li><b>Spotify</b> public tracks, albums &amp; playlists</li>
        <li><b>YouTube / YT Music</b> playlists, albums &amp; URLs</li>
        <li><b>Exportify CSV</b> bulk import for private playlists</li>
        <li><b>FFmpeg Export</b> to <code>MP3 320k</code>, <code>FLAC</code>, <code>M4A</code>, or <code>Opus</code> with embedded tags, cover art &amp; synced <code>.lrc</code></li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>SMART FILTER &amp; TASTE ALGORITHM</h3>
      <p>Built to act like a real music app, not a raw video wrapper.</p>
      <ul>
        <li>Filters out Shorts, podcasts, reactions, karaoke, tutorials &amp; sped-up/slowed edits</li>
        <li>Deduplicates reuploads and prefers <code>- Topic</code> / Official Audio</li>
        <li>Local <b>Made For You</b> engine scoring likes, plays &amp; recency</li>
        <li><b>Song Radio</b> auto-queue when your list ends</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>NATIVE OS &amp; CAT PERSONALITY</h3>
      <p>Feels right at home across Windows desktop tools and overlays.</p>
      <ul>
        <li><b>Windows SMTC (<code>souvlaki</code>)</b>: syncs with Notch, Taskbar widgets &amp; hardware media keys</li>
        <li><b>System Tray</b> menu + <b>Discord Rich Presence</b></li>
        <li>Horizontal floating <b>Mini-Player</b> with live lyric line</li>
        <li>Head-bobbing cat icon, beat-reactive watermark &amp; custom cat cursors</li>
      </ul>
    </td>
  </tr>
</table>

<br>

<h2 id="quick-start" align="center">QUICK START</h2>

### Prerequisites

- **[Node.js](https://nodejs.org/)** 20+
- **[Rust](https://rustup.rs/)** stable toolchain
- **`yt-dlp`** (on `PATH` or auto-managed inside **Settings → Advanced**)
- **`ffmpeg`** *(optional — one-click install inside **Settings → Advanced** for MP3/FLAC/M4A/Opus export)*

### Run in Development

```bash
git clone https://github.com/dulch29/catify.git
cd catify
npm install
npm run tauri dev
```

### Verify Build &amp; Tests

```bash
npm run build
cd src-tauri && cargo test
```

> **Tip:** Node.js on `PATH` enables `--js-runtimes node` automatically for fast, reliable `yt-dlp` extraction.

<br>

<h2 id="shortcuts" align="center">SHORTCUTS &amp; CONTROLS</h2>

| Shortcut / Entry | Action |
| :--- | :--- |
| `Ctrl + K` / `Cmd + K` | Open unified Command Palette (search, library, URL paste) |
| `Space` | Play / Pause (when not typing in an input) |
| `Esc` | Close modal or exit Apple Music Stage |
| **MV Button** | Toggle Spotify Canvas-style muted looping MV background |
| **Pop-Out Icon** | Launch horizontal floating **Mini-Player** with live lyrics |
| **Settings → Audio &amp; EQ** | 10-band EQ, live FFT spectrum, loudness, crossfade &amp; autoplay |
| **Settings → Advanced** | Bounded LRU audio cache, `yt-dlp` updater &amp; `ffmpeg` installer |

<br>

<h2 align="center">ARCHITECTURE</h2>

```text
catify/
├── src/                      # React 19 + TypeScript + Tailwind v4 UI
│   ├── components/           # AppleMusicStage, PlayerCard, LyricsView, TitleBar, MiniPlayer
│   ├── views/                # HomeView (inline search & Made For You), LibraryView, SettingsView
│   └── lib/                  # themeEngine (dynamic artwork colors), typed Tauri API
└── src-tauri/                # Rust + Tauri v2 Core
    └── src/
        ├── audio/            # Symphonia decoder, CPAL output, resampler, 10-band EQ, rustfft
        ├── cache/            # Bounded LRU audio cache (preserves active track)
        ├── export/           # FFmpeg transcoder, artwork embedder, .lrc & .m3u8 writer
        ├── integrations/     # Windows SMTC (souvlaki) & Discord Rich Presence IPC
        ├── lyrics/           # Zero-auth LRCLIB synced lyrics + SQLite cache
        ├── sidecar/          # yt-dlp manager, music filter & deduplicator, MV stream URL
        └── sources/          # Spotify URL/CSV, YT Music playlists/radio & Taste algorithm
```

<br>

<h2 align="center">ROADMAP — MOBILE &amp; IPAD</h2>

Catify is architected to expand cleanly to **Responsive Web**, **iPadOS**, **iOS**, and **Android** via Tauri v2 Mobile (with safe-area insets, swipeable Now Playing sheets, pure-Rust InnerTube streaming, and native lock-screen controls).

Read the full plan: **[docs/MOBILE_IPAD_PLAN.md](docs/MOBILE_IPAD_PLAN.md)**

<br>

<h2 align="center">CONTRIBUTING &amp; LICENSE</h2>

<p align="center">
  Contributions, issues, and ideas are always welcome!<br>
  Check out <a href="CONTRIBUTING.md"><b>CONTRIBUTING.md</b></a> before opening a pull request.
</p>

<p align="center">
  <a href="LICENSE">MIT License</a> · Made with Rust, Liquid Glass, and one very chill cat 🎧
</p>
