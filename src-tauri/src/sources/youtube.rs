use crate::db::Database;
use crate::models::{ImportResult, Track};
use crate::paths::AppPaths;
use crate::sidecar;
use serde_json::Value;
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn apply_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// Extracts the `list=` playlist/album ID from a YouTube or YouTube Music URL.
pub fn parse_yt_playlist_url(url: &str) -> Option<String> {
    let trimmed = url.trim();
    let lower = trimmed.to_lowercase();
    if !(lower.contains("youtube.com") || lower.contains("youtu.be")) {
        return None;
    }

    let query = trimmed.split_once('?')?.1;
    for pair in query.split('&') {
        let pair = pair.split('#').next().unwrap_or(pair);
        if let Some((k, v)) = pair.split_once('=') {
            if k == "list" && !v.trim().is_empty() {
                return Some(v.trim().to_string());
            }
        }
    }
    None
}

fn is_youtube_id(s: &str) -> bool {
    s.len() == 11
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn extract_thumb(json: &Value) -> Option<String> {
    json.get("thumbnail")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| {
            json.get("thumbnails")
                .and_then(|arr| arr.as_array())
                .and_then(|arr| arr.last())
                .and_then(|t| t.get("url"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        })
}

fn entry_to_track(json: &Value) -> Option<Track> {
    let video_id = json.get("id").and_then(|v| v.as_str())?;
    if !is_youtube_id(video_id) {
        return None;
    }

    let title = json
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Untitled")
        .to_string();
    if title == "[Deleted video]" || title == "[Private video]" {
        return None;
    }

    let artist = json
        .get("artist")
        .or_else(|| json.get("uploader"))
        .or_else(|| json.get("channel"))
        .and_then(|v| v.as_str())
        .unwrap_or("YouTube Music")
        .to_string();

    let duration_ms = json
        .get("duration")
        .and_then(|v| v.as_f64())
        .map(|s| (s * 1000.0).round() as u64)
        .unwrap_or(0);

    Some(Track {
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
        artwork_url: extract_thumb(json),
        codec: None,
        bitrate_kbps: None,
        sample_rate_hz: None,
        cached_path: None,
        liked: false,
        play_count: 0,
        created_at: String::new(),
        last_played_at: None,
    })
}

pub async fn import_youtube_playlist(
    paths: &AppPaths,
    db: &Database,
    url: &str,
) -> Result<ImportResult, String> {
    let (ytdlp_path, _) = sidecar::resolve_binary(&paths.ytdlp_managed_path(), "yt-dlp");
    let ytdlp = ytdlp_path
        .ok_or_else(|| "yt-dlp not found. Open Settings to install/update yt-dlp.".to_string())?;

    let mut cmd = Command::new(&ytdlp);
    apply_no_window(&mut cmd);
    let output = cmd
        .args([
            "--dump-single-json",
            "--flat-playlist",
            "--no-warnings",
            "--skip-download",
            url.trim(),
        ])
        .output()
        .await
        .map_err(|e| format!("Failed to execute yt-dlp playlist import: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("yt-dlp import failed: {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let json: Value = serde_json::from_str(stdout.trim())
        .map_err(|e| format!("Failed to parse yt-dlp playlist JSON: {e}"))?;

    let mut tracks = Vec::new();
    let is_playlist = json.get("entries").and_then(|v| v.as_array()).is_some();

    if let Some(entries) = json.get("entries").and_then(|v| v.as_array()) {
        for entry in entries {
            if let Some(track) = entry_to_track(entry) {
                tracks.push(track);
            }
        }
    } else if let Some(track) = entry_to_track(&json) {
        tracks.push(track);
    }

    if tracks.is_empty() {
        return Err("No playable tracks found at that YouTube URL.".to_string());
    }

    let mut saved_tracks = Vec::with_capacity(tracks.len());
    for t in &tracks {
        saved_tracks.push(db.upsert_track(t)?);
    }

    let playlist = if is_playlist {
        let pl_name = json
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("YouTube Music Import")
            .to_string();
        let pl = db.create_playlist(
            &pl_name,
            Some("Imported from YouTube / YT Music"),
            Some(url.trim()),
        )?;
        for t in &saved_tracks {
            db.add_track_to_playlist(&pl.id, &t.id)?;
        }
        let mut updated = pl;
        updated.track_count = saved_tracks.len() as u64;
        updated.artwork_url = saved_tracks.first().and_then(|t| t.artwork_url.clone());
        Some(updated)
    } else {
        None
    };

    let imported_count = saved_tracks.len();
    Ok(ImportResult {
        source: "youtube".to_string(),
        playlist,
        tracks: saved_tracks,
        imported_count,
    })
}

pub async fn fetch_song_radio(
    paths: &AppPaths,
    db: &Database,
    track_id: &str,
    limit: u32,
) -> Result<Vec<Track>, String> {
    let track = db
        .get_track(track_id)?
        .ok_or_else(|| "Seed track not found in library.".to_string())?;

    let seed_vid = if is_youtube_id(&track.source_id) {
        track.source_id.clone()
    } else {
        let hits = sidecar::search_ytmusic(paths, &track.source_id, 1).await?;
        hits.into_iter()
            .next()
            .map(|r| r.source_id)
            .ok_or_else(|| "Unable to resolve YouTube seed ID for Song Radio.".to_string())?
    };

    let (ytdlp_path, _) = sidecar::resolve_binary(&paths.ytdlp_managed_path(), "yt-dlp");
    let ytdlp = ytdlp_path
        .ok_or_else(|| "yt-dlp not found. Open Settings to install/update yt-dlp.".to_string())?;

    let mix_url = format!("https://www.youtube.com/watch?v={seed_vid}&list=RD{seed_vid}");
    let end_arg = (limit + 2).to_string();

    let mut cmd = Command::new(&ytdlp);
    apply_no_window(&mut cmd);
    let output = cmd
        .args([
            "--dump-json",
            "--flat-playlist",
            "--no-warnings",
            "--skip-download",
            "--playlist-end",
            &end_arg,
            &mix_url,
        ])
        .output()
        .await
        .map_err(|e| format!("Failed to execute yt-dlp song radio: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Song Radio fetch failed: {}", stderr.trim()));
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let mut radio_tracks = Vec::new();
    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Ok(json) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if let Some(t) = entry_to_track(&json) {
            if t.source_id != seed_vid {
                radio_tracks.push(t);
                if radio_tracks.len() >= limit as usize {
                    break;
                }
            }
        }
    }

    Ok(radio_tracks)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_yt_playlist_url() {
        assert_eq!(
            parse_yt_playlist_url(
                "https://music.youtube.com/playlist?list=PLrAl6rYgs4I8&si=abc"
            ),
            Some("PLrAl6rYgs4I8".to_string())
        );
        assert_eq!(
            parse_yt_playlist_url(
                "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_k999"
            ),
            Some("OLAK5uy_k999".to_string())
        );
        assert_eq!(
            parse_yt_playlist_url("https://youtu.be/dQw4w9WgXcQ?list=RDdQw4w9WgXcQ"),
            Some("RDdQw4w9WgXcQ".to_string())
        );
        assert_eq!(
            parse_yt_playlist_url("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
            None
        );
        assert_eq!(
            parse_yt_playlist_url("https://open.spotify.com/playlist/abc"),
            None
        );
    }
}
