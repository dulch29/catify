use crate::db::Database;
use crate::models::CacheStats;
use crate::paths::AppPaths;
use crate::sidecar::sanitize_filename_id;
use std::fs;
use std::time::SystemTime;

pub const DEFAULT_CACHE_MAX_MB: u64 = 1024;
pub const SETTING_CACHE_MAX_MB: &str = "cache_max_mb";

pub fn read_cache_max_mb(db: &Database) -> u64 {
    db.get_setting(SETTING_CACHE_MAX_MB)
        .ok()
        .flatten()
        .and_then(|v| v.trim().parse::<u64>().ok())
        .filter(|&v| v > 0)
        .unwrap_or(DEFAULT_CACHE_MAX_MB)
}

pub fn get_cache_stats(paths: &AppPaths, db: &Database) -> Result<CacheStats, String> {
    let max_mb = read_cache_max_mb(db);
    let mut total_bytes: u64 = 0;
    let mut file_count: u64 = 0;

    if let Ok(entries) = fs::read_dir(&paths.cache) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    total_bytes = total_bytes.saturating_add(meta.len());
                    file_count += 1;
                }
            }
        }
    }

    Ok(CacheStats {
        total_bytes,
        file_count,
        max_mb,
    })
}

pub fn prune_lru_cache(
    paths: &AppPaths,
    db: &Database,
    active_track_id: Option<&str>,
) -> Result<u64, String> {
    let max_bytes = read_cache_max_mb(db).saturating_mul(1024 * 1024);
    prune_cache_to_limit(paths, db, max_bytes, active_track_id)
}

fn prune_cache_to_limit(
    paths: &AppPaths,
    db: &Database,
    max_bytes: u64,
    active_track_id: Option<&str>,
) -> Result<u64, String> {
    let protected_stem = active_track_id.map(sanitize_filename_id);

    let mut files: Vec<(std::path::PathBuf, u64, SystemTime)> = Vec::new();
    let mut total_bytes: u64 = 0;

    if let Ok(entries) = fs::read_dir(&paths.cache) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    let size = meta.len();
                    let mtime = meta.modified().unwrap_or(SystemTime::UNIX_EPOCH);
                    total_bytes = total_bytes.saturating_add(size);
                    files.push((path, size, mtime));
                }
            }
        }
    }

    if total_bytes <= max_bytes {
        return Ok(0);
    }

    // Oldest files first (LRU by mtime)
    files.sort_by_key(|(_, _, mtime)| *mtime);

    let mut removed_bytes: u64 = 0;
    for (path, size, _) in files {
        if total_bytes <= max_bytes {
            break;
        }

        if let Some(ref stem) = protected_stem {
            let file_stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
            if file_stem == stem {
                continue;
            }
        }

        if fs::remove_file(&path).is_ok() {
            total_bytes = total_bytes.saturating_sub(size);
            removed_bytes = removed_bytes.saturating_add(size);
            let _ = db.clear_cached_path_by_file(&path.display().to_string());
        }
    }

    Ok(removed_bytes)
}

pub fn clear_cache(
    paths: &AppPaths,
    db: &Database,
    active_track_id: Option<&str>,
) -> Result<CacheStats, String> {
    let protected_stem = active_track_id.map(sanitize_filename_id);

    if let Ok(entries) = fs::read_dir(&paths.cache) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(ref stem) = protected_stem {
                    let file_stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
                    if file_stem == stem {
                        continue;
                    }
                }
                let _ = fs::remove_file(&path);
            }
        }
    }

    db.clear_all_cached_paths(active_track_id)?;
    get_cache_stats(paths, db)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::thread;
    use std::time::Duration;

    #[test]
    fn test_lru_pruning_respects_active_track() {
        let tmp_root = std::env::temp_dir().join(format!("catify-cache-test-{}", uuid::Uuid::new_v4()));
        let cache_dir = tmp_root.join("cache");
        fs::create_dir_all(&cache_dir).expect("create temp cache dir");

        let paths = AppPaths {
            root: tmp_root.clone(),
            bin: tmp_root.join("bin"),
            cache: cache_dir.clone(),
            db: tmp_root.join("db"),
            exports: tmp_root.join("exports"),
        };
        let db = Database::open_in_memory().expect("memory db");

        // File 1: active track (oldest mtime, must NOT be deleted)
        let active_id = "yt:active_track";
        let f1 = cache_dir.join(format!("{}.m4a", sanitize_filename_id(active_id)));
        fs::File::create(&f1).unwrap().write_all(&vec![0u8; 600]).unwrap();
        thread::sleep(Duration::from_millis(25));

        // File 2: older inactive track (should be deleted first)
        let f2 = cache_dir.join("yt_old_track.m4a");
        fs::File::create(&f2).unwrap().write_all(&vec![0u8; 600]).unwrap();
        thread::sleep(Duration::from_millis(25));

        // File 3: newer inactive track (should survive)
        let f3 = cache_dir.join("yt_new_track.m4a");
        fs::File::create(&f3).unwrap().write_all(&vec![0u8; 600]).unwrap();

        let removed = prune_cache_to_limit(&paths, &db, 1200, Some(active_id)).expect("prune");
        assert_eq!(removed, 600);
        assert!(f1.exists(), "active track must be preserved");
        assert!(!f2.exists(), "oldest inactive track should be evicted");
        assert!(f3.exists(), "newer inactive track should remain");

        let _ = fs::remove_dir_all(&tmp_root);
    }
}
