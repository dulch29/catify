use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub enabled: bool,
    pub connected: bool,
    pub client_id: String,
    pub message: String,
}

#[derive(Debug, Clone)]
pub struct DiscordPresenceUpdate {
    pub enabled: bool,
    pub client_id: String,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub playing: bool,
    pub duration_ms: u64,
    pub position_ms: u64,
}

#[cfg(target_os = "windows")]
mod inner {
    use super::*;
    use serde_json::{json, Value};
    use std::fs::OpenOptions;
    use std::io::{Read, Write};
    use std::sync::mpsc::{self, Sender};
    use std::sync::{Arc, Mutex};
    use std::thread;
    use std::time::{SystemTime, UNIX_EPOCH};

    pub struct DiscordRpc {
        tx: Sender<DiscordPresenceUpdate>,
        status: Arc<Mutex<DiscordRpcStatus>>,
    }

    struct Worker {
        pipe: Option<std::fs::File>,
        connected_client_id: String,
        nonce: u64,
    }

    fn write_frame(pipe: &mut std::fs::File, opcode: u32, payload: &str) -> std::io::Result<()> {
        let bytes = payload.as_bytes();
        let mut frame = Vec::with_capacity(8 + bytes.len());
        frame.extend_from_slice(&opcode.to_le_bytes());
        frame.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
        frame.extend_from_slice(bytes);
        pipe.write_all(&frame)?;
        pipe.flush()
    }

    fn read_frame(pipe: &mut std::fs::File) -> std::io::Result<(u32, String)> {
        let mut header = [0u8; 8];
        pipe.read_exact(&mut header)?;
        let opcode = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
        let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        let capped = len.min(64 * 1024);
        let mut body = vec![0u8; capped];
        pipe.read_exact(&mut body)?;
        Ok((opcode, String::from_utf8_lossy(&body).to_string()))
    }

    fn connect_pipe(client_id: &str) -> Result<std::fs::File, String> {
        let mut saw_pipe = false;
        for i in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{i}");
            if let Ok(mut file) = OpenOptions::new().read(true).write(true).open(&path) {
                saw_pipe = true;
                let handshake = json!({ "v": 1, "client_id": client_id }).to_string();
                if write_frame(&mut file, 0, &handshake).is_err() {
                    continue;
                }
                match read_frame(&mut file) {
                    Ok((opcode, resp)) => {
                        if opcode == 2 {
                            return Err("Discord rejected Client ID".to_string());
                        }
                        if let Ok(v) = serde_json::from_str::<Value>(&resp) {
                            if v.get("evt").and_then(|e| e.as_str()) == Some("ERROR") {
                                return Err("Discord IPC handshake error".to_string());
                            }
                        }
                        return Ok(file);
                    }
                    Err(_) => continue,
                }
            }
        }
        if saw_pipe {
            Err("Connected to pipe, but Discord did not respond".to_string())
        } else {
            Err("Discord Desktop is not running".to_string())
        }
    }

    impl DiscordRpc {
        pub fn new() -> Self {
            let (tx, rx) = mpsc::channel::<DiscordPresenceUpdate>();
            let status = Arc::new(Mutex::new(DiscordRpcStatus {
                enabled: false,
                connected: false,
                client_id: String::new(),
                message: "Disabled".to_string(),
            }));
            let status_clone = Arc::clone(&status);

            thread::Builder::new()
                .name("catify-discord-rpc".to_string())
                .spawn(move || {
                    let mut worker = Worker {
                        pipe: None,
                        connected_client_id: String::new(),
                        nonce: 1,
                    };

                    while let Ok(msg) = rx.recv() {
                        if !msg.enabled || msg.client_id.trim().is_empty() {
                            worker.pipe = None;
                            worker.connected_client_id.clear();
                            if let Ok(mut s) = status_clone.lock() {
                                s.enabled = msg.enabled;
                                s.connected = false;
                                s.client_id = msg.client_id;
                                s.message = if msg.enabled {
                                    "Enter a Discord Application Client ID".to_string()
                                } else {
                                    "Disabled".to_string()
                                };
                            }
                            continue;
                        }

                        if worker.pipe.is_none() || worker.connected_client_id != msg.client_id {
                            match connect_pipe(msg.client_id.trim()) {
                                Ok(p) => {
                                    worker.pipe = Some(p);
                                    worker.connected_client_id = msg.client_id.trim().to_string();
                                }
                                Err(err) => {
                                    worker.pipe = None;
                                    if let Ok(mut s) = status_clone.lock() {
                                        s.enabled = true;
                                        s.connected = false;
                                        s.client_id = msg.client_id;
                                        s.message = err;
                                    }
                                    continue;
                                }
                            }
                        }

                        let pid = std::process::id();
                        let nonce = worker.nonce;
                        worker.nonce += 1;

                        let activity = match (&msg.title, &msg.artist) {
                            (Some(title), Some(artist)) if msg.playing => {
                                let now_sec = SystemTime::now()
                                    .duration_since(UNIX_EPOCH)
                                    .map(|d| d.as_secs() as i64)
                                    .unwrap_or(0);
                                let start_sec = now_sec - (msg.position_ms / 1000) as i64;
                                let mut act = json!({
                                    "details": format!("Listening to {title}"),
                                    "state": artist,
                                });
                                if msg.duration_ms > 0 {
                                    let end_sec = start_sec + (msg.duration_ms / 1000) as i64;
                                    act["timestamps"] = json!({
                                        "start": start_sec,
                                        "end": end_sec
                                    });
                                } else {
                                    act["timestamps"] = json!({ "start": start_sec });
                                }
                                Value::Object(act.as_object().cloned().unwrap())
                            }
                            (Some(title), Some(artist)) => json!({
                                "details": format!("Paused · {title}"),
                                "state": artist,
                            }),
                            _ => Value::Null,
                        };

                        let payload = json!({
                            "cmd": "SET_ACTIVITY",
                            "args": {
                                "pid": pid,
                                "activity": activity,
                            },
                            "nonce": nonce.to_string(),
                        })
                        .to_string();

                        let write_ok = if let Some(ref mut pipe) = worker.pipe {
                            write_frame(pipe, 1, &payload).is_ok()
                        } else {
                            false
                        };

                        if write_ok {
                            if let Ok(mut s) = status_clone.lock() {
                                s.enabled = true;
                                s.connected = true;
                                s.client_id = msg.client_id;
                                s.message = "Connected to Discord".to_string();
                            }
                        } else {
                            worker.pipe = None;
                            if let Ok(mut s) = status_clone.lock() {
                                s.enabled = true;
                                s.connected = false;
                                s.client_id = msg.client_id;
                                s.message = "Disconnected from Discord".to_string();
                            }
                        }
                    }
                })
                .expect("Failed to spawn Discord RPC thread");

            Self { tx, status }
        }

        pub fn update(&self, msg: DiscordPresenceUpdate) {
            let _ = self.tx.send(msg);
        }

        pub fn status(&self) -> DiscordRpcStatus {
            self.status.lock().map(|s| s.clone()).unwrap_or(DiscordRpcStatus {
                enabled: false,
                connected: false,
                client_id: String::new(),
                message: "Unavailable".to_string(),
            })
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod inner {
    use super::*;

    pub struct DiscordRpc;

    impl DiscordRpc {
        pub fn new() -> Self {
            Self
        }
        pub fn update(&self, _msg: DiscordPresenceUpdate) {}
        pub fn status(&self) -> DiscordRpcStatus {
            DiscordRpcStatus {
                enabled: false,
                connected: false,
                client_id: String::new(),
                message: "Windows IPC only".to_string(),
            }
        }
    }
}

pub use inner::DiscordRpc;
