use crate::db::Database;
use crate::lyrics;
use crate::models::{BinaryInfo, ExportFormat, ExportProgress, ExportResult};
use crate::paths::AppPaths;
use crate::sidecar;
use std::fs;
use std::io::Cursor;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter};
use tokio::process::Command;

pub const EVENT_EXPORT_PROGRESS: &str = "catify://export-progress";
pub const SETTING_EXPORT_DIR: &str = "export_dir";

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn apply_no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

pub fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => ' ',
            other => other,
        })
        .collect();
    let trimmed = cleaned.trim().trim_end_matches('.');
    if trimmed.is_empty() {
        "track".to_string()
    } else {
        trimmed.to_string()
    }
}

pub fn resolve_export_dir(paths: &AppPaths, db: &Database) -> PathBuf {
    db.get_setting(SETTING_EXPORT_DIR)
        .ok()
        .flatten()
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| paths.exports.clone())
}

pub async fn install_ffmpeg(paths: &AppPaths) -> Result<BinaryInfo, String> {
    #[cfg(not(windows))]
    {
        let _ = paths;
        return Err("Automatic ffmpeg download is currently implemented for Windows only. Please install ffmpeg via your package manager.".to_string());
    }

    #[cfg(windows)]
    {
        let url = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";
        let client = reqwest::Client::builder()
            .user_agent("Catify/0.1")
            .build()
            .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

        let resp = client
            .get(url)
            .send()
            .await
            .map_err(|e| format!("Failed to download ffmpeg archive: {e}"))?;

        if !resp.status().is_success() {
            return Err(format!("ffmpeg download returned HTTP {}", resp.status()));
        }

        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Failed to read ffmpeg archive: {e}"))?;

        let target = paths.ffmpeg_managed_path();
        let tmp = target.with_extension("exe.tmp");

        let extract_result = tokio::task::spawn_blocking(move || -> Result<(), String> {
            let reader = Cursor::new(bytes);
            let mut archive = zip::ZipArchive::new(reader)
                .map_err(|e| format!("Failed to open ffmpeg zip archive: {e}"))?;

            for i in 0..archive.len() {
                let mut entry = archive
                    .by_index(i)
                    .map_err(|e| format!("Failed to read zip entry: {e}"))?;
                if entry.name().ends_with("/bin/ffmpeg.exe") || entry.name() == "ffmpeg.exe" {
                    let mut out = fs::File::create(&tmp)
                        .map_err(|e| format!("Failed to create temp ffmpeg.exe: {e}"))?;
                    std::io::copy(&mut entry, &mut out)
                        .map_err(|e| format!("Failed to extract ffmpeg.exe: {e}"))?;
                    drop(out);
                    fs::rename(&tmp, &target)
                        .map_err(|e| format!("Failed to install ffmpeg.exe: {e}"))?;
                    return Ok(());
                }
            }
            Err("ffmpeg.exe not found inside downloaded archive".to_string())
        })
        .await
        .map_err(|e| format!("ffmpeg extraction task failed: {e}"))?;

        extract_result?;

        let status = sidecar::get_sidecar_status(paths).await;
        Ok(status.ffmpeg)
    }
}

async fn download_cover_art(url: &str, dest: &PathBuf) -> bool {
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
    {
        Ok(c) => c,
        Err(_) => return false,
    };

    let Ok(resp) = client.get(url).send().await else {
        return false;
    };
    if !resp.status().is_success() {
        return false;
    }
    let Ok(bytes) = resp.bytes().await else {
        return false;
    };
    fs::write(dest, &bytes).is_ok()
}

pub async fn export_track(
    paths: &AppPaths,
    db: &Database,
    track_id: &str,
    format: ExportFormat,
    target_dir: Option<PathBuf>,
) -> Result<ExportResult, String> {
    let (ffmpeg_path, _) = sidecar::resolve_binary(&paths.ffmpeg_managed_path(), "ffmpeg");
    let ffmpeg = ffmpeg_path.ok_or_else(|| {
        "ffmpeg not found. Open Settings to install ffmpeg before exporting.".to_string()
    })?;

    let track = db
        .get_track(track_id)?
        .ok_or_else(|| "Track not found in library.".to_string())?;

    let (cached_path, _) =
        sidecar::ensure_cached_audio(paths, &track.source_id, &track.id).await?;

    let out_dir = target_dir.unwrap_or_else(|| resolve_export_dir(paths, db));
    fs::create_dir_all(&out_dir)
        .map_err(|e| format!("Failed to create export folder {}: {e}", out_dir.display()))?;

    let base_name = sanitize_filename(&format!("{} - {}", track.artist, track.title));
    let out_path = out_dir.join(format!("{base_name}.{}", format.extension()));

    // Optional cover art download for formats that support embedded pictures
    let supports_cover = matches!(
        format,
        ExportFormat::Mp3 | ExportFormat::M4a | ExportFormat::Flac
    );
    let cover_tmp = paths.cache.join(format!("cover_{}.jpg", uuid::Uuid::new_v4()));
    let has_cover = if supports_cover {
        if let Some(ref art_url) = track.artwork_url {
            download_cover_art(art_url, &cover_tmp).await
        } else {
            false
        }
    } else {
        false
    };

    let mut cmd = Command::new(&ffmpeg);
    apply_no_window(&mut cmd);
    cmd.args(["-y", "-i"]).arg(&cached_path);

    if has_cover {
        cmd.arg("-i").arg(&cover_tmp);
        cmd.args(["-map", "0:a", "-map", "1:v"]);
    } else {
        cmd.args(["-map", "0:a"]);
    }

    match format {
        ExportFormat::Mp3 => {
            cmd.args(["-c:a", "libmp3lame", "-b:a", "320k", "-id3v2_version", "3"]);
        }
        ExportFormat::Opus => {
            cmd.args(["-c:a", "libopus", "-b:a", "192k"]);
        }
        ExportFormat::Flac => {
            cmd.args(["-c:a", "flac"]);
        }
        ExportFormat::M4a => {
            cmd.args(["-c:a", "aac", "-b:a", "256k"]);
        }
    }

    if has_cover {
        cmd.args(["-c:v", "mjpeg", "-disposition:v", "attached_pic"]);
    }

    cmd.args([
        "-metadata",
        &format!("title={}", track.title),
        "-metadata",
        &format!("artist={}", track.artist),
    ]);
    if let Some(ref album) = track.album {
        cmd.args(["-metadata", &format!("album={album}")]);
    }
    cmd.arg(&out_path);

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("Failed to spawn ffmpeg: {e}"))?;

    if has_cover {
        let _ = fs::remove_file(&cover_tmp);
    }

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("ffmpeg export failed: {}", stderr.trim()));
    }

    // Companion synced .lrc file if available
    let mut lyrics_path = None;
    if let Ok(lyrics_data) = lyrics::fetch_lyrics(
        db,
        &track.id,
        &track.title,
        &track.artist,
        track.album.as_deref(),
        track.duration_ms,
    )
    .await
    {
        if !lyrics_data.synced.is_empty() {
            let lrc_path = out_dir.join(format!("{base_name}.lrc"));
            let lrc_text = lyrics::format_lrc(&lyrics_data.synced);
            if fs::write(&lrc_path, lrc_text).is_ok() {
                lyrics_path = Some(lrc_path.display().to_string());
            }
        }
    }

    Ok(ExportResult {
        output_path: out_path.display().to_string(),
        lyrics_path,
        format: format.label().to_string(),
    })
}

pub async fn export_playlist(
    app: &AppHandle,
    paths: &AppPaths,
    db: &Database,
    playlist_id: &str,
    format: ExportFormat,
) -> Result<Vec<ExportResult>, String> {
    let playlists = db.list_playlists()?;
    let playlist = playlists
        .into_iter()
        .find(|p| p.id == playlist_id)
        .ok_or_else(|| "Playlist not found.".to_string())?;

    let tracks = db.get_playlist_tracks(playlist_id)?;
    if tracks.is_empty() {
        return Err("Playlist is empty.".to_string());
    }

    let safe_pl_name = sanitize_filename(&playlist.name);
    let out_dir = resolve_export_dir(paths, db).join(&safe_pl_name);
    fs::create_dir_all(&out_dir)
        .map_err(|e| format!("Failed to create playlist export dir: {e}"))?;

    let total = tracks.len();
    let mut results = Vec::new();
    let mut m3u8 = String::from("#EXTM3U\n");

    for (idx, track) in tracks.iter().enumerate() {
        let _ = app.emit(
            EVENT_EXPORT_PROGRESS,
            ExportProgress {
                current: idx + 1,
                total,
                track_title: track.title.clone(),
                status: "exporting".to_string(),
            },
        );

        let res = export_track(paths, db, &track.id, format, Some(out_dir.clone())).await?;
        let file_name = std::path::Path::new(&res.output_path)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("");
        m3u8.push_str(&format!(
            "#EXTINF:{},{} - {}\n{}\n",
            track.duration_ms / 1000,
            track.artist,
            track.title,
            file_name
        ));
        results.push(res);
    }

    let m3u_path = out_dir.join(format!("{safe_pl_name}.m3u8"));
    let _ = fs::write(&m3u_path, m3u8);

    let _ = app.emit(
        EVENT_EXPORT_PROGRESS,
        ExportProgress {
            current: total,
            total,
            track_title: playlist.name,
            status: "done".to_string(),
        },
    );

    Ok(results)
}
