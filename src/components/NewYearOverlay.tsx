import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FlyingSanta3DOverlay } from './FlyingSanta3DOverlay';

interface NewYearOverlayProps {
  enabled: boolean;
}

interface EmotionParticle {
  id: number;
  emoji: string;
  xPct: number;
  yPct: number;
  driftX: number;
  scale: number;
}

export const triggerScreenEmotionBurst = (emoji = '🎉', count = 8) => {
  try {
    window.dispatchEvent(
      new CustomEvent('kitest:emotion-burst', {
        detail: { emoji, count },
      })
    );
  } catch {}
};

export const triggerSantaFlightNow = () => {
  try {
    window.dispatchEvent(
      new CustomEvent('kitest:fly-santa', {
        detail: { withSound: true },
      })
    );
  } catch {}
};

export const SantaHatSvg: React.FC<{ className?: string; size?: number }> = ({
  className = '',
  size = 26,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`pointer-events-none select-none drop-shadow-[0_3px_8px_rgba(185,28,28,0.5)] ${className}`}
  >
    <defs>
      <linearGradient id="velvetHatGrad" x1="12" y1="14" x2="50" y2="44" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#ef4444" />
        <stop offset="48%" stopColor="#dc2626" />
        <stop offset="100%" stopColor="#991b1b" />
      </linearGradient>
      <linearGradient id="furTrimGrad" x1="10" y1="40" x2="10" y2="52" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="70%" stopColor="#f1f5f9" />
        <stop offset="100%" stopColor="#cbd5e1" />
      </linearGradient>
    </defs>
    <path
      d="M14 44 C17 20, 34 8, 52 17 C47 26, 46 35, 48 44 Z"
      fill="url(#velvetHatGrad)"
    />
    <path
      d="M21 38 C25 22, 35 14, 46 18 C39 22, 32 28, 29 40 Z"
      fill="#f87171"
      opacity="0.35"
    />
    <rect x="8" y="39" width="44" height="12" rx="6" fill="url(#furTrimGrad)" />
    <circle cx="53" cy="17.5" r="6.5" fill="url(#furTrimGrad)" />
    <circle cx="51" cy="15.5" r="2.2" fill="#ffffff" opacity="0.9" />
  </svg>
);

const FAIRY_BULB_COLORS = ['#fbbf24', '#ef4444', '#22c55e', '#38bdf8', '#f472b6'];

/**
 * Ultra-lightweight 60fps single-canvas snow layer (zero DOM churn, zero blur filters,
 * automatically pauses when the browser tab is hidden or prefers-reduced-motion is set).
 */
const LightweightSnowCanvas: React.FC<{ active: boolean }> = ({ active }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const count = width < 640 ? 18 : 26;
    const flakes = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + (i % 4) * 0.9,
      vy: 24 + (i % 5) * 9,
      vx: ((i % 2 === 0 ? 1 : -1) * (4 + (i % 3) * 3)),
      phase: Math.random() * Math.PI * 2,
      alpha: 0.28 + (i % 5) * 0.11,
    }));

    let rafId = 0;
    let lastTs = performance.now();
    let hidden = document.hidden;

    const onVisibility = () => {
      hidden = document.hidden;
      if (!hidden) lastTs = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', resize, { passive: true });

    const tick = (now: number) => {
      if (!hidden) {
        const dt = Math.min(0.05, Math.max(0.008, (now - lastTs) / 1000));
        lastTs = now;
        ctx.clearRect(0, 0, width, height);
        for (const f of flakes) {
          f.phase += dt * 0.9;
          f.y += f.vy * dt;
          f.x += (f.vx + Math.sin(f.phase) * 10) * dt;
          if (f.y > height + 8) {
            f.y = -8;
            f.x = Math.random() * width;
          }
          if (f.x > width + 10) f.x = -10;
          else if (f.x < -10) f.x = width + 10;

          ctx.globalAlpha = f.alpha;
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [active]);

  if (!active) return null;
  return <canvas ref={canvasRef} className="fixed inset-0 w-full h-full pointer-events-none" />;
};

export const NewYearOverlay: React.FC<NewYearOverlayProps> = ({ enabled }) => {
  const [santaFlightKey, setSantaFlightKey] = useState(0);
  const [showSantaFlight, setShowSantaFlight] = useState(false);
  const [santaWithSound, setSantaWithSound] = useState(false);
  const [emotionParticles, setEmotionParticles] = useState<EmotionParticle[]>([]);

  const fairyBulbs = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        color: FAIRY_BULB_COLORS[i % FAIRY_BULB_COLORS.length],
        delay: (i * 0.22) % 2.2,
        drop: i % 2 === 0 ? 5 : 10,
      })),
    []
  );

  // Listen for festive / emotional reaction bursts across the platform
  useEffect(() => {
    const onEmotion = (e: Event) => {
      const detail = (e as CustomEvent<{ emoji?: string; count?: number }>).detail || {};
      const emoji = detail.emoji || '🎉';
      const count = Math.min(14, Math.max(4, detail.count || 8));
      const baseId = Date.now() + Math.floor(Math.random() * 10000);
      const batch: EmotionParticle[] = Array.from({ length: count }, (_, idx) => ({
        id: baseId + idx,
        emoji,
        xPct: 16 + ((idx * 11 + Math.random() * 16) % 68),
        yPct: 58 + Math.random() * 24,
        driftX: (Math.random() - 0.5) * 120,
        scale: 0.85 + Math.random() * 0.65,
      }));
      setEmotionParticles((prev) => [...prev.slice(-18), ...batch]);
      setTimeout(() => {
        const ids = new Set(batch.map((b) => b.id));
        setEmotionParticles((prev) => prev.filter((p) => !ids.has(p.id)));
      }, 2200);
    };
    window.addEventListener('kitest:emotion-burst', onEmotion);
    return () => window.removeEventListener('kitest:emotion-burst', onEmotion);
  }, []);

  const santaFlyingRef = useRef(false);
  santaFlyingRef.current = showSantaFlight;

  // Launch 3D Santa sleigh automatically every 10 minutes (zero startup freeze, silent auto-flight) + on manual trigger (with sound)
  useEffect(() => {
    if (!enabled) {
      setShowSantaFlight(false);
      return;
    }

    const launchSanta = (withSound: boolean) => {
      if (santaFlyingRef.current) return;
      setSantaWithSound(withSound);
      setSantaFlightKey((k) => k + 1);
      setShowSantaFlight(true);
    };

    const onManualFly = (ev: Event) => {
      const withSound = Boolean((ev as CustomEvent<{ withSound?: boolean }>).detail?.withSound);
      setSantaWithSound(withSound);
      setSantaFlightKey((k) => k + 1);
      setShowSantaFlight(true);
    };
    window.addEventListener('kitest:fly-santa', onManualFly);

    const TEN_MINUTES_MS = 10 * 60 * 1000;
    const autoTimer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      launchSanta(false);
    }, TEN_MINUTES_MS);

    return () => {
      window.removeEventListener('kitest:fly-santa', onManualFly);
      window.clearInterval(autoTimer);
    };
  }, [enabled]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[45] pointer-events-none overflow-hidden select-none"
    >
      {/* Always-available floating screen emotion bursts */}
      <AnimatePresence>
        {emotionParticles.map((p) => (
          <motion.div
            key={p.id}
            initial={{ opacity: 0, y: 0, x: 0, scale: 0.4 }}
            animate={{
              opacity: [0, 1, 1, 0],
              y: -240,
              x: p.driftX,
              scale: [0.4, p.scale * 1.12, p.scale],
              rotate: [0, p.driftX > 0 ? 16 : -16],
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.9, ease: 'easeOut' }}
            style={{
              position: 'fixed',
              left: `${p.xPct}%`,
              top: `${p.yPct}%`,
              fontSize: '26px',
            }}
            className="will-change-transform"
          >
            {p.emoji}
          </motion.div>
        ))}
      </AnimatePresence>

      {enabled && (
        <>
          {/* Festive Top-Edge Twinkling Fairy Lights Garland */}
          <div className="fixed top-0 left-0 right-0 h-5 flex items-start justify-around px-2 overflow-hidden z-[46]">
            <svg
              className="absolute inset-x-0 top-0 w-full h-4 opacity-45"
              viewBox="0 0 1200 20"
              preserveAspectRatio="none"
            >
              <path
                d="M0,4 Q60,16 120,4 T240,4 T360,4 T480,4 T600,4 T720,4 T840,4 T960,4 T1080,4 T1200,4"
                stroke="#334155"
                strokeWidth="1.2"
                fill="none"
              />
            </svg>
            {fairyBulbs.map((bulb) => (
              <span
                key={bulb.id}
                style={{
                  marginTop: `${bulb.drop}px`,
                  backgroundColor: bulb.color,
                  boxShadow: `0 0 6px 1px ${bulb.color}`,
                  animationDelay: `${bulb.delay}s`,
                }}
                className="kitest-fairy-bulb w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0"
              />
            ))}
          </div>

          {/* Lightweight 60fps Canvas Snowfall (no DOM lag or blur filters) */}
          <LightweightSnowCanvas active={enabled} />

          {/* Real-Time 3D Santa Claus & Reindeer (launched on demand without freezing startup) */}
          {showSantaFlight && (
            <FlyingSanta3DOverlay
              active={showSantaFlight}
              flightKey={santaFlightKey}
              withSound={santaWithSound}
              onComplete={() => setShowSantaFlight(false)}
            />
          )}
        </>
      )}
    </div>
  );
};
