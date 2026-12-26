export interface MusicTheme {
  accent: string;
  accentRgb: string;
  glow1: string;
  glow2: string;
}

export const DEFAULT_MUSIC_THEME: MusicTheme = {
  accent: "#ff5500",
  accentRgb: "255, 85, 0",
  glow1: "rgba(255, 85, 0, 0.34)",
  glow2: "rgba(110, 86, 207, 0.22)",
};

const MOOD_PALETTES: MusicTheme[] = [
  {
    accent: "#6366f1",
    accentRgb: "99, 102, 241",
    glow1: "rgba(99, 102, 241, 0.36)",
    glow2: "rgba(56, 189, 248, 0.24)",
  },
  {
    accent: "#f97316",
    accentRgb: "249, 115, 22",
    glow1: "rgba(249, 115, 22, 0.36)",
    glow2: "rgba(236, 72, 153, 0.22)",
  },
  {
    accent: "#10b981",
    accentRgb: "16, 185, 129",
    glow1: "rgba(16, 185, 129, 0.34)",
    glow2: "rgba(6, 182, 212, 0.24)",
  },
  {
    accent: "#ec4899",
    accentRgb: "236, 72, 153",
    glow1: "rgba(236, 72, 153, 0.34)",
    glow2: "rgba(139, 92, 246, 0.26)",
  },
  {
    accent: "#06b6d4",
    accentRgb: "6, 182, 212",
    glow1: "rgba(6, 182, 212, 0.34)",
    glow2: "rgba(59, 130, 246, 0.24)",
  },
  {
    accent: "#eab308",
    accentRgb: "234, 179, 8",
    glow1: "rgba(234, 179, 8, 0.30)",
    glow2: "rgba(249, 115, 22, 0.22)",
  },
  {
    accent: "#8b5cf6",
    accentRgb: "139, 92, 246",
    glow1: "rgba(139, 92, 246, 0.36)",
    glow2: "rgba(236, 72, 153, 0.20)",
  },
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function paletteFromSeed(seed?: string): MusicTheme {
  if (!seed) return DEFAULT_MUSIC_THEME;
  return MOOD_PALETTES[hashString(seed) % MOOD_PALETTES.length];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => clampByte(v).toString(16).padStart(2, "0"))
      .join("")
  );
}

function boostSaturation(r: number, g: number, b: number): [number, number, number] {
  const avg = (r + g + b) / 3;
  const factor = 1.25;
  let nr = avg + (r - avg) * factor;
  let ng = avg + (g - avg) * factor;
  let nb = avg + (b - avg) * factor;
  // Ensure readable brightness on dark glass
  const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
  if (lum < 95) {
    const lift = 95 / Math.max(lum, 1);
    nr *= lift;
    ng *= lift;
    nb *= lift;
  }
  return [clampByte(nr), clampByte(ng), clampByte(nb)];
}

export async function extractMusicTheme(
  artworkUrl?: string | null,
  seedKey?: string
): Promise<MusicTheme> {
  if (!artworkUrl) {
    return paletteFromSeed(seedKey);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    const timeout = window.setTimeout(() => {
      resolve(paletteFromSeed(seedKey || artworkUrl));
    }, 2500);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(paletteFromSeed(seedKey || artworkUrl));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;

        let r2Sum = 0;
        let g2Sum = 0;
        let b2Sum = 0;
        let w2Sum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (r + g + b) / 3;

          if (lum < 25 || lum > 235) continue;

          const weight = 0.25 + sat * 2.5;
          if (i < data.length / 2) {
            rSum += r * weight;
            gSum += g * weight;
            bSum += b * weight;
            wSum += weight;
          } else {
            r2Sum += r * weight;
            g2Sum += g * weight;
            b2Sum += b * weight;
            w2Sum += weight;
          }
        }

        if (wSum < 1) {
          resolve(paletteFromSeed(seedKey || artworkUrl));
          return;
        }

        const [r1, g1, b1] = boostSaturation(rSum / wSum, gSum / wSum, bSum / wSum);
        const [r2, g2, b2] =
          w2Sum >= 1
            ? boostSaturation(r2Sum / w2Sum, g2Sum / w2Sum, b2Sum / w2Sum)
            : [r1, g1, b1];

        resolve({
          accent: rgbToHex(r1, g1, b1),
          accentRgb: `${r1}, ${g1}, ${b1}`,
          glow1: `rgba(${r1}, ${g1}, ${b1}, 0.36)`,
          glow2: `rgba(${r2}, ${g2}, ${b2}, 0.26)`,
        });
      } catch {
        // CORS-tainted canvas: fall back cleanly to deterministic palette
        resolve(paletteFromSeed(seedKey || artworkUrl));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(paletteFromSeed(seedKey || artworkUrl));
    };

    img.src = artworkUrl;
  });
}

export function applyMusicTheme(theme: MusicTheme): void {
  const root = document.documentElement;
  root.style.setProperty("--music-accent", theme.accent);
  root.style.setProperty("--music-accent-rgb", theme.accentRgb);
  root.style.setProperty("--music-glow-1", theme.glow1);
  root.style.setProperty("--music-glow-2", theme.glow2);
}
