import React, { useEffect, useId, useState } from 'react';
import { motion } from 'motion/react';

export const KITESTAI_SANTA_HAT_LOGO_URL =
  '/assets/aistudio/photo_2026-12-18_21-55-19_7c8fc8f7.jpg';

export function useGlobalNewYearMode(): boolean {
  const [active, setActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kitest_new_year_mode') !== 'false';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const sync = () => {
      try {
        setActive(localStorage.getItem('kitest_new_year_mode') !== 'false');
      } catch {}
    };
    window.addEventListener('kitest:newyear-change', sync);
    return () => window.removeEventListener('kitest:newyear-change', sync);
  }, []);

  return active;
}

const KITESTAI_GOLD_RIBBON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160" width="240" height="160" fill="none">
  <defs>
    <linearGradient id="kaiGoldMain" x1="15%" y1="10%" x2="88%" y2="90%">
      <stop offset="0%" stop-color="#FEF08A"/>
      <stop offset="22%" stop-color="#FACC15"/>
      <stop offset="50%" stop-color="#CA8A04"/>
      <stop offset="76%" stop-color="#FDE047"/>
      <stop offset="100%" stop-color="#B45309"/>
    </linearGradient>
    <linearGradient id="kaiGoldSpec" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#FFFBEB"/>
      <stop offset="35%" stop-color="#FEF08A" stop-opacity="0.9"/>
      <stop offset="65%" stop-color="#EAB308" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#78350F" stop-opacity="0.7"/>
    </linearGradient>
    <filter id="kaiShadow" x="-15%" y="-15%" width="130%" height="135%">
      <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#92400E" flood-opacity="0.35"/>
    </filter>
  </defs>
  <g filter="url(#kaiShadow)" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 82 96 C 68 122 24 118 20 80 C 16 44 52 26 84 44 C 102 54 114 82 128 112" stroke="#EAB308" stroke-width="20"/>
    <path d="M 82 96 C 68 122 24 118 20 80 C 16 44 52 26 84 44 C 102 54 114 82 128 112" stroke="url(#kaiGoldMain)" stroke-width="20"/>
    <path d="M 82 96 C 68 122 24 118 20 80 C 16 44 52 26 84 44 C 102 54 114 82 128 112" stroke="url(#kaiGoldSpec)" stroke-width="7"/>
    <path d="M 127 48 C 141 78 152 106 172 116 C 204 130 226 102 220 72 C 214 40 174 36 160 66 C 156 75 158 83 164 87" stroke="#EAB308" stroke-width="20"/>
    <path d="M 127 48 C 141 78 152 106 172 116 C 204 130 226 102 220 72 C 214 40 174 36 160 66 C 156 75 158 83 164 87" stroke="url(#kaiGoldMain)" stroke-width="20"/>
    <path d="M 127 48 C 141 78 152 106 172 116 C 204 130 226 102 220 72 C 214 40 174 36 160 66 C 156 75 158 83 164 87" stroke="url(#kaiGoldSpec)" stroke-width="7"/>
  </g>
</svg>`;

export const KITESTAI_LOGO_DATA_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
  KITESTAI_GOLD_RIBBON_SVG
)}`;

const LEFT_RIBBON_PATH =
  'M 82 96 C 68 122 24 118 20 80 C 16 44 52 26 84 44 C 102 54 114 82 128 112';
const RIGHT_RIBBON_PATH =
  'M 127 48 C 141 78 152 106 172 116 C 204 130 226 102 220 72 C 214 40 174 36 160 66 C 156 75 158 83 164 87';

export const KitestAiEmblemMark: React.FC<{
  size?: number;
  className?: string;
  forceSantaHat?: boolean;
}> = ({ size = 24, className = '', forceSantaHat }) => {
  const reactUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const mainGradId = `kaiMain_${reactUid}`;
  const specGradId = `kaiSpec_${reactUid}`;
  const globalNewYear = useGlobalNewYearMode();
  const [imgFailed, setImgFailed] = useState(false);

  const showSantaHatPhoto =
    !imgFailed && (typeof forceSantaHat === 'boolean' ? forceSantaHat : globalNewYear);

  if (showSantaHatPhoto) {
    const dim = Math.max(20, Math.round(size * 1.18));
    return (
      <span
        style={{ width: dim, height: dim }}
        className={`inline-flex items-center justify-center rounded-full bg-white overflow-hidden shrink-0 select-none shadow-[0_2px_8px_rgba(245,158,11,0.22)] ${className}`}
      >
        <img
          src={KITESTAI_SANTA_HAT_LOGO_URL}
          alt="KITESTAI"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain scale-105 mix-blend-multiply"
        />
      </span>
    );
  }

  const height = Math.round((size * 160) / 240);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 240 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-label="KITESTAI"
    >
      <defs>
        <linearGradient id={mainGradId} x1="15%" y1="10%" x2="88%" y2="90%">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="22%" stopColor="#FACC15" />
          <stop offset="50%" stopColor="#CA8A04" />
          <stop offset="76%" stopColor="#FDE047" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id={specGradId} x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="38%" stopColor="#FEF08A" stopOpacity="0.92" />
          <stop offset="68%" stopColor="#EAB308" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#78350F" stopOpacity="0.65" />
        </linearGradient>
      </defs>
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d={LEFT_RIBBON_PATH} stroke="#EAB308" strokeWidth="22" />
        <path d={LEFT_RIBBON_PATH} stroke={`url(#${mainGradId})`} strokeWidth="22" />
        <path d={LEFT_RIBBON_PATH} stroke={`url(#${specGradId})`} strokeWidth="8" />

        <path d={RIGHT_RIBBON_PATH} stroke="#EAB308" strokeWidth="22" />
        <path d={RIGHT_RIBBON_PATH} stroke={`url(#${mainGradId})`} strokeWidth="22" />
        <path d={RIGHT_RIBBON_PATH} stroke={`url(#${specGradId})`} strokeWidth="8" />
      </g>
    </svg>
  );
};

export const KitestAnimatedRibbonEmblem: React.FC<{
  size?: number;
  loop?: boolean;
  className?: string;
}> = ({ size = 76, loop = true, className = '' }) => {
  const reactUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const mainGradId = `kaiAnimMain_${reactUid}`;
  const specGradId = `kaiAnimSpec_${reactUid}`;
  const globalNewYear = useGlobalNewYearMode();
  const [imgFailed, setImgFailed] = useState(false);

  if (globalNewYear && !imgFailed) {
    return (
      <motion.div
        initial={{ scale: 0.72, opacity: 0, rotate: -6 }}
        animate={{
          scale: loop ? [0.96, 1.05, 0.96] : 1,
          opacity: 1,
          rotate: loop ? [-2.5, 2.5, -2.5] : 0,
          y: loop ? [-4, 4, -4] : 0,
        }}
        transition={{
          scale: { duration: loop ? 2.2 : 0.45, repeat: loop ? Infinity : 0, ease: 'easeInOut' },
          rotate: { duration: loop ? 2.8 : 0.45, repeat: loop ? Infinity : 0, ease: 'easeInOut' },
          y: { duration: loop ? 2.4 : 0.45, repeat: loop ? Infinity : 0, ease: 'easeInOut' },
          opacity: { duration: 0.35 },
        }}
        className={`relative inline-flex items-center justify-center select-none ${className}`}
      >
        <div className="absolute -inset-2 rounded-full bg-gradient-to-tr from-rose-400/35 via-amber-300/45 to-sky-400/30 blur-lg pointer-events-none" />
        <div
          style={{ width: size, height: size }}
          className="relative rounded-full bg-white overflow-hidden flex items-center justify-center shadow-[0_8px_24px_rgba(217,119,6,0.28)]"
        >
          <img
            src={KITESTAI_SANTA_HAT_LOGO_URL}
            alt="KITESTAI"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain scale-105 mix-blend-multiply"
          />
        </div>
      </motion.div>
    );
  }

  const height = Math.round((size * 160) / 240);

  return (
    <motion.div
      initial={{ scale: 0.72, opacity: 0, rotate: -10 }}
      animate={{
        scale: loop ? [0.96, 1.05, 0.96] : 1,
        opacity: 1,
        rotate: loop ? [-3, 3, -3] : 0,
        y: loop ? [-4, 4, -4] : 0,
      }}
      transition={{
        scale: { duration: loop ? 2.2 : 0.45, repeat: loop ? Infinity : 0, ease: 'easeInOut' },
        rotate: { duration: loop ? 2.8 : 0.45, repeat: loop ? Infinity : 0, ease: 'easeInOut' },
        y: { duration: loop ? 2.4 : 0.45, repeat: loop ? Infinity : 0, ease: 'easeInOut' },
        opacity: { duration: 0.35 },
      }}
      className={`relative inline-flex items-center justify-center select-none ${className}`}
    >
      <div className="absolute -inset-3 rounded-full bg-gradient-to-tr from-amber-300/45 via-yellow-400/35 to-amber-500/45 blur-lg pointer-events-none" />
      <svg
        width={size}
        height={height}
        viewBox="0 0 240 160"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative drop-shadow-[0_6px_18px_rgba(217,119,6,0.35)]"
        aria-label="KITESTAI Loading"
      >
        <defs>
          <linearGradient id={mainGradId} x1="15%" y1="10%" x2="88%" y2="90%">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="22%" stopColor="#FACC15" />
            <stop offset="50%" stopColor="#CA8A04" />
            <stop offset="76%" stopColor="#FDE047" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id={specGradId} x1="20%" y1="0%" x2="80%" y2="100%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="38%" stopColor="#FEF08A" stopOpacity="0.95" />
            <stop offset="68%" stopColor="#EAB308" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#78350F" stopOpacity="0.65" />
          </linearGradient>
        </defs>
        <g strokeLinecap="round" strokeLinejoin="round">
          <motion.path
            d={LEFT_RIBBON_PATH}
            stroke={`url(#${mainGradId})`}
            strokeWidth="22"
            initial={{ pathLength: 0.08, opacity: 0.3 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{
              duration: 0.9,
              repeat: loop ? Infinity : 0,
              repeatType: 'reverse',
              ease: 'easeInOut',
            }}
          />
          <motion.path
            d={LEFT_RIBBON_PATH}
            stroke={`url(#${specGradId})`}
            strokeWidth="8"
            initial={{ pathLength: 0.08 }}
            animate={{ pathLength: 1 }}
            transition={{
              duration: 0.9,
              repeat: loop ? Infinity : 0,
              repeatType: 'reverse',
              ease: 'easeInOut',
            }}
          />
          <motion.path
            d={RIGHT_RIBBON_PATH}
            stroke={`url(#${mainGradId})`}
            strokeWidth="22"
            initial={{ pathLength: 0.08, opacity: 0.3 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{
              duration: 0.9,
              delay: 0.14,
              repeat: loop ? Infinity : 0,
              repeatType: 'reverse',
              ease: 'easeInOut',
            }}
          />
          <motion.path
            d={RIGHT_RIBBON_PATH}
            stroke={`url(#${specGradId})`}
            strokeWidth="8"
            initial={{ pathLength: 0.08 }}
            animate={{ pathLength: 1 }}
            transition={{
              duration: 0.9,
              delay: 0.14,
              repeat: loop ? Infinity : 0,
              repeatType: 'reverse',
              ease: 'easeInOut',
            }}
          />
        </g>
      </svg>
    </motion.div>
  );
};

export const KitestEmblemLoader: React.FC<{
  label?: string;
  size?: number;
  className?: string;
}> = ({ label = 'Yuklanmoqda...', size = 68, className = '' }) => {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 py-6 select-none ${className}`}>
      <div className="p-4 rounded-3xl bg-white dark:bg-slate-900 border border-amber-300/80 dark:border-amber-500/40 shadow-[0_12px_36px_rgba(245,158,11,0.2)] flex items-center justify-center">
        <KitestAnimatedRibbonEmblem size={size} loop />
      </div>
      {label && (
        <span className="text-xs font-bold tracking-wide text-slate-600 dark:text-amber-200/90 animate-pulse">
          {label}
        </span>
      )}
    </div>
  );
};

export const KitestAiAvatar: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'circle' | 'squircle' | 'plain';
  surface?: 'dark' | 'light' | 'auto';
  className?: string;
}> = ({
  size = 'md',
  variant = 'squircle',
  surface = 'auto',
  className = '',
}) => {
  const globalNewYear = useGlobalNewYearMode();
  const sizeMap: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', { box: string; icon: number }> = {
    xs: { box: 'w-6 h-6', icon: 16 },
    sm: { box: 'w-7 h-7', icon: 21 },
    md: { box: 'w-9 h-9', icon: 27 },
    lg: { box: 'w-11 h-11', icon: 34 },
    xl: { box: 'w-14 h-14', icon: 44 },
  };
  const { box, icon } = sizeMap[size];

  if (variant === 'plain') {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`}>
        <KitestAiEmblemMark size={icon} />
      </span>
    );
  }

  const shapeCls = variant === 'circle' ? 'rounded-full' : 'rounded-xl';
  const surfaceCls = globalNewYear
    ? 'bg-white border border-amber-300/90 shadow-[0_2px_12px_rgba(245,158,11,0.25)]'
    : surface === 'light'
    ? 'bg-white border border-amber-300/90 shadow-[0_2px_10px_rgba(245,158,11,0.16)]'
    : surface === 'dark'
    ? 'bg-slate-900 border border-amber-400/60 shadow-[0_0_16px_rgba(250,204,21,0.22)]'
    : 'bg-white dark:bg-slate-800/95 border border-amber-300/85 dark:border-amber-400/50 shadow-[0_2px_10px_rgba(245,158,11,0.14)]';

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none overflow-hidden ${box} ${shapeCls} ${surfaceCls} ${className}`}
    >
      <KitestAiEmblemMark size={icon} />
    </span>
  );
};
