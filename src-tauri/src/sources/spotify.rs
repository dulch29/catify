use crate::db::Database;
use crate::models::{ImportResult, SearchResult, SpotifyImportResult, Track};
use crate::paths::AppPaths;
use crate::sidecar;
use serde_json::Value;

/// Extracts `(kind, id)` from a public Spotify URL.
/// Supports `track`, `album`, and `playlist`, including `/intl-xx/` localized paths.
pub fn parse_spotify_url(url: &str) -> Option<(String, String)> {
    let trimmed = url.trim();
    if let Some(rest) = trimmed.strip_prefix("spotify:") {
        let mut parts = rest.split(':');
        let kind = parts.next()?.to_lowercase();
        let id = parts.next()?.trim();
        if matches!(kind.as_str(), "track" | "album" | "playlist") && !id.is_empty() {
            return Some((kind, id.to_string()));
        }
        return None;
    }

    let without_query = trimmed.split('?').next().unwrap_or(trimmed);
    let idx = without_query.find("open.spotify.com/")?;
    let path = &without_query[idx + "open.spotify.com/".len()..];
    let mut segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();

    if segments.first().map(|s| s.starts_with("intl-")).unwrap_or(false) {
        segments.remove(0);
    }
    if segments.first() == Some(&"embed") {
        segments.remove(0);
    }

    if segments.len() >= 2 {
        let kind = segments[0].to_lowercase();
        let id = segments[1].trim();
        if matches!(kind.as_str(), "track" | "album" | "playlist") && !id.is_empty() {
            return Some((kind, id.to_string()));
        }
    }
    None
}

pub fn score_yt_candidates(
    mut candidates: Vec<SearchResult>,
    target_duration_ms: u64,
) -> Vec<SearchResult> {
    candidates.sort_by_key(|c| {
        let dur_delta = if target_duration_ms > 0 && c.duration_ms > 0 {
            (c.duration_ms as i64 - target_duration_ms as i64).unsigned_abs()
        } else {
            30_000
        };
        let title_l = c.title.to_lowercase();
        let artist_l = c.artist.to_lowercase();
        let bonus = if artist_l.ends_with(" - topic") || title_l.contains("official audio") {
            0
        } else if title_l.contains("lyrics") || title_l.contains("audio") {
            2_000
        } else if title_l.contains("live") || title_l.contains("cover") || title_l.contains("remix")
        {
            20_000
        } else {
            5_000
        };
        dur_delta.saturating_add(bonus)
    });
    candidates
}

pub async fn import_spotify_url(
    paths: &AppPaths,
    db: &Database,
    url: &str,
) -> Result<SpotifyImportResult, String> {
    let (kind, id) = parse_spotify_url(url)
        .ok_or_else(|| "Invalid Spotify URL. Expected a track, album, or playlist link.".to_string())?;

    let client = reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let embed_url = format!("https://open.spotify.com/embed/{kind}/{id}");
    let html = client
        .get(&embed_url)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch Spotify embed page: {e}"))?
        .text()
        .await
        .map_err(|e| format!("Failed to read Spotify embed HTML: {e}"))?;

    let entity = extract_next_data_entity(&html);

    let (playlist_name, cover_url, mut tracks) = if let Some(ent) = entity {
        parse_entity(&kind, &id, &ent)
    } else if kind == "track" {
        let track = fetch_oembed_track(&client, url, &id).await?;
        (None, track.artwork_url.clone(), vec![track])
    } else {
        return Err(
            "Unable to parse Spotify embed metadata. Make sure the playlist/album is public."
                .to_string(),
        );
    };

    if tracks.is_empty() {
        return Err("No tracks found in that Spotify link.".to_string());
    }

    // For single track imports, resolve the best YouTube match immediately
    let mut matched_count = 0usize;
    if kind == "track" && !tracks.is_empty() {
        let query = tracks[0].source_id.clone();
        if let Ok(candidates) = sidecar::search_ytmusic(paths, &query, 5).await {
            let ranked = score_yt_candidates(candidates, tracks[0].duration_ms);
            if let Some(best) = ranked.into_iter().next() {
                tracks[0].source_id = best.source_id;
                if tracks[0].artwork_url.is_none() {
                    tracks[0].artwork_url = best.artwork_url;
                }
                matched_count = 1;
            }
        }
    }

    let mut saved_tracks = Vec::with_capacity(tracks.len());
    for t in &tracks {
        saved_tracks.push(db.upsert_track(t)?);
    }

    let playlist = if let Some(name) = playlist_name {
        let pl = db.create_playlist(
            &name,
            Some(&format!("Imported from Spotify {kind}")),
            Some(url),
        )?;
        for t in &saved_tracks {
            db.add_track_to_playlist(&pl.id, &t.id)?;
        }
        let mut pl_updated = pl;
        pl_updated.track_count = saved_tracks.len() as u64;
        pl_updated.artwork_url = cover_url;
        Some(pl_updated)
    } else {
        None
    };

    Ok(SpotifyImportResult {
        playlist,
        tracks: saved_tracks,
        matched_count,
    })
}

fn extract_next_data_entity(html: &str) -> Option<Value> {
    let marker = r#"<script id="__NEXT_DATA__" type="application/json">"#;
    let start = html.find(marker)? + marker.len();
    let rest = &html[start..];
    let end = rest.find("</script>")?;
    let json_str = rest[..end].trim();
    let root: Value = serde_json::from_str(json_str).ok()?;
    root.pointer("/props/pageProps/state/data/entity").cloned()
}

fn extract_cover_url(entity: &Value) -> Option<String> {
    entity
        .pointer("/visualIdentity/image")
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.first())
        .and_then(|item| item.get("url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .or_else(|| {
            entity
                .pointer("/coverArt/sources")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first())
                .and_then(|item| item.get("url"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        })
}

fn parse_entity(kind: &str, id: &str, entity: &Value) -> (Option<String>, Option<String>, Vec<Track>) {
    let cover = extract_cover_url(entity);

    if kind == "track" {
        let title = entity
            .get("name")
            .or_else(|| entity.get("title"))
            .and_then(|v| v.as_str())
            .unwrap_or("Untitled Track")
            .to_string();

        let artist = entity
            .get("artists")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|a| a.get("name").and_then(|v| v.as_str()))
                    .collect::<Vec<_>>()
                    .join(", ")
            })
            .filter(|s| !s.is_empty())
            .or_else(|| {
                entity
                    .get("subtitle")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| "Unknown Artist".to_string());

        let duration_ms = entity
            .get("duration")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);

        let track = Track {
            id: format!("sp:{id}"),
            title: title.clone(),
            artist: artist.clone(),
            album: None,
            duration_ms,
            source_type: "spotify".to_string(),
            source_id: format!("{artist} - {title} official audio"),
            artwork_url: cover.clone(),
            codec: None,
            bitrate_kbps: None,
            sample_rate_hz: None,
            cached_path: None,
            liked: false,
            play_count: 0,
            created_at: String::new(),
            last_played_at: None,
        };
        return (None, cover, vec![track]);
    }

    let name = entity
        .get("name")
        .or_else(|| entity.get("title"))
        .and_then(|v| v.as_str())
        .unwrap_or("Spotify Import")
        .to_string();

    let album_name = if kind == "album" {
        Some(name.clone())
    } else {
        None
    };

    let mut tracks = Vec::new();
    if let Some(track_list) = entity.get("trackList").and_then(|v| v.as_array()) {
        for (idx, item) in track_list.iter().enumerate() {
            let title = item
                .get("title")
                .or_else(|| item.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("Untitled")
                .to_string();
            let artist = item
                .get("subtitle")
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown Artist")
                .replace('\u{00a0}', " ");
            let duration_ms = item
                .get("duration")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let track_id = item
                .get("uri")
                .and_then(|v| v.as_str())
                .and_then(|uri| uri.split(':').last())
                .map(|sp_id| format!("sp:{sp_id}"))
                .unwrap_or_else(|| format!("sp:{id}-{idx}"));

            tracks.push(Track {
                id: track_id,
                title: title.clone(),
                artist: artist.clone(),
                album: album_name.clone(),
                duration_ms,
                source_type: "spotify".to_string(),
                source_id: format!("{artist} - {title} official audio"),
                artwork_url: cover.clone(),
                codec: None,
                bitrate_kbps: None,
                sample_rate_hz: None,
                cached_path: None,
                liked: false,
                play_count: 0,
                created_at: String::new(),
                last_played_at: None,
            });
        }
    }

    (Some(name), cover, tracks)
}

async fn fetch_oembed_track(
    client: &reqwest::Client,
    url: &str,
    id: &str,
) -> Result<Track, String> {
    let oembed_url = format!(
        "https://open.spotify.com/oembed?url={}",
        urlencoding::encode(url)
    );
    let json: Value = client
        .get(&oembed_url)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch Spotify oEmbed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Invalid Spotify oEmbed response: {e}"))?;

    let title = json
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Spotify Track")
        .to_string();
    let thumbnail = json
        .get("thumbnail_url")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    Ok(Track {
        id: format!("sp:{id}"),
        title: title.clone(),
        artist: "Spotify".to_string(),
        album: None,
        duration_ms: 0,
        source_type: "spotify".to_string(),
        source_id: format!("{title} official audio"),
        artwork_url: thumbnail,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_spotify_url() {
        assert_eq!(
            parse_spotify_url("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc"),
            Some(("playlist".to_string(), "37i9dQZF1DXcBWIGoYBM5M".to_string()))
        );
        assert_eq!(
            parse_spotify_url("https://open.spotify.com/intl-th/track/4cOdK2wGLETKBW3PvgPWqT"),
            Some(("track".to_string(), "4cOdK2wGLETKBW3PvgPWqT".to_string()))
        );
        assert_eq!(
            parse_spotify_url("https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3"),
            Some(("album".to_string(), "1DFixLWuPkv3KT3TnV35m3".to_string()))
        );
        assert_eq!(
            parse_spotify_url("spotify:track:4cOdK2wGLETKBW3PvgPWqT"),
            Some(("track".to_string(), "4cOdK2wGLETKBW3PvgPWqT".to_string()))
        );
        assert_eq!(parse_spotify_url("https://example.com/not-spotify"), None);
    }

    #[test]
    fn test_parse_spotify_csv() {
        let csv = "\
Track URI,Track Name,Album Name,Artist Name(s),Duration (ms)
spotify:track:111,\"Song, With Comma\",My Album,\"Artist One, Artist Two\",215000
spotify:track:222,Plain Track,Second Album,Solo Artist,180000
";
        let db = Database::open_in_memory().expect("memory db");
        let res = import_spotify_csv(&db, "My Export", csv).expect("import csv");
        assert_eq!(res.imported_count, 2);
        assert_eq!(res.tracks[0].title, "Song, With Comma");
        assert_eq!(res.tracks[0].artist, "Artist One, Artist Two");
        assert_eq!(res.tracks[0].duration_ms, 215000);
        assert_eq!(res.tracks[0].id, "sp:111");
        assert_eq!(res.tracks[1].title, "Plain Track");
        assert!(res.playlist.is_some());
    }
}

/// Parses a single CSV line respecting double-quoted fields and escaped `""` quotes.
fn parse_csv_line(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut chars = line.chars().peekable();
    let mut in_quotes = false;

    while let Some(ch) = chars.next() {
        if in_quotes {
            if ch == '"' {
                if chars.peek() == Some(&'"') {
                    current.push('"');
                    chars.next();
                } else {
                    in_quotes = false;
                }
            } else {
                current.push(ch);
            }
        } else if ch == '"' {
            in_quotes = true;
        } else if ch == ',' {
            fields.push(current.trim().to_string());
            current.clear();
        } else {
            current.push(ch);
        }
    }
    fields.push(current.trim().to_string());
    fields
}

/// Imports an Exportify / Spotify CSV export into a new playlist in SQLite.
pub fn import_spotify_csv(
    db: &Database,
    playlist_name: &str,
    csv_text: &str,
) -> Result<ImportResult, String> {
    let mut lines = csv_text.lines().filter(|l| !l.trim().is_empty());
    let header_line = lines
        .next()
        .ok_or_else(|| "CSV is empty.".to_string())?;

    let headers: Vec<String> = parse_csv_line(header_line.trim_start_matches('\u{feff}'))
        .into_iter()
        .map(|h| h.to_lowercase())
        .collect();

    let find_col = |names: &[&str]| -> Option<usize> {
        headers.iter().position(|h| names.iter().any(|n| h == n))
    };

    let idx_title = find_col(&["track name", "title", "name"])
        .ok_or_else(|| "CSV missing 'Track Name' column.".to_string())?;
    let idx_artist = find_col(&["artist name(s)", "artist name", "artists", "artist"]);
    let idx_album = find_col(&["album name", "album"]);
    let idx_dur = find_col(&["duration (ms)", "duration_ms", "duration"]);
    let idx_uri = find_col(&["track uri", "spotify uri", "uri"]);

    let mut saved_tracks = Vec::new();
    for (i, line) in lines.enumerate() {
        let cols = parse_csv_line(line);
        let title = cols.get(idx_title).map(|s| s.as_str()).unwrap_or("").trim();
        if title.is_empty() {
            continue;
        }

        let artist = idx_artist
            .and_then(|idx| cols.get(idx))
            .map(|s| s.replace(';', ", "))
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "Unknown Artist".to_string());

        let album = idx_album
            .and_then(|idx| cols.get(idx))
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());

        let duration_ms = idx_dur
            .and_then(|idx| cols.get(idx))
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0);

        let track_id = idx_uri
            .and_then(|idx| cols.get(idx))
            .and_then(|uri| uri.split(':').last())
            .filter(|s| !s.trim().is_empty())
            .map(|id| format!("sp:{id}"))
            .unwrap_or_else(|| format!("sp:csv-{}-{i}", uuid::Uuid::new_v4()));

        let track = Track {
            id: track_id,
            title: title.to_string(),
            artist: artist.clone(),
            album,
            duration_ms,
            source_type: "spotify".to_string(),
            source_id: format!("{artist} - {title} official audio"),
            artwork_url: None,
            codec: None,
            bitrate_kbps: None,
            sample_rate_hz: None,
            cached_path: None,
            liked: false,
            play_count: 0,
            created_at: String::new(),
            last_played_at: None,
        };

        saved_tracks.push(db.upsert_track(&track)?);
    }

    if saved_tracks.is_empty() {
        return Err("No tracks could be parsed from CSV.".to_string());
    }

    let name = if playlist_name.trim().is_empty() {
        "Spotify CSV Import"
    } else {
        playlist_name.trim()
    };

    let mut playlist = db.create_playlist(name, Some("Imported from Spotify CSV"), None)?;
    for t in &saved_tracks {
        db.add_track_to_playlist(&playlist.id, &t.id)?;
    }
    playlist.track_count = saved_tracks.len() as u64;

    let imported_count = saved_tracks.len();
    Ok(ImportResult {
        source: "spotify-csv".to_string(),
        playlist: Some(playlist),
        tracks: saved_tracks,
        imported_count,
    })
}
