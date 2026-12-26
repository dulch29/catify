pub mod dsp;

use crate::models::{DspSettings, PlaybackState, PlaybackStatus};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use dsp::{LoudnessNormalizer, SpectrumAnalyzer, TenBandEq, SPECTRUM_BARS};
use ringbuf::traits::{Consumer, Observer, Producer, Split};
use ringbuf::HeapRb;
use std::fs::File;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::{FormatOptions, SeekMode, SeekTo};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;
use tauri::{AppHandle, Emitter};

pub const EVENT_PLAYBACK_STATE: &str = "catify://playback-state";
pub const EVENT_TRACK_ENDED: &str = "catify://track-ended";
pub const EVENT_AUDIO_SPECTRUM: &str = "catify://audio-spectrum";

enum AudioCommand {
    LoadAndPlay {
        path: PathBuf,
        track_id: String,
        duration_ms: u64,
        codec: Option<String>,
    },
    #[allow(dead_code)]
    Play,
    #[allow(dead_code)]
    Pause,
    TogglePlay,
    Seek(u64),
    SetVolume(f32),
    UpdateDsp(DspSettings),
    Stop,
}

/// Converts interleaved multi-channel PCM f32 frames to interleaved stereo f32 frames
/// resampled linearly from `src_rate` to `dst_rate`.
pub fn resample_stereo_linear(
    interleaved: &[f32],
    channels: usize,
    src_rate: u32,
    dst_rate: u32,
    frac_pos: &mut f64,
) -> Vec<f32> {
    if channels == 0 || interleaved.is_empty() || src_rate == 0 || dst_rate == 0 {
        return Vec::new();
    }

    let src_frames = interleaved.len() / channels;
    if src_frames == 0 {
        return Vec::new();
    }

    if src_rate == dst_rate && channels == 2 {
        return interleaved[..src_frames * 2].to_vec();
    }

    let step = src_rate as f64 / dst_rate as f64;
    let mut out = Vec::with_capacity(((src_frames as f64 / step).ceil() as usize + 2) * 2);

    while *frac_pos < src_frames as f64 {
        let idx = *frac_pos as usize;
        let t = (*frac_pos - idx as f64) as f32;
        let next_idx = (idx + 1).min(src_frames - 1);

        let (l0, r0) = frame_to_stereo(interleaved, channels, idx);
        let (l1, r1) = frame_to_stereo(interleaved, channels, next_idx);

        out.push(l0 + (l1 - l0) * t);
        out.push(r0 + (r1 - r0) * t);

        *frac_pos += step;
    }

    *frac_pos -= src_frames as f64;
    if *frac_pos < 0.0 {
        *frac_pos = 0.0;
    }

    out
}

#[inline]
fn frame_to_stereo(interleaved: &[f32], channels: usize, frame_idx: usize) -> (f32, f32) {
    let base = frame_idx * channels;
    let left = interleaved[base];
    let right = if channels >= 2 {
        interleaved[base + 1]
    } else {
        left
    };
    (left, right)
}

struct ActiveDecoder {
    format: Box<dyn symphonia::core::formats::FormatReader>,
    decoder: Box<dyn symphonia::core::codecs::Decoder>,
    track_id: u32,
    sample_rate: u32,
    channels: usize,
    duration_ms: u64,
    frac_pos: f64,
    eof: bool,
    pending: Vec<f32>,
    pending_offset: usize,
}

impl ActiveDecoder {
    fn open(path: &PathBuf, fallback_duration_ms: u64) -> Result<Self, String> {
        let file = File::open(path)
            .map_err(|e| format!("Failed to open audio file {}: {e}", path.display()))?;
        let mss = MediaSourceStream::new(Box::new(file), Default::default());

        let mut hint = Hint::new();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(ext);
        }

        let probed = symphonia::default::get_probe()
            .format(
                &hint,
                mss,
                &FormatOptions::default(),
                &MetadataOptions::default(),
            )
            .map_err(|e| format!("Failed to probe audio format: {e}"))?;

        let format = probed.format;
        let track = format
            .tracks()
            .iter()
            .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
            .ok_or_else(|| "No decodable audio track found".to_string())?;

        let track_id = track.id;
        let sample_rate = track.codec_params.sample_rate.unwrap_or(44_100);
        let channels = track
            .codec_params
            .channels
            .map(|c| c.count())
            .unwrap_or(2)
            .max(1);

        let duration_ms = match (track.codec_params.n_frames, track.codec_params.time_base) {
            (Some(n_frames), Some(tb)) => {
                let time = tb.calc_time(n_frames);
                (time.seconds * 1000) + (time.frac * 1000.0).round() as u64
            }
            (Some(n_frames), None) if sample_rate > 0 => {
                (n_frames * 1000) / sample_rate as u64
            }
            _ => fallback_duration_ms,
        };

        let decoder = symphonia::default::get_codecs()
            .make(&track.codec_params, &DecoderOptions::default())
            .map_err(|e| format!("Failed to initialize audio decoder: {e}"))?;

        Ok(Self {
            format,
            decoder,
            track_id,
            sample_rate,
            channels,
            duration_ms,
            frac_pos: 0.0,
            eof: false,
            pending: Vec::new(),
            pending_offset: 0,
        })
    }

    fn seek(&mut self, position_ms: u64) -> Result<(), String> {
        let secs = position_ms / 1000;
        let frac = (position_ms % 1000) as f64 / 1000.0;
        self.format
            .seek(
                SeekMode::Coarse,
                SeekTo::Time {
                    time: Time::new(secs, frac),
                    track_id: Some(self.track_id),
                },
            )
            .map_err(|e| format!("Seek failed: {e}"))?;
        self.decoder.reset();
        self.pending.clear();
        self.pending_offset = 0;
        self.frac_pos = 0.0;
        self.eof = false;
        Ok(())
    }

    fn decode_next_resampled(&mut self, dst_rate: u32) -> Result<bool, String> {
        loop {
            let packet = match self.format.next_packet() {
                Ok(pkt) => pkt,
                Err(SymphoniaError::IoError(err))
                    if err.kind() == std::io::ErrorKind::UnexpectedEof =>
                {
                    self.eof = true;
                    return Ok(false);
                }
                Err(SymphoniaError::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(e) => return Err(format!("Demux error: {e}")),
            };

            if packet.track_id() != self.track_id {
                continue;
            }

            let decoded = match self.decoder.decode(&packet) {
                Ok(buf) => buf,
                Err(SymphoniaError::DecodeError(_)) => continue,
                Err(e) => return Err(format!("Decode error: {e}")),
            };

            let spec = *decoded.spec();
            let src_rate = spec.rate;
            let channels = spec.channels.count().max(1);
            self.sample_rate = src_rate;
            self.channels = channels;

            let mut sample_buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
            sample_buf.copy_interleaved_ref(decoded);
            let resampled = resample_stereo_linear(
                sample_buf.samples(),
                channels,
                src_rate,
                dst_rate,
                &mut self.frac_pos,
            );

            self.pending = resampled;
            self.pending_offset = 0;
            return Ok(true);
        }
    }
}

pub struct AudioEngine {
    tx: Sender<AudioCommand>,
    state: Arc<Mutex<PlaybackState>>,
    dsp: Arc<Mutex<DspSettings>>,
}

impl AudioEngine {
    pub fn new(app: AppHandle) -> Self {
        let (tx, rx) = mpsc::channel::<AudioCommand>();
        let state = Arc::new(Mutex::new(PlaybackState::default()));
        let dsp = Arc::new(Mutex::new(DspSettings::default()));
        let state_clone = Arc::clone(&state);

        thread::Builder::new()
            .name("catify-audio-engine".to_string())
            .spawn(move || {
                run_audio_thread(app, rx, state_clone);
            })
            .expect("Failed to spawn audio engine thread");

        Self { tx, state, dsp }
    }

    pub fn update_dsp(&self, settings: DspSettings) -> Result<(), String> {
        if let Ok(mut d) = self.dsp.lock() {
            *d = settings.clone();
        }
        self.tx
            .send(AudioCommand::UpdateDsp(settings))
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn get_dsp(&self) -> DspSettings {
        self.dsp.lock().map(|d| d.clone()).unwrap_or_default()
    }

    pub fn load_and_play(
        &self,
        path: PathBuf,
        track_id: String,
        duration_ms: u64,
        codec: Option<String>,
    ) -> Result<(), String> {
        self.tx
            .send(AudioCommand::LoadAndPlay {
                path,
                track_id,
                duration_ms,
                codec,
            })
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn play(&self) -> Result<(), String> {
        self.tx
            .send(AudioCommand::Play)
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn pause(&self) -> Result<(), String> {
        self.tx
            .send(AudioCommand::Pause)
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn toggle_play(&self) -> Result<(), String> {
        self.tx
            .send(AudioCommand::TogglePlay)
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn seek(&self, position_ms: u64) -> Result<(), String> {
        self.tx
            .send(AudioCommand::Seek(position_ms))
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn set_volume(&self, volume: f32) -> Result<(), String> {
        self.tx
            .send(AudioCommand::SetVolume(volume.clamp(0.0, 1.0)))
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn stop(&self) -> Result<(), String> {
        self.tx
            .send(AudioCommand::Stop)
            .map_err(|e| format!("Audio thread unreachable: {e}"))
    }

    pub fn set_loading(&self, track_id: String, duration_ms: u64) {
        if let Ok(mut s) = self.state.lock() {
            s.status = PlaybackStatus::Loading;
            s.track_id = Some(track_id);
            s.position_ms = 0;
            s.duration_ms = duration_ms;
            s.error = None;
        }
    }

    pub fn set_error(&self, track_id: String, message: String) {
        if let Ok(mut s) = self.state.lock() {
            s.status = PlaybackStatus::Error;
            s.track_id = Some(track_id);
            s.error = Some(message);
        }
    }

    pub fn get_state(&self) -> PlaybackState {
        self.state.lock().map(|s| s.clone()).unwrap_or_default()
    }
}

fn emit_state(app: &AppHandle, state: &Arc<Mutex<PlaybackState>>) {
    if let Ok(snapshot) = state.lock() {
        let _ = app.emit(EVENT_PLAYBACK_STATE, snapshot.clone());
    }
}

fn init_output_stream(
    is_playing: Arc<AtomicBool>,
    volume_bits: Arc<AtomicU32>,
    consumed_frames: Arc<AtomicU64>,
    clear_flag: Arc<AtomicBool>,
) -> Result<(cpal::Stream, ringbuf::HeapProd<f32>, u32, usize), String> {
    let host = cpal::default_host();
    let device = host
        .default_output_device()
        .ok_or_else(|| "No default audio output device found".to_string())?;
    let supported = device
        .default_output_config()
        .map_err(|e| format!("Failed to query default output config: {e}"))?;

    let sample_rate = supported.sample_rate().0;
    let out_channels = supported.channels() as usize;
    let config: cpal::StreamConfig = supported.into();

    // 2 seconds of stereo f32 buffer
    let rb_capacity = (sample_rate as usize) * 2 * 2;
    let rb = HeapRb::<f32>::new(rb_capacity);
    let (prod, mut cons) = rb.split();

    let stream = device
        .build_output_stream(
            &config,
            move |data: &mut [f32], _| {
                if clear_flag.swap(false, Ordering::AcqRel) {
                    cons.clear();
                }

                if !is_playing.load(Ordering::Acquire) {
                    data.fill(0.0);
                    return;
                }

                let vol = f32::from_bits(volume_bits.load(Ordering::Relaxed));
                let mut frames_played: u64 = 0;

                for frame in data.chunks_mut(out_channels) {
                    if cons.occupied_len() >= 2 {
                        let l = cons.try_pop().unwrap_or(0.0) * vol;
                        let r = cons.try_pop().unwrap_or(0.0) * vol;
                        if out_channels == 1 {
                            frame[0] = (l + r) * 0.5;
                        } else {
                            frame[0] = l;
                            frame[1] = r;
                            for ch in frame.iter_mut().skip(2) {
                                *ch = 0.0;
                            }
                        }
                        frames_played += 1;
                    } else {
                        frame.fill(0.0);
                    }
                }

                if frames_played > 0 {
                    consumed_frames.fetch_add(frames_played, Ordering::Relaxed);
                }
            },
            |err| {
                eprintln!("[Catify Audio] Output stream error: {err}");
            },
            None,
        )
        .map_err(|e| format!("Failed to build CPAL output stream: {e}"))?;

    stream
        .play()
        .map_err(|e| format!("Failed to start CPAL output stream: {e}"))?;

    Ok((stream, prod, sample_rate, out_channels))
}

fn run_audio_thread(app: AppHandle, rx: Receiver<AudioCommand>, state: Arc<Mutex<PlaybackState>>) {
    let is_playing = Arc::new(AtomicBool::new(false));
    let volume_bits = Arc::new(AtomicU32::new(0.8_f32.to_bits()));
    let consumed_frames = Arc::new(AtomicU64::new(0));
    let clear_flag = Arc::new(AtomicBool::new(false));

    let (_stream, mut prod, dst_rate, _out_ch) = match init_output_stream(
        Arc::clone(&is_playing),
        Arc::clone(&volume_bits),
        Arc::clone(&consumed_frames),
        Arc::clone(&clear_flag),
    ) {
        Ok(res) => res,
        Err(err) => {
            if let Ok(mut s) = state.lock() {
                s.status = PlaybackStatus::Error;
                s.error = Some(err);
            }
            emit_state(&app, &state);
            return;
        }
    };

    let mut decoder: Option<ActiveDecoder> = None;
    let mut base_position_ms: u64 = 0;
    let mut last_emit = Instant::now();
    let mut last_spectrum_emit = Instant::now();
    let mut active_track_id: Option<String> = None;

    let mut dsp_settings = DspSettings::default();
    let mut eq = TenBandEq::new(dst_rate);
    let mut normalizer = LoudnessNormalizer::new();
    let mut analyzer = SpectrumAnalyzer::new();
    let mut fade_in_frames: u64 = 0;

    loop {
        let timeout = if decoder.is_some() && is_playing.load(Ordering::Relaxed) {
            Duration::from_millis(12)
        } else {
            Duration::from_millis(100)
        };

        match rx.recv_timeout(timeout) {
            Ok(cmd) => {
                match cmd {
                    AudioCommand::LoadAndPlay {
                        path,
                        track_id,
                        duration_ms,
                        codec,
                    } => {
                        is_playing.store(false, Ordering::Release);
                        clear_flag.store(true, Ordering::Release);
                        consumed_frames.store(0, Ordering::Release);
                        base_position_ms = 0;

                        match ActiveDecoder::open(&path, duration_ms) {
                            Ok(dec) => {
                                let resolved_duration = if dec.duration_ms > 0 {
                                    dec.duration_ms
                                } else {
                                    duration_ms
                                };
                                let src_rate = dec.sample_rate;
                                active_track_id = Some(track_id.clone());
                                decoder = Some(dec);
                                eq.reset();
                                normalizer.reset();
                                analyzer.reset();
                                fade_in_frames = 0;
                                is_playing.store(true, Ordering::Release);

                                if let Ok(mut s) = state.lock() {
                                    s.status = PlaybackStatus::Playing;
                                    s.track_id = Some(track_id);
                                    s.position_ms = 0;
                                    s.duration_ms = resolved_duration;
                                    s.codec = codec;
                                    s.sample_rate_hz = Some(src_rate);
                                    s.error = None;
                                }
                            }
                            Err(err) => {
                                decoder = None;
                                active_track_id = None;
                                if let Ok(mut s) = state.lock() {
                                    s.status = PlaybackStatus::Error;
                                    s.track_id = Some(track_id);
                                    s.error = Some(err);
                                }
                            }
                        }
                        emit_state(&app, &state);
                        last_emit = Instant::now();
                    }
                    AudioCommand::Play => {
                        if decoder.is_some() {
                            is_playing.store(true, Ordering::Release);
                            if let Ok(mut s) = state.lock() {
                                s.status = PlaybackStatus::Playing;
                            }
                            emit_state(&app, &state);
                        }
                    }
                    AudioCommand::Pause => {
                        if decoder.is_some() {
                            is_playing.store(false, Ordering::Release);
                            if let Ok(mut s) = state.lock() {
                                s.status = PlaybackStatus::Paused;
                            }
                            let _ = app.emit(EVENT_AUDIO_SPECTRUM, vec![0.0_f32; SPECTRUM_BARS]);
                            emit_state(&app, &state);
                        }
                    }
                    AudioCommand::TogglePlay => {
                        if decoder.is_some() {
                            let next = !is_playing.load(Ordering::Acquire);
                            is_playing.store(next, Ordering::Release);
                            if !next {
                                let _ = app.emit(EVENT_AUDIO_SPECTRUM, vec![0.0_f32; SPECTRUM_BARS]);
                            }
                            if let Ok(mut s) = state.lock() {
                                s.status = if next {
                                    PlaybackStatus::Playing
                                } else {
                                    PlaybackStatus::Paused
                                };
                            }
                            emit_state(&app, &state);
                        }
                    }
                    AudioCommand::Seek(pos_ms) => {
                        if let Some(dec) = decoder.as_mut() {
                            let clamped = pos_ms.min(dec.duration_ms.max(pos_ms));
                            if dec.seek(clamped).is_ok() {
                                base_position_ms = clamped;
                                consumed_frames.store(0, Ordering::Release);
                                clear_flag.store(true, Ordering::Release);
                                if let Ok(mut s) = state.lock() {
                                    s.position_ms = clamped;
                                }
                                emit_state(&app, &state);
                            }
                        }
                    }
                    AudioCommand::SetVolume(vol) => {
                        let clamped = vol.clamp(0.0, 1.0);
                        volume_bits.store(clamped.to_bits(), Ordering::Relaxed);
                        if let Ok(mut s) = state.lock() {
                            s.volume = clamped;
                        }
                        emit_state(&app, &state);
                    }
                    AudioCommand::UpdateDsp(new_dsp) => {
                        eq.update(&new_dsp.eq, dst_rate);
                        normalizer.set_enabled(new_dsp.normalize_loudness);
                        dsp_settings = new_dsp;
                    }
                    AudioCommand::Stop => {
                        is_playing.store(false, Ordering::Release);
                        clear_flag.store(true, Ordering::Release);
                        consumed_frames.store(0, Ordering::Release);
                        decoder = None;
                        active_track_id = None;
                        base_position_ms = 0;
                        analyzer.reset();
                        let _ = app.emit(EVENT_AUDIO_SPECTRUM, vec![0.0_f32; SPECTRUM_BARS]);
                        if let Ok(mut s) = state.lock() {
                            s.status = PlaybackStatus::Idle;
                            s.track_id = None;
                            s.position_ms = 0;
                            s.duration_ms = 0;
                            s.codec = None;
                            s.sample_rate_hz = None;
                            s.error = None;
                        }
                        emit_state(&app, &state);
                    }
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }

        // Fill ring buffer from active decoder
        if let Some(dec) = decoder.as_mut() {
            if is_playing.load(Ordering::Acquire) {
                let mut iterations = 0;
                while prod.vacant_len() >= 2048 && iterations < 16 {
                    iterations += 1;
                    if dec.pending_offset < dec.pending.len() {
                        let remaining = &dec.pending[dec.pending_offset..];
                        let written = prod.push_slice(remaining);
                        dec.pending_offset += written;
                        if written == 0 {
                            break;
                        }
                    } else if dec.eof {
                        break;
                    } else if let Ok(has_more) = dec.decode_next_resampled(dst_rate) {
                        if !has_more {
                            break;
                        }
                        let cf_frames = (dsp_settings.crossfade_sec.max(0.0) * dst_rate as f32) as u64;
                        let dur_ms = dec.duration_ms;
                        let cur_frames = consumed_frames.load(Ordering::Relaxed);
                        let est_pos_ms = base_position_ms + (cur_frames * 1000) / dst_rate as u64;
                        let fade_out_ms = (dsp_settings.crossfade_sec.max(0.0) * 1000.0) as u64;

                        for frame in dec.pending.chunks_exact_mut(2) {
                            let (mut l, mut r) = eq.process_stereo(frame[0], frame[1]);
                            (l, r) = normalizer.process_stereo(l, r);

                            let mut env = 1.0_f32;
                            if cf_frames > 0 && fade_in_frames < cf_frames {
                                env *= fade_in_frames as f32 / cf_frames as f32;
                                fade_in_frames += 1;
                            }
                            if fade_out_ms > 0 && dur_ms > fade_out_ms && est_pos_ms >= dur_ms - fade_out_ms {
                                let rem = dur_ms.saturating_sub(est_pos_ms) as f32;
                                env *= (rem / fade_out_ms as f32).clamp(0.0, 1.0);
                            }

                            l = (l * env).clamp(-1.0, 1.0);
                            r = (r * env).clamp(-1.0, 1.0);
                            if !l.is_finite() { l = 0.0; }
                            if !r.is_finite() { r = 0.0; }

                            frame[0] = l;
                            frame[1] = r;
                            analyzer.push_mono((l + r) * 0.5);
                        }
                    } else {
                        dec.eof = true;
                        break;
                    }
                }

                let frames = consumed_frames.load(Ordering::Relaxed);
                let elapsed_ms = (frames * 1000) / dst_rate as u64;
                let current_pos = base_position_ms + elapsed_ms;

                if dec.eof
                    && dec.pending_offset >= dec.pending.len()
                    && prod.occupied_len() < 1024
                {
                    let ended_id = active_track_id.take();
                    is_playing.store(false, Ordering::Release);
                    clear_flag.store(true, Ordering::Release);
                    consumed_frames.store(0, Ordering::Release);
                    base_position_ms = 0;
                    decoder = None;

                    if let Ok(mut s) = state.lock() {
                        s.status = PlaybackStatus::Idle;
                        s.position_ms = s.duration_ms;
                    }
                    emit_state(&app, &state);
                    if let Some(id) = ended_id {
                        let _ = app.emit(EVENT_AUDIO_SPECTRUM, vec![0.0_f32; SPECTRUM_BARS]);
                        let _ = app.emit(EVENT_TRACK_ENDED, id);
                    }
                } else {
                    if last_spectrum_emit.elapsed() >= Duration::from_millis(66) {
                        let bars = analyzer.compute_bars(dst_rate);
                        let _ = app.emit(EVENT_AUDIO_SPECTRUM, bars);
                        last_spectrum_emit = Instant::now();
                    }
                    if last_emit.elapsed() >= Duration::from_millis(250) {
                        if let Ok(mut s) = state.lock() {
                            s.position_ms = if s.duration_ms > 0 {
                                current_pos.min(s.duration_ms)
                            } else {
                                current_pos
                            };
                        }
                        emit_state(&app, &state);
                        last_emit = Instant::now();
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resampler_ratio() {
        // 1 second of 44.1 kHz stereo sine-ish ramp -> 48 kHz stereo
        let src_rate = 44_100u32;
        let dst_rate = 48_000u32;
        let mut input = Vec::with_capacity(src_rate as usize * 2);
        for i in 0..src_rate {
            let v = (i as f32 / src_rate as f32) * 2.0 - 1.0;
            input.push(v);
            input.push(-v);
        }

        let mut frac = 0.0;
        let out = resample_stereo_linear(&input, 2, src_rate, dst_rate, &mut frac);
        let out_frames = out.len() / 2;

        // Expect ~48,000 stereo frames within ±2 frames rounding tolerance
        assert!(
            (out_frames as i64 - dst_rate as i64).abs() <= 2,
            "expected ~{dst_rate} frames, got {out_frames}"
        );
        // Verify stereo inversion preserved
        assert!((out[0] + out[1]).abs() < 1e-5);
        assert!((out[1000] + out[1001]).abs() < 1e-4);

        // Verify mono upmix to stereo
        let mono = vec![0.25_f32, 0.5, 0.75, 1.0];
        let mut mono_frac = 0.0;
        let upmixed = resample_stereo_linear(&mono, 1, 48_000, 48_000, &mut mono_frac);
        assert_eq!(upmixed.len(), 8);
        assert_eq!(upmixed[0], 0.25);
        assert_eq!(upmixed[1], 0.25);
    }
}
