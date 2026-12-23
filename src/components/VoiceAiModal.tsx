import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUp,
  Box,
  Camera,
  CameraOff,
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
  Sparkles,
  Trash2,
  Triangle,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import {
  applyStageAction,
  summarizeStageForAi,
  tryInstantStageEdit,
  VoiceHoloStage,
  type StageActionPayload,
  type StageObject,
} from './VoiceHoloStage';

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

type VoiceStage = 'connecting' | 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking' | 'error';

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
  { id: 'auto', label: 'Avto (Özbek)' },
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

const VOICE_OPTIONS = ['Kore', 'Puck', 'Zephyr', 'Charon', 'Fenrir'] as const;

const QUICK_PROMPTS = [
  { id: 'tri', label: 'Uçburçak çiz (5 sm)', prompt: "Havoda eni 5 santimetr bo'lgan moviy uchburchak chiz va yuzasini ayt!", Icon: Triangle },
  { id: 'cube', label: '3D Kub yarat', prompt: "Menga aylanadigan 3D kub yarat, tomoni 4 sm bo'lsin!", Icon: Box },
  { id: 'solar', label: 'Quyosh sistemasi', prompt: "Quyosh sistemasini jonli animatsiya qilib ko'rsat!", Icon: Sparkles },
  { id: 'tests', label: 'Testlarga kir', prompt: 'Testlarga kir', Icon: FlaskConical },
  { id: 'song', label: 'Qöşiq aytib ber', prompt: "Menga quvnoq o'zbekcha qo'shiq aytib ber!", Icon: Music },
  { id: 'app', label: 'Kalkulyator yasash', prompt: "Menga zamonaviy interaktiv kalkulyator yasab ber!", Icon: Rocket },
  { id: 'house', label: 'Zamonaviy uy çiz', prompt: "Menga chiroyli zamonaviy uy chizib ber!", Icon: Code2 },
  { id: 'santa', label: '3D Qorboboni uşir', prompt: 'Qorboboni uchir!', Icon: Snowflake },
];

function sanitizeSpokenDisplay(text: string): string {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<html[\s\S]*?<\/html>/gi, ' ')
    .replace(/<[^>]{1,120}>/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSingIntent(text: string): boolean {
  const t = text.toLowerCase();
  return /(qo['‘`’]?shiq|qoshiq|qöşiq|ashula|kuyla|xonanda|melodiya|sing\s+a?\s*song|sing\s+me|sing\b|спой|песн|напой|şarkı|اغنية|أغنية|canta|chante)/i.test(
    t
  );
}

/**
 * Instant 0ms local UI/navigation router for crisp responsiveness.
 */
function tryInstantScreenCommand(rawText: string): string | null {
  const t = rawText.toLowerCase().trim();
  if (!t || t.length > 64) return null;
  if (/(yarat|tuz|yasab|yoz|tahrir|ozgartir|özgartir|chiz|çiz|qo['‘’]?sh|qöş|create|build|make|draw)/i.test(t)) {
    return null;
  }

  const dispatch = (detail: Record<string, any>) => {
    window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail }));
  };

  if (/(testlarga|testga|testlar\s+markazi|testlarni\s+och|тест[а-я]*\s*(открой|перейди)|open\s+tests?)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'tests_list' });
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
  if (/(xotira\s*o['‘’]?yin|xotira\s*oyin|memory\s*game)/i.test(t)) {
    dispatch({ type: 'navigate', section: 'memory_games' });
    return 'Xotira öyinlarini oçdim!';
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
  if (/(reyting|leaderboard|top\s*reyting)/i.test(t)) {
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
  if (/(profil|hisobim|my\s*profile)/i.test(t)) {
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
  if (/(tun\s*rejim|qorong['‘’]?i|tungi|dark\s*mode)/i.test(t)) {
    dispatch({ type: 'control_ui', theme: 'dark' });
    return 'Tun rejimini yoqdim!';
  }
  if (/(kun\s*rejim|yorug['‘’]?|kunduz|light\s*mode)/i.test(t)) {
    dispatch({ type: 'control_ui', theme: 'light' });
    return 'Kun rejimini yoqdim!';
  }
  if (/(qorni\s*o['‘’]?chir|qorni\s*ochir|qor\s*to['‘’]?xtat|snow\s*off)/i.test(t)) {
    dispatch({ type: 'control_ui', snowMode: 'off' });
    return 'Qorni öçirdim!';
  }
  if (/(qorni\s*yoq|qor\s*yog|snow\s*on)/i.test(t)) {
    dispatch({ type: 'control_ui', snowMode: 'on' });
    return 'Qorni yoqdim, maza qiling!';
  }
  if (/(qorbobo|santa)/i.test(t)) {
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

/** Downsamples Float32 PCM audio from arbitrary browser sampleRate (e.g. 48kHz) to 16kHz Int16 LE base64. */
function float32ToPcm16Base64(input: Float32Array, inputRate: number, targetRate = 16000): string {
  let samples: Float32Array;
  if (inputRate === targetRate) {
    samples = input;
  } else {
    const ratio = inputRate / targetRate;
    const outLen = Math.max(1, Math.round(input.length / ratio));
    samples = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let acc = 0;
      let count = 0;
      for (let j = start; j < end; j++) {
        acc += input[j];
        count++;
      }
      samples[i] = count > 0 ? acc / count : input[Math.min(start, input.length - 1)] || 0;
    }
  }
  const int16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

/** Decodes base64 raw 16-bit LE PCM bytes into Float32Array for Web Audio gapless playback. */
function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLen / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

/**
 * Sky-blue volumetric cloud-swirl animated sphere rendered on HiDPI Canvas.
 */
const SkyCloudVoiceOrb: React.FC<{
  stage: VoiceStage;
  isMicMuted: boolean;
  isSinging: boolean;
  compact: boolean;
  expanded: boolean;
  audioLevelRef: React.MutableRefObject<number>;
  onTap: () => void;
}> = ({ stage, isMicMuted, isSinging, compact, expanded, audioLevelRef, onTap }) => {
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
      const size = Math.max(56, Math.round(rect.width));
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
          ? 0.36 + 0.25 * Math.sin(now * 0.011)
          : st === 'speaking'
          ? 0.28 + 0.24 * Math.sin(now * 0.009) + 0.1 * Math.sin(now * 0.017 + 1.1)
          : st === 'thinking' || st === 'transcribing' || st === 'connecting'
          ? 0.22 + 0.09 * Math.sin(now * 0.006)
          : 0.04;

      smoothLevel += (targetLevel - smoothLevel) * Math.min(1, dt * 11);

      const speed =
        singing && st === 'speaking'
          ? 1.4
          : st === 'thinking' || st === 'connecting'
          ? 1.7
          : st === 'speaking'
          ? 1.15
          : st === 'listening' && !micMuted
          ? 0.7 + smoothLevel * 0.9
          : 0.28;

      if (!prefersReduced) phase += dt * speed;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const scaleBreath = 1 + smoothLevel * (st === 'speaking' ? 0.06 : 0.045);
      const r = size * 0.45 * scaleBreath;

      const halo = ctx.createRadialGradient(cx, cy, r * 0.72, cx, cy, size * 0.5);
      if (st === 'error') {
        halo.addColorStop(0, 'rgba(244, 63, 94, 0.28)');
        halo.addColorStop(1, 'rgba(244, 63, 94, 0)');
      } else {
        halo.addColorStop(0, `rgba(56, 189, 248, ${0.18 + smoothLevel * 0.22})`);
        halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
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
      if (st === 'error') {
        sky.addColorStop(0, '#e16a7c');
        sky.addColorStop(0.55, '#f4a3af');
        sky.addColorStop(1, '#ffeef1');
      } else if (st === 'speaking') {
        sky.addColorStop(0, '#1d8cf8');
        sky.addColorStop(0.45, '#59c0ff');
        sky.addColorStop(1, '#e0f4ff');
      } else {
        sky.addColorStop(0, '#3e8ff7');
        sky.addColorStop(0.48, '#66adfd');
        sky.addColorStop(1, '#cfe5ff');
      }
      ctx.fillStyle = sky;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.34 + Math.sin(phase * 0.48) * 0.08);

      const lift = smoothLevel * r * 0.16;
      const drawWave = (yBase: number, amp: number, freq: number, shift: number, alpha: number) => {
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(-r * 1.35, r * 1.45);
        for (let i = 0; i <= 28; i++) {
          const x = -r * 1.35 + (i / 28) * r * 2.7;
          const y =
            yBase +
            Math.sin((x / r) * freq + phase * 1.2 + shift) * amp +
            Math.cos((x / r) * freq * 0.55 - phase * 0.7 + shift) * (amp * 0.5);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(r * 1.35, r * 1.45);
        ctx.closePath();
        ctx.fill();
      };
      drawWave(r * 0.04 - lift * 0.6, r * (0.065 + smoothLevel * 0.05), 2.1, 0.2, 0.52);
      drawWave(r * 0.18 - lift * 0.35, r * (0.055 + smoothLevel * 0.06), 2.6, 1.8, 0.72);
      drawWave(r * 0.32 - lift * 0.1, r * 0.045, 1.8, 3.2, 0.48);

      const puffG = ctx.createRadialGradient(-r * 0.15, r * 0.1 - lift * 0.5, 0, -r * 0.15, r * 0.1, r * 0.65);
      puffG.addColorStop(0, 'rgba(255,255,255,0.68)');
      puffG.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = puffG;
      ctx.beginPath();
      ctx.arc(-r * 0.15, r * 0.1, r * 0.65, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      const rim = ctx.createRadialGradient(cx, cy - r * 0.15, r * 0.72, cx, cy, r);
      rim.addColorStop(0, 'rgba(255, 255, 255, 0)');
      rim.addColorStop(0.92, 'rgba(255, 255, 255, 0.22)');
      rim.addColorStop(1, 'rgba(255, 255, 255, 0.55)');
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

  return (
    <div className="relative flex items-center justify-center shrink-0">
      {isSinging && stage === 'speaking' && !compact && (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {['♪', '♫', '♪', '♬'].map((note, idx) => (
            <motion.span
              key={idx}
              initial={{ opacity: 0, y: 12, x: (idx - 1.5) * 34 }}
              animate={{ opacity: [0, 0.9, 0], y: -56 - idx * 8, x: (idx - 1.5) * 44 }}
              transition={{ duration: 2.2, delay: idx * 0.45, repeat: Infinity, ease: 'easeOut' }}
              className="absolute left-1/2 top-1/4 text-xl font-bold text-sky-400"
            >
              {note}
            </motion.span>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={onTap}
        aria-label={stage === 'speaking' ? 'AI ovozini töxtatiş' : 'Jonli ovoz tugmasi'}
        className="relative flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-sky-400/40 cursor-pointer active:scale-[0.97] transition-transform"
      >
        <canvas
          ref={canvasRef}
          className={`block select-none transition-all duration-200 ${
            compact
              ? 'w-[58px] h-[58px] sm:w-[68px] sm:h-[68px]'
              : expanded
              ? 'w-[228px] h-[228px] sm:w-[272px] sm:h-[272px]'
              : 'w-[186px] h-[186px] sm:w-[206px] sm:h-[206px]'
          }`}
        />
      </button>
    </div>
  );
};

const AmbientVoiceSnow: React.FC = () => {
  const flakes = useMemo(
    () =>
      Array.from({ length: 14 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 7.1 + (idx % 5) * 2.1) % 100}%`,
        size: 3 + (idx % 3) * 1.3,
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
          animate={{ y: '108%', x: f.drift, opacity: [0, 0.65, 0.45, 0] }}
          transition={{ duration: f.duration, delay: f.delay, repeat: Infinity, ease: 'linear' }}
          style={{ left: f.left, width: `${f.size}px`, height: `${f.size}px` }}
          className="absolute top-0 rounded-full bg-sky-200/75 dark:bg-white/55"
        />
      ))}
    </div>
  );
};

export const VoiceAiModal: React.FC<VoiceAiModalProps> = ({
  isOpen,
  onClose,
  onVoiceCommand,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [stage, setStage] = useState<VoiceStage>('idle');
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [isSinging, setIsSinging] = useState(false);
  const [language, setLanguage] = useState<VoiceAiLanguage>('auto');
  const [voiceName, setVoiceName] = useState<(typeof VOICE_OPTIONS)[number]>('Kore');
  const [speechSpeed, setSpeechSpeed] = useState<number>(1.15);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [stageOpen, setStageOpen] = useState(false);
  const [stageObjects, setStageObjects] = useState<StageObject[]>([]);
  const [newYearOn, setNewYearOn] = useState<boolean>(readNewYearMode);

  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  const [textInput, setTextInput] = useState('');
  const [liveInputText, setLiveInputText] = useState('');
  const [liveOutputText, setLiveOutputText] = useState('');
  const [visualDrawingLabel, setVisualDrawingLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [history, setHistory] = useState<VoiceHistoryTurn[]>([]);

  const audioLevelRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number>(0);
  const activeRef = useRef(false);
  const micMutedRef = useRef(isMicMuted);
  micMutedRef.current = isMicMuted;
  const speedRef = useRef(speechSpeed);
  speedRef.current = speechSpeed;
  const speakerMutedRef = useRef(speakerMuted);
  speakerMutedRef.current = speakerMuted;
  const langRef = useRef(language);
  langRef.current = language;
  const voiceRef = useRef(voiceName);
  voiceRef.current = voiceName;
  const stageObjectsRef = useRef<StageObject[]>(stageObjects);
  stageObjectsRef.current = stageObjects;
  const stageRef = useRef<VoiceStage>('idle');
  stageRef.current = stage;
  const liveConnectedRef = useRef(false);
  liveConnectedRef.current = isLiveConnected;

  // Audio I/O refs (16kHz input capture + 24kHz gapless playback queue)
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const aiSpeakingTimerRef = useRef<number>(0);

  // Live Camera refs
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const frameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoTimerRef = useRef<number>(0);

  // Transcript accumulators
  const pendingInputBufRef = useRef('');
  const pendingOutputBufRef = useRef('');
  const fallbackAudioElRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const syncSnow = () => setNewYearOn(readNewYearMode());
    window.addEventListener('kitest:newyear-change', syncSnow);
    return () => window.removeEventListener('kitest:newyear-change', syncSnow);
  }, []);

  const appendTurn = useCallback((role: 'user' | 'ai', text: string) => {
    const clean = role === 'ai' ? sanitizeSpokenDisplay(text) : text.trim();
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

  const syncStageContextToLive = useCallback((objects: StageObject[]) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(
        JSON.stringify({
          type: 'context_update',
          language: langRef.current,
          stageSummary: summarizeStageForAi(objects),
        })
      );
    } catch {}
  }, []);

  const clearPlaybackQueue = useCallback(() => {
    if (aiSpeakingTimerRef.current) {
      window.clearTimeout(aiSpeakingTimerRef.current);
      aiSpeakingTimerRef.current = 0;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {}
    }
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;
    try {
      if (fallbackAudioElRef.current) {
        fallbackAudioElRef.current.pause();
        fallbackAudioElRef.current = null;
      }
    } catch {}
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    setIsSinging(false);
  }, []);

  const ensureOutputAudioCtx = useCallback((): AudioContext | null => {
    try {
      const existing = outputAudioCtxRef.current;
      if (existing && existing.state !== 'closed') {
        if (existing.state === 'suspended') {
          existing.resume().catch(() => {});
        }
        return existing;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 24000 });
      outputAudioCtxRef.current = ctx;
      nextStartTimeRef.current = ctx.currentTime;
      return ctx;
    } catch {
      return null;
    }
  }, []);

  const schedulePcmChunk = useCallback(
    (base64Pcm: string) => {
      if (speakerMutedRef.current || !activeRef.current) return;
      const ctx = ensureOutputAudioCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const floatSamples = pcm16Base64ToFloat32(base64Pcm);
      if (floatSamples.length === 0) return;

      const buffer = ctx.createBuffer(1, floatSamples.length, 24000);
      buffer.getChannelData(0).set(floatSamples);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const rate = Math.max(0.95, Math.min(1.4, speedRef.current || 1.15));
      source.playbackRate.value = rate;
      source.connect(ctx.destination);

      const now = ctx.currentTime;
      if (nextStartTimeRef.current < now + 0.015) {
        nextStartTimeRef.current = now + 0.02;
      }
      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += buffer.duration / rate;
      activeSourcesRef.current.push(source);

      setStage('speaking');
      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
        if (activeSourcesRef.current.length === 0 && activeRef.current) {
          if (aiSpeakingTimerRef.current) window.clearTimeout(aiSpeakingTimerRef.current);
          aiSpeakingTimerRef.current = window.setTimeout(() => {
            if (activeSourcesRef.current.length === 0 && activeRef.current && stageRef.current === 'speaking') {
              setStage(micMutedRef.current ? 'idle' : 'listening');
              setIsSinging(false);
            }
          }, 180);
        }
      };
    },
    [ensureOutputAudioCtx]
  );

  const handleApplyStageAction = useCallback(
    (payload: StageActionPayload) => {
      setStageObjects((prev) => {
        const next = applyStageAction(prev, payload);
        stageObjectsRef.current = next;
        syncStageContextToLive(next);
        return next;
      });
      if (payload.action !== 'clear') {
        setStageOpen(true);
        setExpanded(true);
      }
    },
    [syncStageContextToLive]
  );

  const handleToolCallFromLive = useCallback(
    (name: string, args: Record<string, any>) => {
      if (name === 'create_or_update_stage_object') {
        handleApplyStageAction({
          action: args.action || 'add',
          target: args.target,
          kind: args.kind,
          label: args.label,
          widthCm: typeof args.widthCm === 'number' ? args.widthCm : Number(args.widthCm) || undefined,
          heightCm: typeof args.heightCm === 'number' ? args.heightCm : Number(args.heightCm) || undefined,
          radiusCm: typeof args.radiusCm === 'number' ? args.radiusCm : Number(args.radiusCm) || undefined,
          depthCm: typeof args.depthCm === 'number' ? args.depthCm : Number(args.depthCm) || undefined,
          sides: typeof args.sides === 'number' ? args.sides : Number(args.sides) || undefined,
          color: args.color,
          rotation: typeof args.rotation === 'number' ? args.rotation : undefined,
          scale: typeof args.scale === 'number' ? args.scale : undefined,
          x: typeof args.x === 'number' ? args.x : undefined,
          y: typeof args.y === 'number' ? args.y : undefined,
          formula: args.formula,
          text: args.text,
          animate: args.animate,
        });
        return;
      }

      if (name === 'create_rich_visual') {
        handleApplyStageAction({
          action: 'add',
          mode: args.mode === 'html' ? 'html' : 'svg',
          kind: args.mode === 'html' ? 'html' : 'svg',
          label: args.label || 'Tasvir',
          widthCm: typeof args.widthCm === 'number' ? args.widthCm : args.mode === 'html' ? 11 : 8.5,
          heightCm: typeof args.heightCm === 'number' ? args.heightCm : args.mode === 'html' ? 8 : 7,
          color: args.color,
          svgMarkup: args.svgMarkup,
          htmlMarkup: args.htmlMarkup,
        });
        return;
      }

      if (name === 'navigate_or_control_app') {
        const action = String(args.action || '');
        if (action === 'navigate' && args.section) {
          window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: { type: 'navigate', section: args.section } }));
        } else if (action === 'theme' && args.theme) {
          window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: { type: 'control_ui', theme: args.theme } }));
        } else if (action === 'snow' && args.snowMode) {
          window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: { type: 'control_ui', snowMode: args.snowMode } }));
        } else if (action === 'santa') {
          window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: { type: 'control_ui', triggerSanta: true, emotionBurst: '🎄' } }));
        } else if (action === 'open_modal' && args.openModal) {
          window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: { type: 'control_ui', openModal: args.openModal } }));
        } else if (action === 'emotion') {
          window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: { type: 'control_ui', emotionBurst: args.emotion || '🎉' } }));
        }
        return;
      }

      if (name === 'run_platform_command' && args.prompt) {
        void onVoiceCommand(String(args.prompt));
      }
    },
    [handleApplyStageAction, onVoiceCommand]
  );

  // Stop live camera safely
  const stopCamera = useCallback(() => {
    if (videoTimerRef.current) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = 0;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  // Start live front camera & stream 1 FPS JPEG frames to Gemini Live Vision
  const startCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Brauzeringiz kamerani qöllab-quvvatlamaydi.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      if (!activeRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      cameraStreamRef.current = stream;
      setCameraActive(true);
      setExpanded(true);
      setStageOpen(true);

      // Attach stream on next tick once <video> mounts
      window.setTimeout(() => {
        if (videoElRef.current && cameraStreamRef.current) {
          videoElRef.current.srcObject = cameraStreamRef.current;
          videoElRef.current.play().catch(() => {});
        }
      }, 60);

      if (!frameCanvasRef.current) {
        frameCanvasRef.current = document.createElement('canvas');
      }

      // Send 1 FPS compressed JPEG frames straight to Gemini 4 Live Vision
      const sendFrame = () => {
        const video = videoElRef.current;
        const ws = wsRef.current;
        if (!video || !ws || ws.readyState !== WebSocket.OPEN || video.readyState < 2) return;
        const c = frameCanvasRef.current;
        if (!c) return;
        const w = 512;
        const h = Math.max(288, Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w));
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, w, h);
        const dataUrl = c.toDataURL('image/jpeg', 0.62);
        const base64 = dataUrl.split(',')[1];
        if (base64) {
          try {
            ws.send(JSON.stringify({ type: 'video', data: base64 }));
          } catch {}
        }
      };

      if (videoTimerRef.current) window.clearInterval(videoTimerRef.current);
      window.setTimeout(sendFrame, 400);
      videoTimerRef.current = window.setInterval(sendFrame, 1000);
    } catch (err: any) {
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Kamera ruxsati berilmadi. Brauzer sozlamalaridan ruxsat bering.'
          : 'Kamerani yoqib bölmadi.'
      );
    }
  }, []);

  const stopMicCapture = useCallback(() => {
    audioLevelRef.current = 0;
    try {
      if (processorRef.current) {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
        processorRef.current = null;
      }
    } catch {}
    try {
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
      }
    } catch {}
    try {
      if (inputAudioCtxRef.current && inputAudioCtxRef.current.state !== 'closed') {
        inputAudioCtxRef.current.close().catch(() => {});
        inputAudioCtxRef.current = null;
      }
    } catch {}
  }, []);

  const startMicCapture = useCallback(async () => {
    if (micMutedRef.current || !activeRef.current) return;
    stopMicCapture();

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Brauzeringiz mikrofonni qöllab-quvvatlamaydi.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!activeRef.current || micMutedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 16000 });
      inputAudioCtxRef.current = ctx;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const source = ctx.createMediaStreamSource(stream);
      // Pre-amp soft voices cleanly without boosting background fan noise into clipping
      const micGain = ctx.createGain();
      micGain.gain.value = 1.45;
      // 1024-sample buffer halves mic latency (~64ms) for crisp real-time turn-taking
      const processor = ctx.createScriptProcessor(1024, 1, 1);
      processorRef.current = processor;

      // Silent sink so onaudioprocess fires cleanly without feedback
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;

      source.connect(micGain);
      micGain.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      // Adaptive client-side VAD so Gemini snaps back IMMEDIATELY after speech pauses
      let noiseFloor = 0.012;
      let userWasSpeaking = false;
      let speechStartMs = 0;
      let silenceStartMs = 0;
      let lastEndSentMs = 0;

      processor.onaudioprocess = (ev) => {
        if (!activeRef.current || micMutedRef.current) return;
        const input = ev.inputBuffer.getChannelData(0);
        let sum = 0;
        for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
        const rms = Math.sqrt(sum / Math.max(1, input.length));
        audioLevelRef.current = Math.min(1, rms * 6.5);

        const ws = wsRef.current;
        if (ws && ws.readyState === WebSocket.OPEN && liveConnectedRef.current) {
          const base64Pcm = float32ToPcm16Base64(input, ctx.sampleRate, 16000);
          try {
            ws.send(JSON.stringify({ type: 'audio', audio: base64Pcm }));
          } catch {}

          // Track room noise floor gently when not speaking
          const now = Date.now();
          const speechThreshold = Math.max(0.028, Math.min(0.11, noiseFloor * 2.8));
          const isAiSpeaking = stageRef.current === 'speaking';

          if (rms > speechThreshold) {
            if (!userWasSpeaking && !isAiSpeaking) {
              userWasSpeaking = true;
              speechStartMs = now;
            }
            silenceStartMs = 0;
          } else {
            noiseFloor = noiseFloor * 0.96 + rms * 0.04;
            if (userWasSpeaking && !isAiSpeaking) {
              if (!silenceStartMs) silenceStartMs = now;
              const spokeDur = now - speechStartMs;
              const silentDur = now - silenceStartMs;
              if (spokeDur >= 240 && silentDur >= 360 && now - lastEndSentMs >= 700) {
                userWasSpeaking = false;
                silenceStartMs = 0;
                lastEndSentMs = now;
                try {
                  ws.send(JSON.stringify({ type: 'audio_stream_end' }));
                } catch {}
              }
            }
          }
        }
      };

      if (stageRef.current !== 'speaking' && stageRef.current !== 'connecting') {
        setStage('listening');
      }
    } catch (err: any) {
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Mikrofon ruxsati berilmadi. Pastdan yozishingiz mumkin.'
          : 'Mikrofonni işga tuşirib bölmadi.'
      );
    }
  }, [stopMicCapture]);

  const closeLiveWs = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }
    setIsLiveConnected(false);
    liveConnectedRef.current = false;
  }, []);

  const stopEverything = useCallback(() => {
    activeRef.current = false;
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = 0;
    }
    reconnectAttemptRef.current = 0;
    stopMicCapture();
    stopCamera();
    clearPlaybackQueue();
    closeLiveWs();
    try {
      if (outputAudioCtxRef.current && outputAudioCtxRef.current.state !== 'closed') {
        outputAudioCtxRef.current.close().catch(() => {});
        outputAudioCtxRef.current = null;
      }
    } catch {}
    setVisualDrawingLabel('');
    setStage('idle');
    setMenuOpen(false);
    setSettingsOpen(false);
    setPlusMenuOpen(false);
  }, [clearPlaybackQueue, closeLiveWs, stopCamera, stopMicCapture]);

  const connectLiveWs = useCallback(() => {
    if (!activeRef.current) return;
    closeLiveWs();
    setStage('connecting');
    setErrorMsg('');

    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${proto}://${window.location.host}/ws/voice-live?voice=${encodeURIComponent(
      voiceRef.current
    )}&lang=${encodeURIComponent(langRef.current)}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!activeRef.current) {
        ws.close();
        return;
      }
      ws.send(
        JSON.stringify({
          type: 'start',
          voice: voiceRef.current,
          language: langRef.current,
          stageSummary: summarizeStageForAi(stageObjectsRef.current),
        })
      );
    };

    ws.onmessage = (ev) => {
      if (!activeRef.current) return;
      let msg: any;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === 'ready') {
        reconnectAttemptRef.current = 0;
        if (reconnectTimerRef.current) {
          window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = 0;
        }
        setIsLiveConnected(true);
        liveConnectedRef.current = true;
        setErrorMsg('');
        setStage(micMutedRef.current ? 'idle' : 'listening');
        void ensureOutputAudioCtx();
        if (!micMutedRef.current && !micStreamRef.current) {
          void startMicCapture();
        }
        return;
      }

      if (msg.type === 'audio' && msg.audio) {
        schedulePcmChunk(msg.audio);
        return;
      }

      if (msg.type === 'visual_status') {
        if (msg.status === 'drawing') {
          setVisualDrawingLabel(String(msg.label || 'Tasvir'));
          setStageOpen(true);
          setExpanded(true);
        } else {
          setVisualDrawingLabel('');
        }
        return;
      }

      if (msg.type === 'interim_input' && msg.text) {
        setLiveInputText(String(msg.text));
        return;
      }

      if (msg.type === 'input_transcript' && msg.text) {
        const piece = String(msg.text);
        pendingInputBufRef.current = (pendingInputBufRef.current + ' ' + piece).trim();
        setLiveInputText(pendingInputBufRef.current);
        // Apply 0ms local stage edit immediately while Gemini confirms!
        const instantEdit = tryInstantStageEdit(piece, stageObjectsRef.current.length > 0);
        if (instantEdit) {
          handleApplyStageAction(instantEdit);
        }
        return;
      }

      if (msg.type === 'output_transcript' && msg.text) {
        // Flush completed user transcript to history before showing AI reply
        if (pendingInputBufRef.current) {
          appendTurn('user', pendingInputBufRef.current);
          pendingInputBufRef.current = '';
        }
        const piece = sanitizeSpokenDisplay(String(msg.text));
        if (piece) {
          pendingOutputBufRef.current = (pendingOutputBufRef.current + ' ' + piece).replace(/\s+/g, ' ').trim();
          setLiveOutputText(pendingOutputBufRef.current);
        }
        return;
      }

      if (msg.type === 'tool_call' && msg.name) {
        if (msg.name === 'create_rich_visual') {
          setVisualDrawingLabel('');
        }
        handleToolCallFromLive(String(msg.name), msg.args || {});
        return;
      }

      if (msg.type === 'interrupted') {
        clearPlaybackQueue();
        pendingOutputBufRef.current = '';
        setLiveOutputText('');
        setStage(micMutedRef.current ? 'idle' : 'listening');
        return;
      }

      if (msg.type === 'turn_complete') {
        if (pendingInputBufRef.current) {
          appendTurn('user', pendingInputBufRef.current);
          pendingInputBufRef.current = '';
        }
        if (pendingOutputBufRef.current) {
          appendTurn('ai', pendingOutputBufRef.current);
          pendingOutputBufRef.current = '';
        }
        if (activeSourcesRef.current.length === 0) {
          setStage(micMutedRef.current ? 'idle' : 'listening');
          setIsSinging(false);
        }
        return;
      }

      if (msg.type === 'error') {
        setErrorMsg(String(msg.message || 'Jonli ulanişda xatolik yuz berdi.'));
        setStage('error');
        return;
      }

      if (msg.type === 'closed') {
        setIsLiveConnected(false);
        liveConnectedRef.current = false;
        setVisualDrawingLabel('');
        if (activeRef.current && reconnectAttemptRef.current < 3) {
          const delay = 450 * (reconnectAttemptRef.current + 1);
          reconnectAttemptRef.current += 1;
          if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = window.setTimeout(() => {
            if (activeRef.current && !liveConnectedRef.current) {
              connectLiveWs();
            }
          }, delay);
        }
      }
    };

    ws.onerror = () => {
      if (!activeRef.current) return;
      setIsLiveConnected(false);
      liveConnectedRef.current = false;
      setErrorMsg('Jonli server bilan aloqa uzildi. Qayta ulaniş uçun şarni bosing.');
      setStage('error');
    };

    ws.onclose = () => {
      setIsLiveConnected(false);
      liveConnectedRef.current = false;
      if (activeRef.current && reconnectAttemptRef.current < 3) {
        const delay = 500 * (reconnectAttemptRef.current + 1);
        reconnectAttemptRef.current += 1;
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          if (activeRef.current && !liveConnectedRef.current) {
            connectLiveWs();
          }
        }, delay);
      }
    };
  }, [
    appendTurn,
    clearPlaybackQueue,
    closeLiveWs,
    ensureOutputAudioCtx,
    handleApplyStageAction,
    handleToolCallFromLive,
    schedulePcmChunk,
    startMicCapture,
  ]);

  // Open / close lifecycle
  useEffect(() => {
    if (isOpen) {
      activeRef.current = true;
      setErrorMsg('');
      setLiveInputText('');
      setLiveOutputText('');
      setIsMicMuted(false);
      micMutedRef.current = false;
      connectLiveWs();
    } else {
      stopEverything();
    }
    return () => {
      stopEverything();
    };
  }, [isOpen, connectLiveWs, stopEverything]);

  // Reconnect cleanly when user changes Voice or Language inside an open session
  const prevVoiceLangRef = useRef(`${voiceName}:${language}`);
  useEffect(() => {
    const key = `${voiceName}:${language}`;
    if (!isOpen || prevVoiceLangRef.current === key) return;
    prevVoiceLangRef.current = key;
    if (activeRef.current) {
      connectLiveWs();
    }
  }, [voiceName, language, isOpen, connectLiveWs]);

  // Send typed or quick-button command cleanly (instant local + Gemini Live!)
  const sendCommand = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || !activeRef.current) return;
      setErrorMsg('');
      clearPlaybackQueue();
      setLiveInputText(text);
      setLiveOutputText('');
      pendingInputBufRef.current = '';
      pendingOutputBufRef.current = '';
      if (isSingIntent(text)) setIsSinging(true);

      // 0ms instant navigation shortcut
      const instantNav = tryInstantScreenCommand(text);
      if (instantNav && !isLiveConnected) {
        appendTurn('user', text);
        appendTurn('ai', instantNav);
        setLiveOutputText(instantNav);
        return;
      }

      // 0ms instant local stage edit (e.g. "enini 5 sm qil")
      const instantEdit = tryInstantStageEdit(text, stageObjectsRef.current.length > 0);
      if (instantEdit) {
        handleApplyStageAction(instantEdit);
      }

      void ensureOutputAudioCtx();

      // Wait briefly if WS is currently connecting (avoids falling back to slow REST during initial 500ms connect)
      if (!liveConnectedRef.current) {
        if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
          connectLiveWs();
        }
        const deadline = Date.now() + 1800;
        while (Date.now() < deadline && activeRef.current && !liveConnectedRef.current) {
          await new Promise((r) => window.setTimeout(r, 90));
        }
      }

      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN && liveConnectedRef.current) {
        appendTurn('user', text);
        setStage('thinking');
        ws.send(JSON.stringify({ type: 'text', text }));
        return;
      }

      // Fallback to REST assistant if Live WS isn't connected
      appendTurn('user', text);
      setStage('thinking');
      try {
        const reply = await onVoiceCommand(text);
        if (!activeRef.current) return;
        const safeReply = sanitizeSpokenDisplay(String(reply || 'Tayyor!')) || 'Tayyor!';
        setLiveOutputText(safeReply);
        appendTurn('ai', safeReply);
        setStage('speaking');
        try {
          const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
          const r = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({ text: safeReply.slice(0, 220), voice: voiceRef.current }),
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok && d?.audioBase64 && activeRef.current) {
            const audio = new Audio(`data:${d.mimeType || 'audio/wav'};base64,${d.audioBase64}`);
            fallbackAudioElRef.current = audio;
            audio.onended = () => setStage(micMutedRef.current ? 'idle' : 'listening');
            audio.onerror = () => setStage(micMutedRef.current ? 'idle' : 'listening');
            await audio.play().catch(() => setStage('idle'));
          } else {
            setStage(micMutedRef.current ? 'idle' : 'listening');
          }
        } catch {
          setStage(micMutedRef.current ? 'idle' : 'listening');
        }
      } catch (err: any) {
        setStage('error');
        setErrorMsg(err?.message || 'Buyruqni bajarishda xatolik.');
      }
    },
    [appendTurn, clearPlaybackQueue, connectLiveWs, ensureOutputAudioCtx, handleApplyStageAction, isLiveConnected, onVoiceCommand]
  );

  const handleToggleMic = () => {
    void ensureOutputAudioCtx();
    if (!isMicMuted) {
      micMutedRef.current = true;
      setIsMicMuted(true);
      stopMicCapture();
      try {
        wsRef.current?.send(JSON.stringify({ type: 'audio_stream_end' }));
      } catch {}
      if (stage === 'listening') setStage('idle');
    } else {
      micMutedRef.current = false;
      setIsMicMuted(false);
      if (!isLiveConnected) {
        connectLiveWs();
      } else {
        void startMicCapture();
      }
    }
  };

  const handleToggleCamera = () => {
    void ensureOutputAudioCtx();
    if (cameraActive) {
      stopCamera();
    } else {
      void startCamera();
    }
  };

  const handleOrbTap = () => {
    setMenuOpen(false);
    setSettingsOpen(false);
    setPlusMenuOpen(false);
    void ensureOutputAudioCtx();
    if (stage === 'speaking') {
      clearPlaybackQueue();
      setStage(micMutedRef.current ? 'idle' : 'listening');
      return;
    }
    if (!isLiveConnected || stage === 'error') {
      connectLiveWs();
      return;
    }
    if (isMicMuted) {
      micMutedRef.current = false;
      setIsMicMuted(false);
      void startMicCapture();
    }
  };

  const handleSendTyped = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const val = textInput.trim();
    if (!val) return;
    setTextInput('');
    setPlusMenuOpen(false);
    void sendCommand(val);
  };

  const handleUpdateStageObj = useCallback(
    (id: string, patch: Partial<StageObject>) => {
      setStageObjects((prev) => {
        const next = prev.map((o) => (o.id === id ? { ...o, ...patch } : o));
        stageObjectsRef.current = next;
        syncStageContextToLive(next);
        return next;
      });
    },
    [syncStageContextToLive]
  );

  const handleRemoveStageObj = useCallback(
    (id: string) => {
      setStageObjects((prev) => {
        const next = prev.filter((o) => o.id !== id);
        stageObjectsRef.current = next;
        syncStageContextToLive(next);
        return next;
      });
    },
    [syncStageContextToLive]
  );

  const handleClearStage = useCallback(() => {
    setStageObjects([]);
    stageObjectsRef.current = [];
    syncStageContextToLive([]);
  }, [syncStageContextToLive]);

  if (!isOpen) return null;

  const isStudioVisible = stageOpen || cameraActive || stageObjects.length > 0 || Boolean(visualDrawingLabel);

  const statusBadge = (() => {
    if (errorMsg) return errorMsg;
    if (visualDrawingLabel) return `${visualDrawingLabel} çizilmoqda...`;
    if (stage === 'connecting') return 'Jonli ovozga ulanmoqda...';
    if (stage === 'thinking') return 'Öylayapman...';
    if (stage === 'speaking') return isSinging ? 'Kuylamoqda...' : 'Gapirmoqda...';
    if (stage === 'listening') return cameraActive ? 'Tinglayapman · Sizni köryapman' : 'Tinglayapman, gapiring...';
    if (isMicMuted) return 'Mikrofon öçirilgan';
    return 'Tayyor';
  })();

  return (
    <AnimatePresence>
      <motion.div
        key="voice-ai-panel"
        onPointerDownCapture={() => {
          void ensureOutputAudioCtx();
          if (inputAudioCtxRef.current && inputAudioCtxRef.current.state === 'suspended') {
            inputAudioCtxRef.current.resume().catch(() => {});
          }
        }}
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 18 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className={
          expanded
            ? 'fixed inset-0 z-[120] bg-[#060b16] text-white flex flex-col justify-between overflow-hidden select-none'
            : 'fixed right-3 bottom-3 sm:right-5 sm:bottom-5 z-[120] w-[336px] sm:w-[372px] max-w-[calc(100vw-1.5rem)] h-[490px] sm:h-[520px] max-h-[calc(100vh-1.5rem)] rounded-[28px] bg-white dark:bg-[#070b14] text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 shadow-[0_24px_72px_rgba(15,23,42,0.22)] flex flex-col justify-between overflow-hidden select-none'
        }
      >
        {/* Live Mirrored Camera Background (AR Vision Mode) */}
        {cameraActive && (
          <video
            ref={videoElRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover -scale-x-100 opacity-85 z-0"
          />
        )}

        {/* Ambient Studio Backdrop */}
        {isStudioVisible && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-0 ${
              cameraActive
                ? 'bg-gradient-to-b from-slate-950/55 via-slate-950/20 to-slate-950/75'
                : 'bg-[radial-gradient(ellipse_at_top,#0f2947_0%,#060b16_62%,#04070f_100%)]'
            }`}
          />
        )}

        {newYearOn && !cameraActive && <AmbientVoiceSnow />}

        {/* Top Floating Controls */}
        <div
          className={`relative z-30 w-full flex items-center justify-between gap-2 ${
            expanded ? 'px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-4' : 'px-3.5 pt-3.5'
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
            className={`w-10 h-10 rounded-full border shadow-sm flex items-center justify-center transition-colors cursor-pointer ${
              isStudioVisible
                ? 'bg-slate-950/55 border-white/20 text-white backdrop-blur-md hover:bg-slate-900/80'
                : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <svg viewBox="0 0 24 24" className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round">
              <line x1="5" y1="9.2" x2="19" y2="9.2" />
              <line x1="5" y1="14.8" x2="13.5" y2="14.8" />
            </svg>
          </button>

          {/* Compact Mode Pill */}
          <div className="relative">
            <div
              className={`flex items-center rounded-full border shadow-sm overflow-hidden ${
                isStudioVisible
                  ? 'bg-slate-950/55 border-white/20 text-white backdrop-blur-md'
                  : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  const next = !stageOpen;
                  setStageOpen(next);
                  if (next) setExpanded(true);
                }}
                title="AR çizma sahnasi"
                className={`w-9 h-9 flex items-center justify-center transition-colors cursor-pointer ${
                  stageOpen || stageObjects.length > 0 ? 'text-sky-400' : 'hover:opacity-80'
                }`}
              >
                <Sparkles className="w-[16px] h-[16px]" />
              </button>
              <span className="w-px h-4 bg-current opacity-15" aria-hidden="true" />
              <button
                type="button"
                onClick={handleToggleCamera}
                title={cameraActive ? 'Kamerani öçiriş' : 'Kamerani yoqiş (AI sizni körsin)'}
                className={`w-9 h-9 flex items-center justify-center transition-colors cursor-pointer ${
                  cameraActive ? 'text-emerald-400' : 'hover:opacity-80'
                }`}
              >
                {cameraActive ? <Camera className="w-[16px] h-[16px]" /> : <CameraOff className="w-[16px] h-[16px]" />}
              </button>
              <span className="w-px h-4 bg-current opacity-15" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setPlusMenuOpen(false);
                  setSettingsOpen((v) => !v);
                }}
                aria-label="Til va ovoz sozlamalari"
                title="Til va ovoz sozlamalari"
                className="w-9 h-9 flex items-center justify-center hover:opacity-80 transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-[16px] h-[16px]" />
              </button>
              <span className="w-px h-4 bg-current opacity-15" aria-hidden="true" />
              <button
                type="button"
                onClick={() => {
                  const next = toggleGlobalNewYearMode();
                  setNewYearOn(next);
                }}
                title={newYearOn ? 'Qorni öçiriş' : 'Qorni yoqiş'}
                className={`w-9 h-9 flex items-center justify-center cursor-pointer ${
                  newYearOn ? 'text-sky-400' : 'opacity-50'
                }`}
              >
                <Snowflake className="w-[16px] h-[16px]" />
              </button>
              <span className="w-px h-4 bg-current opacity-15" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? 'Kiçraytiriş' : 'Töliq ekran'}
                className="w-9 h-9 flex items-center justify-center hover:opacity-80 cursor-pointer"
              >
                {expanded ? <Minimize2 className="w-[15px] h-[15px]" /> : <Maximize2 className="w-[15px] h-[15px]" />}
              </button>
            </div>

            <AnimatePresence>
              {settingsOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  className="absolute right-0 mt-2.5 w-[276px] rounded-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 shadow-[0_18px_50px_rgba(15,23,42,0.28)] p-3.5 space-y-3.5 z-40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">Til va ovoz</span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="w-7 h-7 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500">Til</div>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 max-h-36 overflow-y-auto">
                      {LANG_OPTIONS.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setLanguage(l.id)}
                          className={`py-1.5 px-2 rounded-xl text-xs font-medium transition-colors cursor-pointer truncate ${
                            language === l.id
                              ? 'bg-white dark:bg-slate-950 text-sky-600 dark:text-sky-400 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500">Jonli ovoz</div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                      {VOICE_OPTIONS.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setVoiceName(v)}
                          className={`py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            voiceName === v
                              ? 'bg-white dark:bg-slate-950 text-sky-600 dark:text-sky-400 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-500">Gapiriş tezligi</div>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800">
                      {[
                        { val: 1.0, label: 'Oddiy' },
                        { val: 1.15, label: 'Tez' },
                        { val: 1.28, label: 'Juda tez' },
                      ].map((sp) => (
                        <button
                          key={sp.val}
                          type="button"
                          onClick={() => setSpeechSpeed(sp.val)}
                          className={`py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                            speechSpeed === sp.val
                              ? 'bg-white dark:bg-slate-950 text-sky-600 dark:text-sky-400 shadow-sm'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() =>
                        setSpeakerMuted((m) => {
                          const next = !m;
                          if (next) clearPlaybackQueue();
                          return next;
                        })
                      }
                      className="w-full flex items-center justify-between py-1 text-xs font-medium cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        {speakerMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-500" />}
                        AI ovozi
                      </span>
                      <span className="text-slate-500">{speakerMuted ? 'Öçik' : 'Yoqilgan'}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Main Content: Either Live Holographic/AR Stage OR Pure Living Orb */}
        <main
          className="relative z-10 flex-1 flex flex-col items-center justify-center min-h-0 overflow-hidden"
          onClick={() => {
            if (settingsOpen) setSettingsOpen(false);
            if (plusMenuOpen) setPlusMenuOpen(false);
          }}
        >
          {isStudioVisible ? (
            <div className="relative w-full h-full flex flex-col">
              <div className="flex-1 relative min-h-0">
                <VoiceHoloStage
                  objects={stageObjects}
                  arCameraActive={cameraActive}
                  onUpdateObject={handleUpdateStageObj}
                  onRemoveObject={handleRemoveStageObj}
                  onClearAll={handleClearStage}
                />
                <AnimatePresence>
                  {visualDrawingLabel && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="pointer-events-none absolute inset-0 flex items-center justify-center z-20"
                    >
                      <div className="px-6 py-4 rounded-3xl bg-slate-950/75 border border-sky-400/40 backdrop-blur-xl shadow-[0_0_50px_rgba(56,189,248,0.28)] flex flex-col items-center gap-2.5">
                        <div className="w-10 h-10 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
                        <div className="text-sm font-semibold text-white tracking-tight">
                          {visualDrawingLabel}
                        </div>
                        <div className="text-xs text-sky-200/80">Bir zumda tayyor böladi...</div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Subtle Live Captions Overlay */}
              <div className="pointer-events-none px-4 pb-1 flex flex-col items-center text-center gap-1">
                {liveInputText && (
                  <div className="px-3 py-1 rounded-full bg-slate-950/60 backdrop-blur-md text-[11px] sm:text-xs text-sky-100/95 max-w-lg truncate">
                    “{liveInputText}”
                  </div>
                )}
                {liveOutputText && (
                  <div className="px-3.5 py-1.5 rounded-2xl bg-slate-950/65 backdrop-blur-md text-xs sm:text-sm text-white max-w-xl leading-snug line-clamp-2">
                    {liveOutputText}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 px-4">
              <SkyCloudVoiceOrb
                stage={stage}
                isMicMuted={isMicMuted}
                isSinging={isSinging}
                compact={false}
                expanded={expanded}
                audioLevelRef={audioLevelRef}
                onTap={handleOrbTap}
              />

              <div className="min-h-[44px] max-w-md text-center px-2 space-y-1">
                {liveInputText && stage !== 'speaking' && (
                  <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white leading-snug">
                    “{liveInputText}”
                  </p>
                )}
                <p
                  className={`text-xs sm:text-[13px] leading-relaxed ${
                    errorMsg
                      ? 'text-rose-500 font-medium'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {stage === 'speaking' && liveOutputText ? liveOutputText.slice(0, expanded ? 180 : 120) : statusBadge}
                </p>
              </div>
            </div>
          )}
        </main>

        {/* Bottom Floating Control Bar */}
        <div
          className={`relative z-30 w-full flex justify-center ${
            expanded ? 'px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 sm:px-6 sm:pb-5' : 'px-3 pb-3 pt-1'
          }`}
        >
          <div className={`relative w-full flex items-center gap-2 ${expanded ? 'max-w-2xl' : ''}`}>
            {isStudioVisible && (
              <SkyCloudVoiceOrb
                stage={stage}
                isMicMuted={isMicMuted}
                isSinging={isSinging}
                compact
                expanded={expanded}
                audioLevelRef={audioLevelRef}
                onTap={handleOrbTap}
              />
            )}

            <AnimatePresence>
              {plusMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  className="absolute left-0 bottom-[62px] w-64 rounded-3xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200/80 dark:border-slate-800 shadow-[0_16px_44px_rgba(15,23,42,0.28)] p-2 space-y-0.5 z-40"
                >
                  {QUICK_PROMPTS.map(({ id, label, prompt, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        void sendCommand(prompt);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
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
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-xs sm:text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer text-left"
                  >
                    <MessageSquareText className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Matnli chatga ötiş</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <form
              onSubmit={handleSendTyped}
              className={`flex-1 h-11 sm:h-12 rounded-full border shadow-lg flex items-center pl-1 pr-1.5 gap-0.5 min-w-0 ${
                isStudioVisible
                  ? 'bg-slate-950/65 border-white/20 text-white backdrop-blur-xl'
                  : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setMenuOpen(false);
                  setPlusMenuOpen((v) => !v);
                }}
                aria-label="Tezkor buyruqlar"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <Plus className="w-[18px] h-[18px]" />
              </button>

              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={isStudioVisible ? 'Masalan: enini 5 sm qil, rangini qizil qil...' : 'KITESTAI ga ayting yoki yozing...'}
                className={`flex-1 min-w-0 bg-transparent text-sm focus:outline-none px-1 ${
                  isStudioVisible ? 'text-white placeholder-white/55' : 'text-slate-900 dark:text-white placeholder-slate-400'
                }`}
              />

              {textInput.trim() && (
                <button
                  type="submit"
                  aria-label="Yuboriş"
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90 ${
                    isStudioVisible ? 'bg-sky-500 text-white' : 'bg-slate-950 dark:bg-white text-white dark:text-slate-950'
                  }`}
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </form>

            <button
              type="button"
              onClick={handleToggleMic}
              aria-label={isMicMuted ? 'Mikrofonni yoqiş' : 'Mikrofonni öçiriş'}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full border shadow-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                stage === 'listening' && !isMicMuted
                  ? 'bg-sky-500 border-sky-400 text-white'
                  : isStudioVisible
                  ? 'bg-slate-950/65 border-white/20 text-white backdrop-blur-xl'
                  : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 text-slate-900 dark:text-white'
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
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full shadow-lg flex items-center justify-center hover:opacity-90 active:scale-95 transition-all cursor-pointer shrink-0 ${
                isStudioVisible ? 'bg-white text-slate-950' : 'bg-slate-950 dark:bg-white text-white dark:text-slate-950'
              }`}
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
                className="absolute inset-0 z-40 bg-slate-950/35 backdrop-blur-[2px]"
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className={`absolute left-0 top-0 bottom-0 z-50 bg-white dark:bg-slate-950 text-slate-900 dark:text-white border-r border-slate-200/80 dark:border-slate-800 shadow-2xl flex flex-col ${
                  expanded ? 'w-[300px] sm:w-[340px]' : 'w-[86%]'
                }`}
              >
                <div className="px-4 py-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
                  <span className="text-sm font-semibold">Suhbat tarixi</span>
                  <button
                    type="button"
                    onClick={() => setMenuOpen(false)}
                    className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3.5">
                  {history.length === 0 ? (
                    <p className="text-xs sm:text-sm text-slate-500 leading-relaxed pt-2">
                      Hali ovozli suhbat bölmadi. Istalgan tilda gapiring — jonli javoblar va buyruqlar şu yerda saqlanadi.
                    </p>
                  ) : (
                    history.map((turn) => (
                      <div key={turn.id} className="space-y-0.5">
                        <div className="flex items-center gap-2 text-[11px] text-slate-400">
                          <span className={turn.role === 'user' ? 'font-medium text-slate-700 dark:text-slate-200' : 'font-medium text-sky-500'}>
                            {turn.role === 'user' ? 'Siz' : 'KITESTAI'}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums">{turn.at}</span>
                        </div>
                        <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {turn.text}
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
