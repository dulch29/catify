use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone)]
pub struct AppPaths {
    pub root: PathBuf,
    pub bin: PathBuf,
    pub cache: PathBuf,
    pub db: PathBuf,
    pub exports: PathBuf,
}

impl AppPaths {
    pub fn init() -> Result<Self, String> {
        let base = dirs::data_dir()
            .ok_or_else(|| "Unable to resolve OS AppData directory".to_string())?;
        let root = base.join("Catify");
        let bin = root.join("bin");
        let cache = root.join("cache");
        let db = root.join("db");
        let exports = dirs::audio_dir()
            .unwrap_or_else(|| root.clone())
            .join("Catify");

        for dir in [&root, &bin, &cache, &db, &exports] {
            fs::create_dir_all(dir)
                .map_err(|e| format!("Failed to create directory {}: {e}", dir.display()))?;
        }

        Ok(Self {
            root,
            bin,
            cache,
            db,
            exports,
        })
    }

    pub fn db_file(&self) -> PathBuf {
        self.db.join("catify.sqlite")
    }

    pub fn ytdlp_managed_path(&self) -> PathBuf {
        #[cfg(windows)]
        {
            self.bin.join("yt-dlp.exe")
        }
        #[cfg(not(windows))]
        {
            self.bin.join("yt-dlp")
        }
    }

    pub fn ffmpeg_managed_path(&self) -> PathBuf {
        #[cfg(windows)]
        {
            self.bin.join("ffmpeg.exe")
        }
        #[cfg(not(windows))]
        {
            self.bin.join("ffmpeg")
        }
    }
}
