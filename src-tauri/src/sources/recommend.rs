use crate::db::Database;
use crate::models::{SearchResult, Track};
use crate::paths::AppPaths;
use crate::sidecar;
use crate::sources::youtube;
use std::collections::{HashMap, HashSet};

fn normalize_artist_key(artist: &str) -> String {
    artist
        .trim()
        .to_lowercase()
        .trim_end_matches(" - topic")
        .trim()
        .to_string()
}

/// Computes an affinity score per artist from the user's listening history and likes.
pub fn compute_artist_affinity(tracks: &[Track]) -> HashMap<String, f64> {
    let mut scores: HashMap<String, f64> = HashMap::new();
    for (idx, t) in tracks.iter().enumerate() {
        let key = normalize_artist_key(&t.artist);
        if key.is_empty() {
            continue;
        }
        // Tracks are ordered by recency DESC, so earlier entries get a mild recency boost
        let recency_boost = (1.0 / (1.0 + idx as f64 * 0.12)) * 1.5;
        let like_bonus = if t.liked { 4.0 } else { 0.0 };
        let plays = (t.play_count as f64).min(20.0);
        *scores.entry(key).or_insert(0.0) += plays + like_bonus + recency_boost;
    }
    scores
}

/// Selects diverse top-affinity seed tracks (at most 1 per artist).
pub fn select_seed_tracks(tracks: &[Track], max_seeds: usize) -> Vec<Track> {
    if tracks.is_empty() || max_seeds == 0 {
        return Vec::new();
    }

    let affinity = compute_artist_affinity(tracks);
    let mut ranked: Vec<&Track> = tracks.iter().collect();
    ranked.sort_by(|a, b| {
        let score_a = (a.play_count as f64)
            + (if a.liked { 5.0 } else { 0.0 })
            + affinity
                .get(&normalize_artist_key(&a.artist))
                .copied()
                .unwrap_or(0.0)
                * 0.25;
        let score_b = (b.play_count as f64)
            + (if b.liked { 5.0 } else { 0.0 })
            + affinity
                .get(&normalize_artist_key(&b.artist))
                .copied()
                .unwrap_or(0.0)
                * 0.25;
        score_b
            .partial_cmp(&score_a)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    let mut seeds = Vec::new();
    let mut seen_artists = HashSet::new();
    for track in ranked {
        let key = normalize_artist_key(&track.artist);
        if seen_artists.insert(key) {
            seeds.push(track.clone());
            if seeds.len() >= max_seeds {
                break;
            }
        }
    }
    seeds
}

/// Builds a personalized "Made For You" feed from local taste affinity + YT Music Mix discovery.
pub async fn get_personalized_recommendations(
    paths: &AppPaths,
    db: &Database,
    limit: usize,
) -> Result<Vec<Track>, String> {
    let library = db.list_tracks()?;
    if library.is_empty() {
        return Ok(Vec::new());
    }

    let affinity = compute_artist_affinity(&library);
    let seeds = select_seed_tracks(&library, 3);
    let recent_ids: HashSet<String> = library.iter().take(6).map(|t| t.id.clone()).collect();

    let mut raw_candidates: Vec<SearchResult> = Vec::new();
    for seed in &seeds {
        if let Ok(radio_tracks) = youtube::fetch_song_radio(paths, db, &seed.id, 10).await {
            for t in radio_tracks {
                raw_candidates.push(SearchResult {
                    id: t.id,
                    title: t.title,
                    artist: t.artist,
                    album: t.album,
                    duration_ms: t.duration_ms,
                    source_type: t.source_type,
                    source_id: t.source_id,
                    artwork_url: t.artwork_url,
                });
            }
        }
    }

    let filtered = sidecar::filter_and_dedupe_music(raw_candidates, "");
    let known_ids: HashSet<String> = library.iter().map(|t| t.id.clone()).collect();

    let mut scored: Vec<(f64, SearchResult)> = filtered
        .into_iter()
        .filter(|r| !recent_ids.contains(&r.id))
        .map(|r| {
            let a_key = normalize_artist_key(&r.artist);
            let a_score = affinity.get(&a_key).copied().unwrap_or(0.0);
            let novelty = if known_ids.contains(&r.id) { 0.0 } else { 3.0 };
            let topic_bonus = if r.artist.to_lowercase().ends_with(" - topic") {
                2.0
            } else {
                0.0
            };
            (a_score * 2.0 + novelty + topic_bonus, r)
        })
        .collect();

    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));

    // Cap at 2 tracks per artist for diverse recommendations
    let mut artist_counts: HashMap<String, usize> = HashMap::new();
    let mut out = Vec::new();
    for (_, r) in scored {
        let a_key = normalize_artist_key(&r.artist);
        let count = artist_counts.entry(a_key).or_insert(0);
        if *count >= 2 {
            continue;
        }
        *count += 1;
        out.push(Track {
            id: r.id,
            title: r.title,
            artist: r.artist,
            album: r.album,
            duration_ms: r.duration_ms,
            source_type: r.source_type,
            source_id: r.source_id,
            artwork_url: r.artwork_url,
            codec: None,
            bitrate_kbps: None,
            sample_rate_hz: None,
            cached_path: None,
            liked: false,
            play_count: 0,
            created_at: String::new(),
            last_played_at: None,
        });
        if out.len() >= limit {
            break;
        }
    }

    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_track(id: &str, artist: &str, plays: u64, liked: bool) -> Track {
        Track {
            id: id.to_string(),
            title: format!("Song {id}"),
            artist: artist.to_string(),
            album: None,
            duration_ms: 200_000,
            source_type: "youtube".to_string(),
            source_id: id.to_string(),
            artwork_url: None,
            codec: None,
            bitrate_kbps: None,
            sample_rate_hz: None,
            cached_path: None,
            liked,
            play_count: plays,
            created_at: String::new(),
            last_played_at: None,
        }
    }

    #[test]
    fn test_artist_affinity_and_seed_diversity() {
        let tracks = vec![
            mk_track("1", "Artist A - Topic", 5, true),
            mk_track("2", "Artist A", 4, true),
            mk_track("3", "Artist B", 3, false),
            mk_track("4", "Artist C", 1, true),
        ];

        let affinity = compute_artist_affinity(&tracks);
        assert!(affinity.get("artist a").unwrap() > affinity.get("artist b").unwrap());

        let seeds = select_seed_tracks(&tracks, 2);
        assert_eq!(seeds.len(), 2);
        assert_ne!(
            normalize_artist_key(&seeds[0].artist),
            normalize_artist_key(&seeds[1].artist),
            "seeds must be from distinct artists"
        );
    }
}
