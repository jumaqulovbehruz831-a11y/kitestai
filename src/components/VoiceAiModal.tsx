import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUp,
  Code2,
  FlaskConical,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  Music,
  Plus,
  Rocket,
  SlidersHorizontal,
  Snowflake,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getKitestAuthHeaders } from '../utils/authHeaders';

export type VoiceAiLanguage =
  | 'auto'
  | 'uz-UZ'
  | 'ru-RU'
  | 'en-US'
  | 'tr-TR'
  | 'kk-KZ'
  | 'ar-SA'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE';

type VoiceStage = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error';

export interface VoiceHistoryTurn {
  id: string;
  role: 'user' | 'ai';
  text: string;
  at: string;
}

interface VoiceAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVoiceCommand: (text: string) => Promise<string>;
}

const LANG_OPTIONS: Array<{ id: VoiceAiLanguage; label: string }> = [
  { id: 'auto', label: 'Avto' },
  { id: 'uz-UZ', label: 'Özbek' },
  { id: 'ru-RU', label: 'Русский' },
  { id: 'en-US', label: 'English' },
  { id: 'tr-TR', label: 'Türkçe' },
  { id: 'kk-KZ', label: 'Қазақ' },
  { id: 'ar-SA', label: 'العربية' },
  { id: 'es-ES', label: 'Español' },
  { id: 'fr-FR', label: 'Français' },
  { id: 'de-DE', label: 'Deutsch' },
];

const VOICE_OPTIONS = ['Kore', 'Puck', 'Zephyr'] as const;

const QUICK_PROMPTS = [
  { id: 'tests', label: 'Testlarga kir', prompt: 'Testlarga kir', Icon: FlaskConical },
  { id: 'song', label: 'Qöşiq aytib ber', prompt: 'Menga quvnoq qöşiq aytib ber!', Icon: Music },
  { id: 'app', label: 'Ilova yasash', prompt: 'Menga zamonaviy kalkulyator ilovasini yasab ber.', Icon: Rocket },
  { id: 'code', label: 'Kod yozish', prompt: 'Python tilida oddiy son topiş öyinini yozib ber.', Icon: Code2 },
  { id: 'santa', label: '3D Qorboboni uşir', prompt: 'Qorboboni uşir!', Icon: Snowflake },
];

function isSingIntent(text: string): boolean {
  const t = text.toLowerCase();
  return /(qo['‘`’]?shiq|qoshiq|qöşiq|ashula|kuyla|xonanda|melodiya|sing\s+a?\s*song|sing\s+me|sing\b|спой|песн|напой|şarkı|اغنية|أغنية|canta|chante)/i.test(
    t
  );
}

/**
 * 0ms instant screen-action router for common navigation & UI commands.
 * Dispatches `kitest:ai_action` immediately so the screen reacts without waiting for the LLM.
 */
function tryInstantScreenCommand(rawText: string): string | null {
  const t = rawText.toLowerCase().trim();
  if (!t || t.length > 64) return null;
  // Let creation requests go through full AI ("test tuz", "yangi test yarat", "kitob yarat")
  if (/(yarat|tuz|yasab|yoz|tahrir|ozgartir|özgartir|qo['‘’]?sh|qöş|create|build|make)/i.test(t)) {
    return null;
  }

  const dispatch = (detail: Record<string, any>) => {
    window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail }));
  };

  if (/(testlarga|testga|testlar\s+markazi|testlarni\s+och|тест[а-я]*\s*(открой|перейди)|open\s+tests?)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'tests_list' });
    if (/[а-яё]/i.test(t)) return 'Готово, открыл раздел тестов!';
    if (/open\s+tests?/i.test(t)) return 'Sure, opening Tests right now!';
    return 'Hozir döstim, Testlar bölimini oçdim!';
  }
  if (/(bosh\s*sahifa|uyga\s*qayt|glavn|главн|home\s*page|go\s+home)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'home' });
    return 'Bosh sahifaga ötdim!';
  }
  if (/(kitoblar|3d\s*kitob|книг|books?)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'books_3d' });
    return '3D Kitoblar bölimini oçdim!';
  }
  if (/(video\s*kurs|kurslarga|kurslar|курс|courses?)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'courses' });
    return 'Video Kurslar bölimini oçdim!';
  }
  if (/(kitest\s*quiz|viktorina|kahoot|квиз|quiz)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'kitest_lite' });
    return 'KITEST QUIZ bölimini oçdim!';
  }
  if (/(xotira\s*o['‘’]?yin|xotira\s*oyin|memory\s*game|игры\s*памят)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'memory_games' });
    return 'Xotira öyinlarini oçdim!';
  }
  if (/(xotira\s*markaz|memory\s*core)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'memory_core' });
    return 'Xotira markazini oçdim!';
  }
  if (/(kitest\s*gram)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'kitestgram' });
    return 'KitestGramni oçdim!';
  }
  if (/(onlayn\s*chat|chatga\s*kir|чат)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'chat' });
    return 'Onlayn chatni oçdim!';
  }
  if (/(video\s*majlis|majlis)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'majlis' });
    return 'Video Majlisni oçdim!';
  }
  if (/(reyting|leaderboard|топ|top\s*reyting)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'leaderboard' });
    return 'Reyting jadvalini oçdim!';
  }
  if (/(olimpiada|musobaqa|contest)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'contests' });
    return 'Olimpiadalar bölimini oçdim!';
  }
  if (/(duel|bellashuv)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'duels' });
    return 'Duellar bölimini oçdim!';
  }
  if (/(kod\s*poligon|code\s*arena)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'code_arena' });
    return 'Kod poligonini oçdim!';
  }
  if (/(profil|hisobim|профил|my\s*profile)/i.test(t)) {
    dispatch({ type: 'control_ui', openModal: 'profile' });
    return 'Profilingizni oçdim!';
  }
  if (/(omad\s*baraban|baraban|wheel)/i.test(t)) {
    dispatch({ type: 'control_ui', openModal: 'lucky_wheel' });
    return 'Omad barabanini oçdim!';
  }
  if (/(sertifikat|certificate)/i.test(t)) {
    dispatch({ type: 'control_ui', openModal: 'certificates' });
    return 'Sertifikatlar dökonini oçdim!';
  }
  if (/(tun\s*rejim|qorong['‘’]?i|tungi|т[её]мн|dark\s*mode)/i.test(t)) {
    dispatch({ type: 'control_ui', theme: 'dark' });
    return 'Tun rejimini yoqdim!';
  }
  if (/(kun\s*rejim|yorug['‘’]?|kunduz|светл|light\s*mode)/i.test(t)) {
    dispatch({ type: 'control_ui', theme: 'light' });
    return 'Kun rejimini yoqdim!';
  }
  if (/(qorni\s*o['‘’]?chir|qorni\s*ochir|qor\s*to['‘’]?xtat|выключи\s*снег|snow\s*off)/i.test(t)) {
    dispatch({ type: 'control_ui', snowMode: 'off' });
    return 'Qorni öçirdim!';
  }
  if (/(qorni\s*yoq|qor\s*yog|включи\s*снег|snow\s*on|let\s+it\s+snow)/i.test(t)) {
    dispatch({ type: 'control_ui', snowMode: 'on' });
    return 'Qorni yoqdim, maza qiling!';
  }
  if (/(qorbobo|santa|дед\s*мороз)/i.test(t)) {
    dispatch({ type: 'control_ui', triggerSanta: true, emotionBurst: '🎄' });
    return 'Qorboboni osmonga uçirib yubordim!';
  }
  if (/(salyut|bayram\s*emotsiya|firework)/i.test(t)) {
    dispatch({ type: 'control_ui', emotionBurst: '🎉' });
    return 'Mana sizga bayram emotsiyalari!';
  }

  return null;
}

function readNewYearMode(): boolean {
  try {
    return localStorage.getItem('kitest_new_year_mode') !== 'false';
  } catch {
    return true;
  }
}

function toggleGlobalNewYearMode(): boolean {
  const next = !readNewYearMode();
  try {
    localStorage.setItem('kitest_new_year_mode', String(next));
    window.dispatchEvent(new Event('kitest:newyear-change'));
  } catch {}
  return next;
}

/**
 * Sky-blue volumetric cloud-swirl animated sphere rendered on HiDPI Canvas.
 */
const SkyCloudVoiceOrb: React.FC<{
  stage: VoiceStage;
  isMicMuted: boolean;
  isSinging: boolean;
  expanded: boolean;
  audioLevelRef: React.MutableRefObject<number>;
  onTap: () => void;
}> = ({ stage, isMicMuted, isSinging, expanded, audioLevelRef, onTap }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef(stage);
  stageRef.current = stage;
  const mutedRef = useRef(isMicMuted);
  mutedRef.current = isMicMuted;
  const singingRef = useRef(isSinging);
  singingRef.current = isSinging;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0.65;
    let smoothLevel = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const size = Math.max(140, Math.round(rect.width));
      const targetPx = Math.round(size * dpr);
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }

      const st = stageRef.current;
      const micMuted = mutedRef.current;
      const singing = singingRef.current;
      const targetLevel =
        st === 'listening' && !micMuted
          ? audioLevelRef.current
          : singing && st === 'speaking'
          ? 0.36 + 0.25 * Math.sin(now * 0.011) + 0.14 * Math.sin(now * 0.019 + 0.8)
          : st === 'speaking'
          ? 0.28 + 0.22 * Math.sin(now * 0.009) + 0.12 * Math.sin(now * 0.017 + 1.1)
          : st === 'thinking' || st === 'transcribing'
          ? 0.2 + 0.08 * Math.sin(now * 0.005)
          : 0.03;

      smoothLevel += (targetLevel - smoothLevel) * Math.min(1, dt * 11);

      const speed =
        singing && st === 'speaking'
          ? 1.35
          : st === 'thinking' || st === 'transcribing'
          ? 1.6
          : st === 'speaking'
          ? 1.05
          : st === 'listening' && !micMuted
          ? 0.65 + smoothLevel * 0.85
          : 0.26;

      if (!prefersReduced) {
        phase += dt * speed;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const scaleBreath = 1 + smoothLevel * (st === 'speaking' ? 0.055 : 0.04);
      const r = size * 0.455 * scaleBreath;

      const halo = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, size * 0.5);
      if (micMuted && st === 'idle') {
        halo.addColorStop(0, 'rgba(148, 163, 184, 0.16)');
        halo.addColorStop(1, 'rgba(148, 163, 184, 0)');
      } else if (st === 'error') {
        halo.addColorStop(0, 'rgba(244, 63, 94, 0.22)');
        halo.addColorStop(1, 'rgba(244, 63, 94, 0)');
      } else {
        halo.addColorStop(0, `rgba(66, 145, 248, ${0.14 + smoothLevel * 0.16})`);
        halo.addColorStop(1, 'rgba(66, 145, 248, 0)');
      }
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      const sky = ctx.createLinearGradient(cx - r * 0.25, cy - r, cx + r * 0.25, cy + r);
      if (micMuted && st === 'idle') {
        sky.addColorStop(0, '#629ef0');
        sky.addColorStop(0.55, '#9dc4f8');
        sky.addColorStop(1, '#e6f1fe');
      } else if (st === 'error') {
        sky.addColorStop(0, '#e16a7c');
        sky.addColorStop(0.55, '#f4a3af');
        sky.addColorStop(1, '#ffeef1');
      } else if (singing && st === 'speaking') {
        sky.addColorStop(0, '#2e86f8');
        sky.addColorStop(0.45, '#59b2ff');
        sky.addColorStop(1, '#e2f2ff');
      } else {
        sky.addColorStop(0, '#3e8ff7');
        sky.addColorStop(0.48, '#66adfd');
        sky.addColorStop(1, '#cfe5ff');
      }
      ctx.fillStyle = sky;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      ctx.save();
      ctx.translate(cx, cy);
      const tilt =
        -0.34 +
        Math.sin(phase * 0.48) * 0.08 +
        (st === 'speaking' ? Math.sin(phase * 1.6) * 0.045 : 0);
      ctx.rotate(tilt);

      const waveY = (x: number, amp: number, freq: number, shift: number) =>
        Math.sin(x * freq + phase * 1.2 + shift) * amp +
        Math.cos(x * freq * 0.55 - phase * 0.7 + shift) * (amp * 0.55);

      const buildCloudHorizon = (
        yBase: number,
        amp: number,
        freq: number,
        shift: number,
        topAlpha: number,
        midAlpha: number,
        botAlpha: number,
        blurPx: number
      ) => {
        ctx.save();
        ctx.filter = `blur(${blurPx}px)`;
        const grad = ctx.createLinearGradient(0, yBase - r * 0.35, 0, r * 1.25);
        grad.addColorStop(0, `rgba(255, 255, 255, ${topAlpha})`);
        grad.addColorStop(0.22, `rgba(255, 255, 255, ${midAlpha})`);
        grad.addColorStop(0.62, `rgba(220, 238, 255, ${botAlpha})`);
        grad.addColorStop(1, `rgba(182, 217, 255, ${botAlpha * 0.72})`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-r * 1.35, r * 1.45);
        const steps = 42;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = -r * 1.35 + t * r * 2.7;
          const y = yBase + waveY(x / r, amp, freq, shift);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(r * 1.35, r * 1.45);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      const lift = smoothLevel * r * 0.14;
      buildCloudHorizon(r * 0.04 - lift * 0.6, r * (0.06 + smoothLevel * 0.05), 2.1, 0.2, 0.25, 0.78, 0.55, 16);
      buildCloudHorizon(r * 0.14 - lift * 0.4, r * (0.05 + smoothLevel * 0.06), 2.7, 1.9, 0.55, 0.94, 0.68, 10);
      buildCloudHorizon(r * 0.26 - lift * 0.15, r * (0.045 + smoothLevel * 0.04), 1.8, 3.3, 0.18, 0.7, 0.42, 18);

      const puffDefs = [
        { x: -0.62, y: 0.18, pr: 0.46, speed: 0.5, a: 0.46 },
        { x: -0.18, y: 0.12, pr: 0.42, speed: -0.4, a: 0.58 },
        { x: 0.26, y: 0.06, pr: 0.48, speed: 0.35, a: 0.52 },
        { x: 0.68, y: -0.02, pr: 0.4, speed: -0.55, a: 0.44 },
        { x: 0.08, y: 0.38, pr: 0.56, speed: 0.3, a: 0.36 },
      ];
      for (let i = 0; i < puffDefs.length; i++) {
        const p = puffDefs[i];
        const px = p.x * r + Math.sin(phase * p.speed + i * 1.4) * (r * 0.11);
        const py = p.y * r + Math.cos(phase * (p.speed * 0.8) + i) * (r * 0.06) - lift * 0.5;
        const pr = p.pr * r * (1 + smoothLevel * 0.16);
        const g = ctx.createRadialGradient(px, py, pr * 0.08, px, py, pr);
        g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
        g.addColorStop(0.45, `rgba(240, 248, 255, ${p.a * 0.55})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }

      const wispX = Math.sin(phase * 0.45) * r * 0.2;
      const wispY = -r * 0.45 + Math.cos(phase * 0.35) * r * 0.08;
      const wispG = ctx.createRadialGradient(wispX, wispY, 0, wispX, wispY, r * 0.62);
      wispG.addColorStop(0, 'rgba(130, 193, 255, 0.28)');
      wispG.addColorStop(0.6, 'rgba(108, 178, 255, 0.08)');
      wispG.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = wispG;
      ctx.beginPath();
      ctx.arc(wispX, wispY, r * 0.62, 0, Math.PI * 2);
      ctx.fill();

      const bottomTint = ctx.createLinearGradient(0, r * 0.35, 0, r * 1.1);
      bottomTint.addColorStop(0, 'rgba(182, 217, 255, 0)');
      bottomTint.addColorStop(1, 'rgba(155, 200, 255, 0.34)');
      ctx.fillStyle = bottomTint;
      ctx.fillRect(-r * 1.3, r * 0.3, r * 2.6, r * 1.0);

      ctx.restore();

      const rim = ctx.createRadialGradient(cx, cy - r * 0.15, r * 0.72, cx, cy, r);
      rim.addColorStop(0, 'rgba(255, 255, 255, 0)');
      rim.addColorStop(0.92, 'rgba(255, 255, 255, 0.16)');
      rim.addColorStop(1, 'rgba(255, 255, 255, 0.45)');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [audioLevelRef]);

  const ariaAction =
    stage === 'listening'
      ? 'Gapni töxtatib yuboriş'
      : stage === 'speaking'
      ? 'AI ovozini töxtatiş va gapiriş'
      : 'Ovozli suhbatni boşlaş';

  return (
    <div className="relative flex items-center justify-center">
      {isSinging && stage === 'speaking' && (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {['♪', '♫', '♪', '♬'].map((note, idx) => (
            <motion.span
              key={idx}
              initial={{ opacity: 0, y: 12, x: (idx - 1.5) * 34 }}
              animate={{ opacity: [0, 0.9, 0], y: -56 - idx * 8, x: (idx - 1.5) * 44 }}
              transition={{
                duration: 2.2,
                delay: idx * 0.45,
                repeat: Infinity,
                ease: 'easeOut',
              }}
              className="absolute left-1/2 top-1/4 text-xl font-bold text-sky-500 dark:text-sky-300"
            >
              {note}
            </motion.span>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={onTap}
        aria-label={ariaAction}
        className="relative flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-sky-400/40 cursor-pointer active:scale-[0.98] transition-transform duration-150"
      >
        <canvas
          ref={canvasRef}
          className={`block select-none transition-all duration-200 ${
            expanded
              ? 'w-[252px] h-[252px] sm:w-[296px] sm:h-[296px] md:w-[320px] md:h-[320px]'
              : 'w-[196px] h-[196px] sm:w-[214px] sm:h-[214px]'
          }`}
        />
      </button>
    </div>
  );
};

const AmbientVoiceSnow: React.FC = () => {
  const flakes = useMemo(
    () =>
      Array.from({ length: 18 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 5.7 + (idx % 5) * 2.1) % 100}%`,
        size: 3 + (idx % 3) * 1.4,
        duration: 8 + (idx % 6) * 1.7,
        delay: -(idx * 0.9),
        drift: (idx % 2 === 0 ? 1 : -1) * (8 + (idx % 4) * 5),
      })),
    []
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-0 rounded-[inherit]" aria-hidden="true">
      {flakes.map((f) => (
        <motion.span
          key={f.id}
          initial={{ y: '-8%', x: 0, opacity: 0 }}
          animate={{ y: '108%', x: f.drift, opacity: [0, 0.72, 0.55, 0] }}
          transition={{
            duration: f.duration,
            delay: f.delay,
            repeat: Infinity,
            ease: 'linear',
          }}
          style={{
            left: f.left,
            width: `${f.size}px`,
            height: `${f.size}px`,
          }}
          className="absolute top-0 rounded-full bg-sky-200/80 dark:bg-white/60 shadow-[0_0_6px_rgba(186,230,253,0.75)]"
        />
      ))}
    </div>
  );
};

const PillSnowCapSvg: React.FC = () => (
  <svg
    viewBox="0 0 96 14"
    fill="none"
    aria-hidden="true"
    className="pointer-events-none absolute -top-[7px] left-1/2 -translate-x-1/2 w-[92px] h-[13px]"
  >
    <path
      d="M4 11C6 7 12 6 16 8C20 4 28 3 34 7C41 2 52 1.5 58 6C64 3 73 4 78 8C83 6.5 89 7.5 92 11C84 12.5 14 12.5 4 11Z"
      fill="url(#voiceSnowCapDocked)"
      stroke="rgba(148,163,184,0.22)"
      strokeWidth="0.6"
    />
    <defs>
      <linearGradient id="voiceSnowCapDocked" x1="48" y1="2" x2="48" y2="13" gradientUnits="userSpaceOnUse">
        <stop stopColor="#FFFFFF" />
        <stop offset="1" stopColor="#E2EDF8" />
      </linearGradient>
    </defs>
  </svg>
);

export const VoiceAiModal: React.FC<VoiceAiModalProps> = ({
  isOpen,
  onClose,
  onVoiceCommand,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [stage, setStage] = useState<VoiceStage>('idle');
  const [isSinging, setIsSinging] = useState(false);
  const [language, setLanguage] = useState<VoiceAiLanguage>('auto');
  const [voiceName, setVoiceName] = useState<(typeof VOICE_OPTIONS)[number]>('Kore');
  const [handsFree, setHandsFree] = useState(true);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [speechRate, setSpeechRate] = useState<number>(1.2);
  const [voiceEngine, setVoiceEngine] = useState<'turbo' | 'hd'>('turbo');
  const [newYearOn, setNewYearOn] = useState<boolean>(readNewYearMode);

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  const [textInput, setTextInput] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [lastAiText, setLastAiText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [history, setHistory] = useState<VoiceHistoryTurn[]>([]);

  const audioLevelRef = useRef<number>(0);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<any>(null);
  const liveTextRef = useRef('');
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const melodyCtxRef = useRef<AudioContext | null>(null);
  const melodyTimerRef = useRef<number>(0);
  const rafRef = useRef<number>(0);

  const activeRef = useRef(false);
  const submittingRef = useRef(false);
  const hasSpokenRef = useRef(false);
  const spokeStartedAtRef = useRef(0);
  const lastSpeechAtRef = useRef(0);
  const stageRef = useRef<VoiceStage>('idle');
  stageRef.current = stage;

  const handsFreeRef = useRef(handsFree);
  handsFreeRef.current = handsFree;
  const speakerMutedRef = useRef(speakerMuted);
  speakerMutedRef.current = speakerMuted;
  const micMutedRef = useRef(isMicMuted);
  micMutedRef.current = isMicMuted;
  const langRef = useRef(language);
  langRef.current = language;
  const voiceRef = useRef(voiceName);
  voiceRef.current = voiceName;
  const speechRateRef = useRef(speechRate);
  speechRateRef.current = speechRate;
  const voiceEngineRef = useRef(voiceEngine);
  voiceEngineRef.current = voiceEngine;

  useEffect(() => {
    const syncSnow = () => setNewYearOn(readNewYearMode());
    window.addEventListener('kitest:newyear-change', syncSnow);
    return () => window.removeEventListener('kitest:newyear-change', syncSnow);
  }, []);

  const stopBackingMelody = useCallback(() => {
    if (melodyTimerRef.current) {
      window.clearInterval(melodyTimerRef.current);
      melodyTimerRef.current = 0;
    }
    try {
      if (melodyCtxRef.current) {
        melodyCtxRef.current.close().catch(() => {});
        melodyCtxRef.current = null;
      }
    } catch {}
    setIsSinging(false);
  }, []);

  const startBackingMelody = useCallback(() => {
    stopBackingMelody();
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      melodyCtxRef.current = ctx;
      const master = ctx.createGain();
      master.gain.value = 0.095;
      master.connect(ctx.destination);

      // Warm cheerful pop-festive arpeggio loop (C - Am - F - G)
      const seq = [
        261.63, 329.63, 392.0, 523.25,
        220.0, 261.63, 329.63, 440.0,
        174.61, 220.0, 261.63, 349.23,
        196.0, 246.94, 293.66, 392.0,
      ];
      let step = 0;

      const playNote = () => {
        if (!melodyCtxRef.current || !activeRef.current) return;
        const freq = seq[step % seq.length];
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = step % 4 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t);
        env.gain.setValueAtTime(0.001, t);
        env.gain.exponentialRampToValueAtTime(step % 4 === 0 ? 0.6 : 0.35, t + 0.03);
        env.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
        osc.connect(env);
        env.connect(master);
        osc.start(t);
        osc.stop(t + 0.42);
        step += 1;
      };

      playNote();
      melodyTimerRef.current = window.setInterval(playNote, 320);
      setIsSinging(true);
    } catch {}
  }, [stopBackingMelody]);

  const stopAudioPlayback = useCallback(() => {
    stopBackingMelody();
    try {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
        audioElRef.current = null;
      }
    } catch {}
    try {
      window.speechSynthesis?.cancel();
    } catch {}
  }, [stopBackingMelody]);

  const stopCaptureOnly = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    audioLevelRef.current = 0;
    hasSpokenRef.current = false;
    spokeStartedAtRef.current = 0;
    lastSpeechAtRef.current = 0;

    try {
      if (recognitionRef.current) {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
    } catch {}
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      }
    } catch {}
    mediaRecorderRef.current = null;
    try {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
    } catch {}
    try {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    } catch {}
  }, []);

  const stopEverything = useCallback(() => {
    activeRef.current = false;
    stopCaptureOnly();
    stopAudioPlayback();
    setStage('idle');
    setMenuOpen(false);
    setSettingsOpen(false);
    setPlusMenuOpen(false);
  }, [stopCaptureOnly, stopAudioPlayback]);

  const speakReply = useCallback(
    async (text: string, singMode = false): Promise<void> => {
      if (!text.trim() || speakerMutedRef.current || !activeRef.current) return;
      setStage('speaking');
      const rate = speechRateRef.current || 1.2;
      const shouldUseTurboRace = !singMode && voiceEngineRef.current === 'turbo';
      const cleanedForSpeech = text
        .replace(/```[\s\S]*?```/g, ' Kod tayyorlandi. ')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[#*_`>~]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, singMode ? 480 : 185);

      if (cleanedForSpeech) {
        const controller = shouldUseTurboRace ? new AbortController() : null;
        const abortTimer = shouldUseTurboRace
          ? window.setTimeout(() => controller?.abort(), 1650)
          : 0;
        try {
          const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
          const res = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: hdrs,
            signal: controller?.signal,
            body: JSON.stringify({
              text: cleanedForSpeech,
              voice: singMode ? 'Zephyr' : voiceRef.current,
              sing: singMode,
            }),
          });
          if (abortTimer) window.clearTimeout(abortTimer);
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.audioBase64 && activeRef.current) {
            if (singMode) startBackingMelody();
            const mime = data.mimeType || 'audio/wav';
            await new Promise<void>((resolve) => {
              const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
              audio.playbackRate = singMode ? 1.0 : rate;
              audioElRef.current = audio;
              audio.onended = () => {
                audioElRef.current = null;
                stopBackingMelody();
                resolve();
              };
              audio.onerror = () => {
                audioElRef.current = null;
                stopBackingMelody();
                resolve();
              };
              audio.play().catch(() => {
                audioElRef.current = null;
                stopBackingMelody();
                resolve();
              });
            });
            return;
          }
        } catch {
          if (abortTimer) window.clearTimeout(abortTimer);
        }
      }

      stopBackingMelody();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window && activeRef.current) {
        if (singMode) startBackingMelody();
        await new Promise<void>((resolve) => {
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(cleanedForSpeech || text.slice(0, 185));
            utter.lang =
              langRef.current === 'auto'
                ? navigator.language || 'uz-UZ'
                : langRef.current;
            utter.rate = singMode ? 0.98 : Math.min(1.5, Math.max(0.95, rate));
            utter.pitch = singMode ? 1.15 : 1.0;
            utter.onend = () => {
              stopBackingMelody();
              resolve();
            };
            utter.onerror = () => {
              stopBackingMelody();
              resolve();
            };
            window.speechSynthesis.speak(utter);
          } catch {
            stopBackingMelody();
            resolve();
          }
        });
      }
    },
    [startBackingMelody, stopBackingMelody]
  );

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error("Audio o'qilmadi"));
      reader.readAsDataURL(blob);
    });

  const startListeningRef = useRef<() => Promise<void>>(async () => {});
  const finishAndSendSpeechRef = useRef<() => void>(() => {});

  const appendTurn = useCallback((role: 'user' | 'ai', text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setHistory((prev) => [
      ...prev.slice(-49),
      {
        id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role,
        text: clean,
        at: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  }, []);

  const executePromptFast = useCallback(
    async (finalText: string) => {
      const singReq = isSingIntent(finalText);
      appendTurn('user', finalText);

      // 0ms instant navigation / screen control without waiting for LLM!
      const instantReply = tryInstantScreenCommand(finalText);
      if (instantReply) {
        setLastAiText(instantReply);
        appendTurn('ai', instantReply);
        await speakReply(instantReply, false);
        return;
      }

      setStage('thinking');
      const reply = await onVoiceCommand(finalText);
      if (!activeRef.current) return;

      const safeReply = String(reply || 'Tayyor!').trim();
      setLastAiText(safeReply);
      appendTurn('ai', safeReply);

      await speakReply(safeReply, singReq);
    },
    [appendTurn, onVoiceCommand, speakReply]
  );

  const submitCommandText = useCallback(
    async (rawText: string) => {
      const finalText = rawText.trim();
      if (!finalText || submittingRef.current || !activeRef.current) return;
      submittingRef.current = true;
      setErrorMsg('');
      stopCaptureOnly();
      stopAudioPlayback();
      setLiveTranscript('');
      liveTextRef.current = '';

      try {
        await executePromptFast(finalText);
        if (!activeRef.current) return;
        setStage('idle');
        if (handsFreeRef.current && !micMutedRef.current) {
          window.setTimeout(() => {
            if (activeRef.current && handsFreeRef.current && !micMutedRef.current) {
              void startListeningRef.current();
            }
          }, 70);
        }
      } catch (err: any) {
        if (!activeRef.current) return;
        setStage('error');
        setErrorMsg(err?.message || "Buyruqni bajarishda xatolik yuz berdi.");
      } finally {
        submittingRef.current = false;
      }
    },
    [executePromptFast, stopAudioPlayback, stopCaptureOnly]
  );

  const processCapturedAudio = useCallback(
    async (audioBlob: Blob | null, fallbackSpeechText: string) => {
      if (submittingRef.current || !activeRef.current) return;
      submittingRef.current = true;
      setErrorMsg('');

      try {
        let finalText = fallbackSpeechText.trim();

        // Speed optimization: if browser SpeechRecognition already gave a clear phrase,
        // skip the slow 1.5–2.5s cloud STT round-trip so AI responds like a real friend!
        const shouldUseCloudStt = finalText.length < 3 && audioBlob && audioBlob.size > 1600;
        if (shouldUseCloudStt && audioBlob) {
          setStage('transcribing');
          try {
            const audioBase64 = await blobToBase64(audioBlob);
            const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
            const tRes = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: hdrs,
              body: JSON.stringify({
                audioBase64,
                mimeType: audioBlob.type || 'audio/webm',
                language: langRef.current,
              }),
            });
            const tData = await tRes.json().catch(() => ({}));
            if (tRes.ok && tData?.text && String(tData.text).trim()) {
              finalText = String(tData.text).trim();
            }
          } catch {}
        }

        if (!activeRef.current) return;
        if (!finalText) {
          setStage('idle');
          if (handsFreeRef.current && !micMutedRef.current) {
            window.setTimeout(() => {
              if (activeRef.current && handsFreeRef.current && !micMutedRef.current) {
                void startListeningRef.current();
              }
            }, 120);
          } else {
            setErrorMsg('Ovoz eşitilmadi. Qayta gapirib köring.');
          }
          return;
        }

        setLiveTranscript('');
        liveTextRef.current = '';
        await executePromptFast(finalText);
        if (!activeRef.current) return;

        setStage('idle');
        if (handsFreeRef.current && !micMutedRef.current) {
          window.setTimeout(() => {
            if (activeRef.current && handsFreeRef.current && !micMutedRef.current) {
              void startListeningRef.current();
            }
          }, 70);
        }
      } catch (err: any) {
        if (!activeRef.current) return;
        setStage('error');
        setErrorMsg(err?.message || 'Ovozli buyruqni bajarishda xatolik yuz berdi.');
      } finally {
        submittingRef.current = false;
      }
    },
    [executePromptFast]
  );

  const startListening = useCallback(async () => {
    if (micMutedRef.current || submittingRef.current) return;
    stopAudioPlayback();
    stopCaptureOnly();
    setErrorMsg('');
    setLiveTranscript('');
    liveTextRef.current = '';
    chunksRef.current = [];
    hasSpokenRef.current = false;
    spokeStartedAtRef.current = 0;
    lastSpeechAtRef.current = 0;

    if (!navigator.mediaDevices?.getUserMedia) {
      setStage('error');
      setErrorMsg('Brauzeringiz mikrofonni qöllab-quvvatlamaydi.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activeRef.current || micMutedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        const listenStartedAt = Date.now();

        const tickLevel = () => {
          if (!activeRef.current || !mediaStreamRef.current || micMutedRef.current) return;
          analyser.getByteFrequencyData(bins);
          let sum = 0;
          for (let i = 0; i < bins.length; i++) sum += bins[i];
          const lvl = Math.min(1, sum / (bins.length * 85));
          audioLevelRef.current = lvl;

          const now = Date.now();
          // Ultra-snappy 460ms auto-VAD silence trigger so voice replies feel instant!
          if (handsFreeRef.current && stageRef.current === 'listening' && now - listenStartedAt > 220) {
            if (lvl > 0.13 || liveTextRef.current.length > 0) {
              if (!spokeStartedAtRef.current) spokeStartedAtRef.current = now;
              if (now - spokeStartedAtRef.current > 130 || liveTextRef.current.length > 2) {
                hasSpokenRef.current = true;
              }
              lastSpeechAtRef.current = now;
            } else if (hasSpokenRef.current && now - lastSpeechAtRef.current > 460) {
              finishAndSendSpeechRef.current();
              return;
            }
          }

          rafRef.current = requestAnimationFrame(tickLevel);
        };
        tickLevel();
      } catch {}

      const candidateTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const mimeType =
        typeof MediaRecorder !== 'undefined'
          ? candidateTypes.find((t) => MediaRecorder.isTypeSupported?.(t)) || ''
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.start(200);

      // Parallel browser SpeechRecognition for instant zero-lag captions & shortcut STT
      const SpeechRec =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = langRef.current === 'auto' ? navigator.language || 'uz-UZ' : langRef.current;
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (event: any) => {
            let txt = '';
            for (let i = 0; i < event.results.length; i++) {
              txt += event.results[i][0]?.transcript || '';
            }
            const trimmed = txt.trim();
            liveTextRef.current = trimmed;
            setLiveTranscript(trimmed);
            if (trimmed) {
              hasSpokenRef.current = true;
              lastSpeechAtRef.current = Date.now();
            }
          };
          rec.onerror = () => {};
          rec.start();
          recognitionRef.current = rec;
        } catch {}
      }

      setStage('listening');
    } catch (err: any) {
      setStage('error');
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Mikrofon ruxsati berilmadi. Brauzer sozlamalaridan ruxsat bering.'
          : 'Mikrofonni işga tuşirib bölmadi. Pastdan yozishingiz mumkin.'
      );
    }
  }, [stopAudioPlayback, stopCaptureOnly]);

  startListeningRef.current = startListening;

  const finishAndSendSpeech = useCallback(() => {
    const rec = mediaRecorderRef.current;
    const interimCopy = liveTextRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.onstop = () => {
        const type = rec.mimeType || 'audio/webm';
        const blob = chunksRef.current.length > 0 ? new Blob(chunksRef.current, { type }) : null;
        chunksRef.current = [];
        stopCaptureOnly();
        void processCapturedAudio(blob, interimCopy);
      };
      try {
        rec.stop();
      } catch {
        stopCaptureOnly();
        void processCapturedAudio(null, interimCopy);
      }
    } else {
      stopCaptureOnly();
      void processCapturedAudio(null, interimCopy);
    }
  }, [processCapturedAudio, stopCaptureOnly]);

  finishAndSendSpeechRef.current = finishAndSendSpeech;

  useEffect(() => {
    if (isOpen) {
      activeRef.current = true;
      setErrorMsg('');
      setIsMicMuted(false);
      micMutedRef.current = false;
      void startListening();
    } else {
      stopEverything();
    }
    return () => {
      stopEverything();
    };
  }, [isOpen, startListening, stopEverything]);

  const handleToggleMic = () => {
    if (!isMicMuted) {
      micMutedRef.current = true;
      setIsMicMuted(true);
      stopCaptureOnly();
      if (stage === 'listening') setStage('idle');
    } else {
      micMutedRef.current = false;
      setIsMicMuted(false);
      if (stage === 'idle' || stage === 'error') {
        void startListening();
      }
    }
  };

  const handleOrbTap = () => {
    setMenuOpen(false);
    setSettingsOpen(false);
    setPlusMenuOpen(false);
    if (stage === 'listening') {
      finishAndSendSpeech();
    } else if (stage === 'speaking') {
      stopAudioPlayback();
      if (!isMicMuted) void startListening();
      else setStage('idle');
    } else if (stage === 'idle' || stage === 'error') {
      if (isMicMuted) {
        micMutedRef.current = false;
        setIsMicMuted(false);
      }
      void startListening();
    }
  };

  const handleSendTyped = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const val = textInput.trim();
    if (!val) return;
    setTextInput('');
    setPlusMenuOpen(false);
    void submitCommandText(val);
  };

  if (!isOpen) return null;

  const captionText = (() => {
    if (errorMsg) return errorMsg;
    if (stage === 'listening' && liveTranscript) return `“${liveTranscript}”`;
    if (stage === 'transcribing') return 'Tahlil qilinmoqda...';
    if (stage === 'thinking') return 'KITESTAI öylamoqda...';
    if (stage === 'speaking' && isSinging) return lastAiText.slice(0, expanded ? 180 : 110);
    if (stage === 'speaking' && lastAiText) {
      return lastAiText.replace(/```[\s\S]*?```/g, '[Kod ekranda]').slice(0, expanded ? 160 : 96);
    }
    if (stage === 'listening') return 'Gapiring, sizni eşityapman';
    if (isMicMuted && stage === 'idle') return 'Mikrofon öçirilgan';
    return '';
  })();

  return (
    <AnimatePresence>
      <motion.div
        key="voice-ai-panel"
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 18 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className={
          expanded
            ? 'fixed inset-0 z-[120] bg-white dark:bg-[#070b14] text-slate-900 dark:text-white flex flex-col justify-between overflow-hidden select-none'
            : 'fixed right-3 bottom-3 sm:right-5 sm:bottom-5 z-[120] w-[328px] sm:w-[356px] max-w-[calc(100vw-1.5rem)] h-[468px] sm:h-[504px] max-h-[calc(100vh-1.5rem)] rounded-[28px] bg-white dark:bg-[#070b14] text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 shadow-[0_24px_72px_rgba(15,23,42,0.2)] flex flex-col justify-between overflow-hidden select-none'
        }
      >
        {newYearOn && <AmbientVoiceSnow />}

        {/* Top Floating Controls */}
        <div
          className={`relative z-20 w-full flex items-center justify-between ${
            expanded
              ? 'px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5'
              : 'px-3.5 pt-3.5'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setPlusMenuOpen(false);
              setMenuOpen((v) => !v);
            }}
            aria-label="Suhbat tarixi"
            title="Suhbat tarixi"
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-[0_6px_22px_rgba(15,23,42,0.08)] flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
              <line x1="5" y1="9.2" x2="19" y2="9.2" />
              <line x1="5" y1="14.8" x2="13.5" y2="14.8" />
            </svg>
          </button>

          <div className="relative">
            {newYearOn && <PillSnowCapSvg />}
            <div className="flex items-center rounded-full bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-[0_6px_22px_rgba(15,23,42,0.08)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setPlusMenuOpen(false);
                  setSettingsOpen((v) => !v);
                }}
                aria-label="Til va ovoz sozlamalari"
                title="Til va ovoz sozlamalari"
                className={`w-10 h-10 flex items-center justify-center transition-colors cursor-pointer ${
                  settingsOpen
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <SlidersHorizontal className="w-[17px] h-[17px]" />
              </button>
              <span className="w-px h-4 bg-slate-200/80 dark:bg-slate-800" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  const next = toggleGlobalNewYearMode();
                  setNewYearOn(next);
                }}
                aria-label={newYearOn ? 'Qorni öçiriş' : 'Qorni yoqiş'}
                title={newYearOn ? 'Qorni öçiriş' : 'Qorni yoqiş'}
                className={`w-10 h-10 flex items-center justify-center transition-colors cursor-pointer ${
                  newYearOn
                    ? 'text-slate-900 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-slate-800/70'
                    : 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <Snowflake className="w-[18px] h-[18px]" />
              </button>
              <span className="w-px h-4 bg-slate-200/80 dark:bg-slate-800" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? 'Çetga kiçraytiriş' : 'Töliq ekran'}
                title={expanded ? 'AI çetiga joylaş' : 'Töliq ekran qiliş'}
                className="w-10 h-10 flex items-center justify-center text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                {expanded ? <Minimize2 className="w-[16px] h-[16px]" /> : <Maximize2 className="w-[16px] h-[16px]" />}
              </button>
            </div>

            <AnimatePresence>
              {settingsOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  className="absolute right-0 mt-2.5 w-[280px] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_18px_50px_rgba(15,23,42,0.16)] p-3.5 space-y-3.5 z-30"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">Til va ovoz</span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Til (Avto — barça tillar)
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 max-h-36 overflow-y-auto">
                      {LANG_OPTIONS.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setLanguage(l.id)}
                          className={`py-1.5 px-2 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                            language === l.id
                              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">AI ovozi</div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
                      {VOICE_OPTIONS.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setVoiceName(v)}
                          className={`py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            voiceName === v
                              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Sözlaşiş tezligi
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
                      {[1.0, 1.2, 1.4].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => setSpeechRate(spd)}
                          className={`py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                            speechRate === spd
                              ? 'bg-white dark:bg-slate-950 text-sky-600 dark:text-sky-400 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {spd.toFixed(1)}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Ovoz rejimi
                    </div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80">
                      <button
                        type="button"
                        onClick={() => setVoiceEngine('turbo')}
                        className={`py-1.5 px-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          voiceEngine === 'turbo'
                            ? 'bg-white dark:bg-slate-950 text-sky-600 dark:text-sky-400 shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        ⚡ Tezkor
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoiceEngine('hd')}
                        className={`py-1.5 px-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          voiceEngine === 'hd'
                            ? 'bg-white dark:bg-slate-950 text-indigo-600 dark:text-indigo-400 shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        🎙️ Tabiiy HD
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        setSpeakerMuted((m) => {
                          const next = !m;
                          if (next) stopAudioPlayback();
                          return next;
                        })
                      }
                      className="w-full flex items-center justify-between py-1 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        {speakerMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-500" />}
                        AI ovozi
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {speakerMuted ? 'Öçik' : 'Yoqilgan'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setHandsFree((h) => !h)}
                      className="w-full flex items-center justify-between py-1 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                    >
                      <span>Avto-davom suhbat</span>
                      <span
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                          handsFree ? 'bg-slate-900 dark:bg-sky-500 justify-end' : 'bg-slate-200 dark:bg-slate-700 justify-start'
                        }`}
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                      </span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Center Focal Anchor: Living Sky-Blue Swirling Cloud Orb */}
        <main
          className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 min-h-0"
          onClick={() => {
            if (settingsOpen) setSettingsOpen(false);
            if (plusMenuOpen) setPlusMenuOpen(false);
          }}
        >
          <div className={`flex flex-col items-center ${expanded ? 'gap-7' : 'gap-4'}`}>
            <SkyCloudVoiceOrb
              stage={stage}
              isMicMuted={isMicMuted}
              isSinging={isSinging}
              expanded={expanded}
              audioLevelRef={audioLevelRef}
              onTap={handleOrbTap}
            />

            <div className="min-h-[38px] max-w-md text-center px-2">
              <AnimatePresence mode="wait">
                {captionText && (
                  <motion.p
                    key={captionText.slice(0, 28)}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14 }}
                    className={`leading-relaxed ${expanded ? 'text-sm sm:text-[15px]' : 'text-xs sm:text-[13px]'} ${
                      errorMsg
                        ? 'text-rose-600 dark:text-rose-400 font-medium'
                        : stage === 'listening' && liveTranscript
                        ? 'text-slate-900 dark:text-white font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {captionText}
                  </motion.p>
                )}
              </AnimatePresence>
              {stage === 'listening' && liveTranscript && (
                <button
                  type="button"
                  onClick={finishAndSendSpeech}
                  className="mt-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Hozir yuboriş
                </button>
              )}
            </div>
          </div>
        </main>

        {/* Bottom Floating Bar */}
        <div
          className={`relative z-20 w-full flex justify-center ${
            expanded
              ? 'px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 sm:px-6 sm:pb-7'
              : 'px-3 pb-3 pt-1'
          }`}
        >
          <div className={`relative w-full flex items-center gap-2 ${expanded ? 'max-w-lg' : ''}`}>
            <AnimatePresence>
              {plusMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  className="absolute left-0 bottom-[56px] w-60 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_16px_44px_rgba(15,23,42,0.16)] p-2 space-y-0.5 z-30"
                >
                  {QUICK_PROMPTS.map(({ id, label, prompt, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        void submitCommandText(prompt);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs sm:text-sm text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                    >
                      <Icon className="w-4 h-4 text-sky-500 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                  <div className="my-1 h-px bg-slate-100 dark:bg-slate-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      stopEverything();
                      onClose();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs sm:text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <MessageSquareText className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Matnli chatga ötiş</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <form
              onSubmit={handleSendTyped}
              className="flex-1 h-11 sm:h-12 rounded-full bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 shadow-[0_6px_26px_rgba(15,23,42,0.09)] flex items-center pl-1 pr-1.5 gap-0.5 min-w-0"
            >
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setMenuOpen(false);
                  setPlusMenuOpen((v) => !v);
                }}
                aria-label="Tezkor buyruqlar"
                title="Tezkor buyruqlar"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-[18px] h-[18px]" />
              </button>

              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="KITESTAI dan söra"
                className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none px-1"
              />

              {textInput.trim() && (
                <button
                  type="submit"
                  aria-label="Yuboriş"
                  className="w-8 h-8 rounded-full bg-slate-950 dark:bg-white text-white dark:text-slate-950 flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </form>

            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={isMicMuted ? 'Mikrofonni yoqiş' : 'Mikrofonni öçiriş'}
              title={isMicMuted ? 'Mikrofonni yoqiş' : 'Mikrofonni öçiriş'}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border shadow-[0_6px_22px_rgba(15,23,42,0.08)] flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                isMicMuted
                  ? 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                  : stage === 'listening'
                  ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-300'
                  : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-900 dark:text-slate-100'
              }`}
            >
              {isMicMuted ? <MicOff className="w-[18px] h-[18px]" /> : <Mic className="w-[18px] h-[18px]" />}
            </button>

            <button
              type="button"
              onClick={() => {
                stopEverything();
                onClose();
              }}
              aria-label="Suhbatni yopiş"
              title="Suhbatni yopiş"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-950 dark:bg-white text-white dark:text-slate-950 shadow-[0_8px_24px_rgba(15,23,42,0.18)] flex items-center justify-center hover:opacity-90 active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <X className="w-[18px] h-[18px]" />
            </button>
          </div>
        </div>

        {/* Slide-Over History Drawer */}
        <AnimatePresence>
          {menuOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setMenuOpen(false)}
                className="absolute inset-0 z-30 bg-slate-950/25 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className={`absolute left-0 top-0 bottom-0 z-40 bg-white dark:bg-slate-950 border-r border-slate-200/80 dark:border-slate-800 shadow-2xl flex flex-col ${
                  expanded ? 'w-[300px] sm:w-[340px]' : 'w-[86%]'
                }`}
              >
                <div className="px-4 py-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">Suhbat tarixi</span>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
                  {history.length === 0 ? (
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed pt-2">
                      Hali ovozli suhbat bölmadi. Istalgan tilda gapiring — savol-javoblar şu yerda saqlanadi.
                    </p>
                  ) : (
                    history.map((turn) => (
                      <div key={turn.id} className="space-y-0.5">
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span
                            className={
                              turn.role === 'user'
                                ? 'font-medium text-slate-700 dark:text-slate-200'
                                : 'font-medium text-sky-600 dark:text-sky-400'
                            }
                          >
                            {turn.role === 'user' ? 'Siz' : 'KITESTAI'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{turn.at}</span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                          {turn.text.replace(/```[\s\S]*?```/g, '[Kod tayyorlandi]')}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      stopEverything();
                      onClose();
                    }}
                    className="flex-1 h-9 rounded-full bg-slate-950 dark:bg-white text-white dark:text-slate-950 text-xs font-medium cursor-pointer"
                  >
                    Matnli chatga ötiş
                  </button>
                  {history.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHistory([])}
                      title="Tarixni tozalaş"
                      className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>
      </motion.div>
    </AnimatePresence>
  );
};
