import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface IceShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  alpha: number;
  pts: Array<[number, number]>;
  hue: string;
}

interface WinterFrostComposerProps {
  /** True when the user has not typed text yet (ice forms & kids skate). */
  isFrozen: boolean;
  /** Disable winter frost effects when New Year mode is toggled off. */
  enabled?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Cute animated winter kid gliding on ice skates (SVG, lightweight compositor transform).
 */
const IceSkatingKid: React.FC<{
  scarfColor: string;
  coatColor: string;
  hatColor: string;
  flip?: boolean;
}> = ({ scarfColor, coatColor, hatColor, flip = false }) => (
  <svg
    viewBox="0 0 34 38"
    className={`w-[26px] h-[29px] drop-shadow-[0_2px_4px_rgba(14,165,233,0.45)] ${
      flip ? '-scale-x-100' : ''
    }`}
    fill="none"
    aria-hidden="true"
  >
    {/* Ice skate blade sparkles */}
    <path d="M9 35H20" stroke="#E0F2FE" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M16 36H26" stroke="#BAE6FD" strokeWidth="1.5" strokeLinecap="round" />
    {/* Boots & skates */}
    <path d="M12 28L11 33.5H16" stroke="#0F172A" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M19 28L21 33.5H25" stroke="#0F172A" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    {/* Flowing scarf tail */}
    <path
      d="M13 17C8 17 5 14 2 15.5C5 18 8 19.5 13 19.5"
      fill={scarfColor}
      opacity="0.95"
    />
    {/* Coat body */}
    <path
      d="M11 17C11 14.5 13.5 13.5 16.5 13.5C19.5 13.5 22 15 22.5 18L24 27.5C24 28.5 22.5 29 17 29C11.5 29 10 28.5 10.5 27L11 17Z"
      fill={coatColor}
    />
    {/* Arms for skating balance */}
    <path d="M12 18L6 22" stroke={coatColor} strokeWidth="3.2" strokeLinecap="round" />
    <path d="M21 18L28 16" stroke={coatColor} strokeWidth="3.2" strokeLinecap="round" />
    {/* Mittens */}
    <circle cx="5.5" cy="22.5" r="2" fill={scarfColor} />
    <circle cx="28.5" cy="15.8" r="2" fill={scarfColor} />
    {/* Scarf collar */}
    <rect x="11.5" y="14" width="10.5" height="3.5" rx="1.75" fill={scarfColor} />
    {/* Head */}
    <circle cx="17" cy="9.5" r="4.8" fill="#FDE6C4" />
    {/* Rosy cheeks & smile */}
    <circle cx="19.3" cy="10.4" r="1" fill="#FB7185" opacity="0.65" />
    <circle cx="18.8" cy="8.8" r="0.65" fill="#0F172A" />
    <path d="M17.8 11.4C18.5 12.1 19.6 12 20 11.3" stroke="#7C2D12" strokeWidth="0.7" strokeLinecap="round" />
    {/* Cozy winter pom-pom hat */}
    <path d="M12 8.2C12 4.6 14.3 2.8 17 2.8C19.8 2.8 22 4.6 22 8.2H12Z" fill={hatColor} />
    <rect x="11.2" y="7.2" width="11.6" height="2.4" rx="1.2" fill="#FFFFFF" />
    <circle cx="14.2" cy="2.6" r="2.1" fill="#FFFFFF" />
  </svg>
);

export const WinterFrostComposer: React.FC<WinterFrostComposerProps> = ({
  isFrozen,
  enabled = true,
  className = '',
  children,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const prevFrozenRef = useRef<boolean>(isFrozen);
  const shardsRef = useRef<IceShard[]>([]);
  const rafRef = useRef<number>(0);
  const [shattering, setShattering] = useState(false);

  const spawnShatter = () => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(200, rect.width);
    const h = Math.max(56, rect.height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round((h + 110) * dpr);

    const colors = [
      'rgba(224,242,254,0.95)',
      'rgba(186,230,253,0.92)',
      'rgba(125,211,252,0.88)',
      'rgba(255,255,255,0.96)',
      'rgba(56,189,248,0.78)',
    ];

    const shards: IceShard[] = [];
    for (let i = 0; i < 38; i++) {
      const side = i < 20 ? 0 : i < 30 ? 1 : 2;
      const sx =
        side === 0
          ? Math.random() * w
          : side === 1
          ? Math.random() * 28
          : w - Math.random() * 28;
      const sy = side === 0 ? Math.random() * 14 : Math.random() * h;
      const sz = 4 + Math.random() * 9;
      shards.push({
        x: sx,
        y: sy + 18,
        vx: (Math.random() - 0.5) * 165,
        vy: -55 - Math.random() * 120,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 11,
        size: sz,
        alpha: 0.92 + Math.random() * 0.08,
        hue: colors[i % colors.length],
        pts: [
          [0, -sz],
          [sz * (0.6 + Math.random() * 0.4), -sz * 0.15],
          [sz * 0.25, sz * (0.65 + Math.random() * 0.35)],
          [-sz * 0.72, sz * 0.2],
        ],
      });
    }
    shardsRef.current = shards;
    setShattering(true);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h + 110);

      let alive = 0;
      for (const s of shardsRef.current) {
        s.vy += 430 * dt; // crisp ice gravity
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vrot * dt;
        s.alpha -= dt * 0.95;
        if (s.alpha <= 0.02 || s.y > h + 104) continue;
        alive += 1;

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.globalAlpha = Math.max(0, s.alpha);
        ctx.fillStyle = s.hue;
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(s.pts[0][0], s.pts[0][1]);
        for (let k = 1; k < s.pts.length; k++) {
          ctx.lineTo(s.pts[k][0], s.pts[k][1]);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      if (alive > 0) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setShattering(false);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (enabled && !prefersReduced && prevFrozenRef.current && !isFrozen) {
      spawnShatter();
    }
    prevFrozenRef.current = isFrozen;
  }, [isFrozen, enabled]);

  useEffect(() => {
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const activeFrost = enabled && isFrozen;

  return (
    <div ref={wrapRef} className={`relative ${className}`}>
      {/* Tiny joyful kids ice skating across the frozen top rim when idle */}
      <AnimatePresence>
        {activeFrost && (
          <motion.div
            key="skating-kids-track"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8, scale: 0.9 }}
            transition={{ duration: 0.25 }}
            className="pointer-events-none absolute -top-[25px] left-3 right-3 h-[29px] overflow-hidden z-20"
            aria-hidden="true"
          >
            {/* Thin icy rink shimmer line */}
            <div className="absolute bottom-[1px] left-0 right-0 h-[3px] rounded-full bg-gradient-to-r from-sky-200/40 via-white/90 to-sky-200/40 shadow-[0_0_8px_rgba(125,211,252,0.85)]" />

            {/* Kid 1 skating left -> right -> left */}
            <motion.div
              animate={{ x: ['4%', '74%', '4%'], y: [0, -2, 0, -1.5, 0] }}
              transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute bottom-0 left-0 right-0"
            >
              <IceSkatingKid coatColor="#ef4444" scarfColor="#facc15" hatColor="#2563eb" />
            </motion.div>

            {/* Kid 2 skating right -> left -> right */}
            <motion.div
              animate={{ x: ['84%', '20%', '84%'], y: [0, -2.2, 0, -1, 0] }}
              transition={{ duration: 8.8, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute bottom-0 left-0 right-0"
            >
              <IceSkatingKid coatColor="#0284c7" scarfColor="#fb7185" hatColor="#dc2626" flip />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Composer Child */}
      <div className="relative z-10">{children}</div>

      {/* Crystalline Frost / Ice Rim Overlay when idle */}
      <AnimatePresence>
        {activeFrost && (
          <motion.div
            key="composer-frost-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none absolute inset-0 z-10 rounded-[1.12rem] border-2 border-sky-200/90 dark:border-sky-300/75 shadow-[inset_0_0_18px_rgba(186,230,253,0.55),0_0_18px_rgba(56,189,248,0.28)] overflow-hidden"
            aria-hidden="true"
          >
            {/* Corner frost crystals */}
            <svg viewBox="0 0 100 40" className="absolute top-0 left-0 w-24 h-10 opacity-85" fill="none">
              <path d="M0 0L22 14L12 2L38 9L24 0" fill="rgba(224,242,254,0.65)" />
              <path d="M0 10L16 18L6 24" stroke="rgba(255,255,255,0.9)" strokeWidth="1.2" />
              <path d="M8 0L18 12L28 4" stroke="rgba(186,230,253,0.95)" strokeWidth="1" />
            </svg>
            <svg viewBox="0 0 100 40" className="absolute top-0 right-0 w-24 h-10 -scale-x-100 opacity-85" fill="none">
              <path d="M0 0L22 14L12 2L38 9L24 0" fill="rgba(224,242,254,0.65)" />
              <path d="M0 10L16 18L6 24" stroke="rgba(255,255,255,0.9)" strokeWidth="1.2" />
              <path d="M8 0L18 12L28 4" stroke="rgba(186,230,253,0.95)" strokeWidth="1" />
            </svg>
            {/* Hanging delicate icicles along top inside rim */}
            <div className="absolute top-0 left-4 right-4 flex justify-between opacity-75">
              {[7, 11, 6, 13, 8, 10, 6, 12, 8, 9, 6].map((hh, i) => (
                <span
                  key={i}
                  style={{ height: `${hh}px` }}
                  className="w-[4px] rounded-b-full bg-gradient-to-b from-white/95 via-sky-200/80 to-transparent"
                />
              ))}
            </div>
            {/* Sweeping icy sheen glint */}
            <motion.div
              animate={{ x: ['-120%', '220%'] }}
              transition={{ duration: 4.4, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/35 to-transparent skew-x-[-20deg]"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Canvas for realistic tumbling shattered ice shards when user starts typing */}
      <canvas
        ref={canvasRef}
        className={`pointer-events-none absolute -top-[18px] left-0 right-0 z-30 ${
          shattering ? 'opacity-100' : 'opacity-0'
        }`}
        aria-hidden="true"
      />
    </div>
  );
};
