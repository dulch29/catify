use crate::models::EqSettings;
use rustfft::{num_complex::Complex, Fft, FftPlanner};
use std::f32::consts::PI;
use std::sync::Arc;

pub const EQ_BAND_FREQS_HZ: [f32; 10] = [
    32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];
pub const SPECTRUM_BARS: usize = 24;
const FFT_SIZE: usize = 512;

#[derive(Debug, Clone, Copy)]
struct BiquadCoeffs {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
}

impl Default for BiquadCoeffs {
    fn default() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
        }
    }
}

impl BiquadCoeffs {
    fn peaking(freq_hz: f32, sample_rate: f32, gain_db: f32, q: f32) -> Self {
        let clamped_gain = gain_db.clamp(-12.0, 12.0);
        if clamped_gain.abs() < 0.01 || sample_rate <= 0.0 || freq_hz >= sample_rate * 0.45 {
            return Self::default();
        }

        let a = 10.0_f32.powf(clamped_gain / 40.0);
        let w0 = 2.0 * PI * freq_hz / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 / (2.0 * q);

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w0;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w0;
        let a2 = 1.0 - alpha / a;

        Self {
            b0: b0 / a0,
            b1: b1 / a0,
            b2: b2 / a0,
            a1: a1 / a0,
            a2: a2 / a0,
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
struct BiquadState {
    z1: f32,
    z2: f32,
}

impl BiquadState {
    #[inline]
    fn process(&mut self, x: f32, c: &BiquadCoeffs) -> f32 {
        let y = c.b0 * x + self.z1;
        self.z1 = c.b1 * x - c.a1 * y + self.z2;
        self.z2 = c.b2 * x - c.a2 * y;
        if y.is_finite() {
            y
        } else {
            self.z1 = 0.0;
            self.z2 = 0.0;
            x
        }
    }
}

pub struct TenBandEq {
    enabled: bool,
    sample_rate: f32,
    bands_db: [f32; 10],
    coeffs: [BiquadCoeffs; 10],
    left: [BiquadState; 10],
    right: [BiquadState; 10],
}

impl TenBandEq {
    pub fn new(sample_rate: u32) -> Self {
        Self {
            enabled: false,
            sample_rate: sample_rate.max(8_000) as f32,
            bands_db: [0.0; 10],
            coeffs: [BiquadCoeffs::default(); 10],
            left: [BiquadState::default(); 10],
            right: [BiquadState::default(); 10],
        }
    }

    pub fn update(&mut self, settings: &EqSettings, sample_rate: u32) {
        self.enabled = settings.enabled;
        let sr = sample_rate.max(8_000) as f32;
        if (sr - self.sample_rate).abs() > 1.0 || self.bands_db != settings.bands_db {
            self.sample_rate = sr;
            self.bands_db = settings.bands_db;
            for (i, freq) in EQ_BAND_FREQS_HZ.iter().enumerate() {
                self.coeffs[i] = BiquadCoeffs::peaking(*freq, self.sample_rate, self.bands_db[i], 1.41);
            }
        }
    }

    pub fn reset(&mut self) {
        self.left = [BiquadState::default(); 10];
        self.right = [BiquadState::default(); 10];
    }

    #[inline]
    pub fn process_stereo(&mut self, mut l: f32, mut r: f32) -> (f32, f32) {
        if !self.enabled {
            return (l, r);
        }
        for i in 0..10 {
            let c = &self.coeffs[i];
            l = self.left[i].process(l, c);
            r = self.right[i].process(r, c);
        }
        (l, r)
    }
}

pub struct LoudnessNormalizer {
    enabled: bool,
    rms_sq: f32,
    gain: f32,
}

impl LoudnessNormalizer {
    pub fn new() -> Self {
        Self {
            enabled: false,
            rms_sq: 0.04,
            gain: 1.0,
        }
    }

    pub fn set_enabled(&mut self, enabled: bool) {
        self.enabled = enabled;
        if !enabled {
            self.gain = 1.0;
        }
    }

    pub fn reset(&mut self) {
        self.rms_sq = 0.04;
        self.gain = 1.0;
    }

    #[inline]
    pub fn process_stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        if !self.enabled {
            return (l, r);
        }

        let mono_sq = 0.5 * (l * l + r * r);
        self.rms_sq = self.rms_sq * 0.9995 + mono_sq * 0.0005;
        let rms = self.rms_sq.sqrt().max(0.01);

        // Target roughly -14 LUFS (~0.20 RMS)
        let target_gain = (0.20 / rms).clamp(0.25, 2.5);
        self.gain = self.gain * 0.999 + target_gain * 0.001;

        let out_l = (l * self.gain).tanh();
        let out_r = (r * self.gain).tanh();
        (out_l, out_r)
    }
}

pub struct SpectrumAnalyzer {
    fft: Arc<dyn Fft<f32>>,
    window: [f32; FFT_SIZE],
    ring: [f32; FFT_SIZE],
    write_pos: usize,
    scratch: Vec<Complex<f32>>,
    bars: [f32; SPECTRUM_BARS],
}

impl SpectrumAnalyzer {
    pub fn new() -> Self {
        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let mut window = [0.0_f32; FFT_SIZE];
        for (i, w) in window.iter_mut().enumerate() {
            *w = 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE as f32 - 1.0)).cos());
        }
        Self {
            fft,
            window,
            ring: [0.0; FFT_SIZE],
            write_pos: 0,
            scratch: vec![Complex::new(0.0, 0.0); FFT_SIZE],
            bars: [0.0; SPECTRUM_BARS],
        }
    }

    pub fn reset(&mut self) {
        self.ring = [0.0; FFT_SIZE];
        self.write_pos = 0;
        self.bars = [0.0; SPECTRUM_BARS];
    }

    #[inline]
    pub fn push_mono(&mut self, sample: f32) {
        self.ring[self.write_pos] = if sample.is_finite() { sample } else { 0.0 };
        self.write_pos = (self.write_pos + 1) % FFT_SIZE;
    }

    pub fn compute_bars(&mut self, sample_rate: u32) -> Vec<f32> {
        for i in 0..FFT_SIZE {
            let idx = (self.write_pos + i) % FFT_SIZE;
            self.scratch[i] = Complex::new(self.ring[idx] * self.window[i], 0.0);
        }

        self.fft.process(&mut self.scratch);

        let sr = sample_rate.max(8_000) as f32;
        let half = FFT_SIZE / 2;
        let min_freq = 32.0_f32;
        let max_freq = (sr * 0.44).min(18_000.0);
        let log_min = min_freq.ln();
        let log_max = max_freq.ln();

        for b in 0..SPECTRUM_BARS {
            let t0 = b as f32 / SPECTRUM_BARS as f32;
            let t1 = (b + 1) as f32 / SPECTRUM_BARS as f32;
            let f0 = (log_min + (log_max - log_min) * t0).exp();
            let f1 = (log_min + (log_max - log_min) * t1).exp();

            let bin0 = ((f0 * FFT_SIZE as f32) / sr).floor().max(1.0) as usize;
            let bin1 = ((f1 * FFT_SIZE as f32) / sr).ceil().max(bin0 as f32 + 1.0) as usize;
            let bin0 = bin0.min(half - 1);
            let bin1 = bin1.min(half);

            let mut max_mag = 0.0_f32;
            for bin in &self.scratch[bin0..bin1] {
                let mag = bin.norm() / (FFT_SIZE as f32 * 0.25);
                if mag > max_mag {
                    max_mag = mag;
                }
            }

            let db = 20.0 * max_mag.max(1e-6).log10();
            let norm = ((db + 56.0) / 56.0).clamp(0.0, 1.0);
            self.bars[b] = self.bars[b] * 0.70 + norm * 0.30;
        }

        self.bars.to_vec()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_eq_flat_passthrough() {
        let mut eq = TenBandEq::new(48_000);
        eq.update(
            &EqSettings {
                enabled: true,
                preset: "flat".to_string(),
                bands_db: [0.0; 10],
            },
            48_000,
        );
        let (l, r) = eq.process_stereo(0.42, -0.37);
        assert!((l - 0.42).abs() < 1e-5);
        assert!((r + 0.37).abs() < 1e-5);
    }

    #[test]
    fn test_spectrum_analyzer_sine_peak() {
        let mut analyzer = SpectrumAnalyzer::new();
        let sr = 48_000u32;
        let freq = 1000.0_f32;
        for i in 0..FFT_SIZE {
            let s = (2.0 * PI * freq * i as f32 / sr as f32).sin() * 0.9;
            analyzer.push_mono(s);
        }
        let mut bars = Vec::new();
        for _ in 0..5 {
            bars = analyzer.compute_bars(sr);
        }
        assert_eq!(bars.len(), SPECTRUM_BARS);
        let max_val = bars.iter().cloned().fold(0.0_f32, f32::max);
        assert!(max_val > 0.7, "expected clear peak for 1kHz sine, got {max_val}");
        // Peak should sit roughly in the mid-frequency bars
        let peak_idx = bars
            .iter()
            .enumerate()
            .max_by(|a, b| a.1.partial_cmp(b.1).unwrap())
            .map(|(i, _)| i)
            .unwrap();
        assert!(peak_idx > 6 && peak_idx < 18, "unexpected peak bin index {peak_idx}");
    }
}
