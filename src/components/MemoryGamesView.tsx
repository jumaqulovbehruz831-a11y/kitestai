import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Brain,
  Grid2x2,
  Type as TypeIcon,
  Hash,
  Image as ImageIcon,
  Zap,
  LayoutGrid,
  Sparkles,
  Trophy,
  RotateCcw,
  ArrowLeft,
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  Award,
  TrendingUp,
  ChevronRight,
  Lock,
} from 'lucide-react';
import { User } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import { playKitestSound } from './KitestEmblem';

export type MemoryGameType =
  | 'card_memory'
  | 'word_memory'
  | 'number_memory'
  | 'image_memory'
  | 'speed_memory'
  | 'grid_memory';

type DifficultyLevel = 'easy' | 'medium' | 'hard';

interface MemoryGamesViewProps {
  currentUser: User | null;
  soundEnabled?: boolean;
  onRequireLogin: () => void;
  onUpdateUser?: (user: User) => void;
  onRefreshState?: () => void;
}

interface OverviewPayload {
  authenticated: boolean;
  recentResults: Array<{
    id: number;
    gameType: string;
    difficulty: string;
    levelReached: number;
    score: number;
    accuracyPct: number;
    movesCount: number;
    durationSec: number;
    createdAt: string;
  }>;
  stats: {
    totalPlays: number;
    totalScore: number;
    overallAccuracy: number;
    growthPct: number;
    byGame: Record<
      string,
      {
        plays: number;
        bestScore: number;
        avgAccuracy: number;
        maxLevel: number;
        lastPlayedAt: string | null;
      }
    >;
    dailyActivity: Array<{ date: string; label: string; plays: number; totalScore: number }>;
    badges: Array<{ id: string; title: string; subtitle: string; earned: boolean }>;
  };
  coachPlan: {
    recommendedGame: string;
    summary: {
      headline: string;
      strongestArea: string;
      focusArea: string;
      digitSpanNote: string;
      growthNote: string;
      tips: string[];
    };
    dailyChallenge: {
      title: string;
      gameType: string;
      targetScore: number;
      targetLevel: number;
      description: string;
    };
    updatedAt?: string;
  } | null;
  leaderboard: Array<{
    rank: number;
    appUserId: string;
    userName: string;
    totalScore: number;
    plays: number;
    avgAccuracy: number;
    bestLevel: number;
  }>;
}

const GAME_CATALOG: Array<{
  id: MemoryGameType;
  code: string;
  title: string;
  subtitle: string;
  skillLabel: string;
  accentClass: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'card_memory',
    code: 'A',
    title: 'Juftlik Kartalari',
    subtitle: 'Yashirin kartalarni ochib, bir xil juftlarni eng kam urinishda toping.',
    skillLabel: "Vizual eslab qolish",
    accentClass: 'text-blue-600 dark:text-sky-400',
    icon: Grid2x2,
  },
  {
    id: 'word_memory',
    code: 'B',
    title: "So'zlarni Eslab Qol",
    subtitle: "5–20 ta ilmiy va mantiqiy so'zni yodlab, AI tekshiruvi bilan yozib bering.",
    skillLabel: 'Verbal xotira · AI tahlil',
    accentClass: 'text-emerald-600 dark:text-emerald-400',
    icon: TypeIcon,
  },
  {
    id: 'number_memory',
    code: 'C',
    title: 'Raqamlar Zanjiri',
    subtitle: "Bosqichma-bosqich uzayib boradigan raqam ketma-ketligini to'g'ri kiriting.",
    skillLabel: 'Ishchi xotira hajmi',
    accentClass: 'text-amber-600 dark:text-amber-400',
    icon: Hash,
  },
  {
    id: 'image_memory',
    code: 'D',
    title: 'Rasm Xotirasi',
    subtitle: "Detallarga boy sahnani 10 soniya kuzatib, yashirilganidan keyin savollarga javob bering.",
    skillLabel: "Kuzatuvchanlik · Tafsilot",
    accentClass: 'text-violet-600 dark:text-violet-400',
    icon: ImageIcon,
  },
  {
    id: 'speed_memory',
    code: 'E',
    title: 'Tezkor Ketma-Ketlik',
    subtitle: "Rang va shakllar yonish tartibini xatosiz va tez takrorlab boring.",
    skillLabel: 'Reaksiya va ritm',
    accentClass: 'text-rose-600 dark:text-rose-400',
    icon: Zap,
  },
  {
    id: 'grid_memory',
    code: 'F',
    title: 'Joylashuv Matritsasi',
    subtitle: 'Katakchalar ichida yonib o‘chgan nuqtalarning aniq o‘rnini qayta tiklang.',
    skillLabel: 'Fazoviy xotira',
    accentClass: 'text-indigo-600 dark:text-indigo-400',
    icon: LayoutGrid,
  },
];

const CARD_SYMBOLS = [
  { id: 'atom', glyph: '⚛', label: 'Atom', tone: 'bg-blue-600 text-white' },
  { id: 'compass', glyph: '🧭', label: 'Kompas', tone: 'bg-emerald-600 text-white' },
  { id: 'dna', glyph: '🧬', label: 'DNK', tone: 'bg-violet-600 text-white' },
  { id: 'pi', glyph: 'π', label: 'Pi', tone: 'bg-amber-600 text-white' },
  { id: 'globe', glyph: '🌍', label: 'Yer', tone: 'bg-sky-600 text-white' },
  { id: 'prism', glyph: '△', label: 'Prizma', tone: 'bg-rose-600 text-white' },
  { id: 'code', glyph: '</>', label: 'Kod', tone: 'bg-indigo-600 text-white' },
  { id: 'bolt', glyph: '⚡', label: 'Energiya', tone: 'bg-orange-600 text-white' },
  { id: 'sigma', glyph: 'Σ', label: 'Sigma', tone: 'bg-teal-600 text-white' },
  { id: 'star', glyph: '★', label: 'Yulduz', tone: 'bg-fuchsia-600 text-white' },
];

const WORD_BANK = [
  'Algoritm', 'Gravitatsiya', 'Molekula', 'Teleskop', 'Geometriya',
  'Katalizator', 'Sintaksis', 'Ekologiya', 'Kompas', 'Foton',
  'Integral', 'Simmetriya', 'Spektr', 'Laboratoriya', 'Gipoteza',
  'Prizma', 'Reaksiya', 'Orbit', 'Matritsa', 'Kvant',
  'Mantiq', 'Vektor', 'Kristall', 'Ekvator', 'Impuls',
];

interface VisualSceneSpec {
  id: string;
  title: string;
  renderSvg: () => React.ReactNode;
  questions: Array<{
    q: string;
    options: string[];
    correctIndex: number;
  }>;
}

const IMAGE_SCENES: VisualSceneSpec[] = [
  {
    id: 'observatory',
    title: 'Kechki Rasadxona Sahnasi',
    renderSvg: () => (
      <svg viewBox="0 0 420 230" className="w-full h-56 rounded-xl bg-slate-950 border border-slate-800">
        <rect x="0" y="0" width="420" height="230" fill="#0b132b" />
        {/* Crescent Moon left */}
        <circle cx="62" cy="48" r="22" fill="#facc15" />
        <circle cx="71" cy="43" r="19" fill="#0b132b" />
        {/* 4 bright stars */}
        <circle cx="150" cy="38" r="3.5" fill="#ffffff" />
        <circle cx="215" cy="26" r="4" fill="#38bdf8" />
        <circle cx="290" cy="45" r="3" fill="#ffffff" />
        <circle cx="356" cy="34" r="4.5" fill="#fde047" />
        {/* Planet Saturn right */}
        <circle cx="345" cy="92" r="18" fill="#fb7185" />
        <ellipse cx="345" cy="92" rx="32" ry="7" fill="none" stroke="#fda4af" strokeWidth="3" />
        {/* Mountain & Observatory dome */}
        <path d="M0 190 L110 130 L210 185 L315 140 L420 190 L420 230 L0 230 Z" fill="#1e293b" />
        <rect x="175" y="135" width="70" height="58" rx="6" fill="#e2e8f0" />
        <path d="M175 135 A35 32 0 0 1 245 135 Z" fill="#38bdf8" />
        <line x1="228" y1="112" x2="262" y2="82" stroke="#94a3b8" strokeWidth="7" strokeLinecap="round" />
        {/* Number badge on observatory wall */}
        <rect x="195" y="152" width="30" height="20" rx="4" fill="#0f172a" />
        <text x="210" y="166" textAnchor="middle" fill="#38bdf8" fontSize="12" fontWeight="bold">07</text>
        {/* 2 Pine trees on left */}
        <polygon points="45,192 59,150 73,192" fill="#10b981" />
        <polygon points="78,195 90,160 102,195" fill="#059669" />
      </svg>
    ),
    questions: [
      {
        q: 'Rasadxona binosining devorida qaysi raqam yozilgan edi?',
        options: ['05', '07', '12', '09'],
        correctIndex: 1,
      },
      {
        q: "Oy osmonning qaysi tomonida joylashgan edi?",
        options: ["O'ng yuqorida", 'Markazda', 'Chap yuqorida', 'Pastda'],
        correctIndex: 2,
      },
      {
        q: "Chap tomonda nechta yashil archa daraxti bor edi?",
        options: ['1 ta', '2 ta', '3 ta', '4 ta'],
        correctIndex: 1,
      },
      {
        q: "Halqali sayyora qaysi rangda tasvirlangan edi?",
        options: ['Pushti-qizil', "Ko'k", 'Yashil', 'Kulrang'],
        correctIndex: 0,
      },
    ],
  },
  {
    id: 'science_desk',
    title: 'Kimyo va Fizika Stol Ustki Ko‘rinishi',
    renderSvg: () => (
      <svg viewBox="0 0 420 230" className="w-full h-56 rounded-xl bg-slate-900 border border-slate-800">
        <rect x="0" y="0" width="420" height="230" fill="#f8fafc" />
        {/* Desk surface */}
        <rect x="0" y="168" width="420" height="62" fill="#cbd5e1" />
        {/* Wall clock */}
        <circle cx="80" cy="65" r="30" fill="#ffffff" stroke="#0f172a" strokeWidth="3.5" />
        <line x1="80" y1="65" x2="80" y2="45" stroke="#0f172a" strokeWidth="3" strokeLinecap="round" />
        <line x1="80" y1="65" x2="98" y2="65" stroke="#dc2626" strokeWidth="2.5" strokeLinecap="round" />
        {/* 3 Flasks on desk */}
        <path d="M165 110 L175 110 L185 168 L155 168 Z" fill="#38bdf8" stroke="#0f172a" strokeWidth="2" />
        <path d="M210 100 L222 100 L234 168 L198 168 Z" fill="#10b981" stroke="#0f172a" strokeWidth="2" />
        <path d="M258 114 L268 114 L278 168 L248 168 Z" fill="#f59e0b" stroke="#0f172a" strokeWidth="2" />
        {/* Stacked books right */}
        <rect x="315" y="148" width="76" height="20" rx="3" fill="#2563eb" />
        <rect x="322" y="128" width="64" height="20" rx="3" fill="#dc2626" />
        {/* Chalkboard formula */}
        <rect x="160" y="22" width="215" height="62" rx="6" fill="#064e3b" stroke="#78350f" strokeWidth="4" />
        <text x="267" y="59" textAnchor="middle" fill="#ffffff" fontSize="20" fontWeight="bold">E = mc²</text>
      </svg>
    ),
    questions: [
      {
        q: "Yashil doskada qaysi mashhur formula yozilgan edi?",
        options: ['F = ma', 'E = mc²', 'a² + b² = c²', 'V = IR'],
        correctIndex: 1,
      },
      {
        q: "Soat nechchi bo'lganini ko'rsatayotgan edi?",
        options: ['12:15', '03:00', '06:30', '09:45'],
        correctIndex: 0,
      },
      {
        q: "Stol ustida nechta kolba (idish) turgan edi?",
        options: ['2 ta', '3 ta', '4 ta', '5 ta'],
        correctIndex: 1,
      },
      {
        q: "O'ng tomondagi ustki kitob qaysi rangda edi?",
        options: ["Ko'k", 'Sariq', 'Qizil', 'Yashil'],
        correctIndex: 2,
      },
    ],
  },
];

function playTone(freq: number, durationMs = 140) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {}
}

export const MemoryGamesView: React.FC<MemoryGamesViewProps> = ({
  currentUser,
  soundEnabled = true,
  onRequireLogin,
  onUpdateUser,
  onRefreshState,
}) => {
  const [sectionView, setSectionView] = useState<'games' | 'coach' | 'stats'>('games');
  const [activeGame, setActiveGame] = useState<MemoryGameType | null>(null);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium');

  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [coachLoading, setCoachLoading] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ text: string; type: 'ok' | 'warn' } | null>(null);

  const isGuest = !currentUser || Boolean(currentUser.isIncognito);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const headers = await getKitestAuthHeaders();
      const query = currentUser?.id ? `?userId=${encodeURIComponent(currentUser.id)}` : '';
      const res = await fetch(`/api/memory-games/overview${query}`, { headers });
      if (res.ok) {
        const data = await res.json();
        setOverview(data);
      }
    } catch {}
    setLoadingOverview(false);
  }, [currentUser?.id]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const persistGameResult = useCallback(
    async (payload: {
      gameType: MemoryGameType;
      difficulty: DifficultyLevel;
      levelReached: number;
      score: number;
      accuracyPct: number;
      movesCount: number;
      durationSec: number;
      details?: Record<string, any>;
    }) => {
      if (isGuest) {
        setSaveNotice({
          type: 'warn',
          text: "Natija vaqtincha ekranda ko'rsatildi. Doimiy saqlash va AI Murabbiy uchun tizimga kiring.",
        });
        return;
      }
      try {
        const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/memory-games/results', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          setSaveNotice({
            type: 'ok',
            text: `Cloud SQL ga saqlandi: +${data.bonusPoints || 0} ball va +${data.bonusCoins || 0} coin qo'shildi.`,
          });
          if (data.updatedUser && onUpdateUser) {
            onUpdateUser(data.updatedUser);
          }
          onRefreshState?.();
          await fetchOverview();
        } else {
          setSaveNotice({
            type: 'warn',
            text: data.error || "Natijani saqlab bo'lmadi.",
          });
        }
      } catch {
        setSaveNotice({ type: 'warn', text: "Server bilan aloqa uzildi." });
      }
    },
    [isGuest, onUpdateUser, onRefreshState, fetchOverview]
  );

  const handleRunCoachAnalyze = async () => {
    if (isGuest) {
      onRequireLogin();
      return;
    }
    setCoachLoading(true);
    setSaveNotice(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/memory-games/coach-analyze', {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setOverview((prev) =>
          prev
            ? { ...prev, coachPlan: data.coachPlan, stats: data.stats }
            : prev
        );
        playKitestSound('victory', soundEnabled);
      } else {
        setSaveNotice({ type: 'warn', text: data.error || 'Tahlil xatosi' });
      }
    } catch {
      setSaveNotice({ type: 'warn', text: "AI tahlil xizmatiga ulanib bo'lmadi." });
    }
    setCoachLoading(false);
  };

  // =========================================================================
  // GAME A: CARD MEMORY
  // =========================================================================
  const [cards, setCards] = useState<
    Array<{ uid: number; symbolId: string; glyph: string; label: string; tone: string; flipped: boolean; matched: boolean }>
  >([]);
  const [selectedCardIndices, setSelectedCardIndices] = useState<number[]>([]);
  const [cardMoves, setCardMoves] = useState(0);
  const [cardElapsed, setCardElapsed] = useState(0);
  const [cardPhase, setCardPhase] = useState<'idle' | 'playing' | 'won'>('idle');
  const cardTimerRef = useRef<any>(null);

  const startCardGame = useCallback(
    (diff: DifficultyLevel = difficulty) => {
      clearInterval(cardTimerRef.current);
      const pairCount = diff === 'easy' ? 6 : diff === 'medium' ? 8 : 10;
      const chosen = CARD_SYMBOLS.slice(0, pairCount);
      const deck = [...chosen, ...chosen]
        .map((item, idx) => ({
          uid: idx,
          symbolId: item.id,
          glyph: item.glyph,
          label: item.label,
          tone: item.tone,
          flipped: false,
          matched: false,
          sortKey: Math.random(),
        }))
        .sort((a, b) => a.sortKey - b.sortKey)
        .map(({ sortKey: _s, ...c }) => c);

      setCards(deck);
      setSelectedCardIndices([]);
      setCardMoves(0);
      setCardElapsed(0);
      setCardPhase('playing');
      setSaveNotice(null);

      cardTimerRef.current = setInterval(() => {
        setCardElapsed((s) => s + 1);
      }, 1000);
    },
    [difficulty]
  );

  useEffect(() => {
    return () => clearInterval(cardTimerRef.current);
  }, []);

  const handleCardFlip = (idx: number) => {
    if (cardPhase !== 'playing') return;
    if (selectedCardIndices.length >= 2) return;
    if (cards[idx].flipped || cards[idx].matched) return;

    if (soundEnabled) playTone(520, 90);
    const updated = cards.map((c, i) => (i === idx ? { ...c, flipped: true } : c));
    setCards(updated);
    const nextSel = [...selectedCardIndices, idx];
    setSelectedCardIndices(nextSel);

    if (nextSel.length === 2) {
      const nextMoves = cardMoves + 1;
      setCardMoves(nextMoves);
      const [firstIdx, secondIdx] = nextSel;
      if (updated[firstIdx].symbolId === updated[secondIdx].symbolId) {
        if (soundEnabled) playKitestSound('success', true);
        const matchedCards = updated.map((c, i) =>
          i === firstIdx || i === secondIdx ? { ...c, matched: true } : c
        );
        setCards(matchedCards);
        setSelectedCardIndices([]);

        if (matchedCards.every((c) => c.matched)) {
          clearInterval(cardTimerRef.current);
          setCardPhase('won');
          const pairCount = matchedCards.length / 2;
          const accuracyPct = Math.min(100, Math.round((pairCount / nextMoves) * 100));
          const speedBonus = Math.max(0, 300 - cardElapsed * 3);
          const score = pairCount * 60 + accuracyPct * 3 + speedBonus;
          void persistGameResult({
            gameType: 'card_memory',
            difficulty,
            levelReached: pairCount,
            score,
            accuracyPct,
            movesCount: nextMoves,
            durationSec: Math.max(1, cardElapsed),
            details: { pairCount },
          });
        }
      } else {
        setTimeout(() => {
          setCards((prev) =>
            prev.map((c, i) =>
              i === firstIdx || i === secondIdx ? { ...c, flipped: false } : c
            )
          );
          setSelectedCardIndices([]);
        }, 620);
      }
    }
  };

  // =========================================================================
  // GAME B: WORD MEMORY (WITH GEMINI AI GRADING)
  // =========================================================================
  const [wordCountTarget, setWordCountTarget] = useState(8);
  const [targetWords, setTargetWords] = useState<string[]>([]);
  const [wordPhase, setWordPhase] = useState<'setup' | 'memorize' | 'recall' | 'grading' | 'done'>('setup');
  const [wordTimer, setWordTimer] = useState(12);
  const [wordInput, setWordInput] = useState('');
  const [wordResult, setWordResult] = useState<{
    matchedWords: string[];
    missedWords: string[];
    accuracyPct: number;
    feedbackUz: string;
    score: number;
  } | null>(null);
  const wordTimerRef = useRef<any>(null);

  const startWordGame = (customCount?: number) => {
    clearInterval(wordTimerRef.current);
    const count = customCount ?? wordCountTarget;
    const shuffled = [...WORD_BANK].sort(() => Math.random() - 0.5).slice(0, count);
    const viewSeconds = Math.max(6, Math.round(count * 1.4));
    setTargetWords(shuffled);
    setWordTimer(viewSeconds);
    setWordInput('');
    setWordResult(null);
    setWordPhase('memorize');
    setSaveNotice(null);

    wordTimerRef.current = setInterval(() => {
      setWordTimer((prev) => {
        if (prev <= 1) {
          clearInterval(wordTimerRef.current);
          setWordPhase('recall');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const submitWordRecall = async () => {
    setWordPhase('grading');
    try {
      const res = await fetch('/api/memory-games/word-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetWords, recalledInput: wordInput }),
      });
      const data = await res.json();
      const matchedWords = Array.isArray(data.matchedWords) ? data.matchedWords : [];
      const missedWords = Array.isArray(data.missedWords) ? data.missedWords : targetWords;
      const accuracyPct = Number(data.accuracyPct) || 0;
      const score = matchedWords.length * 45 + accuracyPct * 2;
      setWordResult({
        matchedWords,
        missedWords,
        accuracyPct,
        feedbackUz: data.feedbackUz || '',
        score,
      });
      setWordPhase('done');
      if (soundEnabled) playKitestSound(accuracyPct >= 60 ? 'success' : 'warning', true);
      void persistGameResult({
        gameType: 'word_memory',
        difficulty: targetWords.length >= 14 ? 'hard' : targetWords.length >= 9 ? 'medium' : 'easy',
        levelReached: matchedWords.length,
        score,
        accuracyPct,
        movesCount: targetWords.length,
        durationSec: Math.max(8, targetWords.length * 2),
        details: { totalWords: targetWords.length, matched: matchedWords.length },
      });
    } catch {
      setWordPhase('recall');
      setSaveNotice({ type: 'warn', text: "Tekshirishda xatolik yuz berdi." });
    }
  };

  // =========================================================================
  // GAME C: NUMBER MEMORY
  // =========================================================================
  const [numPhase, setNumPhase] = useState<'idle' | 'show' | 'input' | 'gameover'>('idle');
  const [numLevel, setNumLevel] = useState(1);
  const [currentDigits, setCurrentDigits] = useState('');
  const [numGuess, setNumGuess] = useState('');
  const [numBestDigits, setNumBestDigits] = useState(0);
  const numTimerRef = useRef<any>(null);

  const launchNumberLevel = (lvl: number) => {
    clearTimeout(numTimerRef.current);
    const length = lvl + 2; // level 1 = 3 digits
    let digits = '';
    for (let i = 0; i < length; i++) {
      digits += String(Math.floor(Math.random() * 10));
    }
    setNumLevel(lvl);
    setCurrentDigits(digits);
    setNumGuess('');
    setNumPhase('show');
    if (soundEnabled) playTone(440 + lvl * 35, 110);

    const viewMs = Math.min(5500, 1400 + length * 420);
    numTimerRef.current = setTimeout(() => {
      setNumPhase('input');
    }, viewMs);
  };

  const submitNumberGuess = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = numGuess.replace(/\s+/g, '');
    if (cleaned === currentDigits) {
      if (soundEnabled) playKitestSound('success', true);
      setNumBestDigits(currentDigits.length);
      launchNumberLevel(numLevel + 1);
    } else {
      if (soundEnabled) playKitestSound('warning', true);
      setNumPhase('gameover');
      const clearedDigits = Math.max(0, currentDigits.length - 1);
      const score = numLevel * 90 + clearedDigits * 40;
      const accuracyPct = Math.min(100, Math.round((clearedDigits / Math.max(1, currentDigits.length)) * 100));
      void persistGameResult({
        gameType: 'number_memory',
        difficulty,
        levelReached: clearedDigits || 1,
        score,
        accuracyPct,
        movesCount: numLevel,
        durationSec: numLevel * 5,
        details: { maxDigits: clearedDigits, missedOn: currentDigits },
      });
    }
  };

  // =========================================================================
  // GAME D: IMAGE MEMORY
  // =========================================================================
  const [imgPhase, setImgPhase] = useState<'idle' | 'view' | 'quiz' | 'done'>('idle');
  const [sceneIdx, setSceneIdx] = useState(0);
  const [imgViewSec, setImgViewSec] = useState(10);
  const [imgQIdx, setImgQIdx] = useState(0);
  const [imgAnswers, setImgAnswers] = useState<number[]>([]);
  const imgTimerRef = useRef<any>(null);

  const startImageGame = (idx = 0) => {
    clearInterval(imgTimerRef.current);
    setSceneIdx(idx % IMAGE_SCENES.length);
    setImgQIdx(0);
    setImgAnswers([]);
    setImgViewSec(difficulty === 'easy' ? 12 : difficulty === 'medium' ? 9 : 6);
    setImgPhase('view');
    setSaveNotice(null);

    imgTimerRef.current = setInterval(() => {
      setImgViewSec((s) => {
        if (s <= 1) {
          clearInterval(imgTimerRef.current);
          setImgPhase('quiz');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  };

  const handleImageOption = (optIdx: number) => {
    const scene = IMAGE_SCENES[sceneIdx];
    const nextAns = [...imgAnswers, optIdx];
    setImgAnswers(nextAns);
    const isRight = optIdx === scene.questions[imgQIdx].correctIndex;
    if (soundEnabled) playTone(isRight ? 660 : 240, 130);

    if (imgQIdx + 1 < scene.questions.length) {
      setImgQIdx(imgQIdx + 1);
    } else {
      setImgPhase('done');
      const correctCount = nextAns.filter(
        (ans, qI) => ans === scene.questions[qI].correctIndex
      ).length;
      const accuracyPct = Math.round((correctCount / scene.questions.length) * 100);
      const score = correctCount * 120 + accuracyPct * 2;
      void persistGameResult({
        gameType: 'image_memory',
        difficulty,
        levelReached: correctCount,
        score,
        accuracyPct,
        movesCount: scene.questions.length,
        durationSec: 25,
        details: { scene: scene.id, correctCount },
      });
    }
  };

  // =========================================================================
  // GAME E: SPEED MEMORY (SIMON-STYLE SEQUENCE)
  // =========================================================================
  const SPEED_PADS = [
    { idx: 0, label: 'Yashil', symbol: '▲', baseBg: 'bg-emerald-600/80 hover:bg-emerald-600', activeBg: 'bg-emerald-400 scale-[1.03] ring-4 ring-white', freq: 392 },
    { idx: 1, label: "Ko'k", symbol: '◆', baseBg: 'bg-blue-600/80 hover:bg-blue-600', activeBg: 'bg-sky-400 scale-[1.03] ring-4 ring-white', freq: 523 },
    { idx: 2, label: 'Sariq', symbol: '●', baseBg: 'bg-amber-500/80 hover:bg-amber-500', activeBg: 'bg-amber-300 scale-[1.03] ring-4 ring-white', freq: 659 },
    { idx: 3, label: 'Binafsha', symbol: '■', baseBg: 'bg-violet-600/80 hover:bg-violet-600', activeBg: 'bg-violet-400 scale-[1.03] ring-4 ring-white', freq: 784 },
  ];

  const [speedSeq, setSpeedSeq] = useState<number[]>([]);
  const [speedUserIdx, setSpeedUserIdx] = useState(0);
  const [speedLitPad, setSpeedLitPad] = useState<number | null>(null);
  const [speedPhase, setSpeedPhase] = useState<'idle' | 'watching' | 'repeat' | 'gameover'>('idle');

  const playSpeedSequence = useCallback(
    (seq: number[]) => {
      setSpeedPhase('watching');
      setSpeedUserIdx(0);
      const stepMs = difficulty === 'hard' ? 480 : difficulty === 'medium' ? 620 : 760;
      seq.forEach((padIdx, step) => {
        setTimeout(() => {
          setSpeedLitPad(padIdx);
          if (soundEnabled) playTone(SPEED_PADS[padIdx].freq, 180);
          setTimeout(() => setSpeedLitPad(null), Math.round(stepMs * 0.62));
        }, (step + 1) * stepMs);
      });
      setTimeout(() => {
        setSpeedPhase('repeat');
      }, (seq.length + 1) * stepMs);
    },
    [difficulty, soundEnabled]
  );

  const startSpeedGame = () => {
    const first = [Math.floor(Math.random() * 4), Math.floor(Math.random() * 4)];
    setSpeedSeq(first);
    setSaveNotice(null);
    playSpeedSequence(first);
  };

  const handleSpeedPadPress = (padIdx: number) => {
    if (speedPhase !== 'repeat') return;
    setSpeedLitPad(padIdx);
    if (soundEnabled) playTone(SPEED_PADS[padIdx].freq, 130);
    setTimeout(() => setSpeedLitPad(null), 180);

    if (padIdx === speedSeq[speedUserIdx]) {
      const nextIdx = speedUserIdx + 1;
      if (nextIdx >= speedSeq.length) {
        const grown = [...speedSeq, Math.floor(Math.random() * 4)];
        setSpeedSeq(grown);
        setTimeout(() => playSpeedSequence(grown), 450);
      } else {
        setSpeedUserIdx(nextIdx);
      }
    } else {
      if (soundEnabled) playKitestSound('warning', true);
      setSpeedPhase('gameover');
      const cleared = Math.max(1, speedSeq.length - 1);
      const score = cleared * 110;
      const accuracyPct = Math.min(100, Math.round((cleared / speedSeq.length) * 100));
      void persistGameResult({
        gameType: 'speed_memory',
        difficulty,
        levelReached: cleared,
        score,
        accuracyPct,
        movesCount: speedSeq.length,
        durationSec: cleared * 4,
        details: { sequenceLength: cleared },
      });
    }
  };

  // =========================================================================
  // GAME F: GRID LOCATION MEMORY
  // =========================================================================
  const [gridSize, setGridSize] = useState(4);
  const [gridLevel, setGridLevel] = useState(1);
  const [gridTargets, setGridTargets] = useState<number[]>([]);
  const [gridSelected, setGridSelected] = useState<number[]>([]);
  const [gridPhase, setGridPhase] = useState<'idle' | 'preview' | 'recall' | 'gameover'>('idle');
  const gridTimerRef = useRef<any>(null);

  const launchGridRound = (lvl: number, sizeOverride?: number) => {
    clearTimeout(gridTimerRef.current);
    const sz = sizeOverride ?? (difficulty === 'hard' ? 5 : 4);
    setGridSize(sz);
    const totalCells = sz * sz;
    const targetCount = Math.min(totalCells - 2, lvl + 2);
    const pool = Array.from({ length: totalCells }, (_, i) => i).sort(() => Math.random() - 0.5);
    const chosen = pool.slice(0, targetCount);

    setGridLevel(lvl);
    setGridTargets(chosen);
    setGridSelected([]);
    setGridPhase('preview');
    if (soundEnabled) playTone(480 + lvl * 25, 110);

    gridTimerRef.current = setTimeout(() => {
      setGridPhase('recall');
    }, difficulty === 'hard' ? 1800 : 2400);
  };

  const handleGridCellClick = (cellIdx: number) => {
    if (gridPhase !== 'recall') return;
    if (gridSelected.includes(cellIdx)) return;

    const isTarget = gridTargets.includes(cellIdx);
    const nextSel = [...gridSelected, cellIdx];
    setGridSelected(nextSel);

    if (!isTarget) {
      if (soundEnabled) playKitestSound('warning', true);
      setGridPhase('gameover');
      const clearedRounds = Math.max(0, gridLevel - 1);
      const score = clearedRounds * 130 + nextSel.filter((c) => gridTargets.includes(c)).length * 25;
      const accuracyPct = Math.round(
        (nextSel.filter((c) => gridTargets.includes(c)).length / Math.max(1, gridTargets.length)) * 100
      );
      void persistGameResult({
        gameType: 'grid_memory',
        difficulty,
        levelReached: Math.max(1, clearedRounds),
        score,
        accuracyPct,
        movesCount: nextSel.length,
        durationSec: gridLevel * 5,
        details: { gridSize, clearedRounds },
      });
      return;
    }

    if (soundEnabled) playTone(620, 90);
    if (nextSel.length === gridTargets.length) {
      if (soundEnabled) playKitestSound('success', true);
      setTimeout(() => launchGridRound(gridLevel + 1), 450);
    }
  };

  useEffect(() => {
    return () => {
      clearTimeout(numTimerRef.current);
      clearInterval(wordTimerRef.current);
      clearInterval(imgTimerRef.current);
      clearTimeout(gridTimerRef.current);
    };
  }, []);

  const openGame = useCallback(
    (gameId: MemoryGameType) => {
      setSectionView('games');
      setActiveGame(gameId);
      setSaveNotice(null);
      if (gameId === 'card_memory') startCardGame(difficulty);
      if (gameId === 'word_memory') setWordPhase('setup');
      if (gameId === 'number_memory') setNumPhase('idle');
      if (gameId === 'image_memory') setImgPhase('idle');
      if (gameId === 'speed_memory') setSpeedPhase('idle');
      if (gameId === 'grid_memory') setGridPhase('idle');
    },
    [difficulty]
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const raw = String((event as CustomEvent)?.detail || '').trim();
      if (!raw) return;
      const map: Record<string, MemoryGameType> = {
        card_memory: 'card_memory',
        word_memory: 'word_memory',
        word_recall: 'word_memory',
        number_memory: 'number_memory',
        number_sequence: 'number_memory',
        image_memory: 'image_memory',
        speed_memory: 'speed_memory',
        speed_reaction: 'speed_memory',
        grid_memory: 'grid_memory',
        pattern_memory: 'grid_memory',
      };
      const resolved = map[raw];
      if (resolved) {
        openGame(resolved);
      }
    };
    window.addEventListener('kitest:memory_game_select', handler);
    return () => window.removeEventListener('kitest:memory_game_select', handler);
  }, [openGame]);

  const gameMeta = activeGame ? GAME_CATALOG.find((g) => g.id === activeGame) : null;

  return (
    <div className="space-y-6">
      {/* Top Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Xotira O&apos;yinlari va AI Murabbiy
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                6 ta ilmiy xotira mashqi · Cloud SQL natijalar · Gemini AI tahlili
              </p>
            </div>
          </div>
        </div>

        {/* Segmented Navigation Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 shrink-0 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => {
              setSectionView('games');
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sectionView === 'games'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            6 ta O&apos;yin
          </button>
          <button
            type="button"
            onClick={() => {
              setSectionView('coach');
              setActiveGame(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              sectionView === 'coach'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
            <span>AI Murabbiy</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSectionView('stats');
              setActiveGame(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              sectionView === 'stats'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>Statistika va Reyting</span>
          </button>
        </div>
      </div>

      {/* Save Feedback Notice */}
      {saveNotice && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium ${
            saveNotice.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
          }`}
        >
          <span>{saveNotice.text}</span>
          {saveNotice.type === 'warn' && isGuest && (
            <button
              type="button"
              onClick={onRequireLogin}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Kirish
            </button>
          )}
        </div>
      )}

      {/* VIEW 1: GAMES HUB OR ACTIVE GAME ARENA */}
      {sectionView === 'games' && !activeGame && (
        <div className="space-y-6">
          {/* Top KPI Strip (Tabular Numerals) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Jami mashqlar</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {overview?.stats.totalPlays ?? 0}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Xotira ballari</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-blue-600 dark:text-sky-400 mt-1">
                {(overview?.stats.totalScore ?? 0).toLocaleString()}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">O&apos;rtacha aniqlik</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {overview?.stats.overallAccuracy ?? 0}%
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">O&apos;sish dinamikasi</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {(overview?.stats.growthPct ?? 0) >= 0 ? `+${overview?.stats.growthPct ?? 0}%` : `${overview?.stats.growthPct ?? 0}%`}
              </div>
            </div>
          </div>

          {/* Difficulty + AI Recommendation Banner */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {overview?.coachPlan?.dailyChallenge?.title || "Kunlik Xotira Mashqi"}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {overview?.coachPlan?.dailyChallenge?.description ||
                  "Qiyinlik darajasini tanlab istalgan o'yinni boshlang. Natijalar avtomatik saqlanadi."}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Daraja:</span>
              {(['easy', 'medium', 'hard'] as DifficultyLevel[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    difficulty === d
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {d === 'easy' ? 'Oson' : d === 'medium' ? "O'rta" : 'Qiyin'}
                </button>
              ))}
            </div>
          </div>

          {/* 6 Memory Games Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {GAME_CATALOG.map((g) => {
              const Icon = g.icon;
              const gameStat = overview?.stats.byGame?.[g.id];
              const isRecommended = overview?.coachPlan?.recommendedGame === g.id;
              return (
                <div
                  key={g.id}
                  className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4 hover:border-blue-400 dark:hover:border-sky-500/60 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                          <Icon className={`w-5 h-5 ${g.accentClass}`} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {g.code}-bo&apos;lim · {g.skillLabel}
                        </div>
                      </div>
                      {isRecommended && (
                        <span className="text-xs font-semibold text-blue-600 dark:text-sky-400 whitespace-nowrap">
                          AI tavsiyasi
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                        {g.title}
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {g.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {gameStat?.plays || 0} o&apos;yin · Rekord: {gameStat?.bestScore || 0}
                    </div>
                    <button
                      type="button"
                      onClick={() => openGame(g.id)}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>O&apos;ynash</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ACTIVE GAME ARENA */}
      {sectionView === 'games' && activeGame && gameMeta && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  clearInterval(cardTimerRef.current);
                  clearInterval(wordTimerRef.current);
                  clearInterval(imgTimerRef.current);
                  clearTimeout(numTimerRef.current);
                  clearTimeout(gridTimerRef.current);
                  setActiveGame(null);
                }}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Ro&apos;yxatga</span>
              </button>
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {gameMeta.title}
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Daraja: {difficulty === 'easy' ? 'Oson' : difficulty === 'medium' ? "O'rta" : 'Qiyin'} · {gameMeta.skillLabel}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {(['easy', 'medium', 'hard'] as DifficultyLevel[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    difficulty === d
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {d === 'easy' ? 'Oson' : d === 'medium' ? "O'rta" : 'Qiyin'}
                </button>
              ))}
            </div>
          </div>

          {/* A. CARD MEMORY ARENA */}
          {activeGame === 'card_memory' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-6 text-sm font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  <span>Urinishlar: <strong>{cardMoves}</strong></span>
                  <span>Vaqt: <strong>{cardElapsed}s</strong></span>
                  <span>
                    Topildi: <strong>{cards.filter((c) => c.matched).length / 2}/{cards.length / 2}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => startCardGame(difficulty)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Qayta boshlash</span>
                </button>
              </div>

              <div
                className={`grid gap-3 max-w-2xl mx-auto ${
                  cards.length <= 12 ? 'grid-cols-4' : cards.length <= 16 ? 'grid-cols-4' : 'grid-cols-5'
                }`}
              >
                {cards.map((card, idx) => {
                  const revealed = card.flipped || card.matched;
                  return (
                    <button
                      key={card.uid}
                      type="button"
                      onClick={() => handleCardFlip(idx)}
                      disabled={revealed}
                      className={`h-24 sm:h-28 rounded-2xl border transition-transform duration-150 flex flex-col items-center justify-center gap-1 select-none cursor-pointer ${
                        revealed
                          ? `${card.tone} border-transparent shadow-sm ${card.matched ? 'opacity-90' : ''}`
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:scale-[1.02] text-slate-400'
                      }`}
                    >
                      {revealed ? (
                        <>
                          <span className="text-2xl sm:text-3xl font-bold leading-none">{card.glyph}</span>
                          <span className="text-[11px] font-medium opacity-90">{card.label}</span>
                        </>
                      ) : (
                        <span className="text-lg font-bold">?</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {cardPhase === 'won' && (
                <div className="max-w-lg mx-auto p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-center space-y-3">
                  <div className="text-lg font-bold text-emerald-800 dark:text-emerald-300">
                    Barcha juftliklar topildi!
                  </div>
                  <div className="text-xs text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                    {cardMoves} urinish · {cardElapsed} soniya
                  </div>
                  <button
                    type="button"
                    onClick={() => startCardGame(difficulty)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Yana o&apos;ynash
                  </button>
                </div>
              )}
            </div>
          )}

          {/* B. WORD MEMORY ARENA */}
          {activeGame === 'word_memory' && (
            <div className="max-w-2xl mx-auto space-y-5">
              {wordPhase === 'setup' && (
                <div className="space-y-5 text-center">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Nechta so&apos;zni eslab qolishni tanlang. So&apos;zlar ko&apos;rsatilgandan so&apos;ng yashiriladi va javobingiz Gemini AI orqali tekshiriladi.
                  </p>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <span>So&apos;zlar soni</span>
                      <span className="font-mono tabular-nums text-blue-600 dark:text-sky-400">{wordCountTarget} ta so&apos;z</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={20}
                      value={wordCountTarget}
                      onChange={(e) => setWordCountTarget(Number(e.target.value))}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => startWordGame(wordCountTarget)}
                    className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                  >
                    Mashqni boshlash
                  </button>
                </div>
              )}

              {wordPhase === 'memorize' && (
                <div className="space-y-5">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span className="text-slate-700 dark:text-slate-200">So&apos;zlarni diqqat bilan yodlang</span>
                    <span className="font-mono tabular-nums text-blue-600 dark:text-sky-400 flex items-center gap-1.5">
                      <Clock className="w-4 h-4" />
                      {wordTimer}s
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {targetWords.map((w, i) => (
                      <div
                        key={w}
                        className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center font-semibold text-slate-900 dark:text-white"
                      >
                        <span className="text-xs text-slate-400 mr-1.5 font-mono">{i + 1}.</span>
                        {w}
                      </div>
                    ))}
                  </div>
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        clearInterval(wordTimerRef.current);
                        setWordPhase('recall');
                      }}
                      className="px-5 py-2.5 rounded-xl bg-slate-800 dark:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Tayyorman, kiritishga o&apos;tish
                    </button>
                  </div>
                </div>
              )}

              {(wordPhase === 'recall' || wordPhase === 'grading') && (
                <div className="space-y-4">
                  <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Eslab qolgan {targetWords.length} ta so&apos;zingizni vergul yoki bo&apos;sh joy bilan ajratib yozing:
                  </label>
                  <textarea
                    rows={4}
                    value={wordInput}
                    onChange={(e) => setWordInput(e.target.value)}
                    disabled={wordPhase === 'grading'}
                    placeholder="Masalan: Algoritm, Molekula, Prizma..."
                    className="w-full rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    disabled={wordPhase === 'grading' || !wordInput.trim()}
                    onClick={submitWordRecall}
                    className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                  >
                    {wordPhase === 'grading' ? 'AI tekshirmoqda...' : 'Javobni tekshirish'}
                  </button>
                </div>
              )}

              {wordPhase === 'done' && wordResult && (
                <div className="space-y-4">
                  <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-lg font-bold text-slate-900 dark:text-white">
                        Natija: {wordResult.accuracyPct}% ({wordResult.matchedWords.length}/{targetWords.length})
                      </span>
                      <span className="font-mono tabular-nums font-bold text-blue-600 dark:text-sky-400">
                        +{wordResult.score} ball
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{wordResult.feedbackUz}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2">
                      <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Topilgan so&apos;zlar</span>
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {wordResult.matchedWords.length > 0 ? wordResult.matchedWords.join(', ') : "Yo'q"}
                      </div>
                    </div>
                    <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/50 dark:bg-rose-950/20 space-y-2">
                      <div className="text-xs font-semibold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                        <XCircle className="w-4 h-4" />
                        <span>Unutilgan so&apos;zlar</span>
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        {wordResult.missedWords.length > 0 ? wordResult.missedWords.join(', ') : "Barchasi topildi!"}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setWordPhase('setup')}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Yangi mashq boshlash
                  </button>
                </div>
              )}
            </div>
          )}

          {/* C. NUMBER MEMORY ARENA */}
          {activeGame === 'number_memory' && (
            <div className="max-w-lg mx-auto text-center space-y-5 py-4">
              {numPhase === 'idle' && (
                <div className="space-y-4">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Har bosqichda raqamlar zanjiri 1 xonaga uzayadi. Qisqa vaqt ichida eslab qoling va xatosiz kiriting.
                  </p>
                  <button
                    type="button"
                    onClick={() => launchNumberLevel(1)}
                    className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                  >
                    1-bosqichni boshlash (3 raqam)
                  </button>
                </div>
              )}

              {numPhase === 'show' && (
                <div className="space-y-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Bosqich {numLevel} · {currentDigits.length} xonali sonni eslab qoling
                  </div>
                  <div className="p-6 rounded-2xl bg-slate-950 text-white font-mono tabular-nums text-4xl sm:text-5xl font-bold tracking-[0.22em]">
                    {currentDigits}
                  </div>
                </div>
              )}

              {numPhase === 'input' && (
                <form onSubmit={submitNumberGuess} className="space-y-4">
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Bosqich {numLevel}: Raqamlarni tartib bilan kiriting
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    value={numGuess}
                    onChange={(e) => setNumGuess(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="Masalan: 492"
                    className="w-full text-center font-mono tabular-nums text-3xl tracking-[0.2em] rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 py-3.5 px-4 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={!numGuess}
                    className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                  >
                    Tasdiqlash
                  </button>
                </form>
              )}

              {numPhase === 'gameover' && (
                <div className="space-y-4 p-5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    Siz {numBestDigits} xonali sonni eslab qoldingiz!
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <div className="text-slate-400">To&apos;g&apos;ri son</div>
                      <div className="text-emerald-600 dark:text-emerald-400 font-bold text-base mt-1">{currentDigits}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <div className="text-slate-400">Siz kiritgan</div>
                      <div className="text-rose-600 dark:text-rose-400 font-bold text-base mt-1">{numGuess || '—'}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchNumberLevel(1)}
                    className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Qaytadan urinish
                  </button>
                </div>
              )}
            </div>
          )}

          {/* D. IMAGE MEMORY ARENA */}
          {activeGame === 'image_memory' && (
            <div className="max-w-2xl mx-auto space-y-5">
              {imgPhase === 'idle' && (
                <div className="text-center space-y-4 py-4">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Sizga batafsil sahna ko&apos;rsatiladi. Vaqt tugagach rasm yashiriladi va sahnadagi detallar bo&apos;yicha 4 ta savol beriladi.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    {IMAGE_SCENES.map((sc, i) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => startImageGame(i)}
                        className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        {sc.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {imgPhase === 'view' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span className="text-slate-800 dark:text-slate-200">{IMAGE_SCENES[sceneIdx].title}</span>
                    <span className="font-mono tabular-nums text-blue-600 dark:text-sky-400">
                      {imgViewSec}s qoldi
                    </span>
                  </div>
                  {IMAGE_SCENES[sceneIdx].renderSvg()}
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        clearInterval(imgTimerRef.current);
                        setImgPhase('quiz');
                      }}
                      className="px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Savollarga o&apos;tish
                    </button>
                  </div>
                </div>
              )}

              {imgPhase === 'quiz' && (
                <div className="space-y-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Savol {imgQIdx + 1} / {IMAGE_SCENES[sceneIdx].questions.length}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {IMAGE_SCENES[sceneIdx].questions[imgQIdx].q}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {IMAGE_SCENES[sceneIdx].questions[imgQIdx].options.map((opt, idx) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleImageOption(idx)}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-left text-sm font-semibold text-slate-900 dark:text-white cursor-pointer transition-colors"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {imgPhase === 'done' && (
                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center space-y-4">
                  <div className="text-lg font-bold text-slate-900 dark:text-white">
                    To&apos;g&apos;ri javoblar:{' '}
                    {imgAnswers.filter((a, i) => a === IMAGE_SCENES[sceneIdx].questions[i].correctIndex).length} /{' '}
                    {IMAGE_SCENES[sceneIdx].questions.length}
                  </div>
                  <button
                    type="button"
                    onClick={() => startImageGame(sceneIdx + 1)}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Keyingi sahna
                  </button>
                </div>
              )}
            </div>
          )}

          {/* E. SPEED MEMORY ARENA */}
          {activeGame === 'speed_memory' && (
            <div className="max-w-md mx-auto text-center space-y-5 py-2">
              <div className="flex items-center justify-between text-sm font-semibold text-slate-700 dark:text-slate-200">
                <span>
                  Holat:{' '}
                  {speedPhase === 'idle'
                    ? 'Tayyor'
                    : speedPhase === 'watching'
                    ? 'Kuzating...'
                    : speedPhase === 'repeat'
                    ? 'Endi takrorlang!'
                    : "O'yin tugadi"}
                </span>
                <span className="font-mono tabular-nums">
                  Zanjir: {speedSeq.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {SPEED_PADS.map((pad) => {
                  const isLit = speedLitPad === pad.idx;
                  return (
                    <button
                      key={pad.idx}
                      type="button"
                      disabled={speedPhase !== 'repeat'}
                      onClick={() => handleSpeedPadPress(pad.idx)}
                      className={`h-28 sm:h-32 rounded-2xl text-white font-bold flex flex-col items-center justify-center gap-1 transition-transform duration-150 cursor-pointer ${
                        isLit ? pad.activeBg : pad.baseBg
                      }`}
                    >
                      <span className="text-2xl">{pad.symbol}</span>
                      <span className="text-xs opacity-90">{pad.label}</span>
                    </button>
                  );
                })}
              </div>

              {(speedPhase === 'idle' || speedPhase === 'gameover') && (
                <div className="space-y-2">
                  {speedPhase === 'gameover' && (
                    <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                      Noto&apos;g&apos;ri tugma! Siz {Math.max(1, speedSeq.length - 1)} bosqichgacha bordingiz.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={startSpeedGame}
                    className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                  >
                    {speedPhase === 'gameover' ? 'Qayta boshlash' : "Boshlash"}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* F. GRID LOCATION MEMORY ARENA */}
          {activeGame === 'grid_memory' && (
            <div className="max-w-md mx-auto text-center space-y-5">
              <div className="flex items-center justify-between text-sm font-semibold text-slate-700 dark:text-slate-200">
                <span>
                  {gridPhase === 'idle'
                    ? 'Tayyor'
                    : gridPhase === 'preview'
                    ? 'Joylashuvni eslab qoling...'
                    : gridPhase === 'recall'
                    ? `Toping (${gridSelected.length}/${gridTargets.length})`
                    : 'Bosqich yakunlandi'}
                </span>
                <span className="font-mono tabular-nums">Bosqich {gridLevel}</span>
              </div>

              {gridPhase === 'idle' ? (
                <button
                  type="button"
                  onClick={() => launchGridRound(1)}
                  className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Matritsani boshlash
                </button>
              ) : (
                <div
                  className={`grid gap-2.5 mx-auto max-w-xs ${
                    gridSize === 5 ? 'grid-cols-5' : 'grid-cols-4'
                  }`}
                >
                  {Array.from({ length: gridSize * gridSize }, (_, idx) => {
                    const isTarget = gridTargets.includes(idx);
                    const isSelected = gridSelected.includes(idx);
                    const showBlue =
                      (gridPhase === 'preview' && isTarget) ||
                      (isSelected && isTarget);
                    const showRed = isSelected && !isTarget;
                    const revealMissed = gridPhase === 'gameover' && isTarget && !isSelected;

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={gridPhase !== 'recall' || isSelected}
                        onClick={() => handleGridCellClick(idx)}
                        className={`aspect-square rounded-xl border transition-colors cursor-pointer flex items-center justify-center font-bold text-sm ${
                          showBlue
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : showRed
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : revealMissed
                            ? 'bg-amber-500/40 border-amber-500 text-amber-900 dark:text-amber-200'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {showBlue ? '●' : showRed ? '✕' : ''}
                      </button>
                    );
                  })}
                </div>
              )}

              {gridPhase === 'gameover' && (
                <button
                  type="button"
                  onClick={() => launchGridRound(1)}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Yana o&apos;ynash
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: AI XOTIRA MURABBIYSI */}
      {sectionView === 'coach' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-blue-600 dark:text-sky-400" />
                <span>AI Xotira Murabbiysi</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Sizning Cloud SQL dagi haqiqiy o&apos;yin natijalaringiz asosida kuchli tomonlar, qiyin bo&apos;lgan shakllar va shaxsiy mashq rejasi tuziladi.
              </p>
            </div>
            <button
              type="button"
              disabled={coachLoading}
              onClick={handleRunCoachAnalyze}
              className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {coachLoading ? 'Gemini tahlil qilmoqda...' : 'AI Tahlilini Yangilash'}
            </button>
          </div>

          {isGuest ? (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <Lock className="w-8 h-8 mx-auto text-slate-400" />
              <div className="text-base font-bold text-slate-900 dark:text-white">
                Shaxsiy AI Xotira Murabbiysi hisobingizga bog&apos;lanadi
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Natijalaringiz faqat sizga ko&apos;rinishi va o&apos;sish dinamikasi saqlanishi uchun hisobingizga kiring.
              </p>
              <button
                type="button"
                onClick={onRequireLogin}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Tizimga kirish
              </button>
            </div>
          ) : overview?.coachPlan ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Umumiy AI xulosasi</div>
                  <p className="text-base font-semibold text-slate-900 dark:text-white mt-1">
                    {overview.coachPlan.summary.headline}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Eng kuchli tomoningiz</div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {overview.coachPlan.summary.strongestArea}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">E&apos;tibor berish kerak bo&apos;lgan soha</div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {overview.coachPlan.summary.focusArea}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-blue-600 dark:text-sky-400">Raqamli xotira sig&apos;imi</div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {overview.coachPlan.summary.digitSpanNote}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-violet-600 dark:text-violet-400">O&apos;sish taqqoslamasi</div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {overview.coachPlan.summary.growthNote}
                    </p>
                  </div>
                </div>

                {Array.isArray(overview.coachPlan.summary.tips) && overview.coachPlan.summary.tips.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Amaliy mashq tavsiyalari</div>
                    <ul className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      {overview.coachPlan.summary.tips.map((tip, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="font-mono text-blue-600 dark:text-sky-400 font-bold">{i + 1}.</span>
                          <span>{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Recommended Daily Challenge */}
              <div className="p-6 rounded-2xl bg-slate-900 dark:bg-slate-950 text-white border border-slate-800 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="text-xs text-sky-400 font-semibold">Bugungi Tavsiya Etilgan Mashq</div>
                  <h3 className="text-xl font-bold">{overview.coachPlan.dailyChallenge?.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {overview.coachPlan.dailyChallenge?.description}
                  </p>
                  <div className="pt-2 space-y-1 text-xs font-mono tabular-nums text-slate-400">
                    <div>Maqsad ball: {overview.coachPlan.dailyChallenge?.targetScore || 250}</div>
                    <div>Maqsad bosqich: {overview.coachPlan.dailyChallenge?.targetLevel || 4}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const g = (overview.coachPlan?.recommendedGame || 'word_memory') as MemoryGameType;
                    setSectionView('games');
                    openGame(GAME_CATALOG.some((x) => x.id === g) ? g : 'word_memory');
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Tavsiya mashqini boshlash</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Kamida 1–2 ta xotira o&apos;yinini yakunlab, &quot;AI Tahlilini Yangilash&quot; tugmasini bosing.
              </p>
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: STATS, BADGES, 7-DAY ACTIVITY & LEADERBOARD */}
      {sectionView === 'stats' && (
        <div className="space-y-6">
          {/* 7-Day Activity + Badges */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  <span>So&apos;nggi 7 kunlik faollik</span>
                </h3>
                {loadingOverview && <span className="text-xs text-slate-400">Yuklanmoqda...</span>}
              </div>

              <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4">
                {(overview?.stats.dailyActivity || []).map((day) => {
                  const maxPlays = Math.max(1, ...(overview?.stats.dailyActivity || []).map((d) => d.plays));
                  const pct = Math.round((day.plays / maxPlays) * 100);
                  return (
                    <div key={day.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">{day.plays}</span>
                      <div className="w-full max-w-[32px] bg-slate-100 dark:bg-slate-800 rounded-lg h-20 flex items-end overflow-hidden">
                        <div
                          className="w-full bg-blue-600 rounded-t-lg transition-all"
                          style={{ height: `${Math.max(day.plays > 0 ? 15 : 4, pct)}%` }}
                        />
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">{day.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Badges & Medals */}
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" />
                <span>Xotira medallari</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(overview?.stats.badges || []).map((b) => (
                  <div
                    key={b.id}
                    className={`p-3 rounded-xl border ${
                      b.earned
                        ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800/60'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800 opacity-65'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                      <span>{b.title}</span>
                      <span className={b.earned ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}>
                        {b.earned ? 'Olingan' : 'Yopiq'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{b.subtitle}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Global Memory Leaderboard + Recent History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Umumiy Xotira Reytingi</h3>
              {overview?.leaderboard && overview.leaderboard.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.leaderboard.map((row) => (
                    <div key={row.appUserId} className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 font-mono tabular-nums font-bold text-slate-500">#{row.rank}</span>
                        <span className="font-semibold text-slate-900 dark:text-white truncate">{row.userName}</span>
                      </div>
                      <div className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300 shrink-0">
                        {row.totalScore.toLocaleString()} ball · {row.avgAccuracy}%
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-4">Hozircha reyting yozuvlari yo&apos;q.</div>
              )}
            </div>

            <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">So&apos;nggi Mashqlaringiz</h3>
              {overview?.recentResults && overview.recentResults.length > 0 ? (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {overview.recentResults.slice(0, 8).map((r) => {
                    const title = GAME_CATALOG.find((g) => g.id === r.gameType)?.title || r.gameType;
                    return (
                      <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">{title}</div>
                          <div className="text-slate-500 dark:text-slate-400">
                            Bosqich {r.levelReached} · {r.accuracyPct}% aniqlik
                          </div>
                        </div>
                        <div className="font-mono tabular-nums font-bold text-blue-600 dark:text-sky-400 shrink-0">
                          {r.score} ball
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-4">Saqlangan mashqlar tarixi bo&apos;sh.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
