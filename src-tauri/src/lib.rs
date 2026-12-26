pub mod audio;
pub mod cache;
pub mod commands;
pub mod db;
pub mod export;
pub mod integrations;
pub mod lyrics;
pub mod models;
pub mod paths;
pub mod sidecar;
pub mod sources;

use audio::AudioEngine;
use db::Database;
use integrations::discord::DiscordRpc;
use integrations::smtc::SmtcController;
use paths::AppPaths;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let paths = AppPaths::init().map_err(|e| std::io::Error::other(e))?;
            let db = Database::open(&paths.db_file()).map_err(|e| std::io::Error::other(e))?;
            let audio = AudioEngine::new(app.handle().clone());
            let rpc = DiscordRpc::new();

            #[cfg(target_os = "windows")]
            let main_hwnd: Option<usize> = app
                .get_webview_window("main")
                .and_then(|w| w.hwnd().ok())
                .map(|h| h.0 as usize);
            #[cfg(not(target_os = "windows"))]
            let main_hwnd: Option<usize> = None;

            let smtc = SmtcController::new(app.handle().clone(), main_hwnd);

            if let Ok(Some(json)) = db.get_setting("dsp_settings") {
                if let Ok(saved_dsp) = serde_json::from_str::<models::DspSettings>(&json) {
                    let _ = audio.update_dsp(saved_dsp);
                }
            }

            app.manage(paths);
            app.manage(db);
            app.manage(audio);
            app.manage(rpc);
            app.manage(smtc);

            // System Tray icon + menu
            let toggle_i = MenuItem::with_id(app, "toggle", "Play / Pause", true, None::<&str>)?;
            let next_i = MenuItem::with_id(app, "next", "Next Track", true, None::<&str>)?;
            let show_i = MenuItem::with_id(app, "show", "Show Catify", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle_i, &next_i, &show_i, &quit_i])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Catify")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => {
                        if let Some(audio) = app.try_state::<AudioEngine>() {
                            let _ = audio.toggle_play();
                        }
                    }
                    "next" => {
                        let _ = app.emit("catify://tray-next", ());
                    }
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.unminimize();
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _ = tray_builder.build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_sidecar_status,
            commands::update_ytdlp,
            commands::search_tracks,
            commands::play_track,
            commands::playback_toggle,
            commands::playback_seek,
            commands::playback_set_volume,
            commands::playback_get_state,
            commands::list_library_tracks,
            commands::toggle_like_track,
            commands::list_playlists,
            commands::create_playlist,
            commands::add_track_to_playlist,
            commands::get_playlist_tracks,
            commands::get_setting,
            commands::set_setting,
            commands::install_ffmpeg,
            commands::get_cache_stats,
            commands::set_cache_limit_mb,
            commands::clear_cache,
            commands::import_spotify_url,
            commands::find_alternative_sources,
            commands::swap_track_source,
            commands::fetch_lyrics,
            commands::export_track,
            commands::export_playlist,
            commands::import_media_url,
            commands::import_spotify_csv,
            commands::start_song_radio,
            commands::get_dsp_settings,
            commands::update_dsp_settings,
            commands::get_current_track,
            commands::toggle_mini_player,
            commands::show_main_window,
            commands::get_discord_status,
            commands::set_discord_rpc,
            commands::get_mv_stream_url,
            commands::get_recommendations,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Catify");
}
