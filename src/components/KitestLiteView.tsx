import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Edit3,
  Gamepad2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  Zap,
  Clock,
  Image as ImageIcon,
  ArrowRight,
  Upload,
} from 'lucide-react';
import { User, TestItem } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';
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

function resolveQuestionVisual(q: { text?: string; imageUrl?: string }, subject: string, idx: number): string {
  if (q.imageUrl && q.imageUrl.trim()) return q.imageUrl;
  const hay = `${subject || ''} ${q.text || ''}`.toLowerCase();
  if (/fizik|kimyo|atom|nur|biolog|energiya|molekul/.test(hay)) return quizScienceImg;
  if (/python|kod|dastur|algoritm|web|react|c\+\+|html|informatik/.test(hay)) return quizCodingImg;
  if (/geograf|dunyo|tarix|daryo|poytaxt|qit|tog/.test(hay)) return quizGeoImg;
  return QUIZ_VISUAL_PRESETS[idx % QUIZ_VISUAL_PRESETS.length].url;
}

interface LiteQuestion {
  id: string;
  text: string;
  imageUrl?: string;
  options: string[];
  correctOptionIndex?: number;
  timeLimitSec: number;
  points: number;
  explanation?: string;
}

interface LiteAvatar {
  emoji: string;
  bg: string;
  accessory: string;
}

interface LiteParticipant {
  id: number;
  participantKey: string;
  name: string;
  avatar: LiteAvatar;
  score: number;
  streak: number;
  correctCount: number;
  lastAnswerIndex: number;
  lastAnswerCorrect: boolean;
  lastPointsEarned: number;
  answeredCurrent: boolean;
  currentAnswerOption?: number;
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
  settings: {
    enableMiniGames?: boolean;
    enableMusic?: boolean;
    shuffleOptions?: boolean;
  };
  questionsCount: number;
  questions: LiteQuestion[];
  participants: LiteParticipant[];
  top5: LiteParticipant[];
  optionCounts: number[];
  answeredCount: number;
}

interface KitestLiteViewProps {
  currentUser: User | null;
  tests: TestItem[];
  initialPin?: string;
  initialRole?: 'portal' | 'teacher' | 'student';
  onExit: () => void;
  onRequireLogin: () => void;
  onOpenPremium: () => void;
  onRefreshState?: () => void;
}

const AVATAR_EMOJIS = ['🦊', '🦁', '🐼', '🐯', '🐸', '🦄', '🐙', '🦉', '🚀', '⚡', '🐉', '🦋', '🐬', '🐧', '👾', '🤖'];
const AVATAR_COLORS = ['#4F46E5', '#E21B3C', '#1368CE', '#26890C', '#D89E00', '#9333EA', '#0D9488', '#EA580C'];
const AVATAR_ACCESSORIES = ['👑', '⚡', '🎓', '🔥', ''];

const KAHOOT_SHAPES = [
  { bg: 'bg-[#E21B3C] hover:bg-[#c81533]', border: 'border-[#b0102b]', shape: '▲', label: 'A' },
  { bg: 'bg-[#1368CE] hover:bg-[#0f57b0]', border: 'border-[#0c468f]', shape: '◆', label: 'B' },
  { bg: 'bg-[#D89E00] hover:bg-[#bd8a00]', border: 'border-[#9e7300]', shape: '●', label: 'C' },
  { bg: 'bg-[#26890C] hover:bg-[#1f7309]', border: 'border-[#195e07]', shape: '■', label: 'D' },
];

function playLiteChime(kind: 'tick' | 'start' | 'correct' | 'wrong' | 'win', enabled: boolean) {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ac = new AudioCtx();
    const notes: Record<string, number[]> = {
      tick: [520],
      start: [523, 659, 784, 1046],
      correct: [587, 880],
      wrong: [260, 190],
      win: [523, 659, 784, 1046, 1318],
    };
    (notes[kind] || [440]).forEach((freq, i) => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = kind === 'wrong' ? 'sawtooth' : 'triangle';
      osc.frequency.value = freq;
      const t0 = ac.currentTime + i * 0.09;
      gain.gain.setValueAtTime(0.11, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  } catch {}
}

export const KitestLiteView: React.FC<KitestLiteViewProps> = ({
  currentUser,
  tests,
  initialPin = '',
  initialRole = 'portal',
  onExit,
  onRequireLogin,
  onOpenPremium,
  onRefreshState,
}) => {
  const [roleView, setRoleView] = useState<'portal' | 'teacher' | 'student'>(
    initialPin ? 'student' : initialRole
  );
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    if (initialPin) {
      setRoleView('student');
    } else if (initialRole) {
      setRoleView(initialRole);
    }
  }, [initialPin, initialRole]);

  // Room & Participation state
  const [activeRoom, setActiveRoom] = useState<LiteRoomState | null>(null);
  const [participantKey, setParticipantKey] = useState<string>(() => {
    try {
      return sessionStorage.getItem('kitest_lite_pkey') || '';
    } catch {
      return '';
    }
  });

  // Student 2-Step Join (1: PIN kiritish -> 2: Ism va Avatar to'g'irlash)
  const [studentStep, setStudentStep] = useState<'pin' | 'avatar'>('pin');
  const [verifiedRoomMeta, setVerifiedRoomMeta] = useState<{
    pin: string;
    title: string;
    subject: string;
    teacherName: string;
    questionsCount: number;
  } | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);
  const [joinPin, setJoinPin] = useState(initialPin || '');
  const [studentName, setStudentName] = useState(currentUser?.name || '');
  const [studentAvatar, setStudentAvatar] = useState<LiteAvatar>({
    emoji: AVATAR_EMOJIS[0],
    bg: AVATAR_COLORS[0],
    accessory: '⚡',
  });
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [editingAvatarOpen, setEditingAvatarOpen] = useState(false);

  // Live Gameplay timers & feedback
  const [countdownNum, setCountdownNum] = useState(3);
  const [timeLeft, setTimeLeft] = useState(25);
  const [answerFeedback, setAnswerFeedback] = useState<{
    questionIndex: number;
    optionIndex: number;
    isCorrect?: boolean;
    pointsEarned?: number;
    correctOptionIndex?: number;
    explanation?: string;
  } | null>(null);

  // Mini-game round state (fast math sprint)
  const [miniQuestion, setMiniQuestion] = useState<{ a: number; b: number; ans: number; choices: number[] } | null>(null);
  const [miniSolved, setMiniSolved] = useState(0);
  const [miniClaimed, setMiniClaimed] = useState(false);

  // Teacher Studio State
  const [teacherMode, setTeacherMode] = useState<'existing' | 'custom'>('existing');
  const [selectedTestId, setSelectedTestId] = useState(tests[0]?.id || '');
  const [roomPlayMode, setRoomPlayMode] = useState<'live' | 'homework'>('live');
  const [customTitle, setCustomTitle] = useState('Rasmli Kahoot Bellashuv');
  const [customSubject, setCustomSubject] = useState('Matematika');
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [customQuestions, setCustomQuestions] = useState<
    {
      id: string;
      text: string;
      imageUrl?: string;
      options: string[];
      correctOptionIndex: number;
      timeLimitSec: number;
      points: number;
    }[]
  >([
    {
      id: 'q1',
      text: 'Rasmdagi kubning nechta yoqlari bor?',
      imageUrl: quizMathImg,
      options: ['4 ta', '6 ta', '8 ta', '12 ta'],
      correctOptionIndex: 1,
      timeLimitSec: 20,
      points: 1000,
    },
    {
      id: 'q2',
      text: 'Yorug‘lik prizmadan o‘tganda necha xil rangga ajraladi?',
      imageUrl: quizScienceImg,
      options: ['5 xil', '6 xil', '7 xil', '9 xil'],
      correctOptionIndex: 2,
      timeLimitSec: 20,
      points: 1000,
    },
  ]);
  const [myRooms, setMyRooms] = useState<any[]>([]);
  const [teacherBusy, setTeacherBusy] = useState(false);
  const [teacherError, setTeacherError] = useState('');
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);

  const confettiFiredRef = useRef<string>('');

  const isTeacherPremium = Boolean(
    currentUser &&
      (currentUser.isPremium || currentUser.role === 'admin' || currentUser.role === 'creator')
  );

  // Fetch teacher saved rooms when entering teacher view
  const fetchMyRooms = useCallback(async () => {
    if (!currentUser) return;
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/kitest-lite/rooms', { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data.rooms)) {
        setMyRooms(data.rooms);
      }
    } catch {}
  }, [currentUser]);

  useEffect(() => {
    if (roleView === 'teacher' && currentUser) {
      void fetchMyRooms();
    }
  }, [roleView, currentUser, fetchMyRooms]);

  // Real-time WebSocket + polling sync for activeRoom
  useEffect(() => {
    if (!activeRoom?.pin) return;
    const pin = activeRoom.pin;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    let pollTimer: any = null;

    const refreshRoom = async () => {
      try {
        const headers = await getKitestAuthHeaders();
        const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(pin)}`, { headers });
        const data = await res.json();
        if (res.ok && data.room) {
          setActiveRoom(data.room);
        }
      } catch {}
    };

    try {
      ws = new WebSocket(`${protocol}//${window.location.host}/ws/chat`);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'kitest_lite:room_update' && msg.pin === pin && msg.room) {
            setActiveRoom((prev) => {
              // Preserve teacher correctOptionIndex visibility if already owned
              if (roleView === 'teacher' && prev?.questions) {
                const mergedQuestions = msg.room.questions.map((q: LiteQuestion, idx: number) => ({
                  ...q,
                  correctOptionIndex:
                    q.correctOptionIndex !== undefined
                      ? q.correctOptionIndex
                      : prev.questions[idx]?.correctOptionIndex,
                }));
                return { ...msg.room, questions: mergedQuestions };
              }
              return msg.room;
            });
          } else if (msg.type === 'kitest_lite:room_closed' && msg.pin === pin) {
            setActiveRoom(null);
            setJoinError('Xona admin yoki o‘qituvchi tomonidan yopildi.');
          }
        } catch {}
      };
    } catch {}

    pollTimer = setInterval(refreshRoom, 2500);
    return () => {
      if (ws) ws.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [activeRoom?.pin, roleView]);

  // Synchronized 3-2-1 Countdown effect
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'countdown') return;
    setAnswerFeedback(null);
    setCountdownNum(3);
    playLiteChime('tick', soundOn);
    const t1 = setTimeout(() => {
      setCountdownNum(2);
      playLiteChime('tick', soundOn);
    }, 1000);
    const t2 = setTimeout(() => {
      setCountdownNum(1);
      playLiteChime('tick', soundOn);
    }, 2000);
    const t3 = setTimeout(() => {
      playLiteChime('start', soundOn);
    }, 3000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [activeRoom?.status, activeRoom?.pin, soundOn]);

  // Question Timer countdown & reset feedback on question change
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'question') return;
    const q = activeRoom.questions[activeRoom.currentQuestionIndex];
    if (!q) return;
    const limit = q.timeLimitSec || 25;
    const startedMs = activeRoom.questionStartedAt
      ? new Date(activeRoom.questionStartedAt).getTime()
      : Date.now();
    const updateTimer = () => {
      const elapsed = Math.floor((Date.now() - startedMs) / 1000);
      setTimeLeft(Math.max(0, limit - elapsed));
    };
    updateTimer();
    const iv = setInterval(updateTimer, 500);
    return () => clearInterval(iv);
  }, [activeRoom?.status, activeRoom?.currentQuestionIndex, activeRoom?.questionStartedAt]);

  useEffect(() => {
    setAnswerFeedback((prev) =>
      prev && prev.questionIndex === activeRoom?.currentQuestionIndex ? prev : null
    );
  }, [activeRoom?.currentQuestionIndex]);

  // Generate mini-game question when entering minigame phase
  const generateMiniMath = () => {
    const a = Math.floor(Math.random() * 14) + 3;
    const b = Math.floor(Math.random() * 14) + 3;
    const ans = a + b;
    const set = new Set<number>([ans]);
    while (set.size < 4) {
      set.add(ans + Math.floor(Math.random() * 9) - 4);
    }
    setMiniQuestion({ a, b, ans, choices: Array.from(set).sort(() => Math.random() - 0.5) });
  };

  useEffect(() => {
    if (activeRoom?.status === 'minigame') {
      setMiniSolved(0);
      setMiniClaimed(false);
      generateMiniMath();
    }
  }, [activeRoom?.status]);

  // Victory Confetti on finished screen
  useEffect(() => {
    if (activeRoom?.status === 'finished') {
      const key = `${activeRoom.pin}_${activeRoom.currentQuestionIndex}`;
      if (confettiFiredRef.current !== key) {
        confettiFiredRef.current = key;
        playLiteChime('win', soundOn);
        confetti({ particleCount: 90, spread: 85, origin: { y: 0.6 } });
      }
    }
  }, [activeRoom?.status, activeRoom?.pin, activeRoom?.currentQuestionIndex, soundOn]);

  // Teacher Actions
  const handleCreateRoom = async () => {
    setTeacherError('');
    setTeacherBusy(true);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const bodyPayload =
        teacherMode === 'existing'
          ? {
              sourceTestId: selectedTestId,
              mode: roomPlayMode,
              enableMiniGames: true,
              enableMusic: true,
            }
          : {
              title: customTitle,
              subject: customSubject,
              mode: roomPlayMode,
              saveToLibrary,
              questions: customQuestions,
              enableMiniGames: true,
              enableMusic: true,
            };

      const res = await fetch('/api/kitest-lite/rooms', {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        setTeacherError(data.error || 'Xona yaratishda xatolik yuz berdi.');
      } else if (data.room) {
        setActiveRoom(data.room);
        playLiteChime('start', soundOn);
        if (saveToLibrary && teacherMode === 'custom') {
          onRefreshState?.();
        }
        void fetchMyRooms();
      }
    } catch {
      setTeacherError("Server bilan bog'lanishda xatolik.");
    } finally {
      setTeacherBusy(false);
    }
  };

  const handleTeacherControl = async (action: string, extra?: Record<string, any>) => {
    if (!activeRoom) return;
    setTeacherBusy(true);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/control`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (res.ok && data.room) {
        setActiveRoom(data.room);
      }
    } catch {}
    setTeacherBusy(false);
  };

  // Student Actions: Step 1 -> Verify PIN, Step 2 -> Customize Avatar & Join
  const verifyPinAndProceed = useCallback(
    async (rawPin: string) => {
      const cleanPin = rawPin.replace(/\s/g, '');
      setJoinError('');
      if (!cleanPin || cleanPin.length < 4) {
        setJoinError('Ustoz bergan 6 xonali PIN kodni kiriting!');
        return;
      }
      setCheckingPin(true);
      try {
        const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(cleanPin)}`);
        const data = await res.json();
        if (!res.ok || !data.room) {
          setJoinError(data.error || `"${cleanPin}" PIN kodli jonli o‘yin topilmadi!`);
          return;
        }
        if (data.room.isLocked) {
          setJoinError('Ustoz bu xonaga yangi kirishni vaqtincha yopgan.');
          return;
        }
        setVerifiedRoomMeta({
          pin: data.room.pin,
          title: data.room.title,
          subject: data.room.subject,
          teacherName: data.room.teacherName,
          questionsCount: data.room.questionsCount,
        });
        setJoinPin(data.room.pin);
        setStudentStep('avatar');
        playLiteChime('correct', soundOn);
      } catch {
        setJoinError("Xonani tekshirishda server bilan bog'lanib bo'lmadi.");
      } finally {
        setCheckingPin(false);
      }
    },
    [soundOn]
  );

  useEffect(() => {
    if (initialPin && roleView === 'student' && studentStep === 'pin' && !activeRoom) {
      void verifyPinAndProceed(initialPin);
    }
  }, [initialPin, roleView, studentStep, activeRoom, verifyPinAndProceed]);

  const handleCheckPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyPinAndProceed(joinPin);
  };

  const handleStudentJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');
    if (!joinPin.trim() || joinPin.trim().length < 4) {
      setJoinError('Avval PIN kodni kiriting!');
      setStudentStep('pin');
      return;
    }
    if (!studentName.trim() || studentName.trim().length < 2) {
      setJoinError('Ismingizni kiriting (kamida 2 ta harf)!');
      return;
    }
    setJoining(true);
    try {
      const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(joinPin.trim())}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: studentName.trim(),
          avatar: studentAvatar,
          participantKey: participantKey || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setJoinError(data.error || "Xonaga qo'shilishda xatolik!");
      } else if (data.room) {
        setParticipantKey(data.participantKey);
        try {
          sessionStorage.setItem('kitest_lite_pkey', data.participantKey);
        } catch {}
        setActiveRoom(data.room);
        playLiteChime('start', soundOn);
      }
    } catch {
      setJoinError("Server bilan bog'lanishda xatolik.");
    } finally {
      setJoining(false);
    }
  };

  const handleUpdateStudentAvatar = async () => {
    if (!activeRoom || !participantKey) return;
    try {
      const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/avatar`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantKey,
          name: studentName.trim() || undefined,
          avatar: studentAvatar,
        }),
      });
      const data = await res.json();
      if (res.ok && data.room) {
        setActiveRoom(data.room);
        setEditingAvatarOpen(false);
        playLiteChime('correct', soundOn);
      }
    } catch {}
  };

  const handleSubmitStudentAnswer = async (optionIndex: number) => {
    if (!activeRoom || !participantKey) return;
    const qIdx = activeRoom.currentQuestionIndex;
    if (answerFeedback && answerFeedback.questionIndex === qIdx) return;

    setAnswerFeedback({ questionIndex: qIdx, optionIndex });
    try {
      const res = await fetch(`/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          participantKey,
          questionIndex: qIdx,
          optionIndex,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        playLiteChime(data.isCorrect ? 'correct' : 'wrong', soundOn);
        setAnswerFeedback({
          questionIndex: qIdx,
          optionIndex,
          isCorrect: data.isCorrect,
          pointsEarned: data.pointsEarned,
          correctOptionIndex: data.correctOptionIndex,
          explanation: data.explanation,
        });
        if (data.room) setActiveRoom(data.room);
      }
    } catch {}
  };

  const handleMiniChoice = async (choice: number) => {
    if (!miniQuestion || miniClaimed) return;
    if (choice === miniQuestion.ans) {
      const nextSolved = miniSolved + 1;
      setMiniSolved(nextSolved);
      playLiteChime('correct', soundOn);
      if (nextSolved >= 3 && activeRoom && participantKey) {
        setMiniClaimed(true);
        try {
          const res = await fetch(
            `/api/kitest-lite/rooms/${encodeURIComponent(activeRoom.pin)}/minigame-score`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ participantKey, bonusPoints: 250 }),
            }
          );
          const data = await res.json();
          if (res.ok && data.room) setActiveRoom(data.room);
        } catch {}
      } else {
        generateMiniMath();
      }
    } else {
      playLiteChime('wrong', soundOn);
    }
  };

  const myParticipant = activeRoom?.participants.find((p) => p.participantKey === participantKey);
  const currentQ =
    activeRoom && activeRoom.currentQuestionIndex >= 0
      ? activeRoom.questions[activeRoom.currentQuestionIndex]
      : null;

  const renderPodium = (top5: LiteParticipant[]) => {
    const podiumColors = [
      'from-amber-400 to-yellow-500 text-slate-950 border-amber-300',
      'from-slate-300 to-slate-400 text-slate-950 border-slate-200',
      'from-orange-400 to-amber-600 text-white border-orange-300',
      'from-indigo-500 to-violet-600 text-white border-indigo-400',
      'from-emerald-500 to-teal-600 text-white border-emerald-400',
    ];
    const medals = ['🥇 1-o‘rin', '🥈 2-o‘rin', '🥉 3-o‘rin', '🏅 4-o‘rin', '⭐ 5-o‘rin'];
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100 text-amber-800 text-xs font-extrabold">
            <Trophy className="w-4 h-4 text-amber-600" />
            <span>O‘YIN YAKUNI · TOP 5 G‘OLIBLAR</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
            Tabriklaymiz, Chempionlar!
          </h2>
        </div>

        <div className="space-y-2.5">
          {top5.slice(0, 5).map((p, idx) => (
            <motion.div
              key={p.participantKey}
              initial={{ opacity: 0, y: 20, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ delay: idx * 0.14, type: 'spring', stiffness: 220 }}
              className={`p-4 rounded-2xl border-2 bg-gradient-to-r ${
                podiumColors[idx] || podiumColors[4]
              } shadow-md flex items-center justify-between gap-3`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="text-sm sm:text-base font-black whitespace-nowrap">
                  {medals[idx]}
                </div>
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl shadow-inner border-2 border-white/60 shrink-0 relative"
                  style={{ backgroundColor: p.avatar?.bg || '#4F46E5' }}
                >
                  <span>{p.avatar?.emoji || '🦊'}</span>
                  {p.avatar?.accessory && (
                    <span className="absolute -top-2 -right-2 text-sm">{p.avatar.accessory}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-black text-base truncate">{p.name}</div>
                  <div className="text-xs font-semibold opacity-85">
                    {p.correctCount} ta to‘g‘ri javob
                  </div>
                </div>
              </div>
              <div className="text-right font-mono font-black text-lg sm:text-xl shrink-0">
                {p.score.toLocaleString()} <span className="text-xs font-bold">ball</span>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <motion.div
      initial={{ opacity: 0, clipPath: 'circle(5% at 0% 10%)' }}
      animate={{ opacity: 1, clipPath: 'circle(150% at 50% 50%)' }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className="fixed inset-0 z-50 bg-white text-slate-900 overflow-y-auto flex flex-col"
    >
      {/* Top White Kahoot-style Studio Bar */}
      <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 bg-white/95 backdrop-blur border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (activeRoom) {
                setActiveRoom(null);
              } else if (roleView !== 'portal') {
                setRoleView('portal');
              } else {
                onExit();
              }
            }}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-base font-black tracking-tight text-slate-900">
                  KITEST LITE
                </span>
                <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[10px] font-black">
                  NEW
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Jonli Kahoot-uslubidagi testlar, o‘yinlar va musobaqa maydoni
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title={soundOn ? 'Ovozni o‘chirish' : 'Ovozni yoqish'}
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onExit}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            Asosiy Saytga Qaytish
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto">
        {/* ============================================================ */}
        {/* 1. PORTAL SELECTION (O'QITUVCHIMAN vs O'QUVCHIMAN)           */}
        {/* ============================================================ */}
        {roleView === 'portal' && !activeRoom && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            className="max-w-4xl mx-auto py-8 space-y-8 relative"
          >
            {/* Subtle Animated Geometric Accents on Pure White Stage */}
            <div className="flex items-center justify-center gap-3">
              {KAHOOT_SHAPES.map((s, idx) => (
                <motion.span
                  key={s.label}
                  initial={{ opacity: 0, y: -12, rotate: -15 }}
                  animate={{ opacity: 1, y: 0, rotate: 0 }}
                  transition={{ delay: 0.08 * idx, type: 'spring', stiffness: 260 }}
                  className={`w-9 h-9 rounded-xl ${s.bg} text-white font-black text-base flex items-center justify-center shadow-sm`}
                >
                  {s.shape}
                </motion.span>
              ))}
            </div>

            <div className="text-center space-y-2">
              <h1 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
                Kim sifatida qatnashasiz?
              </h1>
              <p className="text-sm text-slate-500 max-w-xl mx-auto">
                O‘qituvchi o‘z accountiga kirib rasmli jonli o‘yin ochadi va Start bosadi. O‘quvchi esa account ochmasdan PIN kod va avatar bilan darhol o‘yinga qo‘shiladi.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* TEACHER CARD */}
              <motion.button
                type="button"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.15 }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  if (!currentUser) {
                    onRequireLogin();
                    return;
                  }
                  setRoleView('teacher');
                }}
                className="group text-left p-7 rounded-3xl bg-white border-2 border-slate-200 hover:border-violet-600 shadow-sm hover:shadow-xl transition-all cursor-pointer space-y-4"
              >
                <div className="w-14 h-14 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Crown className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="text-2xl font-black text-slate-900">O‘qituvchiman</h2>
                  <p className="text-sm text-slate-500 mt-1 leading-relaxed">
                    KITEST hisobingizga kiring, rasmli test tuzing yoki tanlang, PIN kod bering va «Boshlash» tugmasi bilan o‘yinni oching.
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-xs font-bold text-violet-700">
                  <span>{currentUser ? 'Studiyani ochish →' : 'Accountga kirish →'}</span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800">Premium</span>
                </div>
              </motion.button>

              {/* STUDENT CARD */}
              <motion.button
                type="button"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 }}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  setStudentStep('pin');
                  setJoinError('');
                  setRoleView('student');
                }}
                className="group text-left p-7 rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-700 text-white shadow-lg hover:shadow-2xl transition-all cursor-pointer space-y-4"
              >
                <div className="w-14 h-14 rounded-2xl bg-white/20 text-white flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Zap className="w-7 h-7" />
                </div>
                <div>
                  <h2 className="text-2xl font-black">O‘quvchiman</h2>
                  <p className="text-sm text-indigo-100 mt-1 leading-relaxed">
                    Avval ustoz bergan 6 xonali PIN kodni kiriting, keyin ism va avataringizni to‘g‘irlab rasmli o‘yinga qo‘shiling!
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-xs font-bold text-white">
                  <span>PIN kod kiritish →</span>
                  <span className="px-2.5 py-1 rounded-lg bg-white/20">Account shart emas</span>
                </div>
              </motion.button>
            </div>
          </motion.div>
        )}

        {/* ============================================================ */}
        {/* 2. TEACHER STUDIO & PREMIUM CHECK                            */}
        {/* ============================================================ */}
        {roleView === 'teacher' && !activeRoom && (
          <div className="max-w-4xl mx-auto space-y-6">
            {!isTeacherPremium ? (
              <div className="p-8 rounded-3xl bg-amber-50 border-2 border-amber-200 text-center space-y-4">
                <Crown className="w-12 h-12 text-amber-600 mx-auto" />
                <h2 className="text-2xl font-black text-slate-900">
                  KITEST LITE O‘qituvchi Studiyasi — Premium Obuna
                </h2>
                <p className="text-sm text-slate-600 max-w-lg mx-auto">
                  O‘qituvchi sifatida jonli xonalar yaratish va Kahoot-uslubidagi testlarni boshqarish uchun KITEST Premium a&apos;zoligini faollashtiring.
                </p>
                <button
                  type="button"
                  onClick={onOpenPremium}
                  className="px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm inline-flex items-center gap-2 shadow-md cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Premiumga A&apos;zo Bo‘lish</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 p-6 rounded-3xl bg-white border border-slate-200 shadow-sm space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <h2 className="text-lg font-black text-slate-900">
                      Yangi Jonli O‘yin Ochish
                    </h2>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTeacherMode('existing')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                          teacherMode === 'existing'
                            ? 'bg-violet-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        Mavjud Testdan
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeacherMode('custom')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                          teacherMode === 'custom'
                            ? 'bg-violet-600 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        Yangi Savollar Tuzish
                      </button>
                    </div>
                  </div>

                  {/* Live vs Homework */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRoomPlayMode('live')}
                      className={`p-3 rounded-2xl border-2 text-left cursor-pointer ${
                        roomPlayMode === 'live'
                          ? 'border-violet-600 bg-violet-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="text-xs font-black text-slate-900">Jonli Dars (Live)</div>
                      <div className="text-[11px] text-slate-500">Hamma bir vaqtda 3-2-1 sanoq bilan</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoomPlayMode('homework')}
                      className={`p-3 rounded-2xl border-2 text-left cursor-pointer ${
                        roomPlayMode === 'homework'
                          ? 'border-violet-600 bg-violet-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="text-xs font-black text-slate-900">Mustaqil Mashq (Homework)</div>
                      <div className="text-[11px] text-slate-500">O‘quvchi o‘z tezligida yechadi</div>
                    </button>
                  </div>

                  {teacherMode === 'existing' ? (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-700">
                        Platformadagi testlardan birini tanlang:
                      </label>
                      <select
                        value={selectedTestId}
                        onChange={(e) => setSelectedTestId(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900"
                      >
                        {tests.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title} ({t.subject} · {t.questions?.length || 0} savol)
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={customTitle}
                          onChange={(e) => setCustomTitle(e.target.value)}
                          placeholder="O‘yin sarlavhasi"
                          className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
                        />
                        <input
                          type="text"
                          value={customSubject}
                          onChange={(e) => setCustomSubject(e.target.value)}
                          placeholder="Fan nomi"
                          className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={saveToLibrary}
                          onChange={(e) => setSaveToLibrary(e.target.checked)}
                          className="w-4 h-4 accent-violet-600"
                        />
                        <span>Bu testni platformaning umumiy bazasiga ham doimiy saqlash</span>
                      </label>

                      <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                        {customQuestions.map((cq, qIdx) => (
                          <div key={cq.id} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-black text-violet-700">Savol #{qIdx + 1}</span>
                              {customQuestions.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCustomQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))
                                  }
                                  className="text-rose-600 p-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              value={cq.text}
                              onChange={(e) =>
                                setCustomQuestions((prev) =>
                                  prev.map((item, idx) =>
                                    idx === qIdx ? { ...item, text: e.target.value } : item
                                  )
                                )
                              }
                              placeholder="Savol matnini yozing..."
                              className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold"
                            />

                            {/* Picture Picker for Kahoot-style visual questions */}
                            <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                                  <ImageIcon className="w-3.5 h-3.5 text-violet-600" />
                                  <span>Savol Rasmi (Rasmli O‘yin)</span>
                                </span>
                                <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 text-[11px] font-bold cursor-pointer">
                                  <Upload className="w-3 h-3" />
                                  <span>Rasm yuklash</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(ev) => {
                                      const file = ev.target.files?.[0];
                                      if (!file) return;
                                      const reader = new FileReader();
                                      reader.onload = () => {
                                        if (typeof reader.result === 'string') {
                                          setCustomQuestions((prev) =>
                                            prev.map((item, idx) =>
                                              idx === qIdx ? { ...item, imageUrl: reader.result as string } : item
                                            )
                                          );
                                        }
                                      };
                                      reader.readAsDataURL(file);
                                    }}
                                  />
                                </label>
                              </div>
                              <div className="grid grid-cols-4 gap-2">
                                {QUIZ_VISUAL_PRESETS.map((preset) => {
                                  const selected =
                                    (cq.imageUrl || resolveQuestionVisual(cq, customSubject, qIdx)) === preset.url;
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      onClick={() =>
                                        setCustomQuestions((prev) =>
                                          prev.map((item, idx) =>
                                            idx === qIdx ? { ...item, imageUrl: preset.url } : item
                                          )
                                        )
                                      }
                                      className={`rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                                        selected ? 'border-violet-600 ring-2 ring-violet-200' : 'border-slate-200 opacity-75 hover:opacity-100'
                                      }`}
                                      title={preset.label}
                                    >
                                      <img
                                        src={preset.url}
                                        alt={preset.label}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-11 object-cover"
                                      />
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {cq.options.map((opt, oIdx) => (
                                <div key={oIdx} className="flex items-center gap-1.5">
                                  <input
                                    type="radio"
                                    name={`correct_${cq.id}`}
                                    checked={cq.correctOptionIndex === oIdx}
                                    onChange={() =>
                                      setCustomQuestions((prev) =>
                                        prev.map((item, idx) =>
                                          idx === qIdx ? { ...item, correctOptionIndex: oIdx } : item
                                        )
                                      )
                                    }
                                    className="accent-emerald-600"
                                  />
                                  <input
                                    type="text"
                                    value={opt}
                                    onChange={(e) =>
                                      setCustomQuestions((prev) =>
                                        prev.map((item, idx) =>
                                          idx === qIdx
                                            ? {
                                                ...item,
                                                options: item.options.map((o, oi) =>
                                                  oi === oIdx ? e.target.value : o
                                                ),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder={`Variant ${oIdx + 1}`}
                                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setCustomQuestions((prev) => [
                            ...prev,
                            {
                              id: `q_${Date.now()}`,
                              text: '',
                              imageUrl: QUIZ_VISUAL_PRESETS[prev.length % QUIZ_VISUAL_PRESETS.length].url,
                              options: ['', '', '', ''],
                              correctOptionIndex: 0,
                              timeLimitSec: 25,
                              points: 1000,
                            },
                          ])
                        }
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Savol qo‘shish</span>
                      </button>
                    </div>
                  )}

                  {teacherError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {teacherError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={teacherBusy}
                    onClick={handleCreateRoom}
                    className="w-full py-3.5 px-6 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-4 h-4" />
                    <span>{teacherBusy ? 'Xona ochilmoqda...' : 'PIN Kod Olish va Xonani Ochish'}</span>
                  </button>
                </div>

                {/* Recent Teacher Rooms */}
                <div className="p-5 rounded-3xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-slate-900">Mening Xonalarim</h3>
                    <button
                      type="button"
                      onClick={fetchMyRooms}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {myRooms.length === 0 ? (
                      <p className="text-xs text-slate-500">Hali ochilgan xonalar yo‘q.</p>
                    ) : (
                      myRooms.map((r) => (
                        <button
                          key={r.pin}
                          type="button"
                          onClick={async () => {
                            const hdrs = await getKitestAuthHeaders();
                            const res = await fetch(`/api/kitest-lite/rooms/${r.pin}`, { headers: hdrs });
                            const d = await res.json();
                            if (res.ok && d.room) setActiveRoom(d.room);
                          }}
                          className="w-full text-left p-3 rounded-2xl bg-white border border-slate-200 hover:border-violet-500 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs font-mono font-black text-violet-700">
                            <span>PIN: {r.pin}</span>
                            <span className="uppercase text-[10px] text-emerald-600">{r.status}</span>
                          </div>
                          <div className="text-xs font-bold text-slate-900 truncate mt-1">{r.title}</div>
                          <div className="text-[11px] text-slate-500">{r.questionsCount} savol</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* 3. STUDENT 2-STEP FLOW: STEP 1 PIN -> STEP 2 AVATAR & NAME   */}
        {/* ============================================================ */}
        {roleView === 'student' && !activeRoom && (
          <div className="max-w-lg mx-auto py-4">
            <AnimatePresence mode="wait">
              {studentStep === 'pin' ? (
                <motion.form
                  key="step_pin"
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -24 }}
                  onSubmit={handleCheckPinSubmit}
                  className="p-7 sm:p-9 rounded-3xl bg-white border-2 border-slate-200 shadow-xl space-y-6 text-center"
                >
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                    <ShieldCheck className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-indigo-600 uppercase tracking-wider">
                      1-qadam · Account shart emas
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-black text-slate-900">
                      O‘yin PIN Kodini Kiriting
                    </h2>
                    <p className="text-xs text-slate-500">
                      Ustoz ekranidagi 6 xonali kodni kiriting va keyingi bosqichda avataringizni yarating.
                    </p>
                  </div>

                  <div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      autoFocus
                      value={joinPin}
                      onChange={(e) => {
                        setJoinPin(e.target.value.replace(/\s/g, ''));
                        if (joinError) setJoinError('');
                      }}
                      placeholder="Game PIN (masalan: 482910)"
                      className="w-full px-4 py-4 rounded-2xl bg-slate-50 border-2 border-slate-200 focus:border-indigo-600 text-center text-3xl font-mono font-black tracking-[0.2em] text-slate-900 focus:outline-none"
                    />
                  </div>

                  {joinError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {joinError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={checkingPin}
                    className="w-full py-4 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-base shadow-lg cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
                  >
                    <span>{checkingPin ? 'Tekshirilmoqda...' : 'Davom etish'}</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </motion.form>
              ) : (
                <motion.form
                  key="step_avatar"
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -24 }}
                  onSubmit={handleStudentJoin}
                  className="p-6 sm:p-8 rounded-3xl bg-white border-2 border-slate-200 shadow-xl space-y-5"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <p className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider">
                        2-qadam · PIN tasdiqlandi ({joinPin})
                      </p>
                      <h2 className="text-xl font-black text-slate-900">
                        {verifiedRoomMeta?.title || 'Ism va Avatar To‘g‘irlash'}
                      </h2>
                      {verifiedRoomMeta?.teacherName && (
                        <p className="text-xs text-slate-500">
                          Ustoz: {verifiedRoomMeta.teacherName} · {verifiedRoomMeta.questionsCount} ta rasmli savol
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentStep('pin');
                        setJoinError('');
                      }}
                      className="text-xs font-bold text-indigo-600 hover:underline shrink-0 cursor-pointer"
                    >
                      PIN o‘zgartirish
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Ismingiz / Taxallusingiz *
                    </label>
                    <input
                      type="text"
                      maxLength={28}
                      autoFocus
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Masalan: Sardorbek"
                      className="w-full px-4 py-3 rounded-2xl bg-slate-50 border-2 border-slate-200 focus:border-indigo-600 text-sm font-bold focus:outline-none"
                    />
                  </div>

                  {/* Interactive Avatar Builder */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center gap-3.5">
                      <motion.div
                        key={`${studentAvatar.emoji}_${studentAvatar.bg}_${studentAvatar.accessory}`}
                        initial={{ scale: 0.8, rotate: -6 }}
                        animate={{ scale: 1, rotate: 0 }}
                        className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl shadow-md relative border-2 border-white shrink-0"
                        style={{ backgroundColor: studentAvatar.bg }}
                      >
                        <span>{studentAvatar.emoji}</span>
                        {studentAvatar.accessory && (
                          <span className="absolute -top-2 -right-2 text-lg">{studentAvatar.accessory}</span>
                        )}
                      </motion.div>
                      <div>
                        <div className="text-xs font-black text-slate-900">Avataringizni yarating</div>
                        <div className="text-[11px] text-slate-500">
                          Rang, qahramon va belgini tanlang — o‘yin ichida ham tahrirlanadi
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {AVATAR_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setStudentAvatar((a) => ({ ...a, emoji: em }))}
                          className={`w-9 h-9 rounded-lg text-lg flex items-center justify-center cursor-pointer ${
                            studentAvatar.emoji === em ? 'bg-indigo-600 ring-2 ring-indigo-300' : 'bg-white border border-slate-200'
                          }`}
                        >
                          {em}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex gap-1.5">
                        {AVATAR_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setStudentAvatar((a) => ({ ...a, bg: c }))}
                            className={`w-6 h-6 rounded-full cursor-pointer border-2 ${
                              studentAvatar.bg === c ? 'border-slate-900 scale-110' : 'border-white'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                      <div className="flex gap-1">
                        {AVATAR_ACCESSORIES.map((acc, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setStudentAvatar((a) => ({ ...a, accessory: acc }))}
                            className={`px-2 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                              studentAvatar.accessory === acc
                                ? 'bg-indigo-600 text-white'
                                : 'bg-white border border-slate-200 text-slate-600'
                            }`}
                          >
                            {acc || 'Yo‘q'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {joinError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                      {joinError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={joining}
                    className="w-full py-3.5 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-base shadow-lg cursor-pointer disabled:opacity-50"
                  >
                    {joining ? 'Kirilmoqda...' : 'O‘yinga Qo‘shilish!'}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* ============================================================ */}
        {/* 4. ACTIVE ROOM: TEACHER LIVE HOST CONSOLE                    */}
        {/* ============================================================ */}
        {activeRoom && roleView === 'teacher' && (
          <div className="space-y-6">
            {/* PIN Banner */}
            <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-violet-700 to-indigo-700 text-white flex flex-wrap items-center justify-between gap-4 shadow-lg">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-200">
                  {activeRoom.subject} · {activeRoom.title}
                </div>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-xs font-semibold text-indigo-200">O‘YIN PIN KODI:</span>
                  <span className="text-4xl sm:text-5xl font-mono font-black tracking-widest">
                    {activeRoom.pin}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const url = `${window.location.origin}/?pin=${activeRoom.pin}`;
                    navigator.clipboard?.writeText(url);
                    setCopiedShareUrl(true);
                    setTimeout(() => setCopiedShareUrl(false), 2000);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedShareUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedShareUrl ? 'Havola nusxalandi' : 'O‘quvchilar havolasi'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTeacherControl(activeRoom.isLocked ? 'unlock' : 'lock')}
                  className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {activeRoom.isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  <span>{activeRoom.isLocked ? 'Xona Yopiq' : 'Xona Ochiq'}</span>
                </button>
              </div>
            </div>

            {activeRoom.status === 'lobby' && (
              <div className="p-6 rounded-3xl bg-slate-50 border border-slate-200 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-violet-600" />
                    <h3 className="text-lg font-black text-slate-900">
                      Kutish Zali ({activeRoom.participants.length} o‘quvchi)
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={teacherBusy}
                    onClick={() => handleTeacherControl('start')}
                    className="px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm inline-flex items-center gap-2 shadow-md cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>Boshlash (3-2-1 Sanoq)</span>
                  </button>
                </div>

                {activeRoom.participants.length === 0 ? (
                  <p className="text-sm text-slate-500 py-8 text-center">
                    O‘quvchilar PIN kod ({activeRoom.pin}) orqali qo‘shilishini kuting...
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {activeRoom.participants.map((p) => (
                      <div
                        key={p.participantKey}
                        className="p-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-2 shadow-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-lg relative shrink-0"
                            style={{ backgroundColor: p.avatar?.bg || '#4F46E5' }}
                          >
                            <span>{p.avatar?.emoji || '🦊'}</span>
                            {p.avatar?.accessory && (
                              <span className="absolute -top-1.5 -right-1.5 text-xs">{p.avatar.accessory}</span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-slate-900 truncate">{p.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTeacherControl('kick', { participantKey: p.participantKey })}
                          className="text-xs text-rose-500 hover:text-rose-700 font-bold px-1.5 cursor-pointer"
                          title="Chiqarib yuborish"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeRoom.status === 'countdown' && (
              <div className="py-20 text-center space-y-3">
                <motion.div
                  key={countdownNum}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1.15, opacity: 1 }}
                  className="text-8xl font-black text-violet-600"
                >
                  {countdownNum}
                </motion.div>
                <p className="text-lg font-extrabold text-slate-700">Tayyorlaning! O‘yin boshlanmoqda...</p>
              </div>
            )}

            {(activeRoom.status === 'question' || activeRoom.status === 'reveal' || activeRoom.status === 'minigame') && currentQ && (
              <div className="space-y-5">
                <div className="p-6 rounded-3xl bg-white border-2 border-slate-200 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="px-3 py-1 rounded-xl bg-violet-100 text-violet-800 text-xs font-black">
                      Savol {activeRoom.currentQuestionIndex + 1} / {activeRoom.questionsCount}
                    </span>
                    <div className="flex items-center gap-3 text-xs font-mono font-black">
                      <span className="text-slate-600">
                        Javob berganlar: {activeRoom.answeredCount} / {activeRoom.participants.length}
                      </span>
                      {activeRoom.status === 'question' && (
                        <span className="px-3 py-1 rounded-xl bg-amber-100 text-amber-800 inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {timeLeft}s
                        </span>
                      )}
                    </div>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-black text-slate-900">{currentQ.text}</h2>

                  {/* Picture Frame for Teacher Live Stage */}
                  <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 max-h-72 flex items-center justify-center">
                    <img
                      src={resolveQuestionVisual(currentQ, activeRoom.subject, activeRoom.currentQuestionIndex)}
                      alt={currentQ.text}
                      referrerPolicy="no-referrer"
                      className="w-full h-56 sm:h-64 object-cover"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {currentQ.options.map((opt, idx) => {
                      const shape = KAHOOT_SHAPES[idx] || KAHOOT_SHAPES[0];
                      const isCorrect = currentQ.correctOptionIndex === idx;
                      const count = activeRoom.optionCounts?.[idx] || 0;
                      return (
                        <div
                          key={idx}
                          className={`p-4 rounded-2xl text-white font-bold flex items-center justify-between gap-3 ${shape.bg} ${
                            activeRoom.status === 'reveal' && isCorrect ? 'ring-4 ring-emerald-300' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="text-xl font-black">{shape.shape}</span>
                            <span className="text-sm sm:text-base">{opt}</span>
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-black/25 font-mono text-xs">
                            {count} ta
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    {activeRoom.status === 'question' && (
                      <button
                        type="button"
                        onClick={() => handleTeacherControl('reveal')}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer"
                      >
                        To‘g‘ri Javobni Ko‘rsatish
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleTeacherControl('minigame')}
                      className="px-4 py-2 rounded-xl bg-indigo-100 hover:bg-indigo-200 text-indigo-800 font-black text-xs cursor-pointer"
                    >
                      Mini-O‘yin Raundi
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTeacherControl('next')}
                      className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-black text-xs cursor-pointer"
                    >
                      {activeRoom.currentQuestionIndex + 1 >= activeRoom.questionsCount
                        ? 'Natijalarni E’lon Qilish'
                        : 'Keyingi Savol →'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTeacherControl('finish')}
                      className="px-4 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-800 font-bold text-xs cursor-pointer"
                    >
                      Yakunlash
                    </button>
                  </div>
                </div>

                {/* Live Leaderboard */}
                <div className="p-5 rounded-3xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <h3 className="text-sm font-black text-slate-900">Jonli Reyting</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeRoom.participants.slice(0, 10).map((p, i) => (
                      <div key={p.participantKey} className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 font-bold">
                          <span className="font-mono text-slate-400">#{i + 1}</span>
                          <span>{p.avatar?.emoji}</span>
                          <span>{p.name}</span>
                        </div>
                        <span className="font-mono font-black text-violet-700">{p.score} ball</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeRoom.status === 'finished' && (
              <div className="space-y-6 py-4">
                {renderPodium(activeRoom.top5)}
                <div className="flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleTeacherControl('restart')}
                    className="px-5 py-2.5 rounded-2xl bg-violet-600 text-white text-xs font-black cursor-pointer"
                  >
                    Qayta Boshlash (Lobby)
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* 5. ACTIVE ROOM: STUDENT LIVE GAMEPLAY                        */}
        {/* ============================================================ */}
        {activeRoom && roleView === 'student' && (
          <div className="max-w-3xl mx-auto space-y-5">
            {/* Student Top Status Pill */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl relative border-2 border-white shadow-sm"
                  style={{ backgroundColor: myParticipant?.avatar?.bg || studentAvatar.bg }}
                >
                  <span>{myParticipant?.avatar?.emoji || studentAvatar.emoji}</span>
                  {(myParticipant?.avatar?.accessory || studentAvatar.accessory) && (
                    <span className="absolute -top-2 -right-2 text-sm">
                      {myParticipant?.avatar?.accessory || studentAvatar.accessory}
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-sm font-black text-slate-900">
                    {myParticipant?.name || studentName}
                  </div>
                  <div className="text-xs text-slate-500 font-mono">
                    PIN: {activeRoom.pin} · {activeRoom.title}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-3 py-1.5 rounded-xl bg-violet-100 text-violet-800 font-mono font-black text-sm">
                  {(myParticipant?.score || 0).toLocaleString()} ball
                </span>
                <button
                  type="button"
                  onClick={() => setEditingAvatarOpen((o) => !o)}
                  className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 cursor-pointer"
                  title="Ism va avatarni tahrirlash"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {editingAvatarOpen && (
              <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-indigo-900">Avatar va Ismni Tahrirlash</span>
                  <button type="button" onClick={handleUpdateStudentAvatar} className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer">
                    Saqlash
                  </button>
                </div>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-indigo-200 text-xs font-bold"
                />
                <div className="flex flex-wrap gap-1.5">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setStudentAvatar((a) => ({ ...a, emoji: em }))}
                      className={`w-8 h-8 rounded-lg text-lg cursor-pointer ${
                        studentAvatar.emoji === em ? 'bg-indigo-600' : 'bg-white'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeRoom.status === 'lobby' && (
              <div className="p-8 rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-700 text-white text-center space-y-4 shadow-lg">
                <Sparkles className="w-10 h-10 mx-auto text-amber-300" />
                <h2 className="text-2xl font-black">Siz O‘yindasiz!</h2>
                <p className="text-sm text-indigo-100">
                  Ustoz «Boshlash» tugmasini bosishini kuting. Hozir xonada{' '}
                  <strong>{activeRoom.participants.length}</strong> ta o‘quvchi bor.
                </p>
              </div>
            )}

            {activeRoom.status === 'countdown' && (
              <div className="py-16 text-center space-y-3">
                <motion.div
                  key={countdownNum}
                  initial={{ scale: 0.3, opacity: 0 }}
                  animate={{ scale: 1.2, opacity: 1 }}
                  className="text-8xl font-black text-indigo-600"
                >
                  {countdownNum}
                </motion.div>
                <p className="text-lg font-extrabold text-slate-700">Diqqat! Boshlanmoqda...</p>
              </div>
            )}

            {activeRoom.status === 'question' && currentQ && (
              <div className="space-y-4">
                <div className="p-5 rounded-3xl bg-white border-2 border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-xs font-black">
                    <span className="text-violet-700">
                      Savol {activeRoom.currentQuestionIndex + 1} / {activeRoom.questionsCount}
                    </span>
                    <span className="px-3 py-1 rounded-xl bg-amber-100 text-amber-800 font-mono">
                      {timeLeft} soniya
                    </span>
                  </div>
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900">{currentQ.text}</h2>

                  {/* Kahoot-style Picture Card */}
                  <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                    <img
                      src={resolveQuestionVisual(currentQ, activeRoom.subject, activeRoom.currentQuestionIndex)}
                      alt={currentQ.text}
                      referrerPolicy="no-referrer"
                      className="w-full h-48 sm:h-60 object-cover"
                    />
                  </div>
                </div>

                {answerFeedback && answerFeedback.questionIndex === activeRoom.currentQuestionIndex ? (
                  <div
                    className={`p-6 rounded-3xl text-center text-white space-y-2 shadow-lg ${
                      answerFeedback.isCorrect ? 'bg-emerald-600' : 'bg-rose-600'
                    }`}
                  >
                    <h3 className="text-2xl font-black">
                      {answerFeedback.isCorrect
                        ? `To‘g‘ri! +${answerFeedback.pointsEarned || 0} ball`
                        : "Noto‘g‘ri javob!"}
                    </h3>
                    {answerFeedback.explanation && (
                      <p className="text-xs text-white/90">{answerFeedback.explanation}</p>
                    )}
                    <p className="text-xs opacity-80">Keyingi savolni kuting...</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {currentQ.options.map((opt, idx) => {
                      const shape = KAHOOT_SHAPES[idx] || KAHOOT_SHAPES[0];
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSubmitStudentAnswer(idx)}
                          className={`p-5 rounded-2xl text-white font-black text-left flex items-center gap-3.5 shadow-md border-b-4 transition-transform active:scale-95 cursor-pointer ${shape.bg} ${shape.border}`}
                        >
                          <span className="text-2xl shrink-0">{shape.shape}</span>
                          <span className="text-base">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeRoom.status === 'reveal' && currentQ && (
              <div className="p-6 rounded-3xl bg-white border-2 border-slate-200 space-y-4">
                <h3 className="text-lg font-black text-slate-900">To‘g‘ri Javob Natijasi</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentQ.options.map((opt, idx) => {
                    const isRight = currentQ.correctOptionIndex === idx;
                    const shape = KAHOOT_SHAPES[idx] || KAHOOT_SHAPES[0];
                    return (
                      <div
                        key={idx}
                        className={`p-4 rounded-2xl text-white font-bold flex items-center justify-between ${
                          isRight ? 'bg-emerald-600 ring-4 ring-emerald-200' : `${shape.bg} opacity-45`
                        }`}
                      >
                        <span>
                          {shape.shape} {opt}
                        </span>
                        {isRight && <Check className="w-5 h-5" />}
                      </div>
                    );
                  })}
                </div>
                {currentQ.explanation && (
                  <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    {currentQ.explanation}
                  </p>
                )}
              </div>
            )}

            {activeRoom.status === 'minigame' && miniQuestion && (
              <div className="p-6 rounded-3xl bg-gradient-to-br from-amber-50 to-orange-50 border-2 border-amber-300 text-center space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-200 text-amber-900 text-xs font-black">
                  <Zap className="w-3.5 h-3.5" />
                  <span>BONUS MINI-O‘YIN (+250 BALL)</span>
                </div>
                {miniClaimed ? (
                  <div className="space-y-2 py-4">
                    <h3 className="text-2xl font-black text-emerald-700">
                      +250 Bonus Ball Qo‘shildi!
                    </h3>
                    <p className="text-xs text-slate-600">Ustoz keyingi savolga o‘tishini kuting.</p>
                  </div>
                ) : (
                  <>
                    <h3 className="text-2xl font-black text-slate-900">
                      {miniQuestion.a} + {miniQuestion.b} = ? ({miniSolved}/3)
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-md mx-auto">
                      {miniQuestion.choices.map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => handleMiniChoice(ch)}
                          className="py-4 rounded-2xl bg-white hover:bg-amber-400 border-2 border-amber-300 text-xl font-black text-slate-900 cursor-pointer"
                        >
                          {ch}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {activeRoom.status === 'finished' && (
              <div className="space-y-6 py-4">
                {renderPodium(activeRoom.top5)}
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setActiveRoom(null)}
                    className="px-6 py-3 rounded-2xl bg-indigo-600 text-white font-black text-xs cursor-pointer"
                  >
                    Boshqa Xonaga Kirish
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </motion.div>
  );
};
