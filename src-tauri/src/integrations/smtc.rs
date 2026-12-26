use crate::audio::AudioEngine;
use souvlaki::{
    MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig,
};
use std::ffi::c_void;
use std::sync::mpsc::{self, Sender};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub const EVENT_MEDIA_PREV: &str = "catify://media-prev";
pub const EVENT_TRAY_NEXT: &str = "catify://tray-next";

enum SmtcCommand {
    SetTrack {
        title: String,
        artist: String,
        album: Option<String>,
        cover_url: Option<String>,
        duration_ms: u64,
    },
    SetPlayback {
        playing: bool,
        position_ms: u64,
    },
    SetStopped,
}

pub struct SmtcController {
    tx: Sender<SmtcCommand>,
}

impl SmtcController {
    pub fn new(app: AppHandle, hwnd: Option<usize>) -> Self {
        let (tx, rx) = mpsc::channel::<SmtcCommand>();

        thread::Builder::new()
            .name("catify-smtc".to_string())
            .spawn(move || {
                let config = PlatformConfig {
                    dbus_name: "catify",
                    display_name: "Catify",
                    hwnd: hwnd.map(|p| p as *mut c_void),
                };

                let mut controls = match MediaControls::new(config) {
                    Ok(c) => c,
                    Err(err) => {
                        eprintln!("[Catify SMTC] Failed to initialize media controls: {err:?}");
                        return;
                    }
                };

                let app_for_evt = app.clone();
                if let Err(err) = controls.attach(move |event: MediaControlEvent| match event {
                    MediaControlEvent::Play => {
                        if let Some(audio) = app_for_evt.try_state::<AudioEngine>() {
                            let _ = audio.play();
                        }
                    }
                    MediaControlEvent::Pause => {
                        if let Some(audio) = app_for_evt.try_state::<AudioEngine>() {
                            let _ = audio.pause();
                        }
                    }
                    MediaControlEvent::Toggle => {
                        if let Some(audio) = app_for_evt.try_state::<AudioEngine>() {
                            let _ = audio.toggle_play();
                        }
                    }
                    MediaControlEvent::Next => {
                        let _ = app_for_evt.emit(EVENT_TRAY_NEXT, ());
                    }
                    MediaControlEvent::Previous => {
                        let _ = app_for_evt.emit(EVENT_MEDIA_PREV, ());
                    }
                    MediaControlEvent::Stop => {
                        if let Some(audio) = app_for_evt.try_state::<AudioEngine>() {
                            let _ = audio.stop();
                        }
                    }
                    MediaControlEvent::SetPosition(MediaPosition(dur)) => {
                        if let Some(audio) = app_for_evt.try_state::<AudioEngine>() {
                            let _ = audio.seek(dur.as_millis() as u64);
                        }
                    }
                    _ => {}
                }) {
                    eprintln!("[Catify SMTC] Failed to attach event handler: {err:?}");
                    return;
                }

                while let Ok(cmd) = rx.recv() {
                    match cmd {
                        SmtcCommand::SetTrack {
                            title,
                            artist,
                            album,
                            cover_url,
                            duration_ms,
                        } => {
                            let duration = if duration_ms > 0 {
                                Some(Duration::from_millis(duration_ms))
                            } else {
                                None
                            };
                            let _ = controls.set_metadata(MediaMetadata {
                                title: Some(&title),
                                artist: Some(&artist),
                                album: album.as_deref(),
                                cover_url: cover_url.as_deref(),
                                duration,
                            });
                        }
                        SmtcCommand::SetPlayback {
                            playing,
                            position_ms,
                        } => {
                            let progress = Some(MediaPosition(Duration::from_millis(position_ms)));
                            let pb = if playing {
                                MediaPlayback::Playing { progress }
                            } else {
                                MediaPlayback::Paused { progress }
                            };
                            let _ = controls.set_playback(pb);
                        }
                        SmtcCommand::SetStopped => {
                            let _ = controls.set_playback(MediaPlayback::Stopped);
                        }
                    }
                }
            })
            .expect("Failed to spawn SMTC thread");

        Self { tx }
    }

    pub fn set_track(
        &self,
        title: String,
        artist: String,
        album: Option<String>,
        cover_url: Option<String>,
        duration_ms: u64,
    ) {
        let _ = self.tx.send(SmtcCommand::SetTrack {
            title,
            artist,
            album,
            cover_url,
            duration_ms,
        });
    }

    pub fn set_playback(&self, playing: bool, position_ms: u64) {
        let _ = self.tx.send(SmtcCommand::SetPlayback {
            playing,
            position_ms,
        });
    }

    pub fn set_stopped(&self) {
        let _ = self.tx.send(SmtcCommand::SetStopped);
    }
}
