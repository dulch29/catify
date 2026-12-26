use crate::db::Database;
use crate::models::{LyricLine, LyricsData};

/// Parses LRC formatted text into sorted `LyricLine` items.
/// Handles `[mm:ss.xx]`, `[mm:ss.xxx]`, `[mm:ss]`, and multi-timestamp lines.
pub fn parse_lrc(lrc: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();

    for raw_line in lrc.lines() {
        let mut rest = raw_line.trim();
        if rest.is_empty() {
            continue;
        }

        let mut timestamps = Vec::new();
        while rest.starts_with('[') {
            let Some(close) = rest.find(']') else {
                break;
            };
            let tag = &rest[1..close];
            if let Some(ms) = parse_lrc_timestamp(tag) {
                timestamps.push(ms);
                rest = rest[close + 1..].trim_start();
            } else {
                // Skip non-timestamp metadata tags like [ar:...], [ti:...]
                timestamps.clear();
                rest = "";
                break;
            }
        }

        if timestamps.is_empty() {
            continue;
        }

        let text = rest.trim().to_string();
        for time_ms in timestamps {
            lines.push(LyricLine {
                time_ms,
                text: text.clone(),
            });
        }
    }

    lines.sort_by_key(|l| l.time_ms);
    lines
}

fn parse_lrc_timestamp(tag: &str) -> Option<u64> {
    let (mins_str, sec_part) = tag.split_once(':')?;
    let mins: u64 = mins_str.trim().parse().ok()?;

    let (secs, frac_ms) = if let Some((s, frac)) = sec_part.split_once('.') {
        let secs: u64 = s.trim().parse().ok()?;
        let frac_str = frac.trim();
        let ms = match frac_str.len() {
            1 => frac_str.parse::<u64>().ok()? * 100,
            2 => frac_str.parse::<u64>().ok()? * 10,
            3 => frac_str.parse::<u64>().ok()?,
            n if n > 3 => frac_str[..3].parse::<u64>().ok()?,
            _ => 0,
        };
        (secs, ms)
    } else {
        (sec_part.trim().parse::<u64>().ok()?, 0)
    };

    Some(mins * 60_000 + secs * 1000 + frac_ms)
}

pub fn format_lrc(lines: &[LyricLine]) -> String {
    let mut out = String::new();
    for line in lines {
        let mins = line.time_ms / 60_000;
        let secs = (line.time_ms % 60_000) / 1000;
        let centis = (line.time_ms % 1000) / 10;
        out.push_str(&format!("[{mins:02}:{secs:02}.{centis:02}]{}\n", line.text));
    }
    out
}

pub async fn fetch_lyrics(
    db: &Database,
    track_id: &str,
    title: &str,
    artist: &str,
    album: Option<&str>,
    duration_ms: u64,
) -> Result<LyricsData, String> {
    if let Some(cached) = db.get_cached_lyrics(track_id)? {
        return Ok(cached);
    }

    let client = reqwest::Client::builder()
        .user_agent("Catify/0.1 (Desktop Music Player)")
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let clean_title = strip_noise(title);
    let clean_artist = artist.trim();
    let duration_sec = duration_ms / 1000;

    let mut url = format!(
        "https://lrclib.net/api/get?artist_name={}&track_name={}",
        urlencoding::encode(clean_artist),
        urlencoding::encode(&clean_title)
    );
    if let Some(alb) = album.filter(|s| !s.trim().is_empty()) {
        url.push_str(&format!("&album_name={}", urlencoding::encode(alb)));
    }
    if duration_sec > 0 {
        url.push_str(&format!("&duration={duration_sec}"));
    }

    let mut result_json: Option<serde_json::Value> = None;

    if let Ok(resp) = client.get(&url).send().await {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                result_json = Some(json);
            }
        }
    }

    // Fallback: fuzzy search endpoint
    if result_json.is_none() {
        let search_q = format!("{clean_artist} {clean_title}");
        let search_url = format!(
            "https://lrclib.net/api/search?q={}",
            urlencoding::encode(search_q.trim())
        );
        if let Ok(resp) = client.get(&search_url).send().await {
            if resp.status().is_success() {
                if let Ok(arr) = resp.json::<Vec<serde_json::Value>>().await {
                    result_json = pick_best_lrclib_match(arr, duration_sec);
                }
            }
        }
    }

    let data = if let Some(json) = result_json {
        let synced_raw = json.get("syncedLyrics").and_then(|v| v.as_str()).unwrap_or("");
        let plain = json
            .get("plainLyrics")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .filter(|s| !s.trim().is_empty());
        let instrumental = json
            .get("instrumental")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);

        LyricsData {
            synced: parse_lrc(synced_raw),
            plain,
            instrumental,
        }
    } else {
        LyricsData {
            synced: Vec::new(),
            plain: None,
            instrumental: false,
        }
    };

    let _ = db.save_cached_lyrics(track_id, &data);
    Ok(data)
}

fn pick_best_lrclib_match(
    candidates: Vec<serde_json::Value>,
    target_duration_sec: u64,
) -> Option<serde_json::Value> {
    candidates.into_iter().min_by_key(|item| {
        let has_synced = item
            .get("syncedLyrics")
            .and_then(|v| v.as_str())
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);
        let dur = item
            .get("duration")
            .and_then(|v| v.as_f64())
            .map(|d| d.round() as i64)
            .unwrap_or(0);
        let delta = if target_duration_sec > 0 && dur > 0 {
            (dur - target_duration_sec as i64).unsigned_abs()
        } else {
            60
        };
        let penalty = if has_synced { 0 } else { 1000 };
        delta + penalty
    })
}

fn strip_noise(title: &str) -> String {
    let mut s = title.trim().to_string();
    for suffix in [
        "(Official Video)",
        "(Official Audio)",
        "(Official Music Video)",
        "(Lyric Video)",
        "(Lyrics)",
        "[Official Video]",
        "[Official Audio]",
        "[MV]",
        "MV",
    ] {
        if let Some(pos) = s.to_lowercase().find(&suffix.to_lowercase()) {
            s = s[..pos].trim().to_string();
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_lrc() {
        let sample = "\
[ar:Test Artist]
[ti:Test Song]
[00:12.50]First line
[00:05.123]Intro line
[00:20.00][00:40.00]Chorus line
";
        let parsed = parse_lrc(sample);
        assert_eq!(parsed.len(), 4);
        assert_eq!(parsed[0].time_ms, 5123);
        assert_eq!(parsed[0].text, "Intro line");
        assert_eq!(parsed[1].time_ms, 12500);
        assert_eq!(parsed[1].text, "First line");
        assert_eq!(parsed[2].time_ms, 20000);
        assert_eq!(parsed[2].text, "Chorus line");
        assert_eq!(parsed[3].time_ms, 40000);
        assert_eq!(parsed[3].text, "Chorus line");
    }
}
