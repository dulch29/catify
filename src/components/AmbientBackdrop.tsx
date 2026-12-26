import { useEffect, useRef } from "react";
import { api } from "@/lib/api";

interface AmbientBackdropProps {
  artworkUrl?: string | null;
  videoUrl?: string | null;
  showVideo?: boolean;
  active?: boolean;
  immersive?: boolean;
}

/**
 * GPU-composited Apple Music fluid color mesh + optional Spotify Canvas MV backdrop.
 * Drives energy-reactive pulsing via direct DOM refs + requestAnimationFrame
 * so this component NEVER triggers React re-renders during playback.
 */
export function AmbientBackdrop({
  artworkUrl,
  videoUrl,
  showVideo = false,
  active = false,
  immersive = false,
}: AmbientBackdropProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const orb1Ref = useRef<HTMLDivElement | null>(null);
  const orb2Ref = useRef<HTMLDivElement | null>(null);
  const catRef = useRef<HTMLImageElement | null>(null);
  const energyRef = useRef(0);
  const activeRef = useRef(active);
  const immersiveRef = useRef(immersive);
  activeRef.current = active;
  immersiveRef.current = immersive;

  const renderVideo = Boolean(showVideo && videoUrl);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let rafId: number | null = null;

    const applyFrame = () => {
      rafId = null;
      const e = energyRef.current;
      const isActive = activeRef.current;
      const isImm = immersiveRef.current;

      if (orb1Ref.current) {
        const s = isActive ? 1 + e * (isImm ? 0.14 : 0.1) : 1;
        orb1Ref.current.style.transform = `translate3d(0,0,0) scale(${s.toFixed(3)})`;
      }
      if (orb2Ref.current) {
        const s = isActive ? 1 + e * 0.09 : 1;
        orb2Ref.current.style.transform = `translate3d(0,0,0) scale(${s.toFixed(3)})`;
      }
      if (catRef.current) {
        const baseOp = isImm ? 0.14 : 0.09;
        const op = isActive ? baseOp + e * (isImm ? 0.08 : 0.05) : baseOp;
        catRef.current.style.opacity = op.toFixed(3);
        catRef.current.style.transform = isActive
          ? `translate3d(0, ${(-e * 10).toFixed(1)}px, 0) scale(${(1 + e * 0.05).toFixed(3)})`
          : "translate3d(0,0,0) scale(1)";
      }
    };

    api
      .onAudioSpectrum((bars) => {
        if (!Array.isArray(bars) || bars.length === 0) return;
        const slice = bars.slice(0, 10);
        const avg = slice.reduce((acc, v) => acc + v, 0) / slice.length;
        energyRef.current = energyRef.current * 0.72 + avg * 0.28;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(applyFrame);
        }
      })
      .then((fn) => {
        unlisten = fn;
      });

    return () => {
      unlisten?.();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !videoUrl || !showVideo) return;
    if (active) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [active, videoUrl, showVideo]);

  const orbOpacity = renderVideo ? (immersive ? 0.45 : 0.36) : immersive ? 0.92 : 0.84;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Skip heavy full-screen blurred artwork layer when MV video is active */}
      {artworkUrl && !renderVideo && (
        <img
          src={artworkUrl}
          alt=""
          className={
            immersive
              ? "h-full w-full scale-115 object-cover opacity-50 blur-[64px] saturate-[1.5] transition-opacity duration-700"
              : "h-full w-full scale-110 object-cover opacity-32 blur-[64px] saturate-150 transition-opacity duration-700"
          }
        />
      )}

      {/* Spotify Canvas-style muted looping MV background */}
      {renderVideo && (
        <video
          ref={videoRef}
          key={videoUrl}
          src={videoUrl ?? undefined}
          muted
          loop
          playsInline
          autoPlay
          className={
            immersive
              ? "absolute inset-0 h-full w-full scale-105 object-cover opacity-50 transition-opacity duration-700"
              : "absolute inset-0 h-full w-full scale-105 object-cover opacity-[0.36] transition-opacity duration-700"
          }
        />
      )}

      {/* Pure radial-gradient orbs (zero CSS blur pass, GPU compositor only) */}
      <div
        ref={orb1Ref}
        className="absolute -left-1/4 -top-1/4 h-[90%] w-[80%] rounded-full will-change-transform"
        style={{
          background:
            "radial-gradient(circle, var(--music-glow-1) 0%, transparent 65%)",
          opacity: orbOpacity,
          transform: "translate3d(0,0,0)",
        }}
      />

      <div
        ref={orb2Ref}
        className="absolute -bottom-1/4 -right-1/4 h-[90%] w-[80%] rounded-full will-change-transform"
        style={{
          background:
            "radial-gradient(circle, var(--music-glow-2) 0%, transparent 67%)",
          opacity: orbOpacity,
          transform: "translate3d(0,0,0)",
        }}
      />

      {/* Subtle beat-reactive Catify watermark (shown when MV video isn't active) */}
      {!renderVideo && (
        <img
          ref={catRef}
          src="/catify-vibing.png"
          alt=""
          className="pointer-events-none absolute -bottom-8 right-6 h-[280px] w-[280px] object-contain will-change-transform motion-reduce:transform-none md:h-[320px] md:w-[320px]"
          style={{
            mixBlendMode: "screen",
            opacity: immersive ? 0.14 : 0.09,
            transform: "translate3d(0,0,0)",
          }}
        />
      )}

      {/* Readability veil */}
      <div
        className={
          immersive
            ? "absolute inset-0 bg-black/38 transition-colors duration-700"
            : "absolute inset-0 bg-background/46 transition-colors duration-700"
        }
      />
    </div>
  );
}
