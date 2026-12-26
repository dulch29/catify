import type { DspSettings } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SpectrumVisualizer } from "@/components/SpectrumVisualizer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface EqualizerViewProps {
  dsp: DspSettings;
  onUpdateDsp: (next: DspSettings) => void;
  autoRadio: boolean;
  onToggleAutoRadio: (enabled: boolean) => void;
}

const BAND_LABELS = [
  "32",
  "64",
  "125",
  "250",
  "500",
  "1k",
  "2k",
  "4k",
  "8k",
  "16k",
];

const PRESETS: Record<string, { label: string; bands: number[] }> = {
  flat: { label: "Flat", bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bass: { label: "Bass Boost", bands: [6, 5.5, 4, 2, 0, 0, 0, 0, 1, 1.5] },
  vocal: { label: "Vocal Clarity", bands: [-2, -1, 0, 1.5, 3, 4, 3.5, 2, 0, -1] },
  warm: { label: "Studio Warm", bands: [2.5, 2, 1.5, 0.5, 0, -0.5, 0, 1, 1.5, 2] },
  electronic: { label: "Electronic", bands: [5, 4.5, 1.5, 0, -1.5, 1.5, 0.5, 2, 4, 4.5] },
  acoustic: { label: "Acoustic", bands: [3, 2, 1, 0.5, 1, 1, 2, 2.5, 3, 2] },
  night: { label: "Late Night", bands: [-2, -1, 1, 2, 2, 1, 0, -1, -2, -3] },
};

const CROSSFADE_OPTIONS = [0, 2, 4, 6, 8];

export function EqualizerView({
  dsp,
  onUpdateDsp,
  autoRadio,
  onToggleAutoRadio,
}: EqualizerViewProps) {
  const handleToggleEq = () => {
    onUpdateDsp({
      ...dsp,
      eq: { ...dsp.eq, enabled: !dsp.eq.enabled },
    });
  };

  const handlePreset = (key: string) => {
    const preset = PRESETS[key];
    if (!preset) return;
    onUpdateDsp({
      ...dsp,
      eq: {
        enabled: true,
        preset: key,
        bandsDb: [...preset.bands],
      },
    });
  };

  const handleBandChange = (idx: number, val: number) => {
    const nextBands = [...dsp.eq.bandsDb];
    nextBands[idx] = val;
    onUpdateDsp({
      ...dsp,
      eq: {
        enabled: true,
        preset: "custom",
        bandsDb: nextBands,
      },
    });
  };

  return (
    <section className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-border px-6 py-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            Audio DSP Studio
          </h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Real-time 10-band Rust biquad EQ, loudness normalization, crossfade & FFT spectrum
          </p>
        </div>
        <Button
          variant={dsp.eq.enabled ? "brand" : "secondary"}
          size="sm"
          onClick={handleToggleEq}
        >
          {dsp.eq.enabled ? "EQ Enabled" : "EQ Bypassed"}
        </Button>
      </header>

      <div className="studio-scroll flex-1 overflow-y-auto px-6 py-6">
        <div className="flex max-w-3xl flex-col gap-5">
          {/* Live FFT Spectrum */}
          <Card className="liquid-glass rounded-xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-foreground">
                Real-Time Spectrum (FFT)
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                24 bands · post-DSP
              </span>
            </div>
            <SpectrumVisualizer variant="stage" />
          </Card>

          {/* 10-Band Equalizer */}
          <Card className="liquid-glass rounded-xl p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-foreground">
                10-Band Graphic Equalizer
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(PRESETS).map(([key, p]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handlePreset(key)}
                    className={cn(
                      "rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
                      dsp.eq.preset === key && dsp.eq.enabled
                        ? "border-brand/60 bg-brand/15 text-brand"
                        : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-10 gap-2 pt-2">
              {BAND_LABELS.map((label, idx) => {
                const db = dsp.eq.bandsDb[idx] ?? 0;
                return (
                  <div
                    key={label}
                    className="flex flex-col items-center gap-2"
                  >
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {db > 0 ? `+${db.toFixed(1)}` : db.toFixed(1)}
                    </span>
                    <div className="relative flex h-36 w-8 items-center justify-center">
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={db}
                        aria-label={`${label} Hz gain`}
                        onChange={(e) =>
                          handleBandChange(idx, Number(e.target.value))
                        }
                        className="h-32 w-6 cursor-pointer accent-[#ff5500]"
                        style={{
                          writingMode: "vertical-lr",
                          direction: "rtl",
                        }}
                      />
                    </div>
                    <span className="text-xs font-medium text-foreground tabular-nums">
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Playback Dynamics */}
          <Card className="liquid-glass divide-y divide-border rounded-xl p-0">
            <div className="flex items-center justify-between p-4">
              <div>
                <h3 className="text-sm font-medium text-foreground">
                  Loudness Normalization
                </h3>
                <p className="text-xs text-muted-foreground">
                  Soft RMS leveling targeting -14 LUFS with tanh limiter
                </p>
              </div>
              <Button
                variant={dsp.normalizeLoudness ? "brand" : "secondary"}
                size="sm"
                onClick={() =>
                  onUpdateDsp({
                    ...dsp,
                    normalizeLoudness: !dsp.normalizeLoudness,
                  })
                }
              >
                {dsp.normalizeLoudness ? "On" : "Off"}
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <h3 className="text-sm font-medium text-foreground">
                  Crossfade Envelope
                </h3>
                <p className="text-xs text-muted-foreground">
                  Smooth fade-in and fade-out transitions between tracks
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {CROSSFADE_OPTIONS.map((sec) => {
                  const active = Math.abs(dsp.crossfadeSec - sec) < 0.1;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() =>
                        onUpdateDsp({ ...dsp, crossfadeSec: sec })
                      }
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors cursor-pointer",
                        active
                          ? "border-brand/60 bg-brand/15 text-brand"
                          : "border-border bg-card/50 text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {sec === 0 ? "Off" : `${sec}s`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between p-4">
              <div>
                <h3 className="text-sm font-medium text-foreground">
                  Auto-Queue Song Radio
                </h3>
                <p className="text-xs text-muted-foreground">
                  Automatically queue related YouTube Music tracks when your queue ends
                </p>
              </div>
              <Button
                variant={autoRadio ? "brand" : "secondary"}
                size="sm"
                onClick={() => onToggleAutoRadio(!autoRadio)}
              >
                {autoRadio ? "On" : "Off"}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}
