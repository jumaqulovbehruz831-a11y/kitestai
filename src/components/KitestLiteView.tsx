import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Edit3,
  Flag,
  Gamepad2,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Lock,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  Upload,
  Users,
  Video,
  Volume2,
  VolumeX,
  Zap,
  BarChart3,
  Swords,
  Star,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { User, TestItem } from '../types';
import {
  getKitestAuthHeaders,
  getInMemoryUserSessionToken,
  setInMemoryUserSessionToken,
} from '../utils/authHeaders';
import { KitestAiEmblemMark, KitestAnimatedRibbonEmblem } from './KitestAiEmblem';

const KitestAiModeIcon: React.FC<{ className?: string }> = ({ className }) => (
  <KitestAiEmblemMark size={20} className={className} />
);
import quizMathImg from '../assets/images/quiz_math_geometry_1795964414463.jpg';
import quizScienceImg from '../assets/images/quiz_science_physics_1795964414202.jpg';
import quizCodingImg from '../assets/images/quiz_coding_logic_1795964415103.jpg';
import quizGeoImg from '../assets/images/quiz_world_geography_1795964414179.jpg';

const QUIZ_VISUAL_PRESETS = [
  { id: 'math', label: 'Matematika', url: quizMathImg },
  { id: 'science', label: 'Fizika / Kimyo', url: quizScienceImg },
  { id: 'coding', label: 'Dasturlash', url: quizCodingImg },
  { id: 'geo', label: 'Geografiya', url: quizGeoImg },
];

function resolveQuestionVisual(
  q: { text?: string; imageUrl?: string },
  subject: string,
  idx: number
): string {
  if (q.imageUrl && q.imageUrl.trim()) return q.imageUrl;
  const hay = `${subject || ''} ${q.text || ''}`.toLowerCase();
  if (/fizik|kimyo|atom|nur|biolog|energiya|molekul/.test(hay)) return quizScienceImg;
  if (/python|kod|dastur|algoritm|web|react|c\+\+|html|informatik/.test(hay)) return quizCodingImg;
  if (/geograf|dunyo|tarix|daryo|poytaxt|qit|tog/.test(hay)) return quizGeoImg;
  return QUIZ_VISUAL_PRESETS[idx % QUIZ_VISUAL_PRESETS.length].url;
}

function getEmbedVideoUrl(rawUrl?: string): { kind: 'iframe' | 'video'; src: string } | null {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch?.[1]) {
    return { kind: 'iframe', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }
  if (/^https?:\/\//i.test(url) || url.startsWith('/')) {
    return { kind: 'video', src: url };
  }
  return null;
}

type QuizQuestionType =
  | 'multiple_choice'
  | 'true_false'
  | 'multi_select'
  | 'image_quiz'
  | 'sequence';

interface LiteQuestion {
  id: string;
  questionType?: QuizQuestionType;
  text: string;
  imageUrl?: string;
  videoUrl?: string;
  options: string[];
  correctOptionIndex: number;
  correctOptionIndices?: number[];
  sequenceItems?: string[];
  timeLimitSec: number;
  points: number;
  explanation?: string;
}

interface QuizGameRecord {
  id?: number;
  quizKey: string;
  creatorAppUserId: string;
  creatorName: string;
  title: string;
  description: string;
  subject: string;
  topic: string;
  coverImageUrl: string;
  isPublic: boolean;
  playsCount: number;
  questionsCount: number;
  questions: LiteQuestion[];
}

interface LiteAvatar {
  emoji: string;
  bg: string;
  accessory: string;
  team?: string;
}

type LiveGameMode = 'classic' | 'team_battle' | 'speed_blitz' | 'survival' | 'treasure';

interface TeamStanding {
  id: string;
  name: string;
  color: string;
  emoji: string;
  membersCount: number;
  totalScore: number;
}

interface LiteParticipant {
  id: number;
  participantKey: string;
  name: string;
  avatar: LiteAvatar;
  team?: string;
  livesLeft?: number;
  score: number;
  streak: number;
  correctCount: number;
  lastAnswerIndex: number;
  lastAnswerCorrect: boolean;
  lastPointsEarned: number;
  answeredCurrent: boolean;
}

interface LiteRoomState {
  pin: string;
  title: string;
  subject: string;
  mode: 'live' | 'homework';
  teacherUserId: string;
  teacherName: string;
  status: 'lobby' | 'countdown' | 'question' | 'reveal' | 'minigame' | 'finished';
  currentQuestionIndex: number;
  questionStartedAt: string;
  isLocked: boolean;
  settings?: { gameMode?: LiveGameMode; [k: string]: any };
  gameMode?: LiveGameMode;
  treasureMultiplier?: number;
  teamLeaderboard?: TeamStanding[];
  questionsCount: number;
  questions: LiteQuestion[];
  participants: LiteParticipant[];
  top5: LiteParticipant[];
  optionCounts: number[];
  answeredCount: number;
}

interface TournamentItem {
  id: number;
  tournamentKey: string;
  title: string;
  description: string;
  category: string;
  subject: string;
  quizKey: string;
  prizeBadge: string;
  entries: Array<{
    id: number;
    userName: string;
    avatarEmoji: string;
    score: number;
    accuracyPct: number;
    durationSec: number;
  }>;
}

interface KitestLiteViewProps {
  currentUser: User | null;
  tests: TestItem[];
  initialPin?: string;
  initialRole?: 'portal' | 'teacher' | 'student';
  aiDraft?: {
    quizKey?: string;
    title?: string;
    subject?: string;
    topic?: string;
    questions?: any[];
    launchPin?: string;
  } | null;
  launchTestPreset?: {
    test: TestItem;
    mode: 'solo' | 'bots' | 'live' | 'minigame';
  } | null;
  onConsumeAiDraft?: () => void;
  onConsumeLaunchTestPreset?: () => void;
  onExit: () => void;
  onRequireLogin: () => void;
  onOpenPremium: () => void;
  onRefreshState?: () => void;
  onUserUpdated?: (user: User) => void;
  onOpenInviteModal?: (opts?: {
    defaultType?: 'quiz' | 'duel' | 'majlis' | 'kitestgram' | 'test' | 'trade' | 'custom';
    pin?: string;
  }) => void;
}

type QuizScreen =
  | 'hub'
  | 'browse'
  | 'create'
  | 'join_pin'
  | 'solo_play'
  | 'bonus_game'
  | 'tournaments'
  | 'leaderboard'
  | 'my_games'
  | 'stats'
  | 'live_room';

const AVATAR_EMOJIS = [
  '🦊',
  '🦁',
  '🐼',
  '🐯',
  '🐸',
  '🦄',
  '🐙',
  '🦉',
  '🚀',
  '⚡',
  '🐉',
  '🦋',
  '🐬',
  '🐧',
  '👾',
  '🤖',
];
const AVATAR_COLORS = [
  '#4F46E5',
  '#E21B3C',
  '#1368CE',
  '#26890C',
  '#D89E00',
  '#9333EA',
  '#0D9488',
  '#EA580C',
];
const AVATAR_ACCESSORIES = ['👑', '⚡', '🎓', '🔥', ''];

const KAHOOT_OPTIONS_STYLE = [
  {
    bg: 'bg-[#E21B3C] hover:bg-[#cf1735] border-b-[6px] border-[#9e1028]',
    shape: '▲',
    label: 'A',
  },
  {
    bg: 'bg-[#1368CE] hover:bg-[#0f5bb8] border-b-[6px] border-[#0c458d]',
    shape: '◆',
    label: 'B',
  },
  {
    bg: 'bg-[#D89E00] hover:bg-[#c28e00] border-b-[6px] border-[#986f00]',
    shape: '●',
    label: 'C',
  },
  {
    bg: 'bg-[#26890C] hover:bg-[#20740a] border-b-[6px] border-[#185907]',
    shape: '■',
    label: 'D',
  },
];

const QUESTION_TYPE_LABELS: Record<QuizQuestionType, string> = {
  multiple_choice: 'Oddiy test (2–4 variant)',
  true_false: "Ha yoki Yo'q",
  multi_select: "Bir nechta to'g'ri javob",
  image_quiz: 'Rasmli savol',
  sequence: 'Ketma-ketlikni tartiblash',
};

const LIVE_GAME_MODES: Array<{
  id: LiveGameMode;
  title: string;
  shortLabel: string;
  desc: string;
  emoji: string;
  accent: string;
}> = [
  {
    id: 'classic',
    title: 'Klassik Kahoot',
    shortLabel: 'Klassik',
    desc: "To'g'ri va tezkor javoblar hamda ketma-ket seriyalar uchun standart ballar.",
    emoji: '🏆',
    accent: 'from-violet-600 to-indigo-600',
  },
  {
    id: 'team_battle',
    title: 'Jamoalar Jangi (4 Jamoa)',
    shortLabel: 'Jamoalar Jangi',
    desc: "O'quvchilar Qizil, Ko'k, Oltin va Yashil jamoalarga bo'linib umumiy kubok uchun kurashadi.",
    emoji: '⚔️',
    accent: 'from-rose-600 to-orange-600',
  },
  {
    id: 'speed_blitz',
    title: 'Tezkor Blits (2x Combo)',
    shortLabel: 'Tezkor Blits',
    desc: 'Sekundlar hal qiluvchi ahamiyatga ega! Yuqori tezlik va kuchaytirilgan seriya bonusi.',
    emoji: '⚡',
    accent: 'from-sky-500 to-blue-700',
  },
  {
    id: 'survival',
    title: 'Hayot Qalqoni (3 Jon)',
    shortLabel: '3 Jon Qalqoni',
    desc: "Har bir o'quvchida 3 ta yurak bor. Omon qolgan har bir raund +250 qalqon bonusi beradi.",
    emoji: '🛡️',
    accent: 'from-emerald-600 to-teal-700',
  },
  {
    id: 'treasure',
    title: 'Sirli Xazina (1.5x–3x)',
    shortLabel: 'Sirli Xazina',
    desc: "Har savolda tasodifiy xazina sandig'i ko'paytiruvchisi ochilib, ballarni oshiradi!",
    emoji: '💎',
    accent: 'from-amber-500 to-yellow-600',
  },
];

const QUIZ_TEAM_OPTIONS = [
  { id: 'red', name: 'Qizil Burgutlar', color: '#E21B3C', emoji: '🦅' },
  { id: 'blue', name: "Ko'k Bo'rilar", color: '#1368CE', emoji: '🐺' },
  { id: 'gold', name: 'Oltin Sherlar', color: '#D89E00', emoji: '🦁' },
  { id: 'green', name: 'Yashil Qoplonlar', color: '#26890C', emoji: '🐆' },
];

let sharedLiteAudioCtx: AudioContext | null = null;
function getSharedLiteAudioCtx(): AudioContext | null {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedLiteAudioCtx || sharedLiteAudioCtx.state === 'closed') {
      sharedLiteAudioCtx = new AudioCtx();
    }
    if (sharedLiteAudioCtx.state === 'suspended') {
      void sharedLiteAudioCtx.resume().catch(() => {});
    }
    return sharedLiteAudioCtx;
  } catch {
    return null;
  }
}

function playLiteChime(
  kind: 'tick' | 'urgent' | 'start' | 'lock' | 'correct' | 'wrong' | 'win',
  enabled: boolean
) {
  if (!enabled) return;
  try {
    const ac = getSharedLiteAudioCtx();
    if (!ac) return;
    const notes: Record<string, number[]> = {
      tick: [620],
      urgent: [880, 1046],
      lock: [440, 587],
      start: [523, 659, 784, 1046],
      correct: [587, 784, 1046],
      wrong: [260, 195],
      win: [523, 659, 784, 1046, 1318, 1568],
    };
    (notes[kind] || [440]).forEach((freq, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = kind === 'wrong' ? 'sawtooth' : kind === 'urgent' ? 'square' : 'triangle';
      osc.frequency.value = freq;
      const stepDur = kind === 'urgent' ? 0.06 : 0.09;
      const t0 = ac.currentTime + i * stepDur;
      gain.gain.setValueAtTime(kind === 'urgent' ? 0.06 : 0.09, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  } catch {}
}

export const KitestLiteView: React.FC<KitestLiteViewProps> = ({
  currentUser,
  tests,
  initialPin = '',
  initialRole = 'portal',
  aiDraft = null,
  launchTestPreset = null,
  onConsumeAiDraft,
  onConsumeLaunchTestPreset,
  onExit,
  onRequireLogin,
  onRefreshState,
  onUserUpdated,
  onOpenInviteModal,
}) => {
  const isGuestMode = !currentUser || Boolean(currentUser.isIncognito);
  const [screen, setScreen] = useState<QuizScreen>(() => {
    if (isGuestMode || initialPin || initialRole === 'student') return 'join_pin';
    if (initialRole === 'teacher') return 'create';
    return 'hub';
  });
  const [browseHint, setBrowseHint] = useState<'all' | 'live' | 'solo'>('all');
  const [browseSearch, setBrowseSearch] = useState('');
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    if (isGuestMode) {
      setScreen('join_pin');
      return;
    }
    if (initialPin || initialRole === 'student') {
      setScreen('join_pin');
    } else if (initialRole === 'teacher') {
      setScreen('create');
    }
  }, [isGuestMode, initialPin, initialRole]);

  useEffect(() => {
    if (isGuestMode && screen !== 'join_pin' && screen !== 'live_room') {
      setScreen('join_pin');
    }
  }, [isGuestMode, screen]);

  // Catalog, Tournaments, Leaderboard, Stats
  const [quizzes, setQuizzes] = useState<QuizGameRecord[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(false);
  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [tournamentFilter, setTournamentFilter] = useState<string>('all');
  const [globalBoard, setGlobalBoard] = useState<any[]>([]);
  const [userStats, setUserStats] = useState<any | null>(null);

  // Create/Edit Quiz State
  const createDefaultQuestion = useCallback(
    (): LiteQuestion => ({
      id: `nq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      questionType: 'multiple_choice',
      text: '',
      imageUrl: '',
      videoUrl: '',
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      correctOptionIndices: [0],
      sequenceItems: ['1-bosqich', '2-bosqich', '3-bosqich'],
      timeLimitSec: 20,
      points: 1000,
      explanation: '',
    }),
    []
  );
  const [editingQuizKey, setEditingQuizKey] = useState<string>('');
  const [qTitle, setQTitle] = useState('');
  const [qDesc, setQDesc] = useState('');
  const [qSubject, setQSubject] = useState('Matematika');
  const [qTopic, setQTopic] = useState('');
  const [qCoverUrl, setQCoverUrl] = useState('');
  const [qIsPublic, setQIsPublic] = useState(true);
  const [qItems, setQItems] = useState<LiteQuestion[]>(() => [
    {
      id: 'nq_1',
      questionType: 'multiple_choice',
      text: '',
      imageUrl: '',
      videoUrl: '',
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      correctOptionIndices: [0],
      sequenceItems: ['1-bosqich', '2-bosqich', '3-bosqich'],
      timeLimitSec: 20,
      points: 1000,
      explanation: '',
    },
  ]);
  const [savingQuiz, setSavingQuiz] = useState(false);
  const [quizFormMsg, setQuizFormMsg] = useState('');
  const [quizFormErr, setQuizFormErr] = useState('');

  // Teacher AI Quiz Generator inside Creator
  const [aiGenTopic, setAiGenTopic] = useState('');
  const [aiGenCount, setAiGenCount] = useState(5);
  const [aiGenDifficulty, setAiGenDifficulty] = useState("O'rta");
  const [aiGenTypeMode, setAiGenTypeMode] = useState('mixed');
  const [aiGenBusy, setAiGenBusy] = useState(false);

  // Teacher Game Mode Picker Modal
  const [launchModeTarget, setLaunchModeTarget] = useState<
    | { kind: 'quiz'; quizKey: string; title: string }
    | { kind: 'test'; test: TestItem; title: string }
    | null
  >(null);
  const [selectedLiveGameMode, setSelectedLiveGameMode] = useState<LiveGameMode>('classic');
  const [launchingRoomBusy, setLaunchingRoomBusy] = useState(false);

  // Create Tournament Modal
  const [newTourOpen, setNewTourOpen] = useState(false);
  const [tourTitle, setTourTitle] = useState('');
  const [tourCategory, setTourCategory] = useState('friends');
  const [tourQuizKey, setTourQuizKey] = useState('quiz_demo_kitest_iq');

  // Student PIN + Avatar Join State
  const [joinPin, setJoinPin] = useState(initialPin || '');
  const [studentStep, setStudentStep] = useState<'pin' | 'avatar'>('pin');
  const [verifiedRoomMeta, setVerifiedRoomMeta] = useState<{
    pin: string;
    title: string;
    subject: string;
    teacherName: string;
    questionsCount: number;
    gameMode?: LiveGameMode;
  } | null>(null);
  const [studentTeam, setStudentTeam] = useState<string>('red');
  const [studentName, setStudentName] = useState(currentUser?.name || '');
  useEffect(() => {
    if (currentUser?.name && !studentName.trim()) {
      setStudentName(currentUser.name);
    }
  }, [currentUser?.name, studentName]);
  const [studentAvatar, setStudentAvatar] = useState<LiteAvatar>({
    emoji: AVATAR_EMOJIS[0],
    bg: AVATAR_COLORS[0],
    accessory: '⚡',
  });
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState('');

  // Active Live Multiplayer Room State
  const [activeRoom, setActiveRoom] = useState<LiteRoomState | null>(null);
  const [participantKey, setParticipantKey] = useState<string>(() => {
    try {
      return sessionStorage.getItem('kitest_lite_pkey') || '';
    } catch {
      return '';
    }
  });
  const [roomRole, setRoomRole] = useState<'host' | 'student'>('student');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedPin, setCopiedPin] = useState(false);
  const [countdownNum, setCountdownNum] = useState(3);
  const [timeLeft, setTimeLeft] = useState(20);
  const [selectedMultiIndices, setSelectedMultiIndices] = useState<number[]>([]);
  const [sequenceOrder, setSequenceOrder] = useState<string[]>([]);
  const [answerFeedback, setAnswerFeedback] = useState<{
    questionIndex: number;
    isCorrect: boolean;
    pointsEarned: number;
    explanation?: string;
  } | null>(null);
  const autoRevealedIdxRef = useRef<number>(-1);
  const finishedCelebratedPinRef = useRef<string>('');
  const [miniGameScore, setMiniGameScore] = useState(0);
  const [miniGameTimeLeft, setMiniGameTimeLeft] = useState(8);
  const [miniGameSubmitted, setMiniGameSubmitted] = useState(false);
  const [miniGameStars, setMiniGameStars] = useState<Array<{ id: number; x: number; y: number }>>([]);

  // Solo / Bot Mode State
  const [soloQuiz, setSoloQuiz] = useState<QuizGameRecord | null>(null);
  const [soloMode, setSoloMode] = useState<'solo' | 'bots'>('solo');
  const [soloTournamentId, setSoloTournamentId] = useState<number | undefined>(undefined);
  const [soloQIdx, setSoloQIdx] = useState(0);
  const [soloAnswers, setSoloAnswers] = useState<any[]>([]);
  const [soloQStartedAt, setSoloQStartedAt] = useState(Date.now());
  const [soloStartedAt, setSoloStartedAt] = useState(Date.now());
  const [soloTimeLeft, setSoloTimeLeft] = useState(20);
  const [soloStepFeedback, setSoloStepFeedback] = useState<{
    isCorrect: boolean;
    pointsEarned: number;
    correctText: string;
    explanation?: string;
    totalScore: number;
    streak: number;
    selectedIdx?: number;
    correctIdx?: number;
  } | null>(null);
  const [soloCountdown, setSoloCountdown] = useState<number>(0);
  const [soloScoreTotal, setSoloScoreTotal] = useState<number>(0);
  const [soloStreak, setSoloStreak] = useState<number>(0);
  const [soloMultiSel, setSoloMultiSel] = useState<number[]>([]);
  const [soloSeqSel, setSoloSeqSel] = useState<string[]>([]);
  const [soloResult, setSoloResult] = useState<any | null>(null);
  const [soloSubmitting, setSoloSubmitting] = useState(false);
  const [soloSessionId, setSoloSessionId] = useState<string>('');

  // Standalone Kahoot Bonus Mini-Game State (+10 ball)
  const [bonusGameTitle, setBonusGameTitle] = useState<string>('Kahoot Bonus Arena');
  const [bonusGameTimeLeft, setBonusGameTimeLeft] = useState<number>(10);
  const [bonusGameScore, setBonusGameScore] = useState<number>(0);
  const [bonusGameTargets, setBonusGameTargets] = useState<
    Array<{ id: number; x: number; y: number; points: number; icon: string; color: string }>
  >([]);
  const [bonusGameClaimKey, setBonusGameClaimKey] = useState<string>('');
  const [bonusGameResult, setBonusGameResult] = useState<any | null>(null);
  const [bonusGameBusy, setBonusGameBusy] = useState<boolean>(false);

  // Report Modal
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportTarget, setReportTarget] = useState<{ quizKey?: string; roomPin?: string }>({});
  const [reportStatus, setReportStatus] = useState('');

  // Sync client session token if server restarted or session not yet synced, then retry once on 401
  const runAuthedKitestRequest = useCallback(
    async (
      url: string,
      init: { method?: string; body?: string; extraHeaders?: Record<string, string> } = {}
    ): Promise<{ res: Response; data: any }> => {
      const makeHeaders = () => getKitestAuthHeaders(init.extraHeaders || {});
      let res = await fetch(url, {
        method: init.method || 'GET',
        headers: await makeHeaders(),
        body: init.body,
      });
      if (res.status === 401 && currentUser && !currentUser.isIncognito) {
        try {
          const syncRes = await fetch('/api/auth/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user: currentUser,
              sessionToken: getInMemoryUserSessionToken(),
              restoreOnly: true,
            }),
          });
          const syncData = await syncRes.json().catch(() => ({}));
          if (syncRes.ok && syncData?.sessionToken) {
            setInMemoryUserSessionToken(syncData.sessionToken, {
              ephemeralOnly: currentUser.role === 'admin',
            });
            res = await fetch(url, {
              method: init.method || 'GET',
              headers: await makeHeaders(),
              body: init.body,
            });
          }
        } catch {}
      }
      const data = await res.json().catch(() => ({}));
      return { res, data };
    },
    [currentUser]
  );

  // Load Quizzes, Tournaments, Leaderboard, Stats
  const loadQuizzes = useCallback(async () => {
    setLoadingQuizzes(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/kitest-lite/quizzes', { headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.quizzes)) {
        setQuizzes(data.quizzes);
      }
    } catch {}
    setLoadingQuizzes(false);
  }, []);

  const loadTournaments = useCallback(async () => {
    try {
      const res = await fetch('/api/kitest-lite/tournaments');
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.tournaments)) {
        setTournaments(data.tournaments);
      }
    } catch {}
  }, []);

  const loadLeaderboard = useCallback(async () => {
    try {
      const res = await fetch('/api/kitest-lite/leaderboard');
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.leaderboard)) {
        setGlobalBoard(data.leaderboard);
      }
    } catch {}
  }, []);

  const loadUserStats = useCallback(async () => {
    if (!currentUser?.id) return;
    try {
      const res = await fetch(`/api/kitest-lite/stats/${encodeURIComponent(currentUser.id)}`);
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.stats) {
        setUserStats(data.stats);
      }
    } catch {}
  }, [currentUser]);

  useEffect(() => {
    void loadQuizzes();
    void loadTournaments();
    void loadLeaderboard();
    void loadUserStats();
  }, [loadQuizzes, loadTournaments, loadLeaderboard, loadUserStats]);

  // Generate QR code when live room PIN changes
  useEffect(() => {
    if (!activeRoom?.pin) {
      setQrDataUrl('');
      return;
    }
    const joinUrl = `${window.location.origin}/?pin=${encodeURIComponent(activeRoom.pin)}`;
    QRCode.toDataURL(joinUrl, { width: 180, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [activeRoom?.pin]);

  // WebSocket + Polling sync for Live Room
  const refreshRoomState = useCallback(
    async (pin: string) => {
      try {
        const headers = await getKitestAuthHeaders();
        const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(pin)}`, {
          headers,
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.room) setActiveRoom(data.room);
      } catch {}
    },
    []
  );

  useEffect(() => {
    if (!activeRoom?.pin || screen !== 'live_room') return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/chat`);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'kitest_lite:room_update' && msg.pin === activeRoom.pin && msg.room) {
            setActiveRoom((prev) => {
              // Keep host secret correctOptionIndex if already loaded
              if (prev && roomRole === 'host' && prev.questions?.[0]?.correctOptionIndex !== undefined) {
                return { ...msg.room, questions: prev.questions };
              }
              return msg.room;
            });
          }
        } catch {}
      };
    } catch {}

    const poll = setInterval(() => {
      void refreshRoomState(activeRoom.pin);
    }, 2500);

    return () => {
      clearInterval(poll);
      ws?.close();
    };
  }, [activeRoom?.pin, screen, roomRole, refreshRoomState]);

  // Reset per-question interaction state when live question index changes
  const currentLiveQ = activeRoom?.questions?.[activeRoom.currentQuestionIndex];
  useEffect(() => {
    if (!activeRoom) {
      autoRevealedIdxRef.current = -1;
      return;
    }
    if (activeRoom.status === 'lobby' || activeRoom.status === 'countdown') {
      autoRevealedIdxRef.current = -1;
    }
    if (!currentLiveQ) return;
    setSelectedMultiIndices([]);
    if (activeRoom.status === 'question') {
      setAnswerFeedback(null);
      if (currentLiveQ.questionType === 'sequence') {
        const shuffled = [...(currentLiveQ.options || [])].sort(() => Math.random() - 0.5);
        setSequenceOrder(shuffled);
      } else {
        setSequenceOrder([]);
      }
    }
  }, [activeRoom?.currentQuestionIndex, activeRoom?.status]);

  // Continuous Kahoot-style rhythmic background pulse during Lobby, Live Question & Solo Play
  useEffect(() => {
    if (!soundOn) return;
    const isLobbyGroove = screen === 'live_room' && activeRoom?.status === 'lobby';
    const isQuestionGroove =
      (screen === 'live_room' && activeRoom?.status === 'question' && !answerFeedback) ||
      (screen === 'solo_play' && Boolean(soloQuiz) && soloCountdown === 0 && !soloStepFeedback && !soloResult);
    if (!isLobbyGroove && !isQuestionGroove) return;

    const grooveNotes = isLobbyGroove
      ? [261.6, 329.6, 392.0, 329.6, 293.7, 349.2, 440.0, 392.0]
      : [329.6, 392.0, 440.0, 523.3, 440.0, 392.0, 349.2, 392.0];
    let step = 0;
    const beatMs = isLobbyGroove ? 420 : 280;

    const iv = setInterval(() => {
      try {
        const ac = getSharedLiteAudioCtx();
        if (!ac) return;
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = isLobbyGroove ? 'sine' : 'triangle';
        osc.frequency.value = grooveNotes[step % grooveNotes.length];
        step += 1;
        const now = ac.currentTime;
        gain.gain.setValueAtTime(0.025, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now);
        osc.stop(now + 0.21);
      } catch {}
    }, beatMs);

    return () => clearInterval(iv);
  }, [
    soundOn,
    screen,
    activeRoom?.status,
    answerFeedback,
    soloQuiz,
    soloCountdown,
    soloStepFeedback,
    soloResult,
  ]);

  // Live countdown (3-2-1)
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'countdown') return;
    setCountdownNum(3);
    playLiteChime('tick', soundOn);
    const t1 = setTimeout(() => {
      setCountdownNum(2);
      playLiteChime('tick', soundOn);
    }, 1000);
    const t2 = setTimeout(() => {
      setCountdownNum(1);
      playLiteChime('start', soundOn);
    }, 2000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [activeRoom?.pin, activeRoom?.status, soundOn]);

  // Live question timer (does NOT reset other phases when polling updates activeRoom)
  const currentLiveTimeLimit = currentLiveQ?.timeLimitSec || 20;
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'question' || !currentLiveQ) return;
    const limit = currentLiveTimeLimit;
    const calcLeft = () => {
      const started = activeRoom.questionStartedAt
        ? new Date(activeRoom.questionStartedAt).getTime()
        : Date.now();
      return Math.max(0, Math.ceil(limit - (Date.now() - started) / 1000));
    };
    setTimeLeft(calcLeft());
    const iv = setInterval(() => setTimeLeft(calcLeft()), 400);
    return () => clearInterval(iv);
  }, [
    activeRoom?.pin,
    activeRoom?.status,
    activeRoom?.currentQuestionIndex,
    activeRoom?.questionStartedAt,
    currentLiveTimeLimit,
    Boolean(currentLiveQ),
  ]);

  // Bonus mini-game round inside Live Room (runs once per minigame phase, immune to 2.5s polls)
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'minigame') return;
    setMiniGameScore(0);
    setMiniGameTimeLeft(8);
    setMiniGameSubmitted(false);
    setMiniGameStars(
      Array.from({ length: 6 }, (_, i) => ({
        id: i + 1,
        x: 12 + Math.floor(Math.random() * 76),
        y: 16 + Math.floor(Math.random() * 64),
      }))
    );
    const iv = setInterval(() => {
      setMiniGameTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(iv);
  }, [activeRoom?.pin, activeRoom?.status, activeRoom?.currentQuestionIndex]);

  // Celebrate live room finish ONCE per finished room PIN
  useEffect(() => {
    if (!activeRoom) {
      finishedCelebratedPinRef.current = '';
      return;
    }
    if (activeRoom.status !== 'finished') {
      if (finishedCelebratedPinRef.current === activeRoom.pin) {
        finishedCelebratedPinRef.current = '';
      }
      return;
    }
    if (finishedCelebratedPinRef.current === activeRoom.pin) return;
    finishedCelebratedPinRef.current = activeRoom.pin;
    playLiteChime('win', soundOn);
    confetti({ particleCount: 95, spread: 90, origin: { y: 0.55 } });
    onRefreshState?.();
    void loadLeaderboard();
    void loadUserStats();
  }, [activeRoom?.pin, activeRoom?.status, soundOn, onRefreshState, loadLeaderboard, loadUserStats]);

  // Urgent last-5-seconds tick sound in Live Room
  useEffect(() => {
    if (
      screen === 'live_room' &&
      activeRoom?.status === 'question' &&
      timeLeft > 0 &&
      timeLeft <= 5
    ) {
      playLiteChime('urgent', soundOn);
    }
  }, [screen, activeRoom?.status, timeLeft, soundOn]);

  // Handlers
  const handleVerifyPin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = joinPin.replace(/\D/g, '').slice(0, 6);
    if (clean.length < 4) {
      setJoinError('Kamida 4–6 xonali PIN-kod kiriting!');
      return;
    }
    setJoinBusy(true);
    setJoinError('');
    try {
      const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok || !data.room) {
        setJoinError(data.error || 'Bunday PIN-kodli xona topilmadi.');
      } else {
        setVerifiedRoomMeta({
          pin: data.room.pin,
          title: data.room.title,
          subject: data.room.subject,
          teacherName: data.room.teacherName,
          questionsCount: data.room.questionsCount,
          gameMode: (data.room.gameMode || data.room.settings?.gameMode || 'classic') as LiveGameMode,
        });
        setStudentStep('avatar');
      }
    } catch {
      setJoinError("Server bilan bog'lanishda xatolik.");
    } finally {
      setJoinBusy(false);
    }
  };

  useEffect(() => {
    if (initialPin && screen === 'join_pin' && studentStep === 'pin' && !verifiedRoomMeta) {
      void handleVerifyPin();
    }
  }, [initialPin]);

  const handleJoinLiveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim()) {
      setJoinError('Iltimos, ismingizni yozing!');
      return;
    }
    setJoinBusy(true);
    setJoinError('');
    try {
      const pin = verifiedRoomMeta?.pin || joinPin.trim();
      const avatarWithTeam =
        verifiedRoomMeta?.gameMode === 'team_battle'
          ? { ...studentAvatar, team: studentTeam }
          : studentAvatar;
      const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(pin)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: studentName.trim(),
          avatar: avatarWithTeam,
          team: verifiedRoomMeta?.gameMode === 'team_battle' ? studentTeam : undefined,
          participantKey: participantKey || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.room) {
        setJoinError(data.error || "Xonaga qo'shilishda xatolik.");
      } else {
        setParticipantKey(data.participantKey);
        try {
          sessionStorage.setItem('kitest_lite_pkey', data.participantKey);
        } catch {}
        setActiveRoom(data.room);
        setRoomRole('student');
        setScreen('live_room');
        playLiteChime('start', soundOn);
      }
    } catch {
      setJoinError("Server bilan bog'lanishda xatolik.");
    } finally {
      setJoinBusy(false);
    }
  };

  const handleRoomControl = useCallback(async (action: string, extra?: Record<string, any>) => {
    if (!activeRoom) return;
    try {
      const { res, data } = await runAuthedKitestRequest(
        `/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/control`,
        {
          method: 'POST',
          extraHeaders: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...extra }),
        }
      );
      if (res.ok && data.room) {
        setActiveRoom(data.room);
      } else if (!res.ok) {
        setQuizFormErr(data.error || "Xonani boshqarishda xatolik yuz berdi.");
      }
    } catch {
      setQuizFormErr("Server bilan bog'lanishda xatolik.");
    }
  }, [activeRoom, runAuthedKitestRequest]);

  // Auto-reveal when timer reaches 0 or all joined participants answered
  useEffect(() => {
    if (!activeRoom || roomRole !== 'host' || activeRoom.status !== 'question' || !currentLiveQ) {
      return;
    }
    const idx = activeRoom.currentQuestionIndex;
    if (autoRevealedIdxRef.current === idx) return;
    const allAnswered =
      activeRoom.participants.length > 0 &&
      activeRoom.answeredCount >= activeRoom.participants.length;
    if (timeLeft === 0 || allAnswered) {
      autoRevealedIdxRef.current = idx;
      void handleRoomControl('reveal');
    }
  }, [
    activeRoom,
    roomRole,
    currentLiveQ,
    timeLeft,
    handleRoomControl,
  ]);

  // Submit bonus mini-game score once when student finishes 8s round
  useEffect(() => {
    if (
      !activeRoom ||
      activeRoom.status !== 'minigame' ||
      roomRole !== 'student' ||
      !participantKey ||
      miniGameTimeLeft > 0 ||
      miniGameSubmitted ||
      miniGameScore <= 0
    ) {
      return;
    }
    setMiniGameSubmitted(true);
    void (async () => {
      try {
        const res = await fetch(
          `/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/minigame-score`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ participantKey, bonusPoints: miniGameScore }),
          }
        );
        const data = await res.json();
        if (res.ok && data.room) setActiveRoom(data.room);
      } catch {}
    })();
  }, [
    activeRoom,
    roomRole,
    participantKey,
    miniGameTimeLeft,
    miniGameSubmitted,
    miniGameScore,
  ]);

  const handleStudentSubmitAnswer = async (payload: {
    optionIndex?: number;
    selectedIndices?: number[];
    orderedItems?: string[];
  }) => {
    if (!activeRoom || !participantKey || answerFeedback) return;
    playLiteChime('lock', soundOn);
    try {
      const res = await fetch(
        `/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/answer`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            participantKey,
            questionIndex: activeRoom.currentQuestionIndex,
            ...payload,
          }),
        }
      );
      const data = await res.json();
      if (res.ok) {
        setAnswerFeedback({
          questionIndex: activeRoom.currentQuestionIndex,
          isCorrect: Boolean(data.isCorrect),
          pointsEarned: Number(data.pointsEarned || 0),
          explanation: data.explanation,
        });
        if (data.room) setActiveRoom(data.room);
      }
    } catch {}
  };

  const handleLaunchQuizRoom = async (quizKey: string, gameMode: LiveGameMode = selectedLiveGameMode) => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    setQuizFormErr('');
    setLaunchingRoomBusy(true);
    try {
      const { res, data } = await runAuthedKitestRequest(
        `/api/kitest-lite/quizzes/${encodeURIComponent(quizKey)}/launch-room`,
        {
          method: 'POST',
          extraHeaders: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'live', gameMode }),
        }
      );
      if (res.ok && data.room) {
        setLaunchModeTarget(null);
        setActiveRoom(data.room);
        setRoomRole('host');
        setScreen('live_room');
        playLiteChime('start', soundOn);
      } else {
        setQuizFormErr(data.error || 'Xona ochib bo‘lmadi.');
      }
    } catch {
      setQuizFormErr("Server bilan bog'lanishda xatolik.");
    } finally {
      setLaunchingRoomBusy(false);
    }
  };

  const convertTestToQuizRecord = useCallback((t: TestItem): QuizGameRecord => {
    return {
      quizKey: `test_${t.id}`,
      creatorAppUserId: t.authorEmail || 'kitest',
      creatorName: t.authorName || 'KITEST',
      title: t.title,
      description: t.description || `${t.subject} bo'yicha test viktorinasi`,
      subject: t.subject || 'Umumiy',
      topic: '',
      coverImageUrl: '',
      isPublic: true,
      playsCount: t.totalAttempts || 0,
      questionsCount: t.questions.length,
      questions: (t.questions || []).map((q, idx) => ({
        id: q.id || `tq_${idx}`,
        questionType: 'multiple_choice' as QuizQuestionType,
        text: q.text,
        imageUrl: q.imageUrl || '',
        options: Array.isArray(q.options) && q.options.length >= 2 ? q.options : ['Variant A', 'Variant B'],
        correctOptionIndex: Number(q.correctOptionIndex ?? 0),
        timeLimitSec: 20,
        points: 1000,
        explanation: q.explanation || '',
      })),
    };
  }, []);

  const launchPlatformTestRoom = useCallback(
    async (t: TestItem, gameMode: LiveGameMode = 'classic') => {
      if (!currentUser || currentUser.isIncognito) {
        onRequireLogin();
        return;
      }
      setQuizFormErr('');
      setLaunchingRoomBusy(true);
      try {
        const { res, data: d } = await runAuthedKitestRequest('/api/kitest-lite/rooms', {
          method: 'POST',
          extraHeaders: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceTestId: t.id, mode: 'live', gameMode }),
        });
        if (res.ok && d.room) {
          setLaunchModeTarget(null);
          setActiveRoom(d.room);
          setRoomRole('host');
          setScreen('live_room');
          playLiteChime('start', soundOn);
        } else {
          setQuizFormErr(d.error || 'Xona ochib bo‘lmadi.');
        }
      } catch {
        setQuizFormErr("Server bilan bog'lanishda xatolik.");
      } finally {
        setLaunchingRoomBusy(false);
      }
    },
    [currentUser, onRequireLogin, runAuthedKitestRequest, soundOn]
  );

  const openQuizModePicker = (quiz: QuizGameRecord) => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    setLaunchModeTarget({ kind: 'quiz', quizKey: quiz.quizKey, title: quiz.title });
  };

  const openTestModePicker = (t: TestItem) => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    setLaunchModeTarget({ kind: 'test', test: t, title: t.title });
  };

  const handleAiGenerateQuizQuestions = async () => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    const cleanTopic = (aiGenTopic || qTopic || qTitle || qSubject).trim();
    if (cleanTopic.length < 2) {
      setQuizFormErr("AI savollar yaratishi uchun mavzu yoki fan kiriting!");
      return;
    }
    setAiGenBusy(true);
    setQuizFormErr('');
    setQuizFormMsg('');
    try {
      const { res, data } = await runAuthedKitestRequest('/api/kitest-lite/ai-generate-questions', {
        method: 'POST',
        extraHeaders: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: qSubject || 'Umumiy fanlar',
          topic: cleanTopic,
          count: aiGenCount,
          difficulty: aiGenDifficulty,
          questionTypeMode: aiGenTypeMode,
        }),
      });
      if (!res.ok || !Array.isArray(data.questions)) {
        setQuizFormErr(data.error || "AI savollar yarata olmadi.");
      } else {
        if (!qTitle.trim() && data.titleSuggested) {
          setQTitle(data.titleSuggested);
        }
        const existingFilled = qItems.filter((q) => String(q.text || '').trim().length > 0);
        setQItems([...existingFilled, ...data.questions]);
        setQuizFormMsg(`AI ${data.questions.length} ta interaktiv Kahoot savoli yaratdi!`);
      }
    } catch {
      setQuizFormErr("AI bilan bog'lanishda xatolik.");
    } finally {
      setAiGenBusy(false);
    }
  };

  const startBonusGame = useCallback(
    (title: string) => {
      const targetTemplates = [
        { icon: '⭐', points: 50, color: 'bg-amber-400 text-slate-950' },
        { icon: '⚡', points: 45, color: 'bg-[#1368CE] text-white' },
        { icon: '🔥', points: 40, color: 'bg-[#E21B3C] text-white' },
        { icon: '💎', points: 60, color: 'bg-[#26890C] text-white' },
        { icon: '👑', points: 75, color: 'bg-purple-500 text-white' },
      ];
      setBonusGameTitle(title || 'Kahoot Bonus Arena');
      setBonusGameScore(0);
      setBonusGameTimeLeft(10);
      setBonusGameResult(null);
      setBonusGameBusy(false);
      setBonusGameClaimKey(`bg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      setBonusGameTargets(
        Array.from({ length: 6 }, (_, i) => {
          const tpl = targetTemplates[i % targetTemplates.length];
          return {
            id: i + 1,
            x: 12 + Math.floor(Math.random() * 76),
            y: 16 + Math.floor(Math.random() * 68),
            points: tpl.points,
            icon: tpl.icon,
            color: tpl.color,
          };
        })
      );
      setScreen('bonus_game');
      playLiteChime('start', soundOn);
    },
    [soundOn]
  );

  const startSoloQuiz = useCallback((quiz: QuizGameRecord, mode: 'solo' | 'bots', tournamentId?: number) => {
    setSoloQuiz(quiz);
    setSoloMode(mode);
    setSoloTournamentId(tournamentId);
    setSoloQIdx(0);
    setSoloAnswers([]);
    setSoloResult(null);
    setSoloStepFeedback(null);
    setSoloScoreTotal(0);
    setSoloStreak(0);
    setSoloSessionId(`solo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    setSoloCountdown(3);
    playLiteChime('tick', soundOn);
    setSoloStartedAt(Date.now());
    setSoloQStartedAt(Date.now());
    const firstQ = quiz.questions[0];
    setSoloTimeLeft(firstQ?.timeLimitSec || 20);
    setSoloMultiSel([]);
    setSoloSeqSel(
      firstQ?.questionType === 'sequence'
        ? [...(firstQ.options || [])].sort(() => Math.random() - 0.5)
        : []
    );
    setScreen('solo_play');
  }, [soundOn]);

  useEffect(() => {
    if (!launchTestPreset || isGuestMode) return;
    const { test: presetTest, mode } = launchTestPreset;
    if (mode === 'live') {
      void launchPlatformTestRoom(presetTest);
    } else if (mode === 'minigame') {
      startBonusGame(presetTest.title);
    } else {
      startSoloQuiz(convertTestToQuizRecord(presetTest), mode);
    }
    onConsumeLaunchTestPreset?.();
  }, [
    launchTestPreset,
    isGuestMode,
    launchPlatformTestRoom,
    startBonusGame,
    startSoloQuiz,
    convertTestToQuizRecord,
    onConsumeLaunchTestPreset,
  ]);

  // Solo 3-2-1 Get Ready Countdown
  useEffect(() => {
    if (screen !== 'solo_play' || soloCountdown <= 0) return;
    const t = setTimeout(() => {
      const next = soloCountdown - 1;
      setSoloCountdown(next);
      if (next > 0) {
        playLiteChime('tick', soundOn);
      } else {
        playLiteChime('start', soundOn);
        setSoloQStartedAt(Date.now());
      }
    }, 900);
    return () => clearTimeout(t);
  }, [screen, soloCountdown, soundOn]);

  const advanceSoloQuestion = useCallback(async (answerPayload: {
    optionIndex?: number;
    selectedIndices?: number[];
    orderedItems?: string[];
  }) => {
    if (!soloQuiz || soloSubmitting || soloStepFeedback) return;
    const currentQ = soloQuiz.questions[soloQIdx];
    const timeTakenMs = Math.max(400, Date.now() - soloQStartedAt);

    // Local immediate evaluation for Kahoot-style Green/Red feedback
    let isCorrect = false;
    let correctText = '';
    if (currentQ) {
      const qt = currentQ.questionType || 'multiple_choice';
      if (qt === 'sequence') {
        const expected = currentQ.sequenceItems?.length
          ? currentQ.sequenceItems
          : currentQ.options || [];
        const given = answerPayload.orderedItems || [];
        isCorrect =
          given.length === expected.length &&
          expected.every((val, i) => String(given[i]) === String(val));
        correctText = expected.join(' → ');
      } else if (qt === 'multi_select') {
        const expectedSet = new Set(
          currentQ.correctOptionIndices?.length
            ? currentQ.correctOptionIndices
            : [currentQ.correctOptionIndex]
        );
        const givenSet = new Set(answerPayload.selectedIndices || []);
        isCorrect =
          expectedSet.size === givenSet.size &&
          Array.from(expectedSet).every((x) => givenSet.has(x));
        correctText = Array.from(expectedSet)
          .map((idx) => currentQ.options[idx])
          .filter(Boolean)
          .join(', ');
      } else {
        isCorrect = answerPayload.optionIndex === currentQ.correctOptionIndex;
        correctText = currentQ.options[currentQ.correctOptionIndex] || '';
      }
    }

    const limitMs = ((currentQ?.timeLimitSec || 20) * 1000) * 1.4;
    const speedRatio = Math.max(0.15, Math.min(1, 1 - timeTakenMs / limitMs));
    const pointsEarned = isCorrect
      ? Math.round((currentQ?.points || 1000) * (0.5 + 0.5 * speedRatio))
      : 0;

    const nextTotal = soloScoreTotal + pointsEarned;
    const nextStreak = isCorrect ? soloStreak + 1 : 0;
    setSoloScoreTotal(nextTotal);
    setSoloStreak(nextStreak);

    playLiteChime(isCorrect ? 'correct' : 'wrong', soundOn);
    setSoloStepFeedback({
      isCorrect,
      pointsEarned,
      correctText,
      explanation: currentQ?.explanation,
      totalScore: nextTotal,
      streak: nextStreak,
      selectedIdx: answerPayload.optionIndex,
      correctIdx: currentQ?.correctOptionIndex,
    });

    const nextAnswers = [
      ...soloAnswers,
      {
        questionIndex: soloQIdx,
        timeTakenMs,
        ...answerPayload,
      },
    ];
    setSoloAnswers(nextAnswers);

    await new Promise((r) => setTimeout(r, 1750));
    setSoloStepFeedback(null);

    const nextIdx = soloQIdx + 1;
    if (nextIdx < soloQuiz.questions.length) {
      const nextQ = soloQuiz.questions[nextIdx];
      setSoloQIdx(nextIdx);
      setSoloQStartedAt(Date.now());
      setSoloTimeLeft(nextQ?.timeLimitSec || 20);
      setSoloMultiSel([]);
      setSoloSeqSel(
        nextQ?.questionType === 'sequence'
          ? [...(nextQ.options || [])].sort(() => Math.random() - 0.5)
          : []
      );
      return;
    }

    // Complete solo session
    setSoloSubmitting(true);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/kitest-lite/solo/complete', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          quizKey: soloQuiz.quizKey,
          sourceTestId: soloQuiz.quizKey.startsWith('test_') ? soloQuiz.quizKey.slice(5) : undefined,
          soloSessionId,
          playerName: currentUser?.name || "Mehmon O'yinchi",
          avatarEmoji: studentAvatar.emoji,
          answers: nextAnswers,
          durationSec: Math.max(2, Math.round((Date.now() - soloStartedAt) / 1000)),
          mode: soloMode,
          tournamentId: soloTournamentId,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSoloResult(data);
        if (data.updatedUser) {
          onUserUpdated?.(data.updatedUser);
        }
        onRefreshState?.();
        playLiteChime('win', soundOn);
        confetti({ particleCount: 85, spread: 85, origin: { y: 0.55 } });
        void loadLeaderboard();
        void loadUserStats();
        void loadTournaments();
      }
    } catch {}
    setSoloSubmitting(false);
  }, [
    soloQuiz,
    soloSubmitting,
    soloStepFeedback,
    soloQIdx,
    soloQStartedAt,
    soloScoreTotal,
    soloStreak,
    soloAnswers,
    soloSessionId,
    soundOn,
    currentUser?.name,
    studentAvatar.emoji,
    soloStartedAt,
    soloMode,
    soloTournamentId,
    onUserUpdated,
    onRefreshState,
    loadLeaderboard,
    loadUserStats,
    loadTournaments,
  ]);

  // Standalone Kahoot Bonus Mini-Game countdown & auto-claim
  useEffect(() => {
    if (screen !== 'bonus_game' || bonusGameResult) return;
    if (bonusGameTimeLeft <= 0) {
      if (bonusGameBusy) return;
      setBonusGameBusy(true);
      void (async () => {
        try {
          const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
          const res = await fetch('/api/kitest-lite/bonus-game/claim', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              claimKey: bonusGameClaimKey,
              title: bonusGameTitle,
              miniScore: bonusGameScore,
              playerName: currentUser?.name || "O'yinchi",
              avatarEmoji: studentAvatar.emoji,
            }),
          });
          const data = await res.json();
          if (res.ok) {
            setBonusGameResult(data);
            if (data.updatedUser) {
              onUserUpdated?.(data.updatedUser);
            }
            onRefreshState?.();
            playLiteChime('win', soundOn);
            confetti({ particleCount: 95, spread: 90, origin: { y: 0.55 } });
          }
        } catch {}
        setBonusGameBusy(false);
      })();
      return;
    }
    const t = setTimeout(() => setBonusGameTimeLeft((p) => Math.max(0, p - 1)), 1000);
    return () => clearTimeout(t);
  }, [
    screen,
    bonusGameResult,
    bonusGameTimeLeft,
    bonusGameBusy,
    bonusGameClaimKey,
    bonusGameTitle,
    bonusGameScore,
    currentUser?.name,
    studentAvatar.emoji,
    onUserUpdated,
    onRefreshState,
    soundOn,
  ]);

  // Solo question live countdown timer
  useEffect(() => {
    if (
      screen !== 'solo_play' ||
      !soloQuiz ||
      soloCountdown > 0 ||
      soloResult ||
      soloStepFeedback ||
      soloSubmitting
    ) {
      return;
    }
    const q = soloQuiz.questions[soloQIdx];
    if (!q) return;
    if (soloTimeLeft <= 0) {
      void advanceSoloQuestion({ optionIndex: -1 });
      return;
    }
    if (soloTimeLeft <= 5) {
      playLiteChime('urgent', soundOn);
    }
    const t = setTimeout(() => setSoloTimeLeft((p) => Math.max(0, p - 1)), 1000);
    return () => clearTimeout(t);
  }, [
    screen,
    soloQuiz,
    soloCountdown,
    soloQIdx,
    soloResult,
    soloStepFeedback,
    soloSubmitting,
    soloTimeLeft,
    soundOn,
    advanceSoloQuestion,
  ]);

  const normalizeQuestionForEditor = useCallback((q: LiteQuestion): LiteQuestion => {
    const qt = q.questionType || 'multiple_choice';
    const rawOpts = Array.isArray(q.options) ? q.options.map((o) => String(o || '')) : [];
    const options =
      qt === 'true_false'
        ? [rawOpts[0] || "Ha (To'g'ri)", rawOpts[1] || "Yo'q (Noto'g'ri)"]
        : qt === 'sequence'
        ? (q.sequenceItems?.length ? q.sequenceItems : rawOpts.length >= 2 ? rawOpts : ['1-bosqich', '2-bosqich'])
        : [rawOpts[0] || '', rawOpts[1] || '', rawOpts[2] || '', rawOpts[3] || ''];
    return {
      ...q,
      questionType: qt,
      imageUrl: q.imageUrl || '',
      videoUrl: q.videoUrl || '',
      explanation: q.explanation || '',
      options,
      sequenceItems: qt === 'sequence' ? options : q.sequenceItems || ['1-bosqich', '2-bosqich', '3-bosqich'],
      correctOptionIndex: Number(q.correctOptionIndex ?? 0),
      correctOptionIndices: Array.isArray(q.correctOptionIndices) ? q.correctOptionIndices : [Number(q.correctOptionIndex ?? 0)],
      timeLimitSec: Number(q.timeLimitSec) || 20,
      points: Number(q.points) || 1000,
    };
  }, []);

  const resetQuizCreator = useCallback(() => {
    setEditingQuizKey('');
    setQTitle('');
    setQDesc('');
    setQSubject('Matematika');
    setQTopic('');
    setQCoverUrl('');
    setQIsPublic(true);
    setQItems([createDefaultQuestion()]);
    setQuizFormMsg('');
    setQuizFormErr('');
  }, [createDefaultQuestion]);

  const openQuizForEdit = useCallback(
    (q: QuizGameRecord) => {
      setEditingQuizKey(q.quizKey);
      setQTitle(q.title || '');
      setQDesc(q.description || '');
      setQSubject(q.subject || 'Umumiy');
      setQTopic(q.topic || '');
      setQCoverUrl(q.coverImageUrl || '');
      setQIsPublic(q.isPublic !== false);
      const list = Array.isArray(q.questions) && q.questions.length > 0
        ? q.questions.map(normalizeQuestionForEditor)
        : [createDefaultQuestion()];
      setQItems(list);
      setQuizFormMsg('');
      setQuizFormErr('');
      setScreen('create');
    },
    [createDefaultQuestion, normalizeQuestionForEditor]
  );

  const handleSaveQuizGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    setQuizFormErr('');
    setQuizFormMsg('');

    const cleanTitle = qTitle.trim();
    if (!cleanTitle) {
      setQuizFormErr("Iltimos, o'yin nomini kiriting!");
      return;
    }

    const preparedQuestions: LiteQuestion[] = [];
    for (let i = 0; i < qItems.length; i++) {
      const q = qItems[i];
      const qType = q.questionType || 'multiple_choice';
      if (!String(q.text || '').trim()) {
        setQuizFormErr(`${i + 1}-savol matnini kiriting!`);
        return;
      }
      if (qType === 'sequence') {
        const seq = (q.sequenceItems || q.options || [])
          .map((s) => String(s || '').trim())
          .filter(Boolean);
        if (seq.length < 2) {
          setQuizFormErr(`${i + 1}-savolda ketma-ketlik uchun kamida 2 ta element kiriting!`);
          return;
        }
        preparedQuestions.push({
          ...q,
          questionType: 'sequence',
          options: seq,
          sequenceItems: seq,
          correctOptionIndex: 0,
        });
      } else if (qType === 'true_false') {
        const tfOpts = [
          String(q.options?.[0] || '').trim() || "Ha (To'g'ri)",
          String(q.options?.[1] || '').trim() || "Yo'q (Noto'g'ri)",
        ];
        preparedQuestions.push({
          ...q,
          questionType: 'true_false',
          options: tfOpts,
          correctOptionIndex: q.correctOptionIndex === 1 ? 1 : 0,
          correctOptionIndices: [q.correctOptionIndex === 1 ? 1 : 0],
        });
      } else {
        const rawOpts = (q.options || []).slice(0, 4);
        const origToCompact = new Map<number, number>();
        const opts: string[] = [];
        rawOpts.forEach((rawOpt, origIdx) => {
          const trimmed = String(rawOpt || '').trim();
          if (trimmed) {
            origToCompact.set(origIdx, opts.length);
            opts.push(trimmed);
          }
        });
        if (opts.length < 2) {
          setQuizFormErr(`${i + 1}-savolda kamida 2 ta javob variantini kiriting!`);
          return;
        }
        if (qType === 'multi_select') {
          const selectedRaw = Array.isArray(q.correctOptionIndices) ? q.correctOptionIndices : [];
          if (selectedRaw.length === 0) {
            setQuizFormErr(`${i + 1}-savolda kamida 1 ta to'g'ri javob belgilang!`);
            return;
          }
          if (selectedRaw.some((idx) => !origToCompact.has(idx))) {
            setQuizFormErr(`${i + 1}-savolda belgilangan to'g'ri javob matni bo'sh qolmasligi kerak!`);
            return;
          }
          const mappedMulti = Array.from(new Set(selectedRaw.map((idx) => origToCompact.get(idx)!)));
          preparedQuestions.push({
            ...q,
            options: opts,
            correctOptionIndex: mappedMulti[0],
            correctOptionIndices: mappedMulti,
          });
        } else {
          const rawCorrect = Number(q.correctOptionIndex) || 0;
          if (!origToCompact.has(rawCorrect)) {
            setQuizFormErr(`${i + 1}-savolda belgilangan to'g'ri javob matni bo'sh qolmasligi kerak!`);
            return;
          }
          const mappedCorrect = origToCompact.get(rawCorrect)!;
          preparedQuestions.push({
            ...q,
            options: opts,
            correctOptionIndex: mappedCorrect,
            correctOptionIndices: [mappedCorrect],
          });
        }
      }
    }

    setSavingQuiz(true);
    try {
      const { res, data } = await runAuthedKitestRequest('/api/kitest-lite/quizzes', {
        method: 'POST',
        extraHeaders: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quizKey: editingQuizKey || undefined,
          title: cleanTitle,
          description: qDesc.trim(),
          subject: qSubject.trim() || 'Umumiy',
          topic: qTopic.trim(),
          coverImageUrl: qCoverUrl.trim(),
          isPublic: qIsPublic,
          questions: preparedQuestions,
        }),
      });
      if (!res.ok) {
        if (res.status === 401) {
          setQuizFormErr(data.error || "Saqlash uchun hisobingizga qaytadan kiring.");
        } else {
          setQuizFormErr(data.error || 'Saqlashda xatolik yuz berdi.');
        }
      } else {
        setQuizFormMsg(
          data.message || "Viktorina hamda Testlar bo'limiga muvaffaqiyatli saqlandi!"
        );
        if (data.quizKey) setEditingQuizKey(data.quizKey);
        if (data.quiz) {
          setQuizzes((prev) => {
            const exists = prev.some((x) => x.quizKey === data.quiz.quizKey);
            return exists
              ? prev.map((x) => (x.quizKey === data.quiz.quizKey ? data.quiz : x))
              : [data.quiz, ...prev];
          });
        }
        await loadQuizzes();
        onRefreshState?.();
        playLiteChime('correct', soundOn);
      }
    } catch {
      setQuizFormErr("Server bilan bog'lanishda xatolik.");
    } finally {
      setSavingQuiz(false);
    }
  };

  useEffect(() => {
    if (!aiDraft || isGuestMode) return;
    if (aiDraft.launchPin) {
      void (async () => {
        try {
          const headers = await getKitestAuthHeaders();
          const res = await fetch(
            `/api/kitest-lite/rooms/${encodeURIComponent(aiDraft.launchPin!)}`,
            { headers }
          );
          const data = await res.json().catch(() => ({}));
          if (res.ok && data.room) {
            setActiveRoom(data.room);
            setRoomRole('host');
            setScreen('live_room');
            playLiteChime('start', soundOn);
            void loadQuizzes();
          }
        } catch {}
      })();
      onConsumeAiDraft?.();
      return;
    }

    if (aiDraft.quizKey) setEditingQuizKey(aiDraft.quizKey);
    if (aiDraft.title) setQTitle(aiDraft.title);
    if (aiDraft.subject) setQSubject(aiDraft.subject);
    if (aiDraft.topic) setQTopic(aiDraft.topic);
    setQuizFormErr('');
    setScreen('create');

    const incoming = Array.isArray(aiDraft.questions)
      ? aiDraft.questions.map(normalizeQuestionForEditor)
      : [];

    if (incoming.length > 0) {
      setQItems([]);
      setQuizFormMsg(`KITESTAI KITEST QUIZ bo'limiga kirdi — ${incoming.length} ta savol yozilmoqda...`);
      incoming.forEach((qItem, idx) => {
        window.setTimeout(() => {
          setQItems((prev) => [...prev, qItem]);
          setQuizFormMsg(
            idx + 1 < incoming.length
              ? `KITESTAI savollarni yozmoqda (${idx + 1}/${incoming.length})...`
              : `KITESTAI ${incoming.length} ta savolni yozib bazaga saqladi! Jonli Xona Ochish tugmasini bosing.`
          );
          playLiteChime(idx + 1 === incoming.length ? 'correct' : 'tick', soundOn);
        }, 260 * (idx + 1));
      });
    } else {
      setQuizFormMsg("KITESTAI yordamchisi viktorinani tayyorladi!");
    }

    void loadQuizzes();
    onConsumeAiDraft?.();
  }, [aiDraft, isGuestMode, soundOn, loadQuizzes, onConsumeAiDraft, normalizeQuestionForEditor]);

  const handleUploadImageAsset = async (
    file: File,
    onDone: (url: string) => void
  ) => {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setQuizFormErr("Rasm hajmi 8 MB dan katta bo'lmasligi kerak.");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (currentUser) {
        try {
          const { res, data: d } = await runAuthedKitestRequest('/api/ai/studio/files', {
            method: 'POST',
            extraHeaders: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fileName: file.name,
              mimeType: file.type,
              category: 'quiz',
              dataBase64: dataUrl,
            }),
          });
          if (res.ok && d.file?.url) {
            onDone(d.file.url);
            return;
          }
        } catch {}
      }
      onDone(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const myQuizzes = useMemo(
    () =>
      quizzes.filter(
        (q) =>
          currentUser &&
          (q.creatorAppUserId === currentUser.id || currentUser.role === 'admin')
      ),
    [quizzes, currentUser]
  );

  const filteredTournaments = useMemo(
    () =>
      tournamentFilter === 'all'
        ? tournaments
        : tournaments.filter((t) => t.category === tournamentFilter),
    [tournaments, tournamentFilter]
  );

  const HOME_CARDS: Array<{
    id: QuizScreen;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
    onClick?: () => void;
  }> = [
    {
      id: 'browse',
      title: "O'ynash",
      desc: "Tayyor viktorinalarni tanlang va darhol boshlang",
      icon: Play,
      accent: 'from-indigo-600 to-blue-600',
    },
    {
      id: 'create',
      title: "O'yin yaratish",
      desc: "5 xil savol turi, rasm, video va taymer bilan test tuzing",
      icon: Plus,
      accent: 'from-violet-600 to-purple-600',
      onClick: () => {
        if (!currentUser || currentUser.isIncognito) {
          onRequireLogin();
          return;
        }
        resetQuizCreator();
        setScreen('create');
      },
    },
    {
      id: 'join_pin',
      title: 'PIN-kod orqali kirish',
      desc: "Ustoz bergan 6 xonali kod yoki QR bilan qo'shiling",
      icon: QrCode,
      accent: 'from-blue-600 to-cyan-600',
      onClick: () => {
        setStudentStep('pin');
        setVerifiedRoomMeta(null);
        setJoinError('');
        setScreen('join_pin');
      },
    },
    {
      id: 'browse',
      title: "Do'stlar bilan o'ynash",
      desc: "Jonli xona oching va sinf bilan real vaqtda bellashing",
      icon: Users,
      accent: 'from-purple-600 to-pink-600',
      onClick: () => {
        setBrowseHint('live');
        setScreen('browse');
      },
    },
    {
      id: 'browse',
      title: "Yakka tartibda o'ynash",
      desc: "O'zingiz yoki AI botlarga qarshi mashq qiling",
      icon: KitestAiModeIcon,
      accent: 'from-emerald-600 to-teal-600',
      onClick: () => {
        setBrowseHint('solo');
        setScreen('browse');
      },
    },
    {
      id: 'tournaments',
      title: 'Turnirlar',
      desc: "Kunlik, haftalik va do'stlar chempionatlari",
      icon: Swords,
      accent: 'from-amber-500 to-orange-600',
    },
    {
      id: 'leaderboard',
      title: 'Reyting jadvali',
      desc: "Eng kuchli o'yinchilar va g'oliblar ro'yxati",
      icon: Trophy,
      accent: 'from-yellow-500 to-amber-600',
    },
    {
      id: 'my_games',
      title: "Mening o'yinlarim",
      desc: "Siz yaratgan viktorinalarni tahrirlang va boshqaring",
      icon: Layers,
      accent: 'from-sky-600 to-indigo-600',
    },
    {
      id: 'stats',
      title: 'Profil va statistika',
      desc: "O'yinlar soni, aniqlik foizi va 5 ta maxsus nishon",
      icon: BarChart3,
      accent: 'from-fuchsia-600 to-purple-700',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="fixed inset-0 z-[100] overflow-y-auto bg-gradient-to-br from-[#25076b] via-[#46178f] to-[#1a054a] text-white flex flex-col"
    >
      {/* Subtle Kahoot Geometric Background Shapes */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden opacity-10">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-white" />
        <div className="absolute top-1/3 -right-28 w-80 h-80 rotate-45 bg-white rounded-3xl" />
        <div className="absolute -bottom-24 left-1/4 w-72 h-72 rounded-full border-[28px] border-white" />
      </div>

      {/* Top Kahoot Bar */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-[#25076b]/95 backdrop-blur-md border-b border-white/15 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (isGuestMode) {
                if (screen === 'live_room') {
                  setActiveRoom(null);
                  setScreen('join_pin');
                } else {
                  onExit();
                }
                return;
              }
              if (screen !== 'hub' && screen !== 'live_room') {
                setBrowseHint('all');
                setScreen('hub');
              } else {
                onExit();
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              {isGuestMode
                ? screen === 'live_room'
                  ? 'PIN kirishga'
                  : 'KITESTga qaytish'
                : screen === 'hub'
                ? 'KITESTga qaytish'
                : 'Bosh sahifa'}
            </span>
          </button>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white text-[#46178f] flex items-center justify-center shadow-[0_3px_0_rgba(0,0,0,0.2)]">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-base font-black tracking-tight text-white">KITEST QUIZ!</div>
              <div className="text-[11px] text-purple-200 hidden sm:block">
                Kahoot uslubidagi jonli viktorina arenasi
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isGuestMode && (
            <button
              type="button"
              onClick={() => {
                setStudentStep('pin');
                setVerifiedRoomMeta(null);
                setJoinError('');
                setScreen('join_pin');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#46178f] hover:bg-purple-50 text-xs font-black shadow-[0_3px_0_rgba(0,0,0,0.2)] cursor-pointer whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>PIN Kirish</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
            title="Ovoz"
          >
            {soundOn ? <Volume2 className="w-4 h-4 text-white" /> : <VolumeX className="w-4 h-4 text-purple-300" />}
          </button>
          <button
            type="button"
            onClick={onExit}
            className="px-3.5 py-2 rounded-xl bg-[#E21B3C] hover:bg-[#cf1735] border-b-[3px] border-[#9e1028] text-white text-xs font-black cursor-pointer whitespace-nowrap shrink-0"
          >
            Chiqish
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6">
        {screen !== 'create' && (quizFormErr || quizFormMsg) && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
              quizFormErr
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            }`}
          >
            <span>{quizFormErr || quizFormMsg}</span>
            <button
              type="button"
              onClick={() => {
                setQuizFormErr('');
                setQuizFormMsg('');
              }}
              className="px-2.5 py-1 rounded-lg bg-black/30 hover:bg-black/50 text-[11px] text-white cursor-pointer"
            >
              Yopish
            </button>
          </div>
        )}
        {/* 1. 9-CARD KAHOOT HUB */}
        {screen === 'hub' && (
          <div className="space-y-6">
            <div className="p-6 sm:p-8 rounded-3xl bg-white text-slate-900 shadow-[0_8px_0_rgba(0,0,0,0.22)] flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#46178f]/10 text-[#46178f] text-xs font-black uppercase tracking-wider">
                  <KitestAiEmblemMark size={16} />
                  <span>KITEST QUIZ · KAHOOT ARENA</span>
                </div>
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900">
                  O&apos;yna, bellash va g&apos;olib bo&apos;l!
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  6 xonali PIN-kod yoki QR orqali hisobsiz ham darhol qo&apos;shiling, 5 xil savol turida
                  jonli viktorinalar yarating yoki do&apos;stlar va AI botlar bilan podiumda birinchi o&apos;rinni egallang.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setStudentStep('pin');
                    setVerifiedRoomMeta(null);
                    setJoinError('');
                    setScreen('join_pin');
                  }}
                  className="px-6 py-3.5 rounded-2xl bg-[#1368CE] hover:bg-[#0f5bb8] border-b-[5px] border-[#0c458d] active:border-b-0 active:translate-y-1 text-white text-sm font-black inline-flex items-center gap-2 cursor-pointer transition-all"
                >
                  <QrCode className="w-4 h-4" />
                  <span>PIN-kod bilan kirish</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser || currentUser.isIncognito) {
                      onRequireLogin();
                      return;
                    }
                    resetQuizCreator();
                    setScreen('create');
                  }}
                  className="px-6 py-3.5 rounded-2xl bg-[#26890C] hover:bg-[#20740a] border-b-[5px] border-[#185907] active:border-b-0 active:translate-y-1 text-white text-sm font-black inline-flex items-center gap-2 cursor-pointer transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>O&apos;yin yaratish</span>
                </button>
              </div>
            </div>

            {/* 9 Kahoot Crisp White Feature Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {HOME_CARDS.map((card, i) => {
                const Icon = card.icon;
                return (
                  <button
                    key={`${card.title}_${i}`}
                    type="button"
                    onClick={() => (card.onClick ? card.onClick() : setScreen(card.id))}
                    className="group text-left p-5 rounded-2xl bg-white hover:bg-purple-50 text-slate-900 shadow-[0_6px_0_rgba(0,0,0,0.2)] hover:-translate-y-0.5 active:translate-y-0.5 transition-all flex items-start gap-4 cursor-pointer"
                  >
                    <div
                      className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${card.accent} flex items-center justify-center text-white shrink-0 shadow-md group-hover:scale-105 transition-transform`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-base font-black text-slate-900">{card.title}</h2>
                      <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. BROWSE QUIZZES & PLATFORM TESTS (O'YNASH / DO'STLAR / YAKKA / BOTLAR) */}
        {screen === 'browse' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-black">
                  Mavjud Viktorinalar ({quizzes.length}) va Platforma Testlari ({tests.length})
                </h2>
                <p className="text-xs text-purple-200">
                  Har bir viktorina yoki testni do&apos;stlar bilan jonli xonada, yakka tartibda yoki AI botlarga qarshi o&apos;ynang (+10 ball).
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={browseSearch}
                  onChange={(e) => setBrowseSearch(e.target.value)}
                  placeholder="Viktorina yoki test qidirish..."
                  className="px-3.5 py-2 rounded-xl bg-[#0e1429] border border-slate-700 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => void loadQuizzes()}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingQuizzes ? 'animate-spin' : ''}`} />
                  <span>Yangilash</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {quizzes
                .filter((q) => {
                  const s = browseSearch.trim().toLowerCase();
                  if (!s) return true;
                  return (
                    q.title.toLowerCase().includes(s) ||
                    q.subject.toLowerCase().includes(s)
                  );
                })
                .map((q) => (
                  <div
                    key={q.quizKey}
                    className="rounded-2xl bg-[#0e1429] border border-slate-800 overflow-hidden flex flex-col"
                  >
                    <div className="h-32 bg-gradient-to-r from-violet-900/60 to-blue-900/60 relative overflow-hidden">
                      <img
                        src={q.coverImageUrl || resolveQuestionVisual(q.questions[0] || {}, q.subject, 0)}
                        alt={q.title}
                        className="w-full h-full object-cover opacity-70"
                      />
                      <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-xs font-bold">
                        <span className="bg-black/60 px-2.5 py-1 rounded-lg">{q.subject}</span>
                        <span className="bg-black/60 px-2.5 py-1 rounded-lg font-mono">
                          {q.questionsCount || q.questions.length} savol
                        </span>
                      </div>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <h3 className="text-base font-extrabold text-white">{q.title}</h3>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                          {q.description || 'Interaktiv viktorina'}
                        </p>
                        <div className="text-[11px] text-slate-500 mt-2">
                          Muallif: {q.creatorName} · {q.playsCount} marta o&apos;ynalgan
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => openQuizModePicker(q)}
                          className={`py-2 px-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer ${
                            browseHint === 'live' ? 'ring-2 ring-amber-300' : ''
                          }`}
                        >
                          Jonli Xona
                        </button>
                        <button
                          type="button"
                          onClick={() => startSoloQuiz(q, 'solo')}
                          className={`py-2 px-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer ${
                            browseHint === 'solo' ? 'ring-2 ring-emerald-300' : ''
                          }`}
                        >
                          Yakka
                        </button>
                        <button
                          type="button"
                          onClick={() => startSoloQuiz(q, 'bots')}
                          className={`py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer ${
                            browseHint === 'solo' ? 'ring-2 ring-emerald-300' : ''
                          }`}
                        >
                          AI Botlar
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>

            {/* Platform Tests Playable as KITEST QUIZ (Live Room, Solo, AI Bots) */}
            {tests.length > 0 && (
              <div className="pt-5 border-t border-white/15 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-black text-white">
                    Platformadagi Barcha Testlarni Quiz Qilib O&apos;ynash
                  </h3>
                  <span className="text-xs text-purple-200 font-mono">
                    Har bir o&apos;yin +10 ball beradi
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {tests
                    .filter((t) => {
                      const s = browseSearch.trim().toLowerCase();
                      if (!s) return true;
                      return (
                        t.title.toLowerCase().includes(s) ||
                        t.subject.toLowerCase().includes(s)
                      );
                    })
                    .map((t) => (
                      <div
                        key={t.id}
                        className="p-4 rounded-2xl bg-[#0e1429] border border-slate-800 flex flex-col justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-indigo-300">
                            <span>{t.subject}</span>
                            <span>{t.questions.length} savol</span>
                          </div>
                          <div className="text-sm font-extrabold text-white line-clamp-2">
                            {t.title}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => openTestModePicker(t)}
                            className="py-2 px-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                          >
                            Jonli Xona
                          </button>
                          <button
                            type="button"
                            onClick={() => startSoloQuiz(convertTestToQuizRecord(t), 'solo')}
                            className="py-2 px-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                          >
                            Yakka
                          </button>
                          <button
                            type="button"
                            onClick={() => startSoloQuiz(convertTestToQuizRecord(t), 'bots')}
                            className="py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                          >
                            AI Botlar
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. QUIZ CREATOR (5 QUESTION TYPES, TIMERS, IMAGES/VIDEO, PUBLIC/PRIVATE) */}
        {screen === 'create' && (
          <form onSubmit={handleSaveQuizGame} className="space-y-6 max-w-4xl mx-auto">
            {quizFormErr && (
              <div className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-400/50 text-xs text-rose-200 font-bold">
                {quizFormErr}
              </div>
            )}
            {quizFormMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-xs text-emerald-200 font-bold flex flex-wrap items-center justify-between gap-3">
                <span>{quizFormMsg}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setScreen('my_games')}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Mening O&apos;yinlarim
                  </button>
                  {editingQuizKey && (
                    <button
                      type="button"
                      onClick={() => void handleLaunchQuizRoom(editingQuizKey)}
                      className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Jonli Xona Ochish
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="p-6 rounded-3xl bg-[#0e1429] border border-indigo-500/30 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-black">
                    {editingQuizKey ? "Viktorinani Tahrirlash" : "Yangi Viktorina Yaratish"}
                  </h2>
                  {editingQuizKey && (
                    <button
                      type="button"
                      onClick={() => resetQuizCreator()}
                      className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 cursor-pointer"
                    >
                      + Yangi Boshlash
                    </button>
                  )}
                </div>
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qIsPublic}
                    onChange={(e) => setQIsPublic(e.target.checked)}
                    className="w-4 h-4 accent-violet-500"
                  />
                  <span>{qIsPublic ? 'Hammaga ochiq' : 'Maxfiy (faqat men)'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  placeholder="O'yin nomi *"
                  className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
                <input
                  type="text"
                  value={qSubject}
                  onChange={(e) => setQSubject(e.target.value)}
                  placeholder="Fan (masalan: Matematika)"
                  className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
                <input
                  type="text"
                  value={qTopic}
                  onChange={(e) => setQTopic(e.target.value)}
                  placeholder="Mavzu"
                  className="px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={qCoverUrl}
                    onChange={(e) => setQCoverUrl(e.target.value)}
                    placeholder="Muqova rasm URL (ixtiyoriy)"
                    className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                  />
                  <label className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadImageAsset(f, (url) => setQCoverUrl(url));
                      }}
                    />
                  </label>
                </div>
              </div>

              <textarea
                rows={2}
                value={qDesc}
                onChange={(e) => setQDesc(e.target.value)}
                placeholder="O'yin tavsifi..."
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white resize-none"
              />

              {/* AI Quiz Generator Studio */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-950/90 via-violet-950/80 to-slate-900 border border-violet-500/35 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-violet-200 uppercase tracking-wider">
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>KITESTAI Savol Generatori (1-bosishda Kahoot savollar)</span>
                  </div>
                  <span className="text-[11px] text-slate-300">
                    Oddiy, Ha/Yo&apos;q, Ko&apos;p tanlov va Ketma-ketlik
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    value={aiGenTopic}
                    onChange={(e) => setAiGenTopic(e.target.value)}
                    placeholder="Mavzu yozing (masalan: Nyuton qonunlari, Python sikllari)..."
                    className="sm:col-span-5 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                  <select
                    value={aiGenTypeMode}
                    onChange={(e) => setAiGenTypeMode(e.target.value)}
                    className="sm:col-span-3 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    <option value="mixed">Aralash (barcha turlar)</option>
                    <option value="multiple_choice">Faqat oddiy test</option>
                    <option value="true_false">Ha / Yo&apos;q</option>
                    <option value="multi_select">Ko&apos;p tanlov</option>
                    <option value="sequence">Ketma-ketlik</option>
                  </select>
                  <select
                    value={aiGenCount}
                    onChange={(e) => setAiGenCount(Number(e.target.value))}
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    {[3, 5, 8, 10, 12].map((n) => (
                      <option key={n} value={n}>
                        {n} savol
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={aiGenBusy}
                    onClick={() => void handleAiGenerateQuizQuestions()}
                    className="sm:col-span-2 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiGenBusy ? 'Yaratilmoqda...' : 'AI Yarat'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Questions List */}
            <div className="space-y-4">
              {qItems.map((item, qIdx) => {
                const qType = item.questionType || 'multiple_choice';
                const displayOpts =
                  qType === 'true_false'
                    ? [item.options[0] || "Ha (To'g'ri)", item.options[1] || "Yo'q (Noto'g'ri)"]
                    : [
                        item.options[0] || '',
                        item.options[1] || '',
                        item.options[2] || '',
                        item.options[3] || '',
                      ];
                return (
                  <div
                    key={item.id}
                    className="p-5 rounded-3xl bg-[#0e1429] border border-slate-800 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-black text-violet-300">
                        Savol #{qIdx + 1}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={qType}
                          onChange={(e) => {
                            const nextType = e.target.value as QuizQuestionType;
                            setQItems((prev) =>
                              prev.map((q, idx) => {
                                if (idx !== qIdx) return q;
                                if (nextType === 'true_false') {
                                  return {
                                    ...q,
                                    questionType: nextType,
                                    options: ["Ha (To'g'ri)", "Yo'q (Noto'g'ri)"],
                                    correctOptionIndex: q.correctOptionIndex === 1 ? 1 : 0,
                                  };
                                }
                                if (nextType === 'sequence') {
                                  const existingSeq = (q.sequenceItems || q.options || []).filter((s) =>
                                    String(s || '').trim()
                                  );
                                  const nextSeq =
                                    existingSeq.length >= 2
                                      ? existingSeq.slice(0, 6)
                                      : ['1-bosqich', '2-bosqich', '3-bosqich'];
                                  return {
                                    ...q,
                                    questionType: nextType,
                                    sequenceItems: nextSeq,
                                    options: nextSeq,
                                  };
                                }
                                const padded = [
                                  q.options[0] || '',
                                  q.options[1] || '',
                                  q.options[2] || '',
                                  q.options[3] || '',
                                ];
                                return {
                                  ...q,
                                  questionType: nextType,
                                  options: padded,
                                };
                              })
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        >
                          {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>

                        <select
                          value={item.timeLimitSec}
                          onChange={(e) =>
                            setQItems((p) =>
                              p.map((q, i) =>
                                i === qIdx ? { ...q, timeLimitSec: Number(e.target.value) } : q
                              )
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        >
                          {[10, 20, 30, 60].map((s) => (
                            <option key={s} value={s}>
                              {s} soniya
                            </option>
                          ))}
                        </select>

                        <select
                          value={item.points}
                          onChange={(e) =>
                            setQItems((p) =>
                              p.map((q, i) =>
                                i === qIdx ? { ...q, points: Number(e.target.value) } : q
                              )
                            )
                          }
                          className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                        >
                          {[500, 1000, 1500, 2000].map((pt) => (
                            <option key={pt} value={pt}>
                              {pt} ball
                            </option>
                          ))}
                        </select>

                        {qItems.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setQItems((p) => p.filter((_, i) => i !== qIdx))}
                            className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={item.text}
                      onChange={(e) =>
                        setQItems((p) =>
                          p.map((q, i) => (i === qIdx ? { ...q, text: e.target.value } : q))
                        )
                      }
                      placeholder="Savol matnini yozing *"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    />

                    {/* Media Attachments */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={item.imageUrl || ''}
                          onChange={(e) =>
                            setQItems((p) =>
                              p.map((q, i) => (i === qIdx ? { ...q, imageUrl: e.target.value } : q))
                            )
                          }
                          placeholder="Rasm URL (ixtiyoriy)"
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                        />
                        <label className="px-3 py-2 rounded-xl bg-slate-800 text-xs font-bold inline-flex items-center cursor-pointer">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                void handleUploadImageAsset(f, (url) =>
                                  setQItems((p) =>
                                    p.map((q, i) => (i === qIdx ? { ...q, imageUrl: url } : q))
                                  )
                                );
                              }
                            }}
                          />
                        </label>
                      </div>

                      <input
                        type="text"
                        value={item.videoUrl || ''}
                        onChange={(e) =>
                          setQItems((p) =>
                            p.map((q, i) => (i === qIdx ? { ...q, videoUrl: e.target.value } : q))
                          )
                        }
                        placeholder="Video URL (YouTube / MP4, ixtiyoriy)"
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                    </div>

                    {/* Options / Sequence Editor */}
                    {qType === 'sequence' ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>
                            To&apos;g&apos;ri ketma-ketlikda yozing (o&apos;yinda aralashtirib beriladi):
                          </span>
                          {(item.sequenceItems || item.options).length < 6 && (
                            <button
                              type="button"
                              onClick={() =>
                                setQItems((p) =>
                                  p.map((q, i) => {
                                    if (i !== qIdx) return q;
                                    const next = [...(q.sequenceItems || q.options), ''];
                                    return { ...q, sequenceItems: next, options: next };
                                  })
                                )
                              }
                              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-white cursor-pointer"
                            >
                              + Bosqich qo&apos;shish
                            </button>
                          )}
                        </div>
                        {(item.sequenceItems || item.options).map((seqVal, sIdx, arr) => (
                          <div key={sIdx} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={seqVal}
                              onChange={(e) =>
                                setQItems((p) =>
                                  p.map((q, i) => {
                                    if (i !== qIdx) return q;
                                    const next = [...(q.sequenceItems || q.options)];
                                    next[sIdx] = e.target.value;
                                    return { ...q, sequenceItems: next, options: next };
                                  })
                                )
                              }
                              placeholder={`${sIdx + 1}-element`}
                              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                            />
                            {arr.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setQItems((p) =>
                                    p.map((q, i) => {
                                      if (i !== qIdx) return q;
                                      const next = (q.sequenceItems || q.options).filter(
                                        (_, idx2) => idx2 !== sIdx
                                      );
                                      return { ...q, sequenceItems: next, options: next };
                                    })
                                  )
                                }
                                className="p-2 rounded-lg bg-slate-800 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {displayOpts.map((opt, oIdx) => {
                          const isChecked =
                            qType === 'multi_select'
                              ? (item.correctOptionIndices || []).includes(oIdx)
                              : item.correctOptionIndex === oIdx;
                          return (
                            <div
                              key={oIdx}
                              className={`flex items-center gap-2 p-2.5 rounded-xl border ${
                                isChecked
                                  ? 'border-emerald-500 bg-emerald-500/10'
                                  : 'border-slate-800 bg-slate-950'
                              }`}
                            >
                              <input
                                type={qType === 'multi_select' ? 'checkbox' : 'radio'}
                                name={`corr_${item.id}`}
                                checked={isChecked}
                                onChange={() =>
                                  setQItems((p) =>
                                    p.map((q, i) => {
                                      if (i !== qIdx) return q;
                                      if (qType === 'multi_select') {
                                        const cur = new Set(q.correctOptionIndices || []);
                                        if (cur.has(oIdx)) cur.delete(oIdx);
                                        else cur.add(oIdx);
                                        return {
                                          ...q,
                                          correctOptionIndices: Array.from(cur),
                                        };
                                      }
                                      return { ...q, correctOptionIndex: oIdx };
                                    })
                                  )
                                }
                                className="w-4 h-4 accent-emerald-500 cursor-pointer"
                              />
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) =>
                                  setQItems((p) =>
                                    p.map((q, i) => {
                                      if (i !== qIdx) return q;
                                      const base =
                                        qType === 'true_false'
                                          ? [q.options[0] || '', q.options[1] || '']
                                          : [
                                              q.options[0] || '',
                                              q.options[1] || '',
                                              q.options[2] || '',
                                              q.options[3] || '',
                                            ];
                                      base[oIdx] = e.target.value;
                                      return { ...q, options: base };
                                    })
                                  )
                                }
                                placeholder={`Variant ${oIdx + 1}${oIdx >= 2 ? ' (ixtiyoriy)' : ' *'}`}
                                className="flex-1 bg-transparent text-xs text-white focus:outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <input
                      type="text"
                      value={item.explanation || ''}
                      onChange={(e) =>
                        setQItems((p) =>
                          p.map((q, i) => (i === qIdx ? { ...q, explanation: e.target.value } : q))
                        )
                      }
                      placeholder="Javob izohi (ixtiyoriy — natija chiqqanda ko'rinadi)"
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs text-slate-300"
                    />
                  </div>
                );
              })}
            </div>

            {quizFormErr && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 font-bold">
                {quizFormErr}
              </div>
            )}
            {quizFormMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 font-bold flex items-center justify-between gap-3">
                <span>{quizFormMsg}</span>
                {editingQuizKey && (
                  <button
                    type="button"
                    onClick={() => void handleLaunchQuizRoom(editingQuizKey)}
                    className="px-4 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-bold cursor-pointer"
                  >
                    Jonli Xona Ochish
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  setQItems((p) => [
                    ...p,
                    {
                      id: `nq_${Date.now()}`,
                      questionType: 'multiple_choice',
                      text: '',
                      options: ['', '', '', ''],
                      correctOptionIndex: 0,
                      correctOptionIndices: [0],
                      sequenceItems: ['1-qadam', '2-qadam', '3-qadam'],
                      timeLimitSec: 20,
                      points: 1000,
                    },
                  ])
                }
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Yangi Savol Qo&apos;shish</span>
              </button>

              <button
                type="submit"
                disabled={savingQuiz}
                className="px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-black cursor-pointer disabled:opacity-50"
              >
                {savingQuiz ? 'Saqlanmoqda...' : 'Viktorinani Saqlash'}
              </button>
            </div>
          </form>
        )}

        {/* 4. STUDENT JOIN BY PIN + EDITABLE AVATAR (KAHOOT WHITE CARD) */}
        {screen === 'join_pin' && (
          <div className="max-w-md mx-auto py-8 space-y-6">
            {studentStep === 'pin' ? (
              <form
                onSubmit={handleVerifyPin}
                className="p-7 sm:p-8 rounded-3xl bg-white text-slate-900 space-y-5 text-center shadow-[0_10px_0_rgba(0,0,0,0.28)]"
              >
                <div className="w-16 h-16 rounded-2xl bg-[#46178f] text-white flex items-center justify-center mx-auto shadow-md">
                  <QrCode className="w-8 h-8" />
                </div>
                <div>
                  <h2 className="text-2xl font-black text-slate-900">KITEST QUIZ!</h2>
                  <p className="text-xs text-slate-600 mt-1 font-medium">
                    Account shart emas! Ustoz bergan Game PIN-kodni kiriting.
                  </p>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  value={joinPin}
                  onChange={(e) => setJoinPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Game PIN (482910)"
                  className="w-full py-4 px-4 rounded-xl bg-slate-100 border-2 border-slate-300 focus:border-[#46178f] focus:outline-none text-center text-2xl font-black font-mono tracking-[0.22em] text-slate-900 placeholder:text-slate-400 placeholder:text-base placeholder:tracking-normal"
                />

                {joinError && (
                  <div className="p-3 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold">
                    {joinError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={joinBusy}
                  className="w-full py-3.5 rounded-xl bg-[#333333] hover:bg-[#1f1f1f] border-b-[5px] border-black active:border-b-0 active:translate-y-1 text-white text-base font-black cursor-pointer transition-all"
                >
                  {joinBusy ? 'Tekshirilmoqda...' : 'Kirish!'}
                </button>

                {isGuestMode && (
                  <div className="pt-2 border-t border-slate-200 text-center">
                    <button
                      type="button"
                      onClick={onRequireLogin}
                      className="text-xs font-bold text-[#46178f] hover:underline cursor-pointer"
                    >
                      Ustoz / muallif sifatida xona ochish → Kirish
                    </button>
                  </div>
                )}
              </form>
            ) : (
              <form
                onSubmit={handleJoinLiveRoom}
                className="p-6 sm:p-8 rounded-3xl bg-white text-slate-900 space-y-5 shadow-[0_10px_0_rgba(0,0,0,0.28)]"
              >
                <div className="text-center">
                  <div className="text-xs font-mono font-bold text-[#46178f]">
                    PIN: {verifiedRoomMeta?.pin} · {verifiedRoomMeta?.questionsCount} savol
                  </div>
                  <h2 className="text-xl font-black mt-1 text-slate-900">{verifiedRoomMeta?.title}</h2>
                </div>

                {/* Live Avatar Preview */}
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="w-24 h-24 rounded-3xl flex items-center justify-center text-5xl relative shadow-xl"
                    style={{ backgroundColor: studentAvatar.bg }}
                  >
                    <span>{studentAvatar.emoji}</span>
                    {studentAvatar.accessory && (
                      <span className="absolute -top-3 -right-2 text-2xl">
                        {studentAvatar.accessory}
                      </span>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Ismingiz yoki taxallusingiz *"
                  className="w-full px-4 py-3 rounded-xl bg-slate-100 border-2 border-slate-300 focus:border-[#46178f] focus:outline-none text-sm text-slate-900 font-bold text-center"
                />

                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-600">Avatar tanlang:</div>
                  <div className="grid grid-cols-8 gap-1.5">
                    {AVATAR_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setStudentAvatar((a) => ({ ...a, emoji: em }))}
                        className={`py-2 rounded-xl text-xl cursor-pointer ${
                          studentAvatar.emoji === em
                            ? 'bg-[#46178f] text-white ring-2 ring-[#46178f]'
                            : 'bg-slate-100 hover:bg-slate-200'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2">
                    <div className="flex gap-1.5">
                      {AVATAR_COLORS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setStudentAvatar((a) => ({ ...a, bg: col }))}
                          className={`w-7 h-7 rounded-full cursor-pointer ${
                            studentAvatar.bg === col ? 'ring-2 ring-slate-900 scale-110' : ''
                          }`}
                          style={{ backgroundColor: col }}
                        />
                      ))}
                    </div>
                    <div className="flex gap-1">
                      {AVATAR_ACCESSORIES.map((acc, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => setStudentAvatar((a) => ({ ...a, accessory: acc }))}
                          className={`px-2 py-1 rounded-lg text-sm cursor-pointer ${
                            studentAvatar.accessory === acc
                              ? 'bg-[#46178f] text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {acc || '—'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {verifiedRoomMeta?.gameMode === 'team_battle' && (
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-bold text-slate-600">
                      Jamoa tanlang (Jamoalar Jangi rejimi):
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {QUIZ_TEAM_OPTIONS.map((tm) => (
                        <button
                          key={tm.id}
                          type="button"
                          onClick={() => setStudentTeam(tm.id)}
                          className={`p-2.5 rounded-xl text-xs font-black flex items-center gap-2 border-2 cursor-pointer transition-all ${
                            studentTeam === tm.id
                              ? 'text-white shadow-md scale-[1.02]'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-300'
                          }`}
                          style={
                            studentTeam === tm.id
                              ? { backgroundColor: tm.color, borderColor: '#0f172a' }
                              : undefined
                          }
                        >
                          <span className="text-base">{tm.emoji}</span>
                          <span className="truncate">{tm.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {joinError && (
                  <div className="p-3 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold">
                    {joinError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStudentStep('pin')}
                    className="px-4 py-3 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    Orqaga
                  </button>
                  <button
                    type="submit"
                    disabled={joinBusy}
                    className="flex-1 py-3 rounded-xl bg-[#26890C] hover:bg-[#20740a] border-b-[4px] border-[#185907] active:border-b-0 active:translate-y-0.5 text-white text-sm font-black cursor-pointer transition-all"
                  >
                    {joinBusy ? "Qo'shilmoqda..." : "O'yinga Qo'shilish!"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* 5. LIVE MULTIPLAYER ROOM (HOST & STUDENT) */}
        {screen === 'live_room' && activeRoom && (
          <div className="space-y-6">
            {/* Room Top Header */}
            <div className="p-5 rounded-3xl bg-[#0e1429] border border-indigo-500/30 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {qrDataUrl && roomRole === 'host' && activeRoom.status === 'lobby' && (
                  <img
                    src={qrDataUrl}
                    alt="QR Code"
                    className="w-20 h-20 rounded-xl bg-white p-1 shrink-0"
                  />
                )}
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-indigo-300">
                    <span>PIN: {activeRoom.pin}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeRoom.pin);
                        setCopiedPin(true);
                        setTimeout(() => setCopiedPin(false), 1500);
                      }}
                      className="text-sky-400 cursor-pointer"
                    >
                      {copiedPin ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <span>·</span>
                    <span>{activeRoom.participants.length} ishtirokchi</span>
                    <span>·</span>
                    <span className="text-amber-300 font-bold">
                      {LIVE_GAME_MODES.find(
                        (m) => m.id === (activeRoom.gameMode || activeRoom.settings?.gameMode || 'classic')
                      )?.emoji || '🏆'}{' '}
                      {LIVE_GAME_MODES.find(
                        (m) => m.id === (activeRoom.gameMode || activeRoom.settings?.gameMode || 'classic')
                      )?.shortLabel || 'Klassik'}
                    </span>
                  </div>
                  <h2 className="text-xl font-black">{activeRoom.title}</h2>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {roomRole === 'host' && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void handleRoomControl(activeRoom.isLocked ? 'unlock' : 'lock')
                      }
                      className="px-3.5 py-2 rounded-xl bg-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {activeRoom.isLocked ? (
                        <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>{activeRoom.isLocked ? 'Ochish' : 'Qulflash'}</span>
                    </button>

                    {activeRoom.status === 'lobby' && (
                      <>
                        {onOpenInviteModal && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenInviteModal({ defaultType: 'quiz', pin: activeRoom.pin })
                            }
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-md"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Onlaynlarni Chaqirish</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleRoomControl('add_bots')}
                          className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <KitestAiEmblemMark size={18} />
                          <span>Test botlar qo&apos;shish</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRoomControl('start')}
                          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 border-b-[3px] border-emerald-800 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Play className="w-4 h-4" />
                          <span>Boshlash</span>
                        </button>
                      </>
                    )}

                    {activeRoom.status === 'question' && (
                      <button
                        type="button"
                        onClick={() => void handleRoomControl('reveal')}
                        className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Natijani Ko&apos;rsatish
                      </button>
                    )}

                    {activeRoom.status === 'reveal' && (
                      <button
                        type="button"
                        onClick={() => void handleRoomControl('minigame')}
                        className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Star className="w-3.5 h-3.5" />
                        <span>Mini-O&apos;yin (+Bonus)</span>
                      </button>
                    )}

                    {(activeRoom.status === 'reveal' ||
                      activeRoom.status === 'question' ||
                      activeRoom.status === 'minigame') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRoomControl('next')}
                          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {activeRoom.currentQuestionIndex + 1 >= activeRoom.questionsCount
                            ? "Natijalar (Podium)"
                            : 'Keyingi Savol'}
                        </button>
                        {activeRoom.currentQuestionIndex + 1 < activeRoom.questionsCount && (
                          <button
                            type="button"
                            onClick={() => void handleRoomControl('finish')}
                            className="px-3.5 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Yakunlash
                          </button>
                        )}
                      </>
                    )}

                    {activeRoom.status === 'finished' && (
                      <button
                        type="button"
                        onClick={() => void handleRoomControl('restart')}
                        className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-black cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Qayta Boshlash
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setReportTarget({ roomPin: activeRoom.pin });
                    setReportModalOpen(true);
                  }}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  title="Shikoyat yuborish"
                >
                  <Flag className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Lobby Stage with Kahoot White PIN Banner */}
            {activeRoom.status === 'lobby' && (
              <div className="space-y-5">
                <div className="p-6 rounded-3xl bg-white text-slate-900 shadow-[0_8px_0_rgba(0,0,0,0.22)] flex flex-col sm:flex-row items-center justify-between gap-5">
                  <div className="text-center sm:text-left">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#46178f]">
                      O&apos;yinga qo&apos;shilish uchun Game PIN:
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeRoom.pin);
                        setCopiedPin(true);
                        setTimeout(() => setCopiedPin(false), 1500);
                      }}
                      className="text-4xl sm:text-5xl font-black font-mono tracking-[0.22em] text-slate-900 hover:text-[#46178f] transition-colors cursor-pointer mt-1"
                    >
                      {activeRoom.pin}
                    </button>
                    <div className="text-xs text-slate-500 mt-1">
                      {copiedPin ? 'PIN nusxalandi!' : 'Nusxalash uchun bosing · QR-kodni skanerlang'}
                    </div>
                  </div>
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="Lobby QR"
                      className="w-28 h-28 rounded-2xl border-2 border-slate-200 p-1 bg-white shrink-0"
                    />
                  )}
                </div>

                <div className="p-6 rounded-3xl bg-[#0e1429] border border-slate-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-extrabold">
                      Kutish Xonasi ({activeRoom.participants.length} o&apos;quvchi)
                    </h3>
                    {roomRole === 'student' && participantKey && (
                      <button
                        type="button"
                        onClick={async () => {
                          const nextEmoji =
                            AVATAR_EMOJIS[Math.floor(Math.random() * AVATAR_EMOJIS.length)];
                          const nextBg =
                            AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
                          const nextAv = { ...studentAvatar, emoji: nextEmoji, bg: nextBg };
                          setStudentAvatar(nextAv);
                          await fetch(
                            `/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/avatar`,
                            {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ participantKey, avatar: nextAv }),
                            }
                          );
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-violet-600 text-xs font-bold cursor-pointer"
                      >
                        Avatarni Almashtirish
                      </button>
                    )}
                  </div>

                  {activeRoom.participants.length === 0 ? (
                    <div className="py-8 text-center space-y-3">
                      <p className="text-sm text-slate-400">
                        Ishtirokchilar PIN-kod ({activeRoom.pin}) orqali qo&apos;shilishini kuting...
                      </p>
                      {roomRole === 'host' && (
                        <button
                          type="button"
                          onClick={() => void handleRoomControl('add_bots')}
                          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <KitestAiEmblemMark size={18} />
                          <span>Mashq uchun AI botlarni qo&apos;shish</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                      {activeRoom.participants.map((p) => {
                        const teamMeta = QUIZ_TEAM_OPTIONS.find((t) => t.id === (p.team || p.avatar?.team));
                        return (
                          <div
                            key={p.participantKey}
                            className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col items-center gap-2 relative"
                            style={teamMeta ? { borderColor: teamMeta.color } : undefined}
                          >
                            {roomRole === 'host' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRoomControl('kick', { participantKey: p.participantKey })
                                }
                                className="absolute top-1.5 right-1.5 text-slate-500 hover:text-rose-400 text-xs cursor-pointer"
                                title="Chiqarib yuborish"
                              >
                                ×
                              </button>
                            )}
                            <div
                              className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl relative"
                              style={{ backgroundColor: p.avatar?.bg || '#4F46E5' }}
                            >
                              <span>{p.avatar?.emoji || '🦊'}</span>
                              {p.avatar?.accessory && (
                                <span className="absolute -top-2 -right-1 text-sm">
                                  {p.avatar.accessory}
                                </span>
                              )}
                            </div>
                            <div className="text-xs font-bold truncate max-w-full">{p.name}</div>
                            {teamMeta && (
                              <div
                                className="text-[10px] font-bold truncate max-w-full"
                                style={{ color: teamMeta.color }}
                              >
                                {teamMeta.emoji} {teamMeta.name}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Team Battle Live Standings Preview in Lobby */}
                {(activeRoom.gameMode === 'team_battle' || activeRoom.settings?.gameMode === 'team_battle') &&
                  Array.isArray(activeRoom.teamLeaderboard) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {activeRoom.teamLeaderboard.map((tm) => (
                        <div
                          key={tm.id}
                          className="p-3.5 rounded-2xl border bg-[#0e1429] flex items-center justify-between gap-2"
                          style={{ borderColor: tm.color }}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black truncate" style={{ color: tm.color }}>
                              {tm.emoji} {tm.name}
                            </div>
                            <div className="text-[11px] text-slate-400">{tm.membersCount} o&apos;yinchi</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {/* 3-2-1 Authentic Kahoot Get Ready Splash */}
            {activeRoom.status === 'countdown' && (
              <div className="py-16 sm:py-24 text-center space-y-6 rounded-3xl bg-[#381272]/90 border border-white/15 shadow-2xl">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white text-[#46178f] text-xs font-black uppercase tracking-widest">
                  <span>Tayyorlaning!</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white px-4">
                  {activeRoom.title}
                </h3>
                <div className="relative w-32 h-32 mx-auto flex items-center justify-center">
                  <div className="absolute inset-0 rounded-3xl bg-white/15 rotate-12 animate-pulse" />
                  <motion.div
                    key={countdownNum}
                    initial={{ scale: 0.4, rotate: -15, opacity: 0 }}
                    animate={{ scale: 1.15, rotate: 0, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 16 }}
                    className="relative text-8xl font-black text-amber-300 font-mono drop-shadow-xl"
                  >
                    {countdownNum}
                  </motion.div>
                </div>
                <div className="flex items-center justify-center gap-3 text-xl opacity-80">
                  <span className="w-8 h-8 rounded-lg bg-[#E21B3C] flex items-center justify-center font-black">▲</span>
                  <span className="w-8 h-8 rounded-lg bg-[#1368CE] flex items-center justify-center font-black">◆</span>
                  <span className="w-8 h-8 rounded-lg bg-[#D89E00] flex items-center justify-center font-black">●</span>
                  <span className="w-8 h-8 rounded-lg bg-[#26890C] flex items-center justify-center font-black">■</span>
                </div>
              </div>
            )}

            {/* Active Question or Reveal (100% KAHOOT FULL-STAGE LAYOUT) */}
            {(activeRoom.status === 'question' || activeRoom.status === 'reveal') && currentLiveQ && (
              <div className="space-y-5">
                {/* Full-Width Crisp White Question Banner */}
                <div className="p-5 sm:p-8 rounded-3xl bg-white text-slate-900 shadow-[0_8px_0_rgba(0,0,0,0.22)] space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span className="px-3 py-1 rounded-lg bg-[#46178f]/10 text-[#46178f] font-extrabold">
                      {activeRoom.currentQuestionIndex + 1} / {activeRoom.questionsCount} ·{' '}
                      {QUESTION_TYPE_LABELS[currentLiveQ.questionType || 'multiple_choice']}
                    </span>
                    <div className="flex items-center gap-2">
                      {(activeRoom.gameMode === 'treasure' || activeRoom.settings?.gameMode === 'treasure') && (
                        <span className="px-3 py-1 rounded-lg bg-amber-400/25 text-amber-900 font-black">
                          💎 {activeRoom.treasureMultiplier || 2}x Sirli Xazina!
                        </span>
                      )}
                      {(activeRoom.gameMode === 'speed_blitz' || activeRoom.settings?.gameMode === 'speed_blitz') && (
                        <span className="px-3 py-1 rounded-lg bg-sky-100 text-sky-900 font-black">
                          ⚡ Tezkor Blits
                        </span>
                      )}
                      {(activeRoom.gameMode === 'survival' || activeRoom.settings?.gameMode === 'survival') &&
                        roomRole === 'student' && (
                          <span className="px-3 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-black">
                            🛡️{' '}
                            {(() => {
                              const me = activeRoom.participants.find(
                                (p) => p.participantKey === participantKey
                              );
                              const lv = me?.livesLeft ?? 3;
                              return '❤️'.repeat(lv) + '🖤'.repeat(Math.max(0, 3 - lv));
                            })()}
                          </span>
                        )}
                      <span className="px-3 py-1 rounded-lg bg-amber-100 text-amber-900 font-black">
                        {currentLiveQ.points} ball
                      </span>
                    </div>
                  </div>

                  <h3 className="text-xl sm:text-3xl font-black text-center text-slate-900 leading-snug">
                    {currentLiveQ.text}
                  </h3>

                  {/* Kahoot 3-Column Arena: Left Circular Timer · Center Media · Right Live Answers Counter */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-1">
                    <div className="md:col-span-3 flex flex-col items-center justify-center">
                      <div
                        className={`w-20 h-20 rounded-full font-black text-3xl flex items-center justify-center tabular-nums shadow-lg transition-transform ${
                          activeRoom.status === 'reveal'
                            ? 'bg-slate-200 text-slate-600'
                            : timeLeft <= 5
                            ? 'bg-[#E21B3C] text-white scale-110 animate-pulse'
                            : 'bg-[#46178f] text-white'
                        }`}
                      >
                        {activeRoom.status === 'reveal' ? '0' : timeLeft}
                      </div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1.5">
                        Soniya
                      </span>
                    </div>

                    <div className="md:col-span-6 flex items-center justify-center">
                      {(() => {
                        const vid = getEmbedVideoUrl(currentLiveQ.videoUrl);
                        if (vid) {
                          return vid.kind === 'iframe' ? (
                            <div className="w-full max-w-md aspect-video rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
                              <iframe
                                src={vid.src}
                                title="Savol videosi"
                                className="w-full h-full"
                                allowFullScreen
                              />
                            </div>
                          ) : (
                            <video
                              src={vid.src}
                              controls
                              className="max-h-56 mx-auto rounded-2xl border border-slate-200"
                            />
                          );
                        }
                        if (currentLiveQ.imageUrl || currentLiveQ.questionType === 'image_quiz') {
                          return (
                            <img
                              src={resolveQuestionVisual(
                                currentLiveQ,
                                activeRoom.subject,
                                activeRoom.currentQuestionIndex
                              )}
                              alt="Savol rasmi"
                              className="max-h-56 mx-auto rounded-2xl object-cover border border-slate-200 shadow-sm"
                            />
                          );
                        }
                        return (
                          <div className="px-6 py-4 rounded-2xl bg-[#46178f]/5 border border-[#46178f]/15 text-center">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-[#46178f]">
                              {activeRoom.subject}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              Tezkor va to&apos;g&apos;ri javob ko&apos;proq ball beradi!
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="md:col-span-3 flex flex-col items-center justify-center">
                      <div className="px-5 py-3 rounded-2xl bg-[#46178f]/10 border border-[#46178f]/20 text-center">
                        <div className="text-2xl font-black font-mono tabular-nums text-[#46178f]">
                          {activeRoom.answeredCount}
                        </div>
                        <div className="text-[11px] font-bold text-slate-600">
                          / {activeRoom.participants.length} Javoblar
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Question Answer Controls */}
                {activeRoom.status === 'question' && (
                  <>
                    {roomRole === 'student' &&
                    (answerFeedback ||
                      activeRoom.participants.some(
                        (p) => p.participantKey === participantKey && p.answeredCurrent
                      )) ? (
                      <div className="p-8 sm:p-10 rounded-3xl bg-[#381272] border-2 border-white/20 text-center space-y-3 shadow-2xl">
                        <div className="flex justify-center">
                          <KitestAnimatedRibbonEmblem size={68} />
                        </div>
                        <div className="text-2xl font-black text-white">
                          Javobingiz yuborildi!
                        </div>
                        <p className="text-xs sm:text-sm text-purple-200 font-medium">
                          Daho bo&apos;ldingizmi? Boshqa o&apos;yinchilarni kuting ({activeRoom.answeredCount} /{' '}
                          {activeRoom.participants.length})...
                        </p>
                      </div>
                    ) : currentLiveQ.questionType === 'sequence' ? (
                      <div className="space-y-3 max-w-2xl mx-auto">
                        {sequenceOrder.map((val, idx) => (
                          <div
                            key={`${val}_${idx}`}
                            className="p-3.5 rounded-2xl bg-[#0e1429] border border-slate-700 flex items-center justify-between gap-3"
                          >
                            <span className="text-sm font-bold">
                              {idx + 1}. {val}
                            </span>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                disabled={idx === 0 || Boolean(answerFeedback)}
                                onClick={() => {
                                  const next = [...sequenceOrder];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  setSequenceOrder(next);
                                }}
                                className="p-1.5 rounded-lg bg-slate-800 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === sequenceOrder.length - 1 || Boolean(answerFeedback)}
                                onClick={() => {
                                  const next = [...sequenceOrder];
                                  [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                  setSequenceOrder(next);
                                }}
                                className="p-1.5 rounded-lg bg-slate-800 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        {roomRole === 'student' && !answerFeedback && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleStudentSubmitAnswer({ orderedItems: sequenceOrder })
                            }
                            className="w-full py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-500 font-black cursor-pointer"
                          >
                            Ketma-ketlikni Tasdiqlash
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {currentLiveQ.options.map((opt, idx) => {
                            const style = KAHOOT_OPTIONS_STYLE[idx % 4];
                            const isMulti = currentLiveQ.questionType === 'multi_select';
                            const selected = selectedMultiIndices.includes(idx);
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={roomRole === 'host' || Boolean(answerFeedback)}
                                onClick={() => {
                                  if (isMulti) {
                                    setSelectedMultiIndices((prev) =>
                                      prev.includes(idx)
                                        ? prev.filter((x) => x !== idx)
                                        : [...prev, idx]
                                    );
                                  } else {
                                    void handleStudentSubmitAnswer({ optionIndex: idx });
                                  }
                                }}
                                className={`min-h-[104px] sm:min-h-[120px] p-5 rounded-2xl ${style.bg} border-b-[7px] text-white font-black text-left flex items-center justify-between gap-4 shadow-xl transition-all active:translate-y-1 active:border-b-[2px] cursor-pointer disabled:opacity-80 ${
                                  selected ? 'ring-4 ring-white' : ''
                                }`}
                              >
                                <span className="flex items-center gap-4 text-base sm:text-xl">
                                  <span className="w-12 h-12 rounded-xl bg-black/20 flex items-center justify-center text-2xl shrink-0">
                                    {style.shape}
                                  </span>
                                  <span>{opt}</span>
                                </span>
                                {isMulti && selected && <CheckCircle2 className="w-6 h-6 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                        {currentLiveQ.questionType === 'multi_select' &&
                          roomRole === 'student' &&
                          !answerFeedback && (
                            <button
                              type="button"
                              disabled={selectedMultiIndices.length === 0}
                              onClick={() =>
                                void handleStudentSubmitAnswer({
                                  selectedIndices: selectedMultiIndices,
                                })
                              }
                              className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 font-black cursor-pointer disabled:opacity-40"
                            >
                              Tanlangan Javoblarni Yuborish
                            </button>
                          )}
                      </div>
                    )}
                  </>
                )}

                {/* KAHOOT REVEAL STAGE: STUDENT GREEN/RED FEEDBACK + VERTICAL BAR CHART */}
                {activeRoom.status === 'reveal' && (
                  <div className="space-y-4">
                    {roomRole === 'student' && (
                      <div
                        className={`p-6 rounded-3xl text-center space-y-2 shadow-[0_8px_0_rgba(0,0,0,0.2)] ${
                          answerFeedback?.isCorrect
                            ? 'bg-[#26890C] text-white'
                            : 'bg-[#E21B3C] text-white'
                        }`}
                      >
                        <div className="text-2xl sm:text-3xl font-black">
                          {answerFeedback?.isCorrect
                            ? `To'g'ri! +${answerFeedback.pointsEarned} ball`
                            : answerFeedback
                            ? "Noto'g'ri javob!"
                            : 'Vaqt tugadi!'}
                        </div>
                        {(() => {
                          const me = activeRoom.participants.find(
                            (p) => p.participantKey === participantKey
                          );
                          if (!me) return null;
                          return (
                            <div className="text-xs font-mono font-bold opacity-95">
                              Jami ball: {me.score} · Seriya: {me.streak}x
                            </div>
                          );
                        })()}
                        {currentLiveQ.explanation && (
                          <p className="text-xs opacity-90 max-w-xl mx-auto">
                            {currentLiveQ.explanation}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Kahoot Vertical Bar Chart */}
                    {currentLiveQ.questionType === 'sequence' ? (
                      <div className="p-5 rounded-3xl bg-white text-slate-900 shadow-[0_6px_0_rgba(0,0,0,0.2)] space-y-2">
                        <div className="text-xs font-black uppercase text-emerald-700">
                          To&apos;g&apos;ri ketma-ketlik:
                        </div>
                        {(currentLiveQ.sequenceItems?.length
                          ? currentLiveQ.sequenceItems
                          : currentLiveQ.options
                        ).map((it, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-bold text-emerald-950"
                          >
                            {idx + 1}. {it}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-6 rounded-3xl bg-white text-slate-900 shadow-[0_6px_0_rgba(0,0,0,0.2)] space-y-5">
                        {(() => {
                          const counts = activeRoom.optionCounts || [];
                          const maxVal = Math.max(1, ...counts);
                          const correctSet = new Set(
                            currentLiveQ.questionType === 'multi_select' &&
                            Array.isArray(currentLiveQ.correctOptionIndices)
                              ? currentLiveQ.correctOptionIndices
                              : [currentLiveQ.correctOptionIndex]
                          );
                          return (
                            <>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end h-44 pt-4">
                                {currentLiveQ.options.map((opt, idx) => {
                                  const st = KAHOOT_OPTIONS_STYLE[idx % 4];
                                  const count = counts[idx] || 0;
                                  const pct = Math.max(12, Math.round((count / maxVal) * 100));
                                  const isCorr = correctSet.has(idx);
                                  return (
                                    <div
                                      key={idx}
                                      className="h-full flex flex-col justify-end items-center gap-1.5"
                                    >
                                      <div className="text-sm font-black font-mono tabular-nums text-slate-800 flex items-center gap-1">
                                        <span>{count}</span>
                                        {isCorr && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                                      </div>
                                      <motion.div
                                        initial={{ height: '10%' }}
                                        animate={{ height: `${pct}%` }}
                                        transition={{ duration: 0.45, ease: 'easeOut' }}
                                        className={`w-full rounded-t-xl ${st.bg} flex items-end justify-center pb-2 text-white font-black ${
                                          !isCorr ? 'opacity-45' : 'ring-4 ring-emerald-400'
                                        }`}
                                      >
                                        <span className="text-lg">{st.shape}</span>
                                      </motion.div>
                                      <div
                                        className={`text-xs text-center font-bold line-clamp-2 ${
                                          isCorr ? 'text-emerald-700' : 'text-slate-500'
                                        }`}
                                      >
                                        {opt}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              {currentLiveQ.explanation && (
                                <div className="p-3 rounded-xl bg-slate-100 text-xs text-slate-700 font-medium text-center">
                                  Izoh: {currentLiveQ.explanation}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {/* Team Battle Standings */}
                {(activeRoom.gameMode === 'team_battle' || activeRoom.settings?.gameMode === 'team_battle') &&
                  Array.isArray(activeRoom.teamLeaderboard) &&
                  activeRoom.teamLeaderboard.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {activeRoom.teamLeaderboard.map((tm, tIdx) => (
                        <div
                          key={tm.id}
                          className="p-3.5 rounded-2xl bg-[#0e1429] border flex items-center justify-between gap-2"
                          style={{ borderColor: tm.color }}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-black truncate" style={{ color: tm.color }}>
                              #{tIdx + 1} {tm.emoji} {tm.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {tm.membersCount} o&apos;yinchi
                            </div>
                          </div>
                          <div className="text-sm font-mono font-black text-amber-300 tabular-nums">
                            {tm.totalScore}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                {/* Top 5 Live Standings */}
                {activeRoom.top5 && activeRoom.top5.length > 0 && (
                  <div className="p-4 rounded-2xl bg-[#0e1429] border border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-amber-300 uppercase">
                      Top-5 Reyting ({activeRoom.answeredCount} / {activeRoom.participants.length} javob berdi)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                      {activeRoom.top5.map((p, i) => (
                        <div
                          key={p.participantKey}
                          className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs gap-1"
                        >
                          <span className="truncate font-bold">
                            #{i + 1} {p.avatar?.emoji} {p.name}
                            {(activeRoom.gameMode === 'survival' || activeRoom.settings?.gameMode === 'survival') &&
                              ` · ${'❤️'.repeat(p.livesLeft ?? 3)}`}
                          </span>
                          <span className="font-mono font-black text-amber-400 tabular-nums shrink-0">
                            {p.score}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Bonus Mini-Game Round */}
            {activeRoom.status === 'minigame' && (
              <div className="p-6 sm:p-8 rounded-3xl bg-white text-slate-900 shadow-[0_8px_0_rgba(0,0,0,0.22)] space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-black uppercase text-[#46178f]">
                      Bonus Mini-O&apos;yin!
                    </div>
                    <h3 className="text-xl font-black">
                      Yulduzlarni tez bosing (+50 ball har biri, max 350)
                    </h3>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-2xl font-black text-[#46178f] tabular-nums">
                      {miniGameTimeLeft}s
                    </div>
                    {roomRole === 'student' && (
                      <div className="text-xs font-bold text-emerald-700">
                        +{miniGameScore} ball
                      </div>
                    )}
                  </div>
                </div>

                {roomRole === 'student' ? (
                  <div className="relative h-64 rounded-2xl bg-gradient-to-br from-[#25076b] to-[#46178f] overflow-hidden select-none">
                    {miniGameTimeLeft > 0 ? (
                      miniGameStars.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            playLiteChime('correct', soundOn);
                            setMiniGameScore((prev) => Math.min(350, prev + 50));
                            setMiniGameStars((prev) =>
                              prev.map((item) =>
                                item.id === st.id
                                  ? {
                                      ...item,
                                      x: 10 + Math.floor(Math.random() * 80),
                                      y: 12 + Math.floor(Math.random() * 72),
                                    }
                                  : item
                              )
                            );
                          }}
                          style={{ left: `${st.x}%`, top: `${st.y}%` }}
                          className="absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-90"
                        >
                          <Star className="w-6 h-6 fill-current" />
                        </button>
                      ))
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-white space-y-2">
                        <Trophy className="w-10 h-10 text-amber-400" />
                        <div className="text-xl font-black">
                          Mini-o&apos;yin tugadi! +{miniGameScore} bonus ball qo&apos;shildi
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-6 rounded-2xl bg-slate-100 text-center space-y-3">
                    <p className="text-sm font-bold text-slate-700">
                      O&apos;quvchilar bonus yulduzlarni to&apos;plamoqda... Tayyor bo&apos;lgach keyingi
                      savolga o&apos;ting.
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleRoomControl('next')}
                      className="px-6 py-3 rounded-xl bg-[#46178f] hover:bg-[#381075] text-white text-sm font-black cursor-pointer"
                    >
                      Keyingi Savolga O&apos;tish
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Finished Animated 3-Step Kahoot Podium (2nd - 1st - 3rd) */}
            {activeRoom.status === 'finished' && (
              <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-b from-[#1a1345] to-[#0b1024] border border-amber-500/40 space-y-6 text-center">
                <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
                <h2 className="text-2xl sm:text-3xl font-black">G&apos;oliblar Podiumi</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto items-end pt-4">
                  {[1, 0, 2].map((rankIdx) => {
                    const p = activeRoom.participants[rankIdx];
                    if (!p) return <div key={rankIdx} className="hidden sm:block" />;
                    const heightClass =
                      rankIdx === 0 ? 'sm:min-h-[210px]' : rankIdx === 1 ? 'sm:min-h-[170px]' : 'sm:min-h-[145px]';
                    const cardTheme =
                      rankIdx === 0
                        ? 'bg-amber-500/25 border-amber-400 order-1 sm:order-none'
                        : rankIdx === 1
                        ? 'bg-slate-400/15 border-slate-300 order-2 sm:order-none'
                        : 'bg-orange-600/20 border-orange-400 order-3 sm:order-none';
                    return (
                      <motion.div
                        key={p.participantKey}
                        initial={{ y: 35, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ delay: rankIdx === 2 ? 0.1 : rankIdx === 1 ? 0.35 : 0.65 }}
                        className={`p-5 rounded-2xl border flex flex-col justify-between ${heightClass} ${cardTheme}`}
                      >
                        <div>
                          {rankIdx === 0 && <Crown className="w-7 h-7 text-amber-300 mx-auto mb-1" />}
                          <div className="text-3xl mb-1">
                            {rankIdx === 0 ? '🥇' : rankIdx === 1 ? '🥈' : '🥉'}
                          </div>
                          <div className="text-3xl mb-1">{p.avatar?.emoji || '🦊'}</div>
                          <div className="text-base font-black">{p.name}</div>
                        </div>
                        <div className="text-lg font-mono font-black text-amber-300 tabular-nums mt-2">
                          {p.score} ball
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
                {activeRoom.participants.length > 0 && (
                  <div className="max-w-xl mx-auto space-y-2 text-xs text-left">
                    <div className="text-purple-200 font-bold uppercase tracking-wider text-center">
                      To&apos;liq Reyting Jadvali ({activeRoom.participants.length} ishtirokchi)
                    </div>
                    {activeRoom.participants.map((p, idx) => (
                      <div
                        key={p.participantKey}
                        className={`p-3 rounded-xl border flex items-center justify-between ${
                          p.participantKey === participantKey
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-200'
                        }`}
                      >
                        <span className="font-bold">
                          {idx + 1}-o&apos;rin · {p.avatar?.emoji} {p.name}
                          {p.participantKey === participantKey ? ' (Siz)' : ''}
                        </span>
                        <span className="font-mono font-black text-amber-300">{p.score} ball</span>
                      </div>
                    ))}
                  </div>
                )}

                {currentUser && !currentUser.isIncognito && (
                  <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-xs font-black">
                    <Award className="w-4 h-4" />
                    <span>+10 ball umumiy hisobingizga qo&apos;shildi!</span>
                  </div>
                )}

                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => startBonusGame(activeRoom.title)}
                    className="px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 border-b-[4px] border-amber-600 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-4 h-4 fill-current" />
                    <span>Bonus O&apos;yin (+10 Ball)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 6. SOLO & BOTS ARENA (100% KAHOOT STAGE, 3-2-1, FEEDBACK & PODIUM) */}
        {screen === 'solo_play' && soloQuiz && (
          <div className="max-w-4xl mx-auto space-y-6">
            {soloResult ? (
              <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-b from-[#2b0d61] to-[#140736] border-2 border-amber-400/50 space-y-6 shadow-2xl">
                <div className="text-center space-y-2">
                  <Trophy className="w-14 h-14 text-amber-400 mx-auto drop-shadow" />
                  <h2 className="text-2xl sm:text-3xl font-black text-white">G&apos;oliblar Podiumi</h2>
                  <p className="text-sm text-purple-200">
                    Ball: <strong className="text-amber-300 font-mono">{soloResult.score}</strong> · To&apos;g&apos;ri:{' '}
                    <strong className="text-emerald-300 font-mono">
                      {soloResult.correctCount}/{soloResult.totalQuestions}
                    </strong>{' '}
                    ({soloResult.accuracyPct}%) · Vaqt: {soloResult.durationSec}s
                    {soloResult.userRank ? ` · O'rningiz: ${soloResult.userRank}-o'rin` : ''}
                  </p>
                  {soloResult.rewardPoints > 0 && (
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-black">
                      <Award className="w-4 h-4" />
                      <span>+{soloResult.rewardPoints} ball umumiy hisobingizga qo&apos;shildi!</span>
                    </div>
                  )}
                </div>

                {/* Animated 3-Step Kahoot Podium */}
                {Array.isArray(soloResult.standings) && soloResult.standings.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto items-end pt-3">
                    {[1, 0, 2].map((rankIdx) => {
                      const st = soloResult.standings[rankIdx];
                      if (!st) return <div key={rankIdx} className="hidden sm:block" />;
                      const heightClass =
                        rankIdx === 0 ? 'sm:min-h-[205px]' : rankIdx === 1 ? 'sm:min-h-[165px]' : 'sm:min-h-[140px]';
                      const cardTheme =
                        rankIdx === 0
                          ? 'bg-amber-500/25 border-amber-400 order-1 sm:order-none'
                          : rankIdx === 1
                          ? 'bg-slate-400/15 border-slate-300 order-2 sm:order-none'
                          : 'bg-orange-600/20 border-orange-400 order-3 sm:order-none';
                      return (
                        <motion.div
                          key={`${st.name}_${rankIdx}`}
                          initial={{ y: 36, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ delay: rankIdx === 2 ? 0.1 : rankIdx === 1 ? 0.35 : 0.65 }}
                          className={`p-5 rounded-2xl border-2 flex flex-col justify-between text-center ${heightClass} ${cardTheme}`}
                        >
                          <div>
                            {rankIdx === 0 && <Crown className="w-7 h-7 text-amber-300 mx-auto mb-1" />}
                            <div className="text-3xl mb-1">
                              {rankIdx === 0 ? '🥇' : rankIdx === 1 ? '🥈' : '🥉'}
                            </div>
                            <div className="text-3xl mb-1">{st.avatarEmoji || '🦊'}</div>
                            <div className="text-base font-black text-white">
                              {st.name} {st.isUser ? '(Siz)' : ''}
                            </div>
                          </div>
                          <div className="text-lg font-mono font-black text-amber-300 tabular-nums mt-2">
                            {st.score} ball
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}

                {Array.isArray(soloResult.standings) && soloResult.standings.length > 1 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase text-purple-200">
                      Barcha Ishtirokchilar O&apos;rinlari
                    </div>
                    {soloResult.standings.map((st: any, idx: number) => (
                      <div
                        key={`${st.name}_row_${idx}`}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                          st.isUser
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : 'bg-slate-900/70 border-slate-800 text-slate-200'
                        }`}
                      >
                        <span className="font-bold">
                          {idx + 1}-o&apos;rin · {st.avatarEmoji || '🦊'} {st.name}
                          {st.isUser ? ' (Siz)' : ''}
                        </span>
                        <span className="font-mono font-black text-amber-300">
                          {st.score} ball ({st.accuracyPct}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase text-purple-200">
                    Savollar Tahlili
                  </div>
                  {(soloResult.breakdown || []).map((b: any, i: number) => (
                    <div
                      key={i}
                      className={`p-3.5 rounded-xl border text-xs ${
                        b.isCorrect
                          ? 'bg-emerald-500/15 border-emerald-400/40'
                          : 'bg-rose-500/15 border-rose-400/40'
                      }`}
                    >
                      <div className="font-bold text-white">
                        {i + 1}. {b.text}
                      </div>
                      {b.explanation && <div className="text-purple-200 mt-1">{b.explanation}</div>}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => startBonusGame(soloQuiz.title)}
                    className="px-6 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 border-b-[4px] border-amber-600 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-4 h-4 fill-current" />
                    <span>Kahoot Bonus O&apos;yin (+10 Ball)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startSoloQuiz(soloQuiz, soloMode, soloTournamentId)}
                    className="px-6 py-3 rounded-xl bg-[#26890C] hover:bg-[#20740a] border-b-[4px] border-[#185907] text-white text-xs font-black cursor-pointer"
                  >
                    Qayta O&apos;ynash
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen('hub')}
                    className="px-6 py-3 rounded-xl bg-white text-[#46178f] text-xs font-black cursor-pointer"
                  >
                    Bosh Sahifa
                  </button>
                </div>
              </div>
            ) : soloCountdown > 0 ? (
              <div className="py-20 text-center space-y-6 rounded-3xl bg-[#381272]/90 border border-white/15 shadow-2xl">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white text-[#46178f] text-xs font-black uppercase tracking-widest">
                  <span>Tayyorlaning!</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white px-4">
                  {soloQuiz.title}
                </h3>
                <motion.div
                  key={soloCountdown}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1.15, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 16 }}
                  className="text-8xl font-black text-amber-300 font-mono"
                >
                  {soloCountdown}
                </motion.div>
                <div className="flex items-center justify-center gap-3 text-xl opacity-80">
                  <span className="w-8 h-8 rounded-lg bg-[#E21B3C] flex items-center justify-center font-black">▲</span>
                  <span className="w-8 h-8 rounded-lg bg-[#1368CE] flex items-center justify-center font-black">◆</span>
                  <span className="w-8 h-8 rounded-lg bg-[#D89E00] flex items-center justify-center font-black">●</span>
                  <span className="w-8 h-8 rounded-lg bg-[#26890C] flex items-center justify-center font-black">■</span>
                </div>
              </div>
            ) : (
              (() => {
                const q = soloQuiz.questions[soloQIdx];
                if (!q) return null;
                return (
                  <div className="space-y-5">
                    <div className="p-6 sm:p-8 rounded-3xl bg-white text-slate-900 shadow-[0_8px_0_rgba(0,0,0,0.22)] space-y-5">
                      <div className="flex items-center justify-between gap-2 text-xs font-mono">
                        <span className="px-3 py-1 rounded-lg bg-[#46178f]/10 text-[#46178f] font-extrabold">
                          {soloQuiz.title} · {soloQIdx + 1}/{soloQuiz.questions.length}
                        </span>
                        <div className="flex items-center gap-2">
                          {soloStreak > 0 && (
                            <span className="px-2.5 py-1 rounded-lg bg-orange-100 text-orange-700 font-black">
                              🔥 {soloStreak}x Seriya
                            </span>
                          )}
                          <span className="px-3 py-1 rounded-lg bg-amber-100 text-amber-900 font-black">
                            {soloScoreTotal} ball
                          </span>
                        </div>
                      </div>

                      <h3 className="text-xl sm:text-3xl font-black text-center text-slate-900 leading-snug">
                        {q.text}
                      </h3>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                        <div className="md:col-span-3 flex flex-col items-center">
                          <span
                            className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full font-black text-2xl sm:text-3xl flex items-center justify-center tabular-nums shadow-lg transition-transform ${
                              soloTimeLeft <= 5
                                ? 'bg-[#E21B3C] text-white scale-110 animate-pulse'
                                : 'bg-[#46178f] text-white'
                            }`}
                          >
                            {soloTimeLeft}
                          </span>
                        </div>
                        <div className="md:col-span-6 flex items-center justify-center">
                          {(q.imageUrl || q.questionType === 'image_quiz') ? (
                            <img
                              src={resolveQuestionVisual(q, soloQuiz.subject, soloQIdx)}
                              alt="Savol"
                              className="max-h-52 mx-auto rounded-2xl object-cover border border-slate-200 shadow-sm"
                            />
                          ) : (
                            <div className="px-5 py-3 rounded-2xl bg-[#46178f]/5 border border-[#46178f]/15 text-center">
                              <div className="text-xs font-extrabold uppercase text-[#46178f]">
                                {soloQuiz.subject}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                +{q.points} ballgacha · Tezroq javob bering
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="md:col-span-3 flex flex-col items-center">
                          <div className="px-4 py-2.5 rounded-2xl bg-[#46178f]/10 text-center">
                            <div className="text-lg font-black font-mono text-[#46178f]">
                              {soloQIdx + 1}/{soloQuiz.questions.length}
                            </div>
                            <div className="text-[10px] font-bold text-slate-600 uppercase">
                              {soloMode === 'bots' ? 'AI Botlar bilan' : 'Yakka tartibda'}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {soloStepFeedback ? (
                      <motion.div
                        initial={{ scale: 0.94, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className={`p-7 sm:p-8 rounded-3xl text-center space-y-3 shadow-[0_8px_0_rgba(0,0,0,0.22)] ${
                          soloStepFeedback.isCorrect
                            ? 'bg-[#26890C] text-white'
                            : 'bg-[#E21B3C] text-white'
                        }`}
                      >
                        <div className="flex justify-center">
                          {soloStepFeedback.isCorrect ? (
                            <CheckCircle2 className="w-12 h-12 text-white" />
                          ) : (
                            <XCircle className="w-12 h-12 text-white" />
                          )}
                        </div>
                        <div className="text-2xl sm:text-3xl font-black">
                          {soloStepFeedback.isCorrect
                            ? `To'g'ri! +${soloStepFeedback.pointsEarned} ball`
                            : "Noto'g'ri javob!"}
                        </div>
                        <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-black/25 text-xs font-mono font-bold">
                          <span>Jami: {soloStepFeedback.totalScore} ball</span>
                          {soloStepFeedback.streak > 0 && (
                            <span>· 🔥 {soloStepFeedback.streak}x Seriya</span>
                          )}
                        </div>
                        {!soloStepFeedback.isCorrect && soloStepFeedback.correctText && (
                          <div className="text-xs sm:text-sm font-bold opacity-95">
                            To&apos;g&apos;ri javob: {soloStepFeedback.correctText}
                          </div>
                        )}
                        {soloStepFeedback.explanation && (
                          <p className="text-xs opacity-90 max-w-xl mx-auto">
                            {soloStepFeedback.explanation}
                          </p>
                        )}
                      </motion.div>
                    ) : q.questionType === 'sequence' ? (
                      <div className="space-y-2.5">
                        {soloSeqSel.map((val, idx) => (
                          <div
                            key={`${val}_${idx}`}
                            className="p-3.5 rounded-2xl bg-[#0e1429] border border-slate-700 flex items-center justify-between"
                          >
                            <span className="font-bold text-sm">
                              {idx + 1}. {val}
                            </span>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => {
                                  const next = [...soloSeqSel];
                                  [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                  setSoloSeqSel(next);
                                }}
                                className="p-1.5 rounded bg-slate-800 cursor-pointer"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === soloSeqSel.length - 1}
                                onClick={() => {
                                  const next = [...soloSeqSel];
                                  [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                  setSoloSeqSel(next);
                                }}
                                className="p-1.5 rounded bg-slate-800 cursor-pointer"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => void advanceSoloQuestion({ orderedItems: soloSeqSel })}
                          className="w-full py-3.5 rounded-2xl bg-violet-600 text-white font-black cursor-pointer"
                        >
                          Keyingi Savol
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {q.options.map((opt, idx) => {
                            const st = KAHOOT_OPTIONS_STYLE[idx % 4];
                            const isMulti = q.questionType === 'multi_select';
                            const sel = soloMultiSel.includes(idx);
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  if (isMulti) {
                                    setSoloMultiSel((p) =>
                                      p.includes(idx) ? p.filter((x) => x !== idx) : [...p, idx]
                                    );
                                  } else {
                                    void advanceSoloQuestion({ optionIndex: idx });
                                  }
                                }}
                                className={`min-h-[104px] sm:min-h-[120px] p-5 rounded-2xl ${st.bg} border-b-[7px] text-white font-black text-left flex items-center justify-between gap-4 shadow-xl transition-all active:translate-y-1 active:border-b-[2px] cursor-pointer ${
                                  sel ? 'ring-4 ring-white' : ''
                                }`}
                              >
                                <span className="flex items-center gap-4 text-base sm:text-xl">
                                  <span className="w-12 h-12 rounded-xl bg-black/20 flex items-center justify-center text-2xl shrink-0">
                                    {st.shape}
                                  </span>
                                  <span>{opt}</span>
                                </span>
                                {isMulti && sel && <CheckCircle2 className="w-6 h-6 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                        {q.questionType === 'multi_select' && (
                          <button
                            type="button"
                            disabled={soloMultiSel.length === 0}
                            onClick={() =>
                              void advanceSoloQuestion({ selectedIndices: soloMultiSel })
                            }
                            className="w-full py-3.5 rounded-2xl bg-emerald-600 text-white font-black cursor-pointer disabled:opacity-40"
                          >
                            Tasdiqlash
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* 6B. STANDALONE KAHOOT BONUS MINI-GAME (+10 BALL) */}
        {screen === 'bonus_game' && (
          <div className="max-w-4xl mx-auto space-y-6">
            {bonusGameResult ? (
              <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-b from-[#2b0d61] to-[#140736] border-2 border-amber-400/50 space-y-6 shadow-2xl text-center">
                <Trophy className="w-14 h-14 text-amber-400 mx-auto" />
                <div className="space-y-1.5">
                  <div className="text-xs font-black uppercase text-amber-300">
                    {bonusGameTitle}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-black text-white">
                    Bonus O&apos;yin G&apos;oliblari
                  </h2>
                  <p className="text-sm text-purple-200">
                    Sizning mini-o&apos;yin balingiz: <strong className="text-amber-300 font-mono">{bonusGameResult.miniScore}</strong> · O&apos;rningiz:{' '}
                    <strong className="text-emerald-300 font-mono">{bonusGameResult.userRank}-o&apos;rin</strong>
                  </p>
                  {bonusGameResult.rewardPoints > 0 && (
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-xs font-black mt-2">
                      <Award className="w-4 h-4" />
                      <span>+{bonusGameResult.rewardPoints} ball umumiy hisobingizga qo&apos;shildi!</span>
                    </div>
                  )}
                </div>

                {Array.isArray(bonusGameResult.standings) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto items-end pt-3">
                    {[1, 0, 2].map((rankIdx) => {
                      const st = bonusGameResult.standings[rankIdx];
                      if (!st) return <div key={rankIdx} className="hidden sm:block" />;
                      const heightClass =
                        rankIdx === 0 ? 'sm:min-h-[195px]' : rankIdx === 1 ? 'sm:min-h-[160px]' : 'sm:min-h-[135px]';
                      const cardTheme =
                        rankIdx === 0
                          ? 'bg-amber-500/25 border-amber-400 order-1 sm:order-none'
                          : rankIdx === 1
                          ? 'bg-slate-400/15 border-slate-300 order-2 sm:order-none'
                          : 'bg-orange-600/20 border-orange-400 order-3 sm:order-none';
                      return (
                        <motion.div
                          key={`${st.name}_${rankIdx}`}
                          initial={{ y: 30, opacity: 0 }}
                          animate={{ y: 0, opacity: 1 }}
                          transition={{ delay: rankIdx === 2 ? 0.1 : rankIdx === 1 ? 0.3 : 0.55 }}
                          className={`p-5 rounded-2xl border-2 flex flex-col justify-between ${heightClass} ${cardTheme}`}
                        >
                          <div>
                            {rankIdx === 0 && <Crown className="w-7 h-7 text-amber-300 mx-auto mb-1" />}
                            <div className="text-3xl mb-1">
                              {rankIdx === 0 ? '🥇' : rankIdx === 1 ? '🥈' : '🥉'}
                            </div>
                            <div className="text-3xl mb-1">{st.avatarEmoji || '🦊'}</div>
                            <div className="text-base font-black text-white">
                              {st.name} {st.isUser ? '(Siz)' : ''}
                            </div>
                          </div>
                          <div className="text-lg font-mono font-black text-amber-300 tabular-nums mt-2">
                            {st.score} ball
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}

                {Array.isArray(bonusGameResult.standings) && (
                  <div className="max-w-xl mx-auto space-y-1.5 text-left text-xs">
                    {bonusGameResult.standings.map((st: any, idx: number) => (
                      <div
                        key={`${st.name}_${idx}`}
                        className={`p-3 rounded-xl border flex items-center justify-between ${
                          st.isUser
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : 'bg-slate-900/70 border-slate-800 text-slate-200'
                        }`}
                      >
                        <span className="font-bold">
                          {idx + 1}-o&apos;rin · {st.avatarEmoji} {st.name}
                          {st.isUser ? ' (Siz)' : ''}
                        </span>
                        <span className="font-mono font-black text-amber-300">{st.score} ball</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => startBonusGame(bonusGameTitle)}
                    className="px-6 py-3 rounded-xl bg-[#26890C] hover:bg-[#20740a] border-b-[4px] border-[#185907] text-white text-xs font-black cursor-pointer"
                  >
                    Qayta O&apos;ynash
                  </button>
                  <button
                    type="button"
                    onClick={() => setScreen('hub')}
                    className="px-6 py-3 rounded-xl bg-white text-[#46178f] text-xs font-black cursor-pointer"
                  >
                    Bosh Sahifa
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 sm:p-8 rounded-3xl bg-white text-slate-900 shadow-[0_8px_0_rgba(0,0,0,0.22)] space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-black uppercase text-[#46178f]">
                      Kahoot Bonus O&apos;yini · +10 Platforma Balli
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                      {bonusGameTitle}
                    </h2>
                    <p className="text-xs text-slate-600">
                      10 soniya ichida yulduz va chaqmoqlarni iloji boricha tezroq bosing!
                    </p>
                  </div>
                  <div className="flex items-center gap-3 font-mono shrink-0">
                    <div className="px-4 py-2 rounded-2xl bg-amber-100 text-amber-900 text-lg font-black">
                      {bonusGameScore} ball
                    </div>
                    <div
                      className={`w-14 h-14 rounded-full flex items-center justify-center text-2xl font-black text-white ${
                        bonusGameTimeLeft <= 3 ? 'bg-[#E21B3C] animate-pulse' : 'bg-[#46178f]'
                      }`}
                    >
                      {bonusGameTimeLeft}
                    </div>
                  </div>
                </div>

                <div className="relative h-72 sm:h-80 rounded-2xl bg-gradient-to-br from-[#25076b] via-[#46178f] to-indigo-900 overflow-hidden select-none shadow-inner">
                  {bonusGameTargets.map((tg) => (
                    <button
                      key={tg.id}
                      type="button"
                      disabled={bonusGameTimeLeft <= 0}
                      onClick={() => {
                        playLiteChime('correct', soundOn);
                        setBonusGameScore((prev) => prev + tg.points);
                        setBonusGameTargets((prev) =>
                          prev.map((item) =>
                            item.id === tg.id
                              ? {
                                  ...item,
                                  x: 10 + Math.floor(Math.random() * 80),
                                  y: 14 + Math.floor(Math.random() * 72),
                                }
                              : item
                          )
                        );
                      }}
                      style={{ left: `${tg.x}%`, top: `${tg.y}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 rounded-2xl ${tg.color} flex flex-col items-center justify-center shadow-xl cursor-pointer transition-transform hover:scale-110 active:scale-90 border-b-4 border-black/25`}
                    >
                      <span className="text-xl leading-none">{tg.icon}</span>
                      <span className="text-[10px] font-black font-mono leading-none mt-0.5">
                        +{tg.points}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 7. TOURNAMENTS */}
        {screen === 'tournaments' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-black">Turnirlar va Chempionatlar</h2>
                <p className="text-xs text-slate-400">
                  Kunlik, haftalik, fan bo&apos;yicha yoki do&apos;stlar turnirida qatnashing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    onRequireLogin();
                    return;
                  }
                  setNewTourOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
              >
                + Yangi Turnir
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'Barchasi' },
                { id: 'daily', label: 'Kunlik' },
                { id: 'weekly', label: 'Haftalik' },
                { id: 'subject', label: "Fan bo'yicha" },
                { id: 'friends', label: "Do'stlar" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTournamentFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    tournamentFilter === tab.id ? 'bg-violet-600 text-white' : 'bg-slate-900 text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredTournaments.map((t) => {
                const linkedQuiz =
                  quizzes.find((q) => q.quizKey === t.quizKey) || quizzes[0];
                return (
                  <div
                    key={t.id}
                    className="p-5 rounded-2xl bg-[#0e1429] border border-amber-500/30 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-mono text-amber-400 uppercase">
                          {t.category} · {t.subject}
                        </div>
                        <h3 className="text-base font-black">{t.title}</h3>
                        <p className="text-xs text-slate-400 mt-1">{t.description}</p>
                      </div>
                      <span className="text-xs font-bold text-amber-300 shrink-0">
                        {t.prizeBadge}
                      </span>
                    </div>

                    {t.entries.length > 0 && (
                      <div className="space-y-1 text-xs">
                        <div className="text-slate-400 font-bold">Turnir Peshqadamlari:</div>
                        {t.entries.slice(0, 3).map((e, idx) => (
                          <div key={e.id} className="flex justify-between font-mono">
                            <span>
                              #{idx + 1} {e.avatarEmoji} {e.userName}
                            </span>
                            <span className="text-amber-300">{e.score} ball</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {linkedQuiz && (
                      <button
                        type="button"
                        onClick={() => startSoloQuiz(linkedQuiz, 'bots', t.id)}
                        className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
                      >
                        Turnirda Qatnashish
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 8. GLOBAL LEADERBOARD */}
        {screen === 'leaderboard' && (
          <div className="space-y-4 max-w-4xl mx-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black">KITEST QUIZ Umumiy Reyting Jadvali</h2>
              <button
                type="button"
                onClick={() => void loadLeaderboard()}
                className="px-3.5 py-2 rounded-xl bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Yangilash
              </button>
            </div>
            <div className="rounded-2xl bg-[#0e1429] border border-slate-800 divide-y divide-slate-800">
              {globalBoard.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  Hali reyting natijalari yo&apos;q. Birinchi bo&apos;lib o&apos;ynang!
                </div>
              ) : (
                globalBoard.map((row, idx) => (
                  <div
                    key={row.appUserId}
                    className="p-4 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 text-center font-mono font-black text-amber-400">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold truncate">{row.name}</div>
                        <div className="text-xs text-slate-400 font-mono">
                          {row.gamesPlayed} o&apos;yin · {row.winsCount} g&apos;alaba · {row.accuracyPct}% aniqlik
                        </div>
                      </div>
                    </div>
                    <div className="font-mono font-black text-amber-300 tabular-nums shrink-0">
                      {row.totalScore} ball
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 9. MY GAMES */}
        {screen === 'my_games' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black">Mening O&apos;yinlarim ({myQuizzes.length})</h2>
              <button
                type="button"
                onClick={() => {
                  if (!currentUser || currentUser.isIncognito) {
                    onRequireLogin();
                    return;
                  }
                  resetQuizCreator();
                  setScreen('create');
                }}
                className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer"
              >
                + Yangi Yaratish
              </button>
            </div>
            {quizFormErr && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 font-bold">
                {quizFormErr}
              </div>
            )}
            {quizFormMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-300 font-bold">
                {quizFormMsg}
              </div>
            )}
            {myQuizzes.length === 0 ? (
              <div className="p-8 rounded-2xl bg-[#0e1429] border border-slate-800 text-center text-xs text-slate-400">
                Siz hali viktorina yaratmagansiz.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {myQuizzes.map((q) => (
                  <div
                    key={q.quizKey}
                    className="p-4 rounded-2xl bg-[#0e1429] border border-slate-800 space-y-3"
                  >
                    <div>
                      <div className="text-[11px] font-mono text-indigo-300">
                        {q.subject} · {q.questionsCount || q.questions.length} savol ·{' '}
                        {q.isPublic ? 'Ommaviy' : 'Maxfiy'}
                      </div>
                      <h3 className="text-base font-extrabold truncate">{q.title}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openQuizModePicker(q)}
                        className="flex-1 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-bold cursor-pointer"
                      >
                        Jonli Boshlash
                      </button>
                      <button
                        type="button"
                        onClick={() => openQuizForEdit(q)}
                        className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
                        title="Tahrirlash"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setQuizFormErr('');
                          setQuizFormMsg('');
                          const { res, data } = await runAuthedKitestRequest(
                            `/api/kitest-lite/quizzes/${encodeURIComponent(q.quizKey)}`,
                            { method: 'DELETE' }
                          );
                          if (!res.ok) {
                            setQuizFormErr(data.error || "O'chirishda xatolik.");
                            return;
                          }
                          setQuizzes((prev) => prev.filter((item) => item.quizKey !== q.quizKey));
                          setQuizFormMsg(`"${q.title}" o'chirildi.`);
                          await loadQuizzes();
                          onRefreshState?.();
                        }}
                        className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 cursor-pointer"
                        title="O'chirish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 10. PROFILE & BADGES */}
        {screen === 'stats' && (
          <div className="max-w-4xl mx-auto space-y-6">
            {!currentUser ? (
              <div className="p-8 rounded-3xl bg-[#0e1429] border border-slate-800 text-center space-y-4">
                <p className="text-sm text-slate-300">
                  Shaxsiy statistikani ko&apos;rish uchun hisobingizga kiring.
                </p>
                <button
                  type="button"
                  onClick={onRequireLogin}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
                >
                  Kirish
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-2xl bg-[#0e1429] border border-slate-800">
                    <div className="text-xs text-slate-400">O&apos;ynalgan</div>
                    <div className="text-2xl font-black font-mono tabular-nums mt-1">
                      {userStats?.gamesPlayed ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0e1429] border border-slate-800">
                    <div className="text-xs text-slate-400">G&apos;alabalar</div>
                    <div className="text-2xl font-black font-mono text-emerald-400 tabular-nums mt-1">
                      {userStats?.winsCount ?? 0}
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0e1429] border border-slate-800">
                    <div className="text-xs text-slate-400">Aniqlik</div>
                    <div className="text-2xl font-black font-mono text-sky-400 tabular-nums mt-1">
                      {userStats?.accuracyPct ?? 0}%
                    </div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0e1429] border border-slate-800">
                    <div className="text-xs text-slate-400">Umumiy Ball</div>
                    <div className="text-2xl font-black font-mono text-amber-400 tabular-nums mt-1">
                      {userStats?.totalScore ?? 0}
                    </div>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-[#0e1429] border border-slate-800 space-y-3">
                  <h3 className="text-sm font-black">Yutuq Nishonlari (Badges)</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                    {[
                      { id: 'first_win', label: "Birinchi G'alaba" },
                      { id: 'streak_5', label: '5x Seriya' },
                      { id: 'scholar', label: 'Bilimdon (85%+)' },
                      { id: 'fastest', label: 'Chaqmoq Javob' },
                      { id: 'champion', label: 'Turnir Chempioni' },
                    ].map((b) => {
                      const earned = (userStats?.badges || []).some((x: any) => x.id === b.id);
                      return (
                        <div
                          key={b.id}
                          className={`p-3 rounded-xl border text-center text-xs ${
                            earned
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                              : 'bg-slate-950 border-slate-800 text-slate-500'
                          }`}
                        >
                          <Award className="w-6 h-6 mx-auto mb-1" />
                          <div>{b.label}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* CREATE TOURNAMENT MODAL */}
      {newTourOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const { res } = await runAuthedKitestRequest('/api/kitest-lite/tournaments', {
                method: 'POST',
                extraHeaders: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  title: tourTitle.trim(),
                  category: tourCategory,
                  quizKey: tourQuizKey,
                }),
              });
              if (res.ok) {
                setNewTourOpen(false);
                setTourTitle('');
                void loadTournaments();
              }
            }}
            className="w-full max-w-md rounded-2xl bg-[#0e1429] border border-slate-700 p-5 space-y-4"
          >
            <h3 className="text-base font-black">Yangi Turnir Yaratish</h3>
            <input
              type="text"
              required
              value={tourTitle}
              onChange={(e) => setTourTitle(e.target.value)}
              placeholder="Turnir nomi..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />
            <select
              value={tourCategory}
              onChange={(e) => setTourCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            >
              <option value="daily">Kunlik turnir</option>
              <option value="weekly">Haftalik turnir</option>
              <option value="subject">Fan bo&apos;yicha</option>
              <option value="friends">Do&apos;stlar o&apos;rtasida</option>
            </select>
            <select
              value={tourQuizKey}
              onChange={(e) => setTourQuizKey(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            >
              {quizzes.map((q) => (
                <option key={q.quizKey} value={q.quizKey}>
                  {q.title}
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewTourOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Bekor
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black cursor-pointer"
              >
                Yaratish
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REPORT MODAL */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await fetch('/api/kitest-lite/reports', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  ...reportTarget,
                  reporterAppUserId: currentUser?.id || '',
                  reporterName: currentUser?.name || studentName || 'Foydalanuvchi',
                  reason: reportReason,
                }),
              });
              if (res.ok) {
                setReportStatus('Shikoyatingiz Admin moderatsiyasiga yuborildi.');
                setReportReason('');
                setTimeout(() => {
                  setReportModalOpen(false);
                  setReportStatus('');
                }, 1400);
              }
            }}
            className="w-full max-w-md rounded-2xl bg-[#0e1429] border border-slate-700 p-5 space-y-4"
          >
            <h3 className="text-base font-black flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-400" />
              <span>Moderatsiyaga Xabar Berish</span>
            </h3>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Savol yoki xona bo'yicha muammo sababini yozing..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
            />
            {reportStatus && <div className="text-xs text-emerald-400 font-bold">{reportStatus}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-bold cursor-pointer"
              >
                Yopish
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                Yuborish
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TEACHER KAHOOT GAME MODE SELECTOR MODAL */}
      {launchModeTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-[#0e1429] border border-violet-500/40 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                  Kahoot Jonli Rejimini Tanlang
                </div>
                <h3 className="text-lg font-black text-white mt-0.5 line-clamp-1">
                  {launchModeTarget.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLaunchModeTarget(null)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {LIVE_GAME_MODES.map((m) => {
                const active = selectedLiveGameMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedLiveGameMode(m.id)}
                    className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'bg-violet-600/25 border-amber-400 ring-2 ring-amber-400/50'
                        : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`w-11 h-11 rounded-xl bg-gradient-to-br ${m.accent} flex items-center justify-center text-2xl shrink-0`}
                    >
                      {m.emoji}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black text-white">{m.title}</div>
                      <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">{m.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setLaunchModeTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={launchingRoomBusy}
                onClick={() => {
                  if (launchModeTarget.kind === 'quiz') {
                    void handleLaunchQuizRoom(launchModeTarget.quizKey, selectedLiveGameMode);
                  } else {
                    void launchPlatformTestRoom(launchModeTarget.test, selectedLiveGameMode);
                  }
                }}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 border-b-[3px] border-emerald-800 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                <span>
                  {launchingRoomBusy
                    ? 'Xona ochilmoqda...'
                    : `${LIVE_GAME_MODES.find((m) => m.id === selectedLiveGameMode)?.shortLabel} Xonasini Ochish`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};
