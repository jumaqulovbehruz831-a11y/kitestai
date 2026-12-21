import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { playKitestSound } from './KitestEmblem';
import { KitestAiEmblemMark } from './KitestAiEmblem';

interface KitestFloatingRobotMascotProps {
  onOpenAi: () => void;
  soundEnabled?: boolean;
  newYearMode?: boolean;
}

const MASCOT_POS_STORAGE_KEY = 'kitest_mascot_pos';

export const KitestFloatingRobotMascot: React.FC<KitestFloatingRobotMascotProps> = ({
  onOpenAi,
  soundEnabled = true,
  newYearMode = true,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(MASCOT_POS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.x === 'number' && typeof parsed?.y === 'number') {
          return { x: parsed.x, y: parsed.y };
        }
      }
    } catch {}
    return null;
  });

  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const startPtrRef = useRef({ px: 0, py: 0, ox: 0, oy: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  const clampPos = (x: number, y: number): { x: number; y: number } => {
    if (typeof window === 'undefined') return { x, y };
    const w = containerRef.current?.offsetWidth || 88;
    const h = containerRef.current?.offsetHeight || 88;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    return {
      x: Math.min(Math.max(8, x), maxX),
      y: Math.min(Math.max(8, y), maxY),
    };
  };

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => (prev ? clampPos(prev.x, prev.y) : prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      const dx = e.clientX - startPtrRef.current.px;
      const dy = e.clientY - startPtrRef.current.py;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
        movedRef.current = true;
      }
      const clamped = clampPos(startPtrRef.current.ox + dx, startPtrRef.current.oy + dy);
      setPos(clamped);
    };

    const onPointerUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      setIsDragging(false);
      setPos((current) => {
        if (current) {
          try {
            localStorage.setItem(MASCOT_POS_STORAGE_KEY, JSON.stringify(current));
          } catch {}
        }
        return current;
      });
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = containerRef.current?.getBoundingClientRect();
    const ox = pos ? pos.x : rect ? rect.left : window.innerWidth - 104;
    const oy = pos ? pos.y : rect ? rect.top : window.innerHeight - 104;
    draggingRef.current = true;
    movedRef.current = false;
    setIsDragging(true);
    startPtrRef.current = { px: e.clientX, py: e.clientY, ox, oy };
  };

  const handleClick = () => {
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    playKitestSound('coin', soundEnabled);
    onOpenAi();
  };

  const positionStyle: React.CSSProperties = pos
    ? { left: `${pos.x}px`, top: `${pos.y}px`, touchAction: 'none' }
    : { right: '20px', bottom: '20px', touchAction: 'none' };

  return (
    <div
      ref={containerRef}
      style={positionStyle}
      onPointerDown={handlePointerDown}
      className="fixed z-40 select-none pointer-events-auto cursor-grab active:cursor-grabbing"
    >
      <motion.button
        type="button"
        onClick={handleClick}
        aria-label="KITESTAI Yordamçisini oçiş"
        title="KITESTAI Yordamçisi — bosing yoki surib joylaştirining"
        animate={
          isDragging
            ? { scale: 1.08, rotate: 0, y: 0 }
            : { y: [-3, 3, -3], rotate: [-1.5, 1.5, -1.5] }
        }
        transition={
          isDragging
            ? { duration: 0.12 }
            : { duration: 3.6, repeat: Infinity, ease: 'easeInOut' }
        }
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.94 }}
        className="relative group flex items-center justify-center w-20 h-20 sm:w-[88px] sm:h-[88px] rounded-full bg-transparent border-0 outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-grab active:cursor-grabbing"
      >
        {/* Soft frameless ambient halo (no rectangular box!) */}
        <span
          aria-hidden="true"
          className="absolute inset-1 rounded-full bg-gradient-to-tr from-amber-400/45 via-yellow-300/35 to-sky-400/40 blur-xl opacity-80 group-hover:opacity-100 transition-opacity pointer-events-none"
        />

        {/* Large, easy-to-hold circular AI emblem with zero cramped rectangle */}
        <span className="relative flex items-center justify-center w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full bg-white/95 dark:bg-slate-900/90 shadow-[0_12px_36px_rgba(245,158,11,0.42)] ring-2 ring-amber-300/75 overflow-hidden">
          <KitestAiEmblemMark size={newYearMode ? 62 : 52} forceSantaHat={newYearMode} />
        </span>

        {/* Tiny live pulse dot */}
        <span
          aria-hidden="true"
          className="absolute bottom-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-slate-900 shadow-sm"
        />
      </motion.button>
    </div>
  );
};
