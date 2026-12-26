use crate::models::{BinaryInfo, SearchResult, SidecarStatus};
use crate::paths::AppPaths;
use std::fs;
use std::path::{Path, PathBuf};
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn apply_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

fn apply_js_runtime(cmd: &mut Command) {
    if resolve_binary(Path::new(""), "node").0.is_some() {
        cmd.args(["--js-runtimes", "node"]);
    }
}

pub fn resolve_binary(managed_path: &Path, name: &str) -> (Option<PathBuf>, bool) {
    if managed_path.is_file() {
        return (Some(managed_path.to_path_buf()), true);
    }

    if let Some(paths_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths_var) {
            #[cfg(windows)]
            let candidate = dir.join(format!("{name}.exe"));
            #[cfg(not(windows))]
            let candidate = dir.join(name);

            if candidate.is_file() {
                return (Some(candidate), false);
            }
        }
    }

    (None, false)
}

async fn query_version(path: &Path, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(path);
    apply_no_window(&mut cmd);
    let output = cmd.args(args).output().await.ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines().next().map(|l| l.trim().to_string())
}

pub async fn get_sidecar_status(paths: &AppPaths) -> SidecarStatus {
    let (ytdlp_path, ytdlp_managed) = resolve_binary(&paths.ytdlp_managed_path(), "yt-dlp");
    let ytdlp_version = match &ytdlp_path {
        Some(p) => query_version(p, &["--version"]).await,
        None => None,
    };

    let (ffmpeg_path, ffmpeg_managed) = resolve_binary(&paths.ffmpeg_managed_path(), "ffmpeg");
    let ffmpeg_version = match &ffmpeg_path {
        Some(p) => query_version(p, &["-version"]).await,
        None => None,
    };

    SidecarStatus {
        ytdlp: BinaryInfo {
            found: ytdlp_path.is_some(),
            path: ytdlp_path.map(|p| p.display().to_string()),
            version: ytdlp_version,
            managed: ytdlp_managed,
        },
        ffmpeg: BinaryInfo {
            found: ffmpeg_path.is_some(),
            path: ffmpeg_path.map(|p| p.display().to_string()),
            version: ffmpeg_version,
            managed: ffmpeg_managed,
        },
        bin_dir: paths.bin.display().to_string(),
        cache_dir: paths.cache.display().to_string(),
        exports_dir: paths.exports.display().to_string(),
        db_path: paths.db_file().display().to_string(),
    }
}

pub async fn update_ytdlp(paths: &AppPaths) -> Result<BinaryInfo, String> {
    #[cfg(windows)]
    let url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
    #[cfg(not(windows))]
    let url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp";

    let target = paths.ytdlp_managed_path();
    let tmp = target.with_extension("exe.tmp");

    let client = reqwest::Client::builder()
        .user_agent("Catify/0.1")
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Failed to download yt-dlp: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("yt-dlp download returned HTTP {}", resp.status()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read yt-dlp payload: {e}"))?;

    fs::write(&tmp, &bytes).map_err(|e| format!("Failed to write temp binary: {e}"))?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = fs::metadata(&tmp) {
            let mut perms = meta.permissions();
            perms.set_mode(0o755);
            let _ = fs::set_permissions(&tmp, perms);
        }
    }

    fs::rename(&tmp, &target).map_err(|e| format!("Failed to install yt-dlp binary: {e}"))?;

    let version = query_version(&target, &["--version"]).await;
    Ok(BinaryInfo {
        found: true,
        path: Some(target.display().to_string()),
        version,
        managed: true,
    })
}

pub async fn search_ytmusic(
    paths: &AppPaths,
    query: &str,
    limit: u32,
) -> Result<Vec<SearchResult>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let (ytdlp_path, _) = resolve_binary(&paths.ytdlp_managed_path(), "yt-dlp");
    let ytdlp = ytdlp_path
        .ok_or_else(|| "yt-dlp not found. Open Settings to install/update yt-dlp.".to_string())?;

    let is_url = trimmed.starts_with("http://") || trimmed.starts_with("https://");
    let fetch_limit = if is_url { limit } else { limit + 12 };
    let target = if is_url {
        trimmed.to_string()
    } else {
        format!("ytsearch{fetch_limit}:{trimmed}")
    };

    let mut cmd = Command::new(&ytdlp);
    apply_no_window(&mut cmd);
    apply_js_runtime(&mut cmd);
    let output = cmd
        .args([
            "--dump-json",
            "--flat-playlist",
            "--no-warnings",
            "--skip-download",
            &target,
        ])
        .output()
        .await
        .map_err(|e| format!("Failed to execute yt-dlp search: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("yt-dlp search failed: {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut results = Vec::new();

    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(json) = serde_json::from_str::<serde_json::Value>(line) else {
            continue;
        };

        let Some(video_id) = json.get("id").and_then(|v| v.as_str()) else {
            continue;
        };

        let title = json
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("Untitled")
            .to_string();

        let artist = json
            .get("artist")
            .or_else(|| json.get("uploader"))
            .or_else(|| json.get("channel"))
            .and_then(|v| v.as_str())
            .unwrap_or("Unknown Artist")
            .to_string();

        let duration_ms = json
            .get("duration")
            .and_then(|v| v.as_f64())
            .map(|s| (s * 1000.0).round() as u64)
            .unwrap_or(0);

        let artwork_url = json
            .get("thumbnail")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .or_else(|| {
                json.get("thumbnails")
                    .and_then(|arr| arr.as_array())
                    .and_then(|arr| arr.last())
                    .and_then(|t| t.get("url"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
            });

        results.push(SearchResult {
            id: format!("yt:{video_id}"),
            title,
            artist,
            album: json
                .get("album")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            duration_ms,
            source_type: "youtube".to_string(),
            source_id: video_id.to_string(),
            artwork_url,
        });
    }

    if is_url {
        Ok(results)
    } else {
        let mut filtered = filter_and_dedupe_music(results, trimmed);
        filtered.truncate(limit as usize);
        Ok(filtered)
    }
}

const JUNK_TERMS: &[&str] = &[
    "reaction",
    "reacts to",
    "review",
    "interview",
    "behind the scenes",
    "making of",
    "tutorial",
    "lesson",
    "drum cover",
    "guitar cover",
    "piano cover",
    "bass cover",
    "karaoke",
    "off vocal",
    "sped up",
    "slowed",
    "8d audio",
    "nightcore",
    "1 hour",
    "10 hours",
    "gameplay",
    "podcast",
    "vlog",
    "trailer",
    "#shorts",
];

fn normalize_song_key(title: &str, artist: &str) -> String {
    let mut t = title.to_lowercase();
    for noise in [
        "(official video)",
        "(official music video)",
        "(official audio)",
        "(music video)",
        "(lyric video)",
        "(lyrics)",
        "(audio)",
        "[official video]",
        "[official audio]",
        "[mv]",
        "【mv】",
        "official mv",
        "official video",
        "official audio",
    ] {
        t = t.replace(noise, " ");
    }
    let clean_t: String = t
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == ' ')
        .collect();
    let clean_t = clean_t.split_whitespace().collect::<Vec<_>>().join(" ");

    let clean_a = artist
        .to_lowercase()
        .trim_end_matches(" - topic")
        .trim()
        .to_string();
    format!("{clean_a}::{clean_t}")
}

fn music_quality_score(r: &SearchResult) -> i32 {
    let title_l = r.title.to_lowercase();
    let artist_l = r.artist.to_lowercase();
    let mut score = 0;
    if artist_l.ends_with(" - topic") {
        score += 50;
    }
    if title_l.contains("official audio") {
        score += 30;
    } else if title_l.contains("official mv") || title_l.contains("official music video") {
        score += 20;
    } else if title_l.contains("official video") {
        score += 15;
    }
    if r.duration_ms >= 90_000 && r.duration_ms <= 420_000 {
        score += 10;
    }
    score
}

/// Filters out non-music videos (Shorts, reactions, tutorials, karaoke, sped-up edits, podcasts)
/// and deduplicates duplicate uploads, keeping the highest-quality canonical audio match.
pub fn filter_and_dedupe_music(results: Vec<SearchResult>, query: &str) -> Vec<SearchResult> {
    let q_lower = query.to_lowercase();
    let allow_long = q_lower.contains("mix")
        || q_lower.contains("hour")
        || q_lower.contains("podcast")
        || q_lower.contains("live");

    let mut best_by_key: std::collections::HashMap<String, (usize, i32, SearchResult)> =
        std::collections::HashMap::new();

    for (idx, r) in results.into_iter().enumerate() {
        // Duration guard
        if r.duration_ms > 0 {
            if r.duration_ms < 45_000 {
                continue;
            }
            if !allow_long && r.duration_ms > 720_000 {
                continue;
            }
        }

        let title_l = r.title.to_lowercase();
        let artist_l = r.artist.to_lowercase();
        let is_junk = JUNK_TERMS.iter().any(|term| {
            !q_lower.contains(term) && (title_l.contains(term) || artist_l.contains(term))
        });
        if is_junk {
            continue;
        }

        let key = normalize_song_key(&r.title, &r.artist);
        let score = music_quality_score(&r);

        match best_by_key.get(&key) {
            Some((_, prev_score, _)) if *prev_score >= score => {}
            _ => {
                best_by_key.insert(key, (idx, score, r));
            }
        }
    }

    let mut kept: Vec<(usize, SearchResult)> = best_by_key
        .into_values()
        .map(|(idx, _, r)| (idx, r))
        .collect();
    kept.sort_by_key(|(idx, _)| *idx);
    kept.into_iter().map(|(_, r)| r).collect()
}

pub fn sanitize_filename_id(id: &str) -> String {
    id.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

pub fn find_cached_file(paths: &AppPaths, track_id: &str) -> Option<PathBuf> {
    let safe_id = sanitize_filename_id(track_id);
    for ext in ["m4a", "mp4", "mp3", "aac"] {
        let candidate = paths.cache.join(format!("{safe_id}.{ext}"));
        if let Ok(meta) = fs::metadata(&candidate) {
            if meta.is_file() && meta.len() > 0 {
                return Some(candidate);
            }
        }
    }
    None
}

async fn run_ytdlp_download(
    ytdlp: &Path,
    output_template: &str,
    url: &str,
    extra_args: &[&str],
) -> Result<(), String> {
    let mut cmd = Command::new(ytdlp);
    apply_no_window(&mut cmd);
    apply_js_runtime(&mut cmd);
    cmd.args([
        "-f",
        "bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio[ext=mp3]/best[ext=mp4]/18",
        "--no-playlist",
        "--no-warnings",
        "--no-part",
        "--force-overwrites",
    ]);
    cmd.args(extra_args);
    cmd.args(["-o", output_template, url]);

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("Failed to spawn yt-dlp download: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("yt-dlp download failed: {}", stderr.trim()));
    }
    Ok(())
}

pub async fn resolve_mv_stream_url(paths: &AppPaths, source_id: &str) -> Result<String, String> {
    let (ytdlp_path, _) = resolve_binary(&paths.ytdlp_managed_path(), "yt-dlp");
    let ytdlp = ytdlp_path.ok_or_else(|| "yt-dlp not found.".to_string())?;

    let url = if source_id.starts_with("http://") || source_id.starts_with("https://") {
        source_id.to_string()
    } else if is_youtube_id(source_id) {
        format!("https://www.youtube.com/watch?v={source_id}")
    } else {
        format!("ytsearch1:{source_id}")
    };

    let mut cmd = Command::new(&ytdlp);
    apply_no_window(&mut cmd);
    apply_js_runtime(&mut cmd);
    let output = cmd
        .args([
            "-f",
            "18/best[ext=mp4][height<=480]/bestvideo[ext=mp4][height<=480]",
            "--get-url",
            "--no-playlist",
            "--no-warnings",
            &url,
        ])
        .output()
        .await
        .map_err(|e| format!("Failed to resolve MV stream: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("MV stream unavailable: {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout
        .lines()
        .map(|l| l.trim())
        .find(|l| l.starts_with("http://") || l.starts_with("https://"))
        .map(|s| s.to_string())
        .ok_or_else(|| "No playable MP4 video stream found.".to_string())
}

fn is_youtube_id(s: &str) -> bool {
    s.len() == 11
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub async fn ensure_cached_audio(
    paths: &AppPaths,
    source_id: &str,
    track_id: &str,
) -> Result<(PathBuf, Option<String>), String> {
    if let Some(existing) = find_cached_file(paths, track_id) {
        let ext = existing
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase());
        let codec = match ext.as_deref() {
            Some("m4a") | Some("mp4") | Some("aac") => Some("AAC".to_string()),
            Some("mp3") => Some("MP3".to_string()),
            other => other.map(|s| s.to_uppercase()),
        };
        return Ok((existing, codec));
    }

    let (ytdlp_path, _) = resolve_binary(&paths.ytdlp_managed_path(), "yt-dlp");
    let ytdlp = ytdlp_path
        .ok_or_else(|| "yt-dlp not found. Open Settings to install/update yt-dlp.".to_string())?;

    let safe_id = sanitize_filename_id(track_id);
    let output_template = paths
        .cache
        .join(format!("{safe_id}.%(ext)s"))
        .display()
        .to_string();

    let url = if source_id.starts_with("http://") || source_id.starts_with("https://") {
        source_id.to_string()
    } else if is_youtube_id(source_id) {
        format!("https://www.youtube.com/watch?v={source_id}")
    } else {
        format!("ytsearch1:{source_id}")
    };

    // First attempt with Node.js runtime if available; retry with android_vr client fallback on failure
    if let Err(first_err) = run_ytdlp_download(&ytdlp, &output_template, &url, &[]).await {
        if let Err(_second_err) = run_ytdlp_download(
            &ytdlp,
            &output_template,
            &url,
            &["--extractor-args", "youtube:player_client=android_vr,android"],
        )
        .await
        {
            return Err(first_err);
        }
    }

    let cached = find_cached_file(paths, track_id)
        .ok_or_else(|| "Download completed, but cached m4a/mp3 file was not found.".to_string())?;

    let ext = cached
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase());
    let codec = match ext.as_deref() {
        Some("m4a") | Some("mp4") | Some("aac") => Some("AAC".to_string()),
        Some("mp3") => Some("MP3".to_string()),
        other => other.map(|s| s.to_uppercase()),
    };

    Ok((cached, codec))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_res(id: &str, title: &str, artist: &str, dur_ms: u64) -> SearchResult {
        SearchResult {
            id: format!("yt:{id}"),
            title: title.to_string(),
            artist: artist.to_string(),
            album: None,
            duration_ms: dur_ms,
            source_type: "youtube".to_string(),
            source_id: id.to_string(),
            artwork_url: None,
        }
    }

    #[test]
    fn test_music_filter_and_dedupe() {
        let raw = vec![
            mk_res("1", "Cool Song (Official Video)", "Artist X", 210_000),
            mk_res("2", "Cool Song", "Artist X - Topic", 210_000),
            mk_res("3", "Cool Song REACTION!!", "ReactDude", 420_000),
            mk_res("4", "Cool Song (Karaoke)", "SingChannel", 210_000),
            mk_res("5", "Short clip #shorts", "Memes", 22_000),
            mk_res("6", "Cool Song (sped up)", "Editz", 170_000),
            mk_res("7", "Podcast Episode 12", "TalkShow", 3_600_000),
        ];

        let kept = filter_and_dedupe_music(raw, "Cool Song");
        assert_eq!(kept.len(), 1, "expected only canonical official song");
        assert_eq!(kept[0].source_id, "2", "should prefer '- Topic' official audio");
    }
}
