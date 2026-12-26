use crate::audio::{AudioEngine, EVENT_PLAYBACK_STATE};
use crate::cache;
use crate::db::Database;
use crate::export;
use crate::integrations::discord::{DiscordPresenceUpdate, DiscordRpc, DiscordRpcStatus};
use crate::integrations::smtc::SmtcController;
use crate::lyrics;
use crate::models::{
    BinaryInfo, CacheStats, DspSettings, ExportFormat, ExportResult, ImportResult, LyricsData,
    PlaybackState, Playlist, SearchResult, SidecarStatus, SpotifyImportResult, Track,
};
use crate::paths::AppPaths;
use crate::sidecar;
use crate::sources::{recommend, spotify, youtube};
use tauri::{AppHandle, Emitter, Manager, State};

pub const EVENT_CURRENT_TRACK: &str = "catify://current-track";

fn push_discord_update(db: &Database, audio: &AudioEngine, rpc: &DiscordRpc, track: Option<&Track>) {
    let enabled = db
        .get_setting("discord_rpc_enabled")
        .ok()
        .flatten()
        .map(|v| v == "true")
        .unwrap_or(false);
    let client_id = db
        .get_setting("discord_rpc_client_id")
        .ok()
        .flatten()
        .unwrap_or_default();
    let state = audio.get_state();
    let playing = state.status == crate::models::PlaybackStatus::Playing;
    rpc.update(DiscordPresenceUpdate {
        enabled,
        client_id,
        title: track.map(|t| t.title.clone()),
        artist: track.map(|t| t.artist.clone()),
        playing,
        duration_ms: state.duration_ms,
        position_ms: state.position_ms,
    });
}

#[tauri::command]
pub async fn get_sidecar_status(paths: State<'_, AppPaths>) -> Result<SidecarStatus, String> {
    Ok(sidecar::get_sidecar_status(&paths).await)
}

#[tauri::command]
pub async fn update_ytdlp(paths: State<'_, AppPaths>) -> Result<BinaryInfo, String> {
    sidecar::update_ytdlp(&paths).await
}

#[tauri::command]
pub async fn search_tracks(
    paths: State<'_, AppPaths>,
    query: String,
    limit: Option<u32>,
) -> Result<Vec<SearchResult>, String> {
    sidecar::search_ytmusic(&paths, &query, limit.unwrap_or(20)).await
}

#[tauri::command]
pub async fn play_track(
    app: AppHandle,
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    audio: State<'_, AudioEngine>,
    rpc: State<'_, DiscordRpc>,
    smtc: State<'_, SmtcController>,
    track: Track,
) -> Result<Track, String> {
    let saved = db.upsert_track(&track)?;
    audio.set_loading(saved.id.clone(), saved.duration_ms);
    let _ = app.emit(EVENT_PLAYBACK_STATE, audio.get_state());
    let _ = app.emit(EVENT_CURRENT_TRACK, &saved);

    match sidecar::ensure_cached_audio(&paths, &saved.source_id, &saved.id).await {
        Ok((cached_path, codec)) => {
            let cached_str = cached_path.display().to_string();
            db.record_play(&saved.id, &cached_str, codec.as_deref(), None, None)?;
            let _ = cache::prune_lru_cache(&paths, &db, Some(&saved.id));
            audio.load_and_play(cached_path, saved.id.clone(), saved.duration_ms, codec)?;
            let updated = db.get_track(&saved.id)?.unwrap_or(saved);
            let _ = app.emit(EVENT_CURRENT_TRACK, &updated);
            push_discord_update(&db, &audio, &rpc, Some(&updated));
            smtc.set_track(
                updated.title.clone(),
                updated.artist.clone(),
                updated.album.clone(),
                updated.artwork_url.clone(),
                updated.duration_ms,
            );
            smtc.set_playback(true, 0);
            Ok(updated)
        }
        Err(err) => {
            audio.set_error(saved.id.clone(), err.clone());
            let _ = app.emit(EVENT_PLAYBACK_STATE, audio.get_state());
            smtc.set_stopped();
            Err(err)
        }
    }
}

#[tauri::command]
pub fn playback_toggle(
    db: State<'_, Database>,
    audio: State<'_, AudioEngine>,
    rpc: State<'_, DiscordRpc>,
    smtc: State<'_, SmtcController>,
) -> Result<(), String> {
    let before = audio.get_state();
    let will_play = before.status != crate::models::PlaybackStatus::Playing;
    audio.toggle_play()?;
    let cur = before
        .track_id
        .and_then(|id| db.get_track(&id).ok().flatten());
    push_discord_update(&db, &audio, &rpc, cur.as_ref());
    smtc.set_playback(will_play, before.position_ms);
    Ok(())
}

#[tauri::command]
pub fn playback_seek(
    audio: State<'_, AudioEngine>,
    smtc: State<'_, SmtcController>,
    position_ms: u64,
) -> Result<(), String> {
    let playing = audio.get_state().status == crate::models::PlaybackStatus::Playing;
    audio.seek(position_ms)?;
    smtc.set_playback(playing, position_ms);
    Ok(())
}

#[tauri::command]
pub fn playback_set_volume(audio: State<'_, AudioEngine>, volume: f32) -> Result<(), String> {
    audio.set_volume(volume)
}

#[tauri::command]
pub fn playback_get_state(audio: State<'_, AudioEngine>) -> PlaybackState {
    audio.get_state()
}

#[tauri::command]
pub fn list_library_tracks(
    db: State<'_, Database>,
    liked_only: Option<bool>,
) -> Result<Vec<Track>, String> {
    if liked_only.unwrap_or(false) {
        db.list_liked_tracks()
    } else {
        db.list_tracks()
    }
}

#[tauri::command]
pub fn toggle_like_track(db: State<'_, Database>, track_id: String) -> Result<bool, String> {
    db.toggle_like(&track_id)
}

#[tauri::command]
pub fn list_playlists(db: State<'_, Database>) -> Result<Vec<Playlist>, String> {
    db.list_playlists()
}

#[tauri::command]
pub fn create_playlist(
    db: State<'_, Database>,
    name: String,
    description: Option<String>,
) -> Result<Playlist, String> {
    if name.trim().is_empty() {
        return Err("Playlist name cannot be empty".to_string());
    }
    db.create_playlist(&name, description.as_deref(), None)
}

#[tauri::command]
pub fn add_track_to_playlist(
    db: State<'_, Database>,
    playlist_id: String,
    track: Track,
) -> Result<(), String> {
    let saved = db.upsert_track(&track)?;
    db.add_track_to_playlist(&playlist_id, &saved.id)
}

#[tauri::command]
pub fn get_playlist_tracks(
    db: State<'_, Database>,
    playlist_id: String,
) -> Result<Vec<Track>, String> {
    db.get_playlist_tracks(&playlist_id)
}

#[tauri::command]
pub fn get_setting(db: State<'_, Database>, key: String) -> Result<Option<String>, String> {
    db.get_setting(&key)
}

#[tauri::command]
pub fn set_setting(db: State<'_, Database>, key: String, value: String) -> Result<(), String> {
    db.set_setting(&key, &value)
}

#[tauri::command]
pub async fn install_ffmpeg(paths: State<'_, AppPaths>) -> Result<BinaryInfo, String> {
    export::install_ffmpeg(&paths).await
}

#[tauri::command]
pub fn get_cache_stats(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
) -> Result<CacheStats, String> {
    cache::get_cache_stats(&paths, &db)
}

#[tauri::command]
pub fn set_cache_limit_mb(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    audio: State<'_, AudioEngine>,
    max_mb: u64,
) -> Result<CacheStats, String> {
    let clamped = max_mb.max(64);
    db.set_setting(cache::SETTING_CACHE_MAX_MB, &clamped.to_string())?;
    let active = audio.get_state().track_id;
    let _ = cache::prune_lru_cache(&paths, &db, active.as_deref());
    cache::get_cache_stats(&paths, &db)
}

#[tauri::command]
pub fn clear_cache(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    audio: State<'_, AudioEngine>,
) -> Result<CacheStats, String> {
    let active = audio.get_state().track_id;
    cache::clear_cache(&paths, &db, active.as_deref())
}

#[tauri::command]
pub async fn import_spotify_url(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    url: String,
) -> Result<SpotifyImportResult, String> {
    spotify::import_spotify_url(&paths, &db, &url).await
}

#[tauri::command]
pub async fn find_alternative_sources(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    track_id: String,
) -> Result<Vec<SearchResult>, String> {
    let track = db
        .get_track(&track_id)?
        .ok_or_else(|| "Track not found in library.".to_string())?;
    let query = format!("{} {} audio", track.artist, track.title);
    let candidates = sidecar::search_ytmusic(&paths, &query, 10).await?;
    Ok(spotify::score_yt_candidates(candidates, track.duration_ms))
}

#[tauri::command]
pub fn swap_track_source(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    track_id: String,
    new_source_id: String,
    new_artwork_url: Option<String>,
) -> Result<Track, String> {
    if let Some(existing) = sidecar::find_cached_file(&paths, &track_id) {
        let _ = std::fs::remove_file(existing);
    }
    db.update_track_source(&track_id, &new_source_id, new_artwork_url.as_deref())
}

#[tauri::command]
pub async fn fetch_lyrics(
    db: State<'_, Database>,
    track_id: String,
) -> Result<LyricsData, String> {
    let track = db
        .get_track(&track_id)?
        .ok_or_else(|| "Track not found in library.".to_string())?;
    lyrics::fetch_lyrics(
        &db,
        &track.id,
        &track.title,
        &track.artist,
        track.album.as_deref(),
        track.duration_ms,
    )
    .await
}

#[tauri::command]
pub async fn export_track(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    track_id: String,
    format: ExportFormat,
) -> Result<ExportResult, String> {
    export::export_track(&paths, &db, &track_id, format, None).await
}

#[tauri::command]
pub async fn export_playlist(
    app: AppHandle,
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    playlist_id: String,
    format: ExportFormat,
) -> Result<Vec<ExportResult>, String> {
    export::export_playlist(&app, &paths, &db, &playlist_id, format).await
}

#[tauri::command]
pub async fn import_media_url(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    url: String,
) -> Result<ImportResult, String> {
    let trimmed = url.trim();
    if spotify::parse_spotify_url(trimmed).is_some() {
        let res = spotify::import_spotify_url(&paths, &db, trimmed).await?;
        let imported_count = res.tracks.len();
        return Ok(ImportResult {
            source: "spotify".to_string(),
            playlist: res.playlist,
            tracks: res.tracks,
            imported_count,
        });
    }

    if trimmed.contains("youtube.com") || trimmed.contains("youtu.be") {
        return youtube::import_youtube_playlist(&paths, &db, trimmed).await;
    }

    Err("Unsupported URL. Paste a public Spotify or YouTube / YouTube Music link.".to_string())
}

#[tauri::command]
pub fn import_spotify_csv(
    db: State<'_, Database>,
    playlist_name: String,
    csv_text: String,
) -> Result<ImportResult, String> {
    spotify::import_spotify_csv(&db, &playlist_name, &csv_text)
}

#[tauri::command]
pub async fn start_song_radio(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    track_id: String,
    limit: Option<u32>,
) -> Result<Vec<Track>, String> {
    youtube::fetch_song_radio(&paths, &db, &track_id, limit.unwrap_or(15)).await
}

#[tauri::command]
pub fn get_dsp_settings(audio: State<'_, AudioEngine>) -> DspSettings {
    audio.get_dsp()
}

#[tauri::command]
pub fn update_dsp_settings(
    db: State<'_, Database>,
    audio: State<'_, AudioEngine>,
    settings: DspSettings,
) -> Result<DspSettings, String> {
    if let Ok(json) = serde_json::to_string(&settings) {
        let _ = db.set_setting("dsp_settings", &json);
    }
    audio.update_dsp(settings.clone())?;
    Ok(settings)
}

#[tauri::command]
pub fn get_current_track(
    db: State<'_, Database>,
    audio: State<'_, AudioEngine>,
) -> Option<Track> {
    audio
        .get_state()
        .track_id
        .and_then(|id| db.get_track(&id).ok().flatten())
}

#[tauri::command]
pub fn toggle_mini_player(app: AppHandle) -> Result<bool, String> {
    let win = app
        .get_webview_window("mini")
        .ok_or_else(|| "Mini player window not found".to_string())?;
    let visible = win.is_visible().unwrap_or(false);
    if visible {
        win.hide().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        win.show().map_err(|e| e.to_string())?;
        let _ = win.set_focus();
        Ok(true)
    }
}

#[tauri::command]
pub fn show_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        win.show().map_err(|e| e.to_string())?;
        let _ = win.set_focus();
    }
    Ok(())
}

#[tauri::command]
pub fn get_discord_status(rpc: State<'_, DiscordRpc>) -> DiscordRpcStatus {
    rpc.status()
}

#[tauri::command]
pub fn set_discord_rpc(
    db: State<'_, Database>,
    audio: State<'_, AudioEngine>,
    rpc: State<'_, DiscordRpc>,
    enabled: bool,
    client_id: String,
) -> Result<DiscordRpcStatus, String> {
    db.set_setting("discord_rpc_enabled", if enabled { "true" } else { "false" })?;
    db.set_setting("discord_rpc_client_id", client_id.trim())?;
    let cur = audio
        .get_state()
        .track_id
        .and_then(|id| db.get_track(&id).ok().flatten());
    push_discord_update(&db, &audio, &rpc, cur.as_ref());
    Ok(rpc.status())
}

#[tauri::command]
pub async fn get_mv_stream_url(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    track_id: String,
) -> Result<Option<String>, String> {
    let Some(track) = db.get_track(&track_id)? else {
        return Ok(None);
    };
    match sidecar::resolve_mv_stream_url(&paths, &track.source_id).await {
        Ok(url) => Ok(Some(url)),
        Err(_) => Ok(None),
    }
}

#[tauri::command]
pub async fn get_recommendations(
    paths: State<'_, AppPaths>,
    db: State<'_, Database>,
    limit: Option<u32>,
) -> Result<Vec<Track>, String> {
    recommend::get_personalized_recommendations(&paths, &db, limit.unwrap_or(10) as usize).await
}
