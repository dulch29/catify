use crate::models::{LyricsData, Playlist, Track};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;
use std::sync::Mutex;
use uuid::Uuid;

pub struct Database {
    conn: Mutex<Connection>,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, String> {
        let conn = Connection::open(path)
            .map_err(|e| format!("Failed to open SQLite DB at {}: {e}", path.display()))?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    #[cfg(test)]
    pub fn open_in_memory() -> Result<Self, String> {
        let conn = Connection::open_in_memory()
            .map_err(|e| format!("Failed to open in-memory SQLite DB: {e}"))?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute_batch(
            "
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS tracks (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                album TEXT,
                duration_ms INTEGER NOT NULL,
                source_type TEXT NOT NULL,
                source_id TEXT NOT NULL,
                artwork_url TEXT,
                codec TEXT,
                bitrate_kbps INTEGER,
                sample_rate_hz INTEGER,
                cached_path TEXT,
                liked INTEGER NOT NULL DEFAULT 0,
                play_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                last_played_at TEXT
            );

            CREATE TABLE IF NOT EXISTS playlists (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                source_url TEXT,
                artwork_url TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS playlist_tracks (
                playlist_id TEXT NOT NULL,
                track_id TEXT NOT NULL,
                position INTEGER NOT NULL,
                added_at TEXT NOT NULL,
                PRIMARY KEY (playlist_id, track_id),
                FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
                FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS lyrics_cache (
                track_id TEXT PRIMARY KEY,
                synced_json TEXT,
                plain_lyrics TEXT,
                instrumental INTEGER NOT NULL DEFAULT 0,
                fetched_at TEXT NOT NULL
            );
            ",
        )
        .map_err(|e| format!("Failed to run DB migrations: {e}"))?;
        Ok(())
    }

    pub fn upsert_track(&self, track: &Track) -> Result<Track, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        let created_at = if track.created_at.is_empty() {
            now.as_str()
        } else {
            track.created_at.as_str()
        };

        conn.execute(
            "
            INSERT INTO tracks (
                id, title, artist, album, duration_ms, source_type, source_id,
                artwork_url, codec, bitrate_kbps, sample_rate_hz, cached_path,
                liked, play_count, created_at, last_played_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                artist = excluded.artist,
                album = COALESCE(excluded.album, tracks.album),
                duration_ms = CASE WHEN excluded.duration_ms > 0 THEN excluded.duration_ms ELSE tracks.duration_ms END,
                artwork_url = COALESCE(excluded.artwork_url, tracks.artwork_url),
                codec = COALESCE(excluded.codec, tracks.codec),
                bitrate_kbps = COALESCE(excluded.bitrate_kbps, tracks.bitrate_kbps),
                sample_rate_hz = COALESCE(excluded.sample_rate_hz, tracks.sample_rate_hz),
                cached_path = COALESCE(excluded.cached_path, tracks.cached_path)
            ",
            params![
                track.id,
                track.title,
                track.artist,
                track.album,
                track.duration_ms as i64,
                track.source_type,
                track.source_id,
                track.artwork_url,
                track.codec,
                track.bitrate_kbps.map(|v| v as i64),
                track.sample_rate_hz.map(|v| v as i64),
                track.cached_path,
                if track.liked { 1i64 } else { 0i64 },
                track.play_count as i64,
                created_at,
                track.last_played_at,
            ],
        )
        .map_err(|e| format!("Failed to upsert track: {e}"))?;

        drop(conn);
        self.get_track(&track.id)?
            .ok_or_else(|| "Track missing immediately after upsert".to_string())
    }

    pub fn get_track(&self, id: &str) -> Result<Option<Track>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT id, title, artist, album, duration_ms, source_type, source_id,
                    artwork_url, codec, bitrate_kbps, sample_rate_hz, cached_path,
                    liked, play_count, created_at, last_played_at
             FROM tracks WHERE id = ?1",
            params![id],
            row_to_track,
        )
        .optional()
        .map_err(|e| format!("Failed to fetch track: {e}"))
    }

    pub fn list_tracks(&self) -> Result<Vec<Track>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, title, artist, album, duration_ms, source_type, source_id,
                        artwork_url, codec, bitrate_kbps, sample_rate_hz, cached_path,
                        liked, play_count, created_at, last_played_at
                 FROM tracks
                 ORDER BY COALESCE(last_played_at, created_at) DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], row_to_track)
            .map_err(|e| e.to_string())?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row.map_err(|e| e.to_string())?);
        }
        Ok(tracks)
    }

    pub fn list_liked_tracks(&self) -> Result<Vec<Track>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, title, artist, album, duration_ms, source_type, source_id,
                        artwork_url, codec, bitrate_kbps, sample_rate_hz, cached_path,
                        liked, play_count, created_at, last_played_at
                 FROM tracks
                 WHERE liked = 1
                 ORDER BY COALESCE(last_played_at, created_at) DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], row_to_track)
            .map_err(|e| e.to_string())?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row.map_err(|e| e.to_string())?);
        }
        Ok(tracks)
    }

    pub fn toggle_like(&self, track_id: &str) -> Result<bool, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE tracks SET liked = CASE WHEN liked = 1 THEN 0 ELSE 1 END WHERE id = ?1",
            params![track_id],
        )
        .map_err(|e| format!("Failed to toggle like: {e}"))?;
        let liked: i64 = conn
            .query_row(
                "SELECT liked FROM tracks WHERE id = ?1",
                params![track_id],
                |row| row.get(0),
            )
            .map_err(|e| format!("Track not found for like toggle: {e}"))?;
        Ok(liked == 1)
    }

    pub fn record_play(
        &self,
        track_id: &str,
        cached_path: &str,
        codec: Option<&str>,
        bitrate_kbps: Option<u32>,
        sample_rate_hz: Option<u32>,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE tracks
             SET play_count = play_count + 1,
                 last_played_at = ?2,
                 cached_path = ?3,
                 codec = COALESCE(?4, codec),
                 bitrate_kbps = COALESCE(?5, bitrate_kbps),
                 sample_rate_hz = COALESCE(?6, sample_rate_hz)
             WHERE id = ?1",
            params![
                track_id,
                now,
                cached_path,
                codec,
                bitrate_kbps.map(|v| v as i64),
                sample_rate_hz.map(|v| v as i64),
            ],
        )
        .map_err(|e| format!("Failed to record play: {e}"))?;
        Ok(())
    }

    pub fn create_playlist(
        &self,
        name: &str,
        description: Option<&str>,
        source_url: Option<&str>,
    ) -> Result<Playlist, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let id = Uuid::new_v4().to_string();
        let created_at = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO playlists (id, name, description, source_url, artwork_url, created_at)
             VALUES (?1, ?2, ?3, ?4, NULL, ?5)",
            params![id, name.trim(), description, source_url, created_at],
        )
        .map_err(|e| format!("Failed to create playlist: {e}"))?;

        Ok(Playlist {
            id,
            name: name.trim().to_string(),
            description: description.map(|s| s.to_string()),
            source_url: source_url.map(|s| s.to_string()),
            artwork_url: None,
            track_count: 0,
            created_at,
        })
    }

    pub fn list_playlists(&self) -> Result<Vec<Playlist>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT p.id, p.name, p.description, p.source_url, p.artwork_url,
                        COUNT(pt.track_id) as track_count, p.created_at
                 FROM playlists p
                 LEFT JOIN playlist_tracks pt ON p.id = pt.playlist_id
                 GROUP BY p.id
                 ORDER BY p.created_at DESC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| {
                Ok(Playlist {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    source_url: row.get(3)?,
                    artwork_url: row.get(4)?,
                    track_count: row.get::<_, i64>(5)? as u64,
                    created_at: row.get(6)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for row in rows {
            list.push(row.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn add_track_to_playlist(&self, playlist_id: &str, track_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let max_pos: i64 = conn
            .query_row(
                "SELECT COALESCE(MAX(position), -1) FROM playlist_tracks WHERE playlist_id = ?1",
                params![playlist_id],
                |row| row.get(0),
            )
            .unwrap_or(-1);
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_id, position, added_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![playlist_id, track_id, max_pos + 1, now],
        )
        .map_err(|e| format!("Failed to add track to playlist: {e}"))?;
        Ok(())
    }

    pub fn get_playlist_tracks(&self, playlist_id: &str) -> Result<Vec<Track>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT t.id, t.title, t.artist, t.album, t.duration_ms, t.source_type, t.source_id,
                        t.artwork_url, t.codec, t.bitrate_kbps, t.sample_rate_hz, t.cached_path,
                        t.liked, t.play_count, t.created_at, t.last_played_at
                 FROM playlist_tracks pt
                 INNER JOIN tracks t ON t.id = pt.track_id
                 WHERE pt.playlist_id = ?1
                 ORDER BY pt.position ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![playlist_id], row_to_track)
            .map_err(|e| e.to_string())?;
        let mut tracks = Vec::new();
        for row in rows {
            tracks.push(row.map_err(|e| e.to_string())?);
        }
        Ok(tracks)
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.query_row(
            "SELECT value FROM settings WHERE key = ?1",
            params![key],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| format!("Failed to read setting {key}: {e}"))
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|e| format!("Failed to save setting {key}: {e}"))?;
        Ok(())
    }

    pub fn update_track_source(
        &self,
        track_id: &str,
        new_source_id: &str,
        new_artwork: Option<&str>,
    ) -> Result<Track, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE tracks
             SET source_id = ?2,
                 artwork_url = COALESCE(?3, artwork_url),
                 cached_path = NULL
             WHERE id = ?1",
            params![track_id, new_source_id, new_artwork],
        )
        .map_err(|e| format!("Failed to update track source: {e}"))?;
        drop(conn);
        self.get_track(track_id)?
            .ok_or_else(|| "Track not found after updating source".to_string())
    }

    pub fn clear_cached_path(&self, track_id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE tracks SET cached_path = NULL WHERE id = ?1",
            params![track_id],
        )
        .map_err(|e| format!("Failed to clear cached_path: {e}"))?;
        Ok(())
    }

    pub fn clear_cached_path_by_file(&self, file_path: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE tracks SET cached_path = NULL WHERE cached_path = ?1",
            params![file_path],
        )
        .map_err(|e| format!("Failed to clear cached_path by file: {e}"))?;
        Ok(())
    }

    pub fn clear_all_cached_paths(&self, except_track_id: Option<&str>) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        if let Some(id) = except_track_id {
            conn.execute(
                "UPDATE tracks SET cached_path = NULL WHERE id != ?1",
                params![id],
            )
            .map_err(|e| format!("Failed to clear cached paths: {e}"))?;
        } else {
            conn.execute("UPDATE tracks SET cached_path = NULL", [])
                .map_err(|e| format!("Failed to clear all cached paths: {e}"))?;
        }
        Ok(())
    }

    pub fn list_tracks_ordered_lru(&self) -> Result<Vec<(String, String)>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, cached_path
                 FROM tracks
                 WHERE cached_path IS NOT NULL
                 ORDER BY COALESCE(last_played_at, created_at) ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))
            .map_err(|e| e.to_string())?;

        let mut list = Vec::new();
        for row in rows {
            list.push(row.map_err(|e| e.to_string())?);
        }
        Ok(list)
    }

    pub fn get_cached_lyrics(&self, track_id: &str) -> Result<Option<LyricsData>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let row = conn
            .query_row(
                "SELECT synced_json, plain_lyrics, instrumental
                 FROM lyrics_cache WHERE track_id = ?1",
                params![track_id],
                |row| {
                    let synced_json: Option<String> = row.get(0)?;
                    let plain: Option<String> = row.get(1)?;
                    let instrumental: i64 = row.get(2)?;
                    Ok((synced_json, plain, instrumental == 1))
                },
            )
            .optional()
            .map_err(|e| format!("Failed to read lyrics cache: {e}"))?;

        let Some((synced_json, plain, instrumental)) = row else {
            return Ok(None);
        };

        let synced = synced_json
            .and_then(|j| serde_json::from_str(&j).ok())
            .unwrap_or_default();

        Ok(Some(LyricsData {
            synced,
            plain,
            instrumental,
        }))
    }

    pub fn save_cached_lyrics(&self, track_id: &str, lyrics: &LyricsData) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let synced_json = if lyrics.synced.is_empty() {
            None
        } else {
            serde_json::to_string(&lyrics.synced).ok()
        };
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO lyrics_cache (track_id, synced_json, plain_lyrics, instrumental, fetched_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(track_id) DO UPDATE SET
                 synced_json = excluded.synced_json,
                 plain_lyrics = excluded.plain_lyrics,
                 instrumental = excluded.instrumental,
                 fetched_at = excluded.fetched_at",
            params![
                track_id,
                synced_json,
                lyrics.plain,
                if lyrics.instrumental { 1i64 } else { 0i64 },
                now,
            ],
        )
        .map_err(|e| format!("Failed to cache lyrics: {e}"))?;
        Ok(())
    }
}

fn row_to_track(row: &rusqlite::Row<'_>) -> rusqlite::Result<Track> {
    Ok(Track {
        id: row.get(0)?,
        title: row.get(1)?,
        artist: row.get(2)?,
        album: row.get(3)?,
        duration_ms: row.get::<_, i64>(4)? as u64,
        source_type: row.get(5)?,
        source_id: row.get(6)?,
        artwork_url: row.get(7)?,
        codec: row.get(8)?,
        bitrate_kbps: row.get::<_, Option<i64>>(9)?.map(|v| v as u32),
        sample_rate_hz: row.get::<_, Option<i64>>(10)?.map(|v| v as u32),
        cached_path: row.get(11)?,
        liked: row.get::<_, i64>(12)? == 1,
        play_count: row.get::<_, i64>(13)? as u64,
        created_at: row.get(14)?,
        last_played_at: row.get(15)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_db_migrations_and_crud() {
        let db = Database::open_in_memory().expect("open memory db");

        let track = Track {
            id: "yt:abc123".to_string(),
            title: "Test Song".to_string(),
            artist: "Test Artist".to_string(),
            album: Some("Test Album".to_string()),
            duration_ms: 185_000,
            source_type: "youtube".to_string(),
            source_id: "abc123".to_string(),
            artwork_url: None,
            codec: Some("aac".to_string()),
            bitrate_kbps: Some(128),
            sample_rate_hz: Some(44_100),
            cached_path: None,
            liked: false,
            play_count: 0,
            created_at: String::new(),
            last_played_at: None,
        };

        let saved = db.upsert_track(&track).expect("upsert track");
        assert_eq!(saved.title, "Test Song");
        assert!(!saved.liked);

        let liked = db.toggle_like(&saved.id).expect("toggle like");
        assert!(liked);
        assert_eq!(db.list_liked_tracks().expect("liked").len(), 1);

        db.record_play(&saved.id, "/tmp/test.m4a", Some("aac"), Some(128), Some(44_100))
            .expect("record play");
        let after = db.get_track(&saved.id).expect("get track").unwrap();
        assert_eq!(after.play_count, 1);
        assert_eq!(after.cached_path.as_deref(), Some("/tmp/test.m4a"));

        let playlist = db
            .create_playlist("Focus Mix", Some("Deep work"), None)
            .expect("create playlist");
        db.add_track_to_playlist(&playlist.id, &saved.id)
            .expect("add to playlist");

        let playlists = db.list_playlists().expect("list playlists");
        assert_eq!(playlists.len(), 1);
        assert_eq!(playlists[0].track_count, 1);

        let ptracks = db
            .get_playlist_tracks(&playlist.id)
            .expect("playlist tracks");
        assert_eq!(ptracks.len(), 1);
        assert_eq!(ptracks[0].id, saved.id);

        db.set_setting("theme", "dark").expect("set setting");
        assert_eq!(
            db.get_setting("theme").expect("get setting").as_deref(),
            Some("dark")
        );
    }
}
