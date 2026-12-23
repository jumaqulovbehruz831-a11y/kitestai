import express from 'express';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { and, desc, eq } from 'drizzle-orm';
import { db as sqlDb } from '../db/index.ts';
import {
  kitestLiteParticipants,
  kitestLiteRooms,
  quizGames,
  quizReports,
  quizTournamentEntries,
  quizTournaments,
  quizUserStats,
} from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { logPlatformActivity } from '../db/globalMemoryRepo.ts';
import { resilientGenerateContent } from '../services/geminiResilientService.ts';

export type QuizQuestionType =
  | 'multiple_choice'
  | 'true_false'
  | 'multi_select'
  | 'image_quiz'
  | 'sequence';

export type LiveGameMode =
  | 'classic'
  | 'team_battle'
  | 'speed_blitz'
  | 'survival'
  | 'treasure';

const TEAM_CONFIGS = [
  { id: 'red', name: 'Qizil Burgutlar', color: '#E21B3C', emoji: '🦅' },
  { id: 'blue', name: "Ko'k Bo'rilar", color: '#1368CE', emoji: '🐺' },
  { id: 'gold', name: 'Oltin Sherlar', color: '#D89E00', emoji: '🦁' },
  { id: 'green', name: 'Yashil Qoplonlar', color: '#26890C', emoji: '🐆' },
] as const;

function normalizeLiveGameMode(val: any): LiveGameMode {
  const s = String(val || '').trim();
  if (['classic', 'team_battle', 'speed_blitz', 'survival', 'treasure'].includes(s)) {
    return s as LiveGameMode;
  }
  return 'classic';
}

function getTreasureMultiplier(pin: string, qIdx: number): number {
  const multipliers = [1.5, 2, 1.5, 3, 2, 2.5];
  const seed = pin.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) + Math.max(0, qIdx) * 7;
  return multipliers[seed % multipliers.length] || 2;
}

function computeModePoints(params: {
  gameMode: LiveGameMode;
  basePoints: number;
  speedRatio: number;
  newStreak: number;
  isCorrect: boolean;
  livesBefore: number;
  pin: string;
  qIdx: number;
}): number {
  if (!params.isCorrect) return 0;
  if (params.gameMode === 'survival' && params.livesBefore <= 0) {
    return 0;
  }
  const pts = params.basePoints || 1000;
  if (params.gameMode === 'speed_blitz') {
    const streakBonus = Math.min(450, (params.newStreak - 1) * 110);
    return Math.round(pts * (0.45 + 1.05 * params.speedRatio)) + streakBonus;
  }
  if (params.gameMode === 'survival') {
    const streakBonus = Math.min(300, (params.newStreak - 1) * 75);
    return Math.round(pts * (0.5 + 0.5 * params.speedRatio)) + streakBonus + 250;
  }
  if (params.gameMode === 'treasure') {
    const mult = getTreasureMultiplier(params.pin, params.qIdx);
    const streakBonus = Math.min(300, (params.newStreak - 1) * 75);
    return Math.round((Math.round(pts * (0.5 + 0.5 * params.speedRatio)) + streakBonus) * mult);
  }
  const streakBonus = Math.min(300, (params.newStreak - 1) * 75);
  return Math.round(pts * (0.5 + 0.5 * params.speedRatio)) + streakBonus;
}

export interface KitestLiteQuestion {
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

export interface KitestLiteRouterDeps {
  getAppUsers: () => any[];
  getAppTests: () => any[];
  saveCustomTestToDb: (test: any) => any;
  deleteCustomTestFromDb?: (quizKey: string) => void;
  awardUserQuizBonus?: (userId: string, bonusPoints: number, reasonTitle: string) => any;
  createNotification?: (item: any) => any;
  getActiveSessions: () => Map<string, { sessionToken: string; loggedInAt: string }>;
  verifyAdminSession: (token?: string) => { valid: boolean; actor?: string };
  broadcastWs: (payload: Record<string, any>) => void;
  adminEmail: string;
  getGeminiClient?: () => GoogleGenAI | null;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeQuestion(q: any, idx: number): KitestLiteQuestion | null {
  if (!q || !String(q.text || '').trim()) return null;
  const qType: QuizQuestionType = (
    ['multiple_choice', 'true_false', 'multi_select', 'image_quiz', 'sequence'].includes(
      String(q.questionType)
    )
      ? String(q.questionType)
      : 'multiple_choice'
  ) as QuizQuestionType;

  const rawTime = Number(q.timeLimitSec) || 20;
  const timeLimitSec = Math.min(120, Math.max(10, rawTime));
  const points = Math.min(2000, Math.max(100, Number(q.points) || 1000));

  if (qType === 'sequence') {
    const seq = Array.isArray(q.sequenceItems)
      ? q.sequenceItems.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 6)
      : Array.isArray(q.options)
      ? q.options.map((s: any) => String(s || '').trim()).filter(Boolean).slice(0, 6)
      : [];
    if (seq.length < 2) return null;
    return {
      id: String(q.id || `kq_${Date.now()}_${idx}`),
      questionType: 'sequence',
      text: String(q.text).trim(),
      imageUrl: typeof q.imageUrl === 'string' ? q.imageUrl.trim() : '',
      videoUrl: typeof q.videoUrl === 'string' ? q.videoUrl.trim() : '',
      options: seq,
      sequenceItems: seq,
      correctOptionIndex: 0,
      timeLimitSec,
      points,
      explanation: String(q.explanation || '').trim(),
    };
  }

  if (qType === 'true_false') {
    const options =
      Array.isArray(q.options) && q.options.length >= 2
        ? q.options.slice(0, 2).map((o: any) => String(o || '').trim())
        : ["Ha (To'g'ri)", "Yo'q (Noto'g'ri)"];
    const correctIdx = Number(q.correctOptionIndex ?? q.correctAnswerIndex ?? 0) === 1 ? 1 : 0;
    return {
      id: String(q.id || `kq_${Date.now()}_${idx}`),
      questionType: 'true_false',
      text: String(q.text).trim(),
      imageUrl: typeof q.imageUrl === 'string' ? q.imageUrl.trim() : '',
      videoUrl: typeof q.videoUrl === 'string' ? q.videoUrl.trim() : '',
      options,
      correctOptionIndex: correctIdx,
      timeLimitSec,
      points,
      explanation: String(q.explanation || '').trim(),
    };
  }

  const rawOptions = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
  const indexMap = new Map<number, number>();
  const options: string[] = [];
  rawOptions.forEach((rawOpt: any, origIdx: number) => {
    const trimmed = String(rawOpt || '').trim();
    if (trimmed) {
      indexMap.set(origIdx, options.length);
      options.push(trimmed);
    }
  });
  if (options.length < 2) return null;

  const rawCorrectIdx = Number(q.correctOptionIndex ?? q.correctAnswerIndex ?? 0);
  const mappedCorrect = indexMap.get(rawCorrectIdx);
  const correctIdx =
    mappedCorrect !== undefined
      ? mappedCorrect
      : Math.min(Math.max(0, rawCorrectIdx), options.length - 1);

  const multiIndices: number[] = Array.isArray(q.correctOptionIndices)
    ? Array.from(
        new Set<number>(
          q.correctOptionIndices
            .map((n: any) => {
              const num = Number(n);
              if (indexMap.has(num)) return indexMap.get(num)!;
              return num;
            })
            .filter((n: number) => !Number.isNaN(n) && n >= 0 && n < options.length)
        )
      )
    : [correctIdx];

  return {
    id: String(q.id || `kq_${Date.now()}_${idx}`),
    questionType: qType,
    text: String(q.text).trim(),
    imageUrl: typeof q.imageUrl === 'string' ? q.imageUrl.trim() : '',
    videoUrl: typeof q.videoUrl === 'string' ? q.videoUrl.trim() : '',
    options,
    correctOptionIndex: correctIdx,
    correctOptionIndices: multiIndices.length > 0 ? multiIndices : [correctIdx],
    timeLimitSec,
    points,
    explanation: String(q.explanation || '').trim(),
  };
}

function evaluateQuestionSubmission(
  q: KitestLiteQuestion,
  payload: {
    optionIndex?: number;
    selectedIndices?: number[];
    orderedItems?: string[];
  }
): boolean {
  const qType = q.questionType || 'multiple_choice';
  if (qType === 'multi_select') {
    const expected = new Set(
      q.correctOptionIndices && q.correctOptionIndices.length > 0
        ? q.correctOptionIndices
        : [q.correctOptionIndex]
    );
    const chosen = Array.isArray(payload.selectedIndices)
      ? payload.selectedIndices
      : typeof payload.optionIndex === 'number' && payload.optionIndex >= 0
      ? [payload.optionIndex]
      : [];
    if (chosen.length === 0 || chosen.length !== expected.size) return false;
    return chosen.every((idx) => expected.has(Number(idx)));
  }

  if (qType === 'sequence') {
    const expected = q.sequenceItems || q.options || [];
    const chosen = Array.isArray(payload.orderedItems) ? payload.orderedItems : [];
    if (chosen.length !== expected.length) return false;
    return expected.every((val, i) => String(chosen[i] || '').trim() === val.trim());
  }

  return Number(payload.optionIndex) === q.correctOptionIndex;
}

export async function generateQuizQuestionsWithAi(
  ai: GoogleGenAI,
  params: {
    topic: string;
    subject?: string;
    count?: number;
    difficulty?: string;
    questionTypeMode?: string;
    timeLimitSec?: number;
    points?: number;
  }
): Promise<{ titleSuggested: string; questions: KitestLiteQuestion[] }> {
  const count = Math.min(15, Math.max(1, Number(params.count) || 5));
  const subject = String(params.subject || 'Umumiy fanlar').trim() || 'Umumiy fanlar';
  const topic = String(params.topic || subject).trim().slice(0, 400);
  const difficulty = String(params.difficulty || "O'rta").trim();
  const questionTypeMode = String(params.questionTypeMode || 'mixed').trim();
  const timeLimitSec = Math.min(120, Math.max(10, Number(params.timeLimitSec) || 20));
  const points = Math.min(2000, Math.max(100, Number(params.points) || 1000));

  const typeRule =
    questionTypeMode === 'mixed'
      ? `Savol turlarini rang-barang qil ("multiple_choice", "true_false", "multi_select", "sequence" turlaridan foydalan).`
      : `Barcha savollarni "${questionTypeMode}" turida yarat.`;

  const prompt = `KITEST QUIZ (Kahoot uslubidagi interaktiv o'yin) uchun aniq, qiziqarli va ilmiy jihatdan 100% to'g'ri ${count} ta savol yarat.
Fan: "${subject}"
Mavzu / Topshiriq: "${topic}"
Qiyinlik darajasi: "${difficulty}"
${typeRule}

QAT'IY FORMAT QOIDALARI:
1. "titleSuggested": ushbu viktorina uchun chiroyli qisqa o'zbekcha sarlavha (4-8 so'z).
2. "questions": roppa-rosa ${count} ta savoldan iborat massiv. Har bir elementda:
   - "questionType": faqat "multiple_choice", "true_false", "multi_select" yoki "sequence"
   - "text": savol matni (o'zbek tilida, aniq va tushunarli)
   - "options":
     * "multiple_choice" va "multi_select" uchun: 4 ta aniq javob varianti (A/B/C/D harflarisiz!)
     * "true_false" uchun: ["Ha (To'g'ri)", "Yo'q (Noto'g'ri)"]
     * "sequence" uchun: 3-4 ta element TO'G'RI tartibda
   - "correctOptionIndex": 0..3 (to'g'ri javob indeksi; "true_false" uchun 0=Ha, 1=Yo'q)
   - "correctOptionIndices": agar "multi_select" bo'lsa, to'g'ri variantlar indekslari massivi (kamida 2 ta, masalan [0, 2]), boshqa turlar uchun [correctOptionIndex]
   - "sequenceItems": agar "sequence" bo'lsa, "options" bilan bir xil to'g'ri tartibdagi elementlar massivi
   - "explanation": 1-2 gapli qisqa ilmiy izoh (o'zbek tilida).`;

  const { response } = await resilientGenerateContent(ai, {
    preferredModel: 'gemini-3.5-flash-lite',
    contents: prompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          titleSuggested: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                questionType: { type: Type.STRING },
                text: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                correctOptionIndex: { type: Type.INTEGER },
                correctOptionIndices: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
                sequenceItems: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                explanation: { type: Type.STRING },
              },
              required: ['questionType', 'text', 'options', 'correctOptionIndex', 'explanation'],
            },
          },
        },
        required: ['titleSuggested', 'questions'],
      },
    },
  });
  const rawJson = String(response.text || '').trim();
  const parsed = safeJsonParse<{ titleSuggested?: string; questions?: any[] }>(rawJson, {});
  const rawList = Array.isArray(parsed.questions) ? parsed.questions : [];
  const normalized = rawList
    .map((q, idx) =>
      normalizeQuestion(
        {
          ...q,
          id: `aiq_${Date.now()}_${idx}_${crypto.randomBytes(2).toString('hex')}`,
          timeLimitSec,
          points,
        },
        idx
      )
    )
    .filter((x): x is KitestLiteQuestion => Boolean(x));

  if (normalized.length === 0) {
    throw new Error("AI savollar tuza olmadi. Mavzuni aniqroq yozib qayta urinib ko'ring.");
  }

  return {
    titleSuggested: String(parsed.titleSuggested || `${subject}: ${topic}`).trim().slice(0, 110),
    questions: normalized,
  };
}

const DEFAULT_DEMO_QUIZZES = [
  {
    quizKey: 'quiz_demo_kitest_iq',
    creatorAppUserId: 'system_kitest',
    creatorName: 'KITEST Akademiyasi',
    title: 'IT, Mantiq va Jahon Bilimlari (Starter Demo)',
    description:
      "5 xil savol turini o'z ichiga olgan zamonaviy interaktiv viktorina: oddiy test, ha/yo'q, ko'p tanlov, rasmli savol va ketma-ketlik.",
    subject: 'Informatika va Mantiq',
    topic: 'Umumiy bilimdonlik',
    coverImageUrl: '',
    isPublic: true,
    questions: [
      {
        id: 'dq_1',
        questionType: 'multiple_choice',
        text: "Dasturlashda veb-sahifaning tuzilishini belgilaydigan asosiy til qaysi?",
        options: ['HTML', 'Python', 'SQL', 'Bash'],
        correctOptionIndex: 0,
        timeLimitSec: 20,
        points: 1000,
        explanation: 'HTML (HyperText Markup Language) veb-sahifa skeletini yaratadi.',
      },
      {
        id: 'dq_2',
        questionType: 'true_false',
        text: "TypeScript JavaScript'ning qat'iy tiplangan (typed) kengaytmasidir. Bu to'g'rimi?",
        options: ["Ha (To'g'ri)", "Yo'q (Noto'g'ri)"],
        correctOptionIndex: 0,
        timeLimitSec: 10,
        points: 800,
        explanation: 'Ha, TypeScript statik tiplashni qo‘shib JavaScriptga kompilyatsiya qilinadi.',
      },
      {
        id: 'dq_3',
        questionType: 'multi_select',
        text: "Quyidagilardan qaysilari ma'lumotlar bazasi (Database) tizimlariga kiradi? (2 tasini tanlang)",
        options: ['PostgreSQL', 'Tailwind CSS', 'Firebase Firestore', 'Figma'],
        correctOptionIndex: 0,
        correctOptionIndices: [0, 2],
        timeLimitSec: 30,
        points: 1200,
        explanation: 'PostgreSQL va Firestore ma’lumotlarni saqlash bazalaridir.',
      },
      {
        id: 'dq_4',
        questionType: 'sequence',
        text: "Veb-loyiha yaratish bosqichlarini to'g'ri ketma-ketlikda tartiblang:",
        options: ['Rejalashtirish', 'UI Dizayn', 'Kod Yozish', 'Nashr Qilish'],
        sequenceItems: ['Rejalashtirish', 'UI Dizayn', 'Kod Yozish', 'Nashr Qilish'],
        correctOptionIndex: 0,
        timeLimitSec: 30,
        points: 1200,
        explanation: 'Har bir loyiha avval reja, dizayn, dasturlash va yakunda nashr bosqichidan o‘tadi.',
      },
    ],
  },
  {
    quizKey: 'quiz_demo_math_champion',
    creatorAppUserId: 'system_kitest',
    creatorName: 'KITEST Matematika',
    title: 'Matematika va Tezkor Hisob Blitz',
    description: "Tezkor hisoblash, mantiqiy ketma-ketlik va geometriya savollari.",
    subject: 'Matematika',
    topic: 'Tezkor hisob',
    coverImageUrl: '',
    isPublic: true,
    questions: [
      {
        id: 'mq_1',
        questionType: 'multiple_choice',
        text: '15 × 12 + 20 nechaga teng?',
        options: ['180', '200', '220', '190'],
        correctOptionIndex: 1,
        timeLimitSec: 20,
        points: 1000,
        explanation: '15 × 12 = 180, 180 + 20 = 200.',
      },
      {
        id: 'mq_2',
        questionType: 'true_false',
        text: 'Uchburchakning ichki burchaklari yig‘indisi 180 darajaga teng.',
        options: ["Ha (To'g'ri)", "Yo'q (Noto'g'ri)"],
        correctOptionIndex: 0,
        timeLimitSec: 10,
        points: 800,
        explanation: 'Yevklid geometriyasida har qanday uchburchak burchaklari yig‘indisi 180°.',
      },
      {
        id: 'mq_3',
        questionType: 'sequence',
        text: 'Sonlarni o‘sish tartibida joylashtiring:',
        options: ['√16 (4)', '2³ (8)', '3² (9)', '12'],
        sequenceItems: ['√16 (4)', '2³ (8)', '3² (9)', '12'],
        correctOptionIndex: 0,
        timeLimitSec: 20,
        points: 1100,
        explanation: '4 < 8 < 9 < 12.',
      },
    ],
  },
];

const DEFAULT_TOURNAMENTS = [
  {
    tournamentKey: 'tour_daily_blitz',
    title: 'Kunlik Tezkor Turnir (Daily Blitz)',
    description: 'Har kuni eng tezkor bilimdonlar orasida kuch sinashuv.',
    category: 'daily',
    subject: 'Umumiy',
    quizKey: 'quiz_demo_kitest_iq',
    prizeBadge: 'Kun Qahramoni 🏅',
  },
  {
    tournamentKey: 'tour_weekly_grand',
    title: 'Haftalik Grand Viktorina',
    description: 'Hafta yakunida TOP-3 o‘quvchi uchun maxsus kubok.',
    category: 'weekly',
    subject: 'Informatika va Mantiq',
    quizKey: 'quiz_demo_kitest_iq',
    prizeBadge: 'Haftalik Oltin Kubok 🏆',
  },
  {
    tournamentKey: 'tour_math_olimpiad',
    title: 'Matematika Fan Turniri',
    description: 'Matematika ixlosmandlari uchun maxsus chempionat.',
    category: 'subject',
    subject: 'Matematika',
    quizKey: 'quiz_demo_math_champion',
    prizeBadge: 'Matematika Ustasi 👑',
  },
  {
    tournamentKey: 'tour_class_cup',
    title: 'Sinf Kubogi (Class League)',
    description: 'Sinfdoshlar bilan jamoaviy reyting musobaqasi.',
    category: 'class',
    subject: 'Umumiy',
    quizKey: 'quiz_demo_kitest_iq',
    prizeBadge: 'Sinf Chempioni 🎓',
  },
];

function computeBadges(stats: {
  gamesPlayed: number;
  winsCount: number;
  bestWinStreak: number;
  totalCorrect: number;
  totalAnswered: number;
  fastestAnswerMs: number;
  totalScore: number;
}) {
  const badges: Array<{ id: string; title: string; icon: string; desc: string }> = [];
  if (stats.winsCount >= 1) {
    badges.push({
      id: 'first_win',
      title: "Birinchi g‘alaba",
      icon: '🥇',
      desc: "Ilk bor viktorinada g‘olib bo‘ldingiz",
    });
  }
  if (stats.bestWinStreak >= 5) {
    badges.push({
      id: 'streak_5',
      title: "5 ta ketma-ket g‘alaba",
      icon: '🔥',
      desc: "Ketma-ket 5 ta o‘yinda g‘alaba qozondingiz",
    });
  }
  if (stats.totalCorrect >= 20) {
    badges.push({
      id: 'scholar',
      title: 'Bilimdon',
      icon: '🧠',
      desc: "Kamida 20 ta savolga to‘g‘ri javob berdingiz",
    });
  }
  if (stats.fastestAnswerMs > 0 && stats.fastestAnswerMs <= 3500) {
    badges.push({
      id: 'fastest',
      title: 'Eng tezkor',
      icon: '⚡',
      desc: "3.5 soniyadan tez to‘g‘ri javob berdingiz",
    });
  }
  if (stats.totalScore >= 5000 || stats.winsCount >= 3) {
    badges.push({
      id: 'champion',
      title: 'Quiz chempioni',
      icon: '🏆',
      desc: "5000+ ball yoki 3+ g‘alaba sohibi",
    });
  }
  return badges;
}

export async function recordQuizUserPlay(params: {
  appUserId: string;
  quizTitle: string;
  score: number;
  correctCount: number;
  totalQuestions: number;
  won: boolean;
  fastestMs?: number;
  mode: string;
}) {
  if (!params.appUserId) return null;
  try {
    const existing = await sqlDb
      .select()
      .from(quizUserStats)
      .where(eq(quizUserStats.appUserId, params.appUserId))
      .limit(1);

    const prev = existing[0];
    const gamesPlayed = (prev?.gamesPlayed || 0) + 1;
    const winsCount = (prev?.winsCount || 0) + (params.won ? 1 : 0);
    const winStreak = params.won ? (prev?.winStreak || 0) + 1 : 0;
    const bestWinStreak = Math.max(prev?.bestWinStreak || 0, winStreak);
    const totalCorrect = (prev?.totalCorrect || 0) + params.correctCount;
    const totalAnswered = (prev?.totalAnswered || 0) + params.totalQuestions;
    const totalScore = (prev?.totalScore || 0) + params.score;
    const fastestAnswerMs =
      params.fastestMs && params.fastestMs > 0
        ? prev?.fastestAnswerMs && prev.fastestAnswerMs > 0
          ? Math.min(prev.fastestAnswerMs, params.fastestMs)
          : params.fastestMs
        : prev?.fastestAnswerMs || 0;

    const prevHistory = safeJsonParse<any[]>(prev?.historyJson, []);
    const nextHistory = [
      {
        title: params.quizTitle,
        mode: params.mode,
        score: params.score,
        correctCount: params.correctCount,
        totalQuestions: params.totalQuestions,
        won: params.won,
        playedAt: new Date().toISOString(),
      },
      ...prevHistory,
    ].slice(0, 30);

    const badges = computeBadges({
      gamesPlayed,
      winsCount,
      bestWinStreak,
      totalCorrect,
      totalAnswered,
      fastestAnswerMs,
      totalScore,
    });

    if (prev) {
      await sqlDb
        .update(quizUserStats)
        .set({
          gamesPlayed,
          winsCount,
          winStreak,
          bestWinStreak,
          totalCorrect,
          totalAnswered,
          totalScore,
          fastestAnswerMs,
          badgesJson: JSON.stringify(badges),
          historyJson: JSON.stringify(nextHistory),
          updatedAt: new Date(),
        })
        .where(eq(quizUserStats.appUserId, params.appUserId));
    } else {
      await sqlDb.insert(quizUserStats).values({
        appUserId: params.appUserId,
        gamesPlayed,
        winsCount,
        winStreak,
        bestWinStreak,
        totalCorrect,
        totalAnswered,
        totalScore,
        fastestAnswerMs,
        badgesJson: JSON.stringify(badges),
        historyJson: JSON.stringify(nextHistory),
      });
    }
    return {
      gamesPlayed,
      winsCount,
      winStreak,
      bestWinStreak,
      totalCorrect,
      totalAnswered,
      totalScore,
      fastestAnswerMs,
      badges,
      history: nextHistory,
    };
  } catch (err) {
    console.warn('[KITEST QUIZ] recordQuizUserPlay error:', err);
    return null;
  }
}

export function createKitestLiteRouter(deps: KitestLiteRouterDeps) {
  const router = express.Router();
  const claimedSoloIds = new Set<string>();
  const awardedRoomPins = new Set<string>();
  const claimedBonusKeys = new Set<string>();

  async function awardRoomParticipantsOnce(
    pin: string,
    roomTitle: string,
    totalQuestions = 1
  ) {
    if (awardedRoomPins.has(pin)) return;
    awardedRoomPins.add(pin);
    if (awardedRoomPins.size > 1000) {
      const first = awardedRoomPins.values().next().value;
      if (first) awardedRoomPins.delete(first);
    }
    try {
      const parts = await sqlDb
        .select()
        .from(kitestLiteParticipants)
        .where(eq(kitestLiteParticipants.roomPin, pin));
      const sortedParts = [...parts].sort(
        (a, b) => b.score - a.score || b.correctCount - a.correctCount
      );
      const seenUsers = new Set<string>();
      for (let rankIdx = 0; rankIdx < sortedParts.length; rankIdx++) {
        const p = sortedParts[rankIdx];
        if (p.participantKey.startsWith('bot_')) continue;
        const avatar = safeJsonParse<Record<string, any>>(p.avatarJson, {});
        const appUserId = String(avatar.appUserId || '').trim();
        if (appUserId && !seenUsers.has(appUserId)) {
          seenUsers.add(appUserId);
          deps.awardUserQuizBonus?.(appUserId, 10, `${roomTitle} (Jonli O'yin)`);
          await recordQuizUserPlay({
            appUserId,
            quizTitle: roomTitle,
            score: p.score || 0,
            correctCount: p.correctCount || 0,
            totalQuestions: Math.max(1, totalQuestions),
            won: rankIdx === 0 || (p.correctCount || 0) >= Math.ceil(totalQuestions * 0.6),
            mode: 'live',
          });
        }
      }
    } catch {}
  }

  async function ensureSeededQuizzesAndTournaments() {
    try {
      const existingQ = await sqlDb.select({ id: quizGames.id }).from(quizGames).limit(1);
      if (existingQ.length === 0) {
        for (const dq of DEFAULT_DEMO_QUIZZES) {
          await sqlDb.insert(quizGames).values({
            quizKey: dq.quizKey,
            creatorAppUserId: dq.creatorAppUserId,
            creatorName: dq.creatorName,
            title: dq.title,
            description: dq.description,
            subject: dq.subject,
            topic: dq.topic,
            coverImageUrl: dq.coverImageUrl,
            isPublic: dq.isPublic,
            questionsJson: JSON.stringify(dq.questions),
            playsCount: 12,
          });
        }
      }
      const existingT = await sqlDb
        .select({ id: quizTournaments.id })
        .from(quizTournaments)
        .limit(1);
      if (existingT.length === 0) {
        for (const dt of DEFAULT_TOURNAMENTS) {
          await sqlDb.insert(quizTournaments).values({
            tournamentKey: dt.tournamentKey,
            title: dt.title,
            description: dt.description,
            category: dt.category,
            subject: dt.subject,
            quizKey: dt.quizKey,
            creatorAppUserId: 'system_kitest',
            status: 'active',
            prizeBadge: dt.prizeBadge,
            endsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          });
        }
      }
    } catch {}
  }

  async function resolveTeacherCaller(req: express.Request): Promise<{
    id: string;
    name: string;
    email: string;
    isPremium: boolean;
    role: string;
  } | null> {
    const adminToken = String(req.headers['x-admin-session'] || '').trim();
    const adminCheck = deps.verifyAdminSession(adminToken);

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          const email = String(decoded.email || '').trim().toLowerCase();
          const appUser = deps
            .getAppUsers()
            .find((u) => u.email?.toLowerCase() === email || u.id === decoded.uid);
          const isOwner = email === deps.adminEmail.toLowerCase();
          return {
            id: appUser?.id || decoded.uid,
            name: appUser?.name || decoded.name || 'O‘qituvchi',
            email,
            role: appUser?.role || (isOwner ? 'admin' : 'user'),
            isPremium: Boolean(
              adminCheck.valid ||
                isOwner ||
                appUser?.isPremium ||
                appUser?.role === 'admin' ||
                appUser?.role === 'creator'
            ),
          };
        } catch {}
      }
    }

    const sessionToken = String(req.headers['x-kitest-session'] || '').trim();
    const userIdHeader = String(req.headers['x-kitest-user-id'] || '').trim();
    if (sessionToken && userIdHeader) {
      const recorded = deps.getActiveSessions().get(userIdHeader);
      const appUser = deps.getAppUsers().find((u) => String(u.id) === userIdHeader);
      const validSess =
        sessionToken.startsWith(`sess_${userIdHeader}_`) &&
        (!recorded || recorded.sessionToken === sessionToken);
      if (appUser && validSess) {
        const email = String(appUser.email || '').trim().toLowerCase();
        const isOwner = email === deps.adminEmail.toLowerCase();
        return {
          id: String(appUser.id),
          name: String(appUser.name || 'O‘qituvchi'),
          email,
          role: appUser.role || 'user',
          isPremium: Boolean(
            adminCheck.valid ||
              isOwner ||
              appUser.isPremium ||
              appUser.role === 'admin' ||
              appUser.role === 'creator'
          ),
        };
      }
    }

    if (adminCheck.valid) {
      const adminAppUser = deps
        .getAppUsers()
        .find(
          (u) =>
            String(u.email || '').trim().toLowerCase() === deps.adminEmail.toLowerCase() ||
            u.role === 'admin'
        );
      return {
        id: String(adminAppUser?.id || 'usr_admin_founder'),
        name: String(adminAppUser?.name || 'Bosh Admin'),
        email: String(adminAppUser?.email || deps.adminEmail),
        role: 'admin',
        isPremium: true,
      };
    }

    return null;
  }

  async function buildRoomPayload(pin: string, includeCorrectAnswers: boolean) {
    const roomRows = await sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1);
    const room = roomRows[0];
    if (!room) return null;

    const participants = await sqlDb
      .select()
      .from(kitestLiteParticipants)
      .where(eq(kitestLiteParticipants.roomPin, pin));

    const rawQuestions = safeJsonParse<KitestLiteQuestion[]>(room.questionsJson, []);
    const settings = safeJsonParse<Record<string, any>>(room.settingsJson, {});
    const gameMode = normalizeLiveGameMode(settings.gameMode);
    const qIdx = room.currentQuestionIndex;

    const sanitizedQuestions = rawQuestions.map((q, idx) => {
      const canSeeAnswer =
        includeCorrectAnswers ||
        room.status === 'reveal' ||
        room.status === 'minigame' ||
        room.status === 'finished' ||
        room.mode === 'homework' ||
        idx < qIdx;
      return {
        id: q.id,
        questionType: q.questionType || 'multiple_choice',
        text: q.text,
        imageUrl: q.imageUrl || '',
        videoUrl: q.videoUrl || '',
        options: q.options,
        timeLimitSec: q.timeLimitSec || 20,
        points: q.points || 1000,
        explanation: canSeeAnswer ? q.explanation || '' : '',
        correctOptionIndex: canSeeAnswer ? q.correctOptionIndex : undefined,
        correctOptionIndices: canSeeAnswer ? q.correctOptionIndices : undefined,
        sequenceItems: canSeeAnswer ? q.sequenceItems : undefined,
      };
    });

    const leaderboard = participants
      .map((p) => {
        const answeredMap = safeJsonParse<Record<string, any>>(p.answeredJson, {});
        const avatar = safeJsonParse<Record<string, any>>(p.avatarJson, {
          emoji: '🦊',
          bg: '#4F46E5',
          frame: 'classic',
        });
        const answeredEntries = Object.values(answeredMap);
        const answeredCount = answeredEntries.length;
        const wrongCount = answeredEntries.filter((entry: any) => entry && entry.isCorrect === false).length;
        const livesLeft = Math.max(0, 3 - wrongCount);
        const accuracyPct =
          answeredCount > 0 ? Math.round((p.correctCount / answeredCount) * 100) : 0;
        const team = String(avatar.team || '').trim() || undefined;
        return {
          id: p.id,
          participantKey: p.participantKey,
          name: p.name,
          avatar,
          team,
          livesLeft,
          score: p.score,
          streak: p.streak,
          correctCount: p.correctCount,
          accuracyPct,
          lastAnswerIndex: p.lastAnswerIndex,
          lastAnswerCorrect: p.lastAnswerCorrect,
          lastPointsEarned: p.lastPointsEarned,
          answeredCurrent: qIdx >= 0 ? answeredMap[String(qIdx)] !== undefined : false,
          currentAnswerOption: qIdx >= 0 ? answeredMap[String(qIdx)]?.optionIndex : undefined,
        };
      })
      .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount);

    const teamLeaderboard =
      gameMode === 'team_battle'
        ? TEAM_CONFIGS.map((tm) => {
            const members = leaderboard.filter((p) => p.team === tm.id);
            const totalScore = members.reduce((sum, m) => sum + (m.score || 0), 0);
            return {
              id: tm.id,
              name: tm.name,
              color: tm.color,
              emoji: tm.emoji,
              membersCount: members.length,
              totalScore,
            };
          }).sort((a, b) => b.totalScore - a.totalScore)
        : [];

    const optionCounts = [0, 0, 0, 0];
    if (qIdx >= 0) {
      for (const p of leaderboard) {
        if (
          typeof p.currentAnswerOption === 'number' &&
          p.currentAnswerOption >= 0 &&
          p.currentAnswerOption < 4
        ) {
          optionCounts[p.currentAnswerOption] += 1;
        }
      }
    }

    return {
      pin: room.pin,
      title: room.title,
      subject: room.subject,
      mode: room.mode,
      teacherUserId: room.teacherUserId,
      teacherName: room.teacherName,
      status: room.status,
      currentQuestionIndex: room.currentQuestionIndex,
      questionStartedAt: room.questionStartedAt,
      isLocked: room.isLocked,
      settings: { ...settings, gameMode },
      gameMode,
      treasureMultiplier: gameMode === 'treasure' && qIdx >= 0 ? getTreasureMultiplier(room.pin, qIdx) : 1,
      teamLeaderboard,
      questionsCount: sanitizedQuestions.length,
      questions: sanitizedQuestions,
      participants: leaderboard,
      top5: leaderboard.slice(0, 5),
      optionCounts,
      answeredCount: leaderboard.filter((p) => p.answeredCurrent).length,
    };
  }

  async function broadcastRoomUpdate(pin: string) {
    const publicPayload = await buildRoomPayload(pin, false);
    if (publicPayload) {
      deps.broadcastWs({
        type: 'kitest_lite:room_update',
        pin,
        room: publicPayload,
      });
    }
    return publicPayload;
  }

  function scheduleBotAnswersForQuestion(pin: string, qIndex: number) {
    sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1)
      .then(async (roomRows) => {
        const room = roomRows[0];
        if (!room || room.status !== 'question' || room.currentQuestionIndex !== qIndex) return;
        const questions = safeJsonParse<KitestLiteQuestion[]>(room.questionsJson, []);
        const q = questions[qIndex];
        if (!q) return;

        const parts = await sqlDb
          .select()
          .from(kitestLiteParticipants)
          .where(eq(kitestLiteParticipants.roomPin, pin));
        const bots = parts.filter((p) => p.participantKey.startsWith('bot_'));
        if (bots.length === 0) return;

        const maxDelayMs = Math.max(2500, Math.min(7000, ((q.timeLimitSec || 20) - 2) * 1000));
        bots.forEach((bot, bIdx) => {
          const delay = 1400 + Math.floor((maxDelayMs - 1400) * ((bIdx + 1) / (bots.length + 1))) + crypto.randomInt(0, 600);
          setTimeout(async () => {
            try {
              const latestRoomRows = await sqlDb
                .select()
                .from(kitestLiteRooms)
                .where(eq(kitestLiteRooms.pin, pin))
                .limit(1);
              const latestRoom = latestRoomRows[0];
              if (!latestRoom || latestRoom.status !== 'question' || latestRoom.currentQuestionIndex !== qIndex) return;

              const [freshBot] = await sqlDb
                .select()
                .from(kitestLiteParticipants)
                .where(eq(kitestLiteParticipants.id, bot.id))
                .limit(1);
              if (!freshBot) return;
              const answeredMap = safeJsonParse<Record<string, any>>(freshBot.answeredJson, {});
              if (answeredMap[String(qIndex)] !== undefined) return;

              // Determine simulated answer (~72% accuracy)
              const willBeCorrect = crypto.randomInt(0, 100) < 74;
              const qType = q.questionType || 'multiple_choice';
              let optIdx = q.correctOptionIndex;
              let selIndices = q.correctOptionIndices || [q.correctOptionIndex];
              let ordItems = q.sequenceItems || q.options;

              if (!willBeCorrect) {
                if (qType === 'sequence') {
                  ordItems = [...(q.sequenceItems || q.options)].reverse();
                } else if (qType === 'multi_select') {
                  selIndices = [0];
                } else {
                  const wrongChoices = (q.options || []).map((_, idx) => idx).filter((idx) => idx !== q.correctOptionIndex);
                  optIdx = wrongChoices.length > 0 ? wrongChoices[crypto.randomInt(0, wrongChoices.length)] : 0;
                }
              }

              const latestSettings = safeJsonParse<Record<string, any>>(latestRoom.settingsJson, {});
              const gameMode = normalizeLiveGameMode(latestSettings.gameMode);
              const wrongCountBefore = Object.values(answeredMap).filter(
                (entry: any) => entry && entry.isCorrect === false
              ).length;
              const livesBefore = Math.max(0, 3 - wrongCountBefore);

              const isCorrect = evaluateQuestionSubmission(q, {
                optionIndex: optIdx,
                selectedIndices: selIndices,
                orderedItems: ordItems,
              });
              const speedRatio = Math.max(0.25, Math.min(0.95, 1 - delay / ((q.timeLimitSec || 20) * 1200)));
              const newStreak = isCorrect ? freshBot.streak + 1 : 0;
              const pointsEarned = computeModePoints({
                gameMode,
                basePoints: q.points || 1000,
                speedRatio,
                newStreak,
                isCorrect,
                livesBefore,
                pin,
                qIdx: qIndex,
              });

              answeredMap[String(qIndex)] = {
                optionIndex: optIdx,
                selectedIndices: selIndices,
                orderedItems: ordItems,
                isCorrect,
                pointsEarned,
                answeredAt: new Date().toISOString(),
              };

              await sqlDb
                .update(kitestLiteParticipants)
                .set({
                  score: freshBot.score + pointsEarned,
                  streak: newStreak,
                  correctCount: freshBot.correctCount + (isCorrect ? 1 : 0),
                  lastAnswerIndex: optIdx,
                  lastAnswerCorrect: isCorrect,
                  lastPointsEarned: pointsEarned,
                  answeredJson: JSON.stringify(answeredMap),
                  updatedAt: new Date(),
                })
                .where(eq(kitestLiteParticipants.id, freshBot.id));

              await broadcastRoomUpdate(pin);
            } catch {}
          }, delay);
        });
      })
      .catch(() => {});
  }

  // ==========================================
  // 1. SAVED QUIZZES LIBRARY & CREATOR
  // ==========================================
  router.get('/quizzes', async (req, res) => {
    await ensureSeededQuizzesAndTournaments();
    const caller = await resolveTeacherCaller(req);
    try {
      const rows = await sqlDb
        .select()
        .from(quizGames)
        .orderBy(desc(quizGames.updatedAt));
      const visible = rows
        .filter((r) => {
          if (r.deletedAt) return false;
          if (r.isPublic) return true;
          if (!caller) return false;
          return r.creatorAppUserId === caller.id || caller.role === 'admin';
        })
        .map((r) => {
          const questions = safeJsonParse<KitestLiteQuestion[]>(r.questionsJson, []);
          return {
            id: r.id,
            quizKey: r.quizKey,
            creatorAppUserId: r.creatorAppUserId,
            creatorName: r.creatorName,
            title: r.title,
            description: r.description,
            subject: r.subject,
            topic: r.topic,
            coverImageUrl: r.coverImageUrl,
            isPublic: r.isPublic,
            playsCount: r.playsCount,
            questionsCount: questions.length,
            questions,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
          };
        });
      return res.json({ success: true, quizzes: visible });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/quizzes', async (req, res) => {
    const caller = await resolveTeacherCaller(req);
    if (!caller) {
      return res.status(401).json({
        error: "Viktorina saqlash uchun avval KITEST hisobingizga kiring!",
      });
    }

    const {
      quizKey,
      title,
      description,
      subject,
      topic,
      coverImageUrl,
      isPublic,
      questions: rawQuestions,
    } = req.body || {};

    const cleanTitle = String(title || '').trim().slice(0, 120);
    if (!cleanTitle || !Array.isArray(rawQuestions) || rawQuestions.length === 0) {
      return res.status(400).json({
        error: "O'yin nomi va kamida 1 ta to'g'ri tuzilgan savol kiriting!",
      });
    }

    const normalizedQuestions = rawQuestions
      .map((q: any, idx: number) => normalizeQuestion(q, idx))
      .filter((x): x is KitestLiteQuestion => Boolean(x));

    if (normalizedQuestions.length === 0) {
      return res.status(400).json({
        error: "Savollar matni va javob variantlari to'g'ri to'ldirilishi shart!",
      });
    }

    const targetKey =
      String(quizKey || '').trim() ||
      `quiz_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    try {
      const existing = await sqlDb
        .select()
        .from(quizGames)
        .where(eq(quizGames.quizKey, targetKey))
        .limit(1);

      let savedRecord: any = null;
      if (existing[0]) {
        if (existing[0].creatorAppUserId !== caller.id && caller.role !== 'admin') {
          return res.status(403).json({ error: "Faqat muallif tahrirlay oladi!" });
        }
        const [updated] = await sqlDb
          .update(quizGames)
          .set({
            title: cleanTitle,
            description: String(description || '').trim(),
            subject: String(subject || 'Umumiy').trim(),
            topic: String(topic || '').trim(),
            coverImageUrl: String(coverImageUrl || '').trim(),
            isPublic: isPublic !== false,
            questionsJson: JSON.stringify(normalizedQuestions),
            deletedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(quizGames.quizKey, targetKey))
          .returning();
        savedRecord = updated;
      } else {
        const [inserted] = await sqlDb
          .insert(quizGames)
          .values({
            quizKey: targetKey,
            creatorAppUserId: caller.id,
            creatorName: caller.name,
            title: cleanTitle,
            description: String(description || '').trim(),
            subject: String(subject || 'Umumiy').trim(),
            topic: String(topic || '').trim(),
            coverImageUrl: String(coverImageUrl || '').trim(),
            isPublic: isPublic !== false,
            questionsJson: JSON.stringify(normalizedQuestions),
            playsCount: 0,
          })
          .returning();
        savedRecord = inserted;
      }

      const savedTest = deps.saveCustomTestToDb?.({
        quizKey: targetKey,
        title: cleanTitle,
        description: String(description || '').trim(),
        subject: String(subject || 'Umumiy').trim(),
        authorId: caller.id,
        authorName: caller.name,
        authorEmail: caller.email,
        questions: normalizedQuestions,
      });

      await logPlatformActivity({
        actorAppUserId: caller.id,
        actorEmail: caller.email,
        category: 'quiz',
        action: 'quiz_saved',
        message: `Viktorina saqlandi: ${cleanTitle}`,
      });

      return res.status(201).json({
        success: true,
        quizKey: targetKey,
        quiz: savedRecord
          ? {
              id: savedRecord.id,
              quizKey: savedRecord.quizKey,
              creatorAppUserId: savedRecord.creatorAppUserId,
              creatorName: savedRecord.creatorName,
              title: savedRecord.title,
              description: savedRecord.description,
              subject: savedRecord.subject,
              topic: savedRecord.topic,
              coverImageUrl: savedRecord.coverImageUrl,
              isPublic: savedRecord.isPublic,
              playsCount: savedRecord.playsCount,
              questionsCount: normalizedQuestions.length,
              questions: normalizedQuestions,
              createdAt: savedRecord.createdAt,
              updatedAt: savedRecord.updatedAt,
            }
          : undefined,
        savedTest,
        questionsCount: normalizedQuestions.length,
        message: "Viktorina hamda Testlar bo'limiga muvaffaqiyatli saqlandi!",
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // 1B. AI QUESTION GENERATOR FOR KITEST QUIZ
  // ==========================================
  router.post('/ai-generate-questions', async (req, res) => {
    const caller = await resolveTeacherCaller(req);
    if (!caller) {
      return res.status(401).json({
        error: 'AI savol yaratish uchun avval KITEST hisobingizga kiring!',
      });
    }

    const ai = deps.getGeminiClient?.();
    if (!ai) {
      return res.status(503).json({
        error: "GEMINI_API_KEY sozlanmagan. AI savol generatsiyasi uchun kalit kerak.",
      });
    }

    const subject = String(req.body?.subject || 'Umumiy fanlar').trim();
    const topic = String(req.body?.topic || req.body?.prompt || subject).trim();
    if (!topic || topic.length < 2) {
      return res.status(400).json({
        error: "Savol yaratish uchun mavzu yoki fan nomini kiriting!",
      });
    }

    try {
      const generated = await generateQuizQuestionsWithAi(ai, {
        topic,
        subject,
        count: Number(req.body?.count) || 5,
        difficulty: String(req.body?.difficulty || "O'rta"),
        questionTypeMode: String(req.body?.questionTypeMode || 'mixed'),
        timeLimitSec: Number(req.body?.timeLimitSec) || 20,
        points: Number(req.body?.points) || 1000,
      });

      await logPlatformActivity({
        actorAppUserId: caller.id,
        actorEmail: caller.email,
        category: 'quiz',
        action: 'ai_questions_generated',
        message: `AI orqali ${generated.questions.length} ta KITEST QUIZ savoli yaratildi: ${topic.slice(0, 60)}`,
      });

      return res.json({
        success: true,
        titleSuggested: generated.titleSuggested,
        questions: generated.questions,
        count: generated.questions.length,
      });
    } catch (err: any) {
      console.error('[KITEST QUIZ AI Generate Error]:', err);
      return res.status(502).json({
        error: err?.message || "AI savollar yaratishda xatolik yuz berdi.",
      });
    }
  });

  router.delete('/quizzes/:quizKey', async (req, res) => {
    const caller = await resolveTeacherCaller(req);
    if (!caller) return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    const quizKey = String(req.params.quizKey || '').trim();
    const rows = await sqlDb
      .select()
      .from(quizGames)
      .where(eq(quizGames.quizKey, quizKey))
      .limit(1);
    if (!rows[0]) return res.status(404).json({ error: 'Viktorina topilmadi.' });
    if (rows[0].creatorAppUserId !== caller.id && caller.role !== 'admin') {
      return res.status(403).json({ error: 'Ruxsat rad etildi.' });
    }
    await sqlDb
      .update(quizGames)
      .set({ deletedAt: new Date() })
      .where(eq(quizGames.quizKey, quizKey));
    deps.deleteCustomTestFromDb?.(quizKey);
    await logPlatformActivity({
      actorAppUserId: caller.id,
      actorEmail: caller.email,
      category: 'quiz',
      action: 'quiz_deleted',
      message: `Viktorina o'chirildi: ${rows[0].title}`,
    });
    return res.json({ success: true });
  });

  router.post('/quizzes/:quizKey/launch-room', async (req, res) => {
    const caller = await resolveTeacherCaller(req);
    if (!caller) {
      return res.status(401).json({
        error: "Jonli xona ochish uchun avval KITEST hisobingizga kiring!",
      });
    }
    const quizKey = String(req.params.quizKey || '').trim();
    const rows = await sqlDb
      .select()
      .from(quizGames)
      .where(eq(quizGames.quizKey, quizKey))
      .limit(1);
    const quiz = rows[0];
    if (!quiz || quiz.deletedAt) {
      return res.status(404).json({ error: 'Viktorina topilmadi.' });
    }
    const questions = safeJsonParse<KitestLiteQuestion[]>(quiz.questionsJson, []);
    if (questions.length === 0) {
      return res.status(400).json({ error: 'Viktorinada savollar mavjud emas.' });
    }

    let pin = '';
    for (let attempt = 0; attempt < 15; attempt++) {
      const candidate = String(crypto.randomInt(100000, 999999));
      const exists = await sqlDb
        .select({ pin: kitestLiteRooms.pin })
        .from(kitestLiteRooms)
        .where(eq(kitestLiteRooms.pin, candidate))
        .limit(1);
      if (!exists[0]) {
        pin = candidate;
        break;
      }
    }
    if (!pin) pin = String(Date.now()).slice(-6);

    const mode = req.body?.mode === 'homework' ? 'homework' : 'live';
    const gameMode = normalizeLiveGameMode(req.body?.gameMode);
    await sqlDb.insert(kitestLiteRooms).values({
      pin,
      title: quiz.title,
      subject: quiz.subject,
      mode,
      teacherUserId: caller.id,
      teacherName: caller.name,
      status: mode === 'homework' ? 'question' : 'lobby',
      currentQuestionIndex: mode === 'homework' ? 0 : -1,
      questionStartedAt: mode === 'homework' ? new Date().toISOString() : '',
      questionsJson: JSON.stringify(questions),
      settingsJson: JSON.stringify({
        enableMiniGames: req.body?.enableMiniGames !== false,
        enableMusic: req.body?.enableMusic !== false,
        gameMode,
        quizKey,
      }),
      isLocked: false,
    });

    await sqlDb
      .update(quizGames)
      .set({ playsCount: (quiz.playsCount || 0) + 1 })
      .where(eq(quizGames.quizKey, quizKey));

    const payload = await buildRoomPayload(pin, true);
    return res.status(201).json({ success: true, pin, room: payload });
  });

  // ==========================================
  // 2. LIVE ROOMS (EXISTING + ALL 5 QUESTION TYPES)
  // ==========================================
  router.get('/rooms', async (req, res) => {
    const teacher = await resolveTeacherCaller(req);
    if (!teacher) {
      return res.status(401).json({ error: 'Avval KITEST hisobingizga kiring.' });
    }
    try {
      const allRooms = await sqlDb.select().from(kitestLiteRooms);
      const mine = allRooms
        .filter((r) => r.teacherUserId === teacher.id || teacher.role === 'admin')
        .slice(-30)
        .reverse()
        .map((r) => ({
          pin: r.pin,
          title: r.title,
          subject: r.subject,
          mode: r.mode,
          status: r.status,
          isLocked: r.isLocked,
          questionsCount: safeJsonParse<any[]>(r.questionsJson, []).length,
          createdAt: r.createdAt,
        }));
      return res.json({ success: true, rooms: mine, isPremium: teacher.isPremium });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/rooms', async (req, res) => {
    const teacher = await resolveTeacherCaller(req);
    if (!teacher) {
      return res.status(401).json({
        error: 'O‘qituvchi sifatida xona ochish uchun avval KITEST hisobingizga kiring!',
      });
    }

    const mode = req.body?.mode === 'homework' ? 'homework' : 'live';
    const sourceTestId = String(req.body?.sourceTestId || '').trim();
    const saveToLibrary = Boolean(req.body?.saveToLibrary);
    let title = String(req.body?.title || '').trim();
    let subject = String(req.body?.subject || 'Umumiy').trim();
    let rawQuestions = Array.isArray(req.body?.questions) ? req.body.questions : [];

    if (sourceTestId) {
      const foundTest = deps.getAppTests().find((t) => String(t.id) === sourceTestId);
      if (!foundTest) {
        return res.status(404).json({ error: 'Tanlangan test topilmadi!' });
      }
      title = title || foundTest.title;
      subject = foundTest.subject || subject;
      rawQuestions = foundTest.questions || [];
    }

    if (!title || title.length < 2) {
      title = `${subject} — KITEST QUIZ`;
    }

    const formattedQuestions: KitestLiteQuestion[] = rawQuestions
      .map((q: any, idx: number) => normalizeQuestion(q, idx))
      .filter((x: KitestLiteQuestion | null): x is KitestLiteQuestion => Boolean(x));

    if (formattedQuestions.length === 0) {
      return res.status(400).json({
        error: 'Kamida 1 ta savol va variantlar kiriting yoki mavjud testdan tanlang!',
      });
    }

    if (saveToLibrary && !sourceTestId) {
      deps.saveCustomTestToDb({
        id: `test_kl_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        title,
        subject,
        difficulty: "O'rta",
        author: teacher.name,
        authorId: teacher.id,
        description: `KITEST QUIZ studiyasida ${teacher.name} tomonidan yaratilgan test.`,
        questions: formattedQuestions.map((q) => ({
          id: q.id,
          text: q.text,
          imageUrl: q.imageUrl || '',
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          explanation: q.explanation || '',
          points: 10,
        })),
        createdAt: new Date().toISOString(),
        solvedCount: 0,
      });
    }

    let pin = '';
    for (let attempt = 0; attempt < 15; attempt++) {
      const candidate = String(crypto.randomInt(100000, 999999));
      const exists = await sqlDb
        .select({ pin: kitestLiteRooms.pin })
        .from(kitestLiteRooms)
        .where(eq(kitestLiteRooms.pin, candidate))
        .limit(1);
      if (!exists[0]) {
        pin = candidate;
        break;
      }
    }
    if (!pin) pin = String(Date.now()).slice(-6);

    const settings = {
      enableMiniGames: req.body?.enableMiniGames !== false,
      enableMusic: req.body?.enableMusic !== false,
      shuffleOptions: Boolean(req.body?.shuffleOptions),
      pointsMultiplier: Math.max(1, Number(req.body?.pointsMultiplier) || 1),
      gameMode: normalizeLiveGameMode(req.body?.gameMode),
    };

    try {
      await sqlDb.insert(kitestLiteRooms).values({
        pin,
        title,
        subject,
        mode,
        teacherUserId: teacher.id,
        teacherName: teacher.name,
        status: mode === 'homework' ? 'question' : 'lobby',
        currentQuestionIndex: mode === 'homework' ? 0 : -1,
        questionStartedAt: mode === 'homework' ? new Date().toISOString() : '',
        questionsJson: JSON.stringify(formattedQuestions),
        settingsJson: JSON.stringify(settings),
        isLocked: false,
      });

      const roomPayload = await buildRoomPayload(pin, true);
      return res.status(201).json({ success: true, pin, room: roomPayload });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.get('/rooms/:pin', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const teacher = await resolveTeacherCaller(req);
    const existingRows = await sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1);
    if (!existingRows[0]) {
      return res.status(404).json({ error: `"${pin}" PIN kodli xona topilmadi!` });
    }
    const isTeacherOwner =
      teacher && (existingRows[0].teacherUserId === teacher.id || teacher.role === 'admin');
    const payload = await buildRoomPayload(pin, Boolean(isTeacherOwner));
    return res.json({ success: true, room: payload });
  });

  router.post('/rooms/:pin/join', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const name = String(req.body?.name || '').trim().slice(0, 32);
    const avatar = req.body?.avatar || { emoji: '🦊', bg: '#4F46E5', accessory: 'crown' };
    const providedKey = String(req.body?.participantKey || '').trim();

    if (!pin || pin.length < 4) {
      return res.status(400).json({ error: 'To‘g‘ri xona PIN kodini kiriting!' });
    }
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Ismingiz yoki taxallusingizni kiriting (kamida 2 belgi)!' });
    }

    const roomRows = await sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1);
    const room = roomRows[0];
    if (!room) {
      return res.status(404).json({ error: `"${pin}" kodli jonli o‘yin xonasi topilmadi!` });
    }
    if (room.isLocked && !providedKey) {
      return res.status(403).json({ error: 'Xona egasi kirishni vaqtincha yopgan.' });
    }

    const participantKey =
      providedKey || `stu_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    const existingParts = await sqlDb
      .select()
      .from(kitestLiteParticipants)
      .where(
        and(
          eq(kitestLiteParticipants.roomPin, pin),
          eq(kitestLiteParticipants.participantKey, participantKey)
        )
      )
      .limit(1);

    const authUser = await resolveTeacherCaller(req);
    const roomSettings = safeJsonParse<Record<string, any>>(room.settingsJson, {});
    const gameMode = normalizeLiveGameMode(roomSettings.gameMode);
    const rawAvatar = req.body?.avatar || { emoji: '🦊', bg: '#4F46E5', accessory: 'crown' };
    let chosenTeam = String(req.body?.team || rawAvatar?.team || '').trim();
    if (gameMode === 'team_battle' && !TEAM_CONFIGS.some((t) => t.id === chosenTeam)) {
      const existingAll = await sqlDb
        .select({ id: kitestLiteParticipants.id })
        .from(kitestLiteParticipants)
        .where(eq(kitestLiteParticipants.roomPin, pin));
      chosenTeam = TEAM_CONFIGS[existingAll.length % TEAM_CONFIGS.length].id;
    }
    const avatarPayload = {
      ...rawAvatar,
      ...(chosenTeam ? { team: chosenTeam } : {}),
      ...(authUser?.id ? { appUserId: authUser.id } : {}),
    };

    if (existingParts[0]) {
      await sqlDb
        .update(kitestLiteParticipants)
        .set({
          name,
          avatarJson: JSON.stringify(avatarPayload),
          updatedAt: new Date(),
        })
        .where(eq(kitestLiteParticipants.id, existingParts[0].id));
    } else {
      await sqlDb.insert(kitestLiteParticipants).values({
        roomPin: pin,
        participantKey,
        name,
        avatarJson: JSON.stringify(avatarPayload),
        score: 0,
        streak: 0,
        correctCount: 0,
        lastAnswerIndex: -1,
        lastAnswerCorrect: false,
        lastPointsEarned: 0,
        answeredJson: '{}',
      });
    }

    const roomPayload = await broadcastRoomUpdate(pin);
    return res.json({ success: true, participantKey, room: roomPayload });
  });

  router.patch('/rooms/:pin/avatar', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const participantKey = String(req.body?.participantKey || '').trim();
    const name = req.body?.name ? String(req.body.name).trim().slice(0, 32) : undefined;
    const avatar = req.body?.avatar;
    if (!participantKey) return res.status(400).json({ error: 'Ishtirokchi kaliti topilmadi.' });

    const rows = await sqlDb
      .select()
      .from(kitestLiteParticipants)
      .where(
        and(
          eq(kitestLiteParticipants.roomPin, pin),
          eq(kitestLiteParticipants.participantKey, participantKey)
        )
      )
      .limit(1);
    if (!rows[0]) return res.status(404).json({ error: 'Ishtirokchi topilmadi.' });

    await sqlDb
      .update(kitestLiteParticipants)
      .set({
        name: name || rows[0].name,
        avatarJson: avatar ? JSON.stringify(avatar) : rows[0].avatarJson,
        updatedAt: new Date(),
      })
      .where(eq(kitestLiteParticipants.id, rows[0].id));

    const roomPayload = await broadcastRoomUpdate(pin);
    return res.json({ success: true, room: roomPayload });
  });

  router.post('/rooms/:pin/control', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const action = String(req.body?.action || '').trim();
    const teacher = await resolveTeacherCaller(req);
    if (!teacher) return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });

    const roomRows = await sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1);
    const room = roomRows[0];
    if (!room) return res.status(404).json({ error: 'Xona topilmadi.' });
    if (room.teacherUserId !== teacher.id && teacher.role !== 'admin') {
      return res.status(403).json({ error: 'Faqat xona egasi boshqara oladi!' });
    }

    const questions = safeJsonParse<KitestLiteQuestion[]>(room.questionsJson, []);

    if (action === 'lock' || action === 'unlock') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({ isLocked: action === 'lock', updatedAt: new Date() })
        .where(eq(kitestLiteRooms.pin, pin));
    } else if (action === 'add_bots') {
      const existingParts = await sqlDb
        .select()
        .from(kitestLiteParticipants)
        .where(eq(kitestLiteParticipants.roomPin, pin));
      const existingKeys = new Set(existingParts.map((p) => p.participantKey));
      const sampleBots = [
        { key: 'bot_alisher', name: 'Alisher (AI)', avatar: { emoji: '🤖', bg: '#1368CE', accessory: '⚡', team: 'red' } },
        { key: 'bot_madina', name: 'Madina (AI)', avatar: { emoji: '🦉', bg: '#9333EA', accessory: '👑', team: 'blue' } },
        { key: 'bot_sardor', name: 'Sardor (AI)', avatar: { emoji: '🦁', bg: '#26890C', accessory: '🔥', team: 'gold' } },
        { key: 'bot_zarina', name: 'Zarina (AI)', avatar: { emoji: '🐼', bg: '#D89E00', accessory: '🎓', team: 'green' } },
      ];
      for (const b of sampleBots) {
        if (!existingKeys.has(b.key)) {
          await sqlDb.insert(kitestLiteParticipants).values({
            roomPin: pin,
            participantKey: b.key,
            name: b.name,
            avatarJson: JSON.stringify(b.avatar),
            score: 0,
            streak: 0,
            correctCount: 0,
            lastAnswerIndex: -1,
            lastAnswerCorrect: false,
            lastPointsEarned: 0,
            answeredJson: '{}',
          });
        }
      }
    } else if (action === 'kick' && req.body?.participantKey) {
      await sqlDb
        .delete(kitestLiteParticipants)
        .where(
          and(
            eq(kitestLiteParticipants.roomPin, pin),
            eq(kitestLiteParticipants.participantKey, String(req.body.participantKey))
          )
        );
    } else if (action === 'start') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({
          status: 'countdown',
          currentQuestionIndex: 0,
          questionStartedAt: new Date().toISOString(),
          updatedAt: new Date(),
        })
        .where(eq(kitestLiteRooms.pin, pin));

      const countdownPayload = await broadcastRoomUpdate(pin);
      setTimeout(async () => {
        try {
          const latest = await sqlDb
            .select()
            .from(kitestLiteRooms)
            .where(eq(kitestLiteRooms.pin, pin))
            .limit(1);
          if (latest[0] && latest[0].status === 'countdown') {
            await sqlDb
              .update(kitestLiteRooms)
              .set({
                status: 'question',
                questionStartedAt: new Date().toISOString(),
                updatedAt: new Date(),
              })
              .where(eq(kitestLiteRooms.pin, pin));
            await broadcastRoomUpdate(pin);
            scheduleBotAnswersForQuestion(pin, 0);
          }
        } catch {}
      }, 3200);
      const teacherCountdown = await buildRoomPayload(pin, true);
      return res.json({ success: true, room: teacherCountdown || countdownPayload });
    } else if (action === 'reveal') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({ status: 'reveal', updatedAt: new Date() })
        .where(eq(kitestLiteRooms.pin, pin));
    } else if (action === 'minigame') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({ status: 'minigame', updatedAt: new Date() })
        .where(eq(kitestLiteRooms.pin, pin));
    } else if (action === 'next') {
      const nextIdx = room.currentQuestionIndex + 1;
      if (nextIdx >= questions.length) {
        await sqlDb
          .update(kitestLiteRooms)
          .set({ status: 'finished', updatedAt: new Date() })
          .where(eq(kitestLiteRooms.pin, pin));
        await awardRoomParticipantsOnce(pin, room.title, questions.length);
      } else {
        await sqlDb
          .update(kitestLiteRooms)
          .set({
            status: 'question',
            currentQuestionIndex: nextIdx,
            questionStartedAt: new Date().toISOString(),
            updatedAt: new Date(),
          })
          .where(eq(kitestLiteRooms.pin, pin));
        scheduleBotAnswersForQuestion(pin, nextIdx);
      }
    } else if (action === 'finish') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({ status: 'finished', updatedAt: new Date() })
        .where(eq(kitestLiteRooms.pin, pin));
      await awardRoomParticipantsOnce(pin, room.title, questions.length);
    } else if (action === 'restart') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({
          status: 'lobby',
          currentQuestionIndex: -1,
          questionStartedAt: '',
          updatedAt: new Date(),
        })
        .where(eq(kitestLiteRooms.pin, pin));
      await sqlDb
        .update(kitestLiteParticipants)
        .set({
          score: 0,
          streak: 0,
          correctCount: 0,
          lastAnswerIndex: -1,
          lastAnswerCorrect: false,
          lastPointsEarned: 0,
          answeredJson: '{}',
        })
        .where(eq(kitestLiteParticipants.roomPin, pin));
    }

    const updatedRoom = await broadcastRoomUpdate(pin);
    const teacherRoom = await buildRoomPayload(pin, true);
    return res.json({ success: true, room: teacherRoom || updatedRoom });
  });

  router.post('/rooms/:pin/answer', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const participantKey = String(req.body?.participantKey || '').trim();
    const questionIndex = Number(req.body?.questionIndex);
    const optionIndex =
      req.body?.optionIndex !== undefined ? Number(req.body.optionIndex) : -1;
    const selectedIndices = Array.isArray(req.body?.selectedIndices)
      ? req.body.selectedIndices.map(Number)
      : undefined;
    const orderedItems = Array.isArray(req.body?.orderedItems)
      ? req.body.orderedItems.map(String)
      : undefined;

    if (!participantKey || Number.isNaN(questionIndex)) {
      return res.status(400).json({ error: 'Javob ma’lumotlari to‘liq emas.' });
    }

    const roomRows = await sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1);
    const room = roomRows[0];
    if (!room) return res.status(404).json({ error: 'Xona topilmadi.' });

    const questions = safeJsonParse<KitestLiteQuestion[]>(room.questionsJson, []);
    const q = questions[questionIndex];
    if (!q) return res.status(400).json({ error: 'Savol topilmadi.' });

    if (room.mode === 'live' && room.status !== 'question') {
      return res.status(409).json({ error: 'Bu savolga javob berish vaqti tugagan!' });
    }

    const partRows = await sqlDb
      .select()
      .from(kitestLiteParticipants)
      .where(
        and(
          eq(kitestLiteParticipants.roomPin, pin),
          eq(kitestLiteParticipants.participantKey, participantKey)
        )
      )
      .limit(1);
    const part = partRows[0];
    if (!part) return res.status(404).json({ error: 'Ishtirokchi topilmadi.' });

    const answeredMap = safeJsonParse<Record<string, any>>(part.answeredJson, {});
    if (answeredMap[String(questionIndex)] !== undefined) {
      return res.json({
        success: true,
        alreadyAnswered: true,
        isCorrect: answeredMap[String(questionIndex)].isCorrect,
        pointsEarned: answeredMap[String(questionIndex)].pointsEarned,
        correctOptionIndex: q.correctOptionIndex,
        correctOptionIndices: q.correctOptionIndices,
        sequenceItems: q.sequenceItems,
        explanation: q.explanation || '',
      });
    }

    const roomSettings = safeJsonParse<Record<string, any>>(room.settingsJson, {});
    const gameMode = normalizeLiveGameMode(roomSettings.gameMode);
    const wrongCountBefore = Object.values(answeredMap).filter(
      (entry: any) => entry && entry.isCorrect === false
    ).length;
    const livesBefore = Math.max(0, 3 - wrongCountBefore);

    const isCorrect = evaluateQuestionSubmission(q, {
      optionIndex,
      selectedIndices,
      orderedItems,
    });
    const elapsedMs = room.questionStartedAt
      ? Math.max(200, Date.now() - new Date(room.questionStartedAt).getTime())
      : 3000;
    const maxMs = (q.timeLimitSec || 20) * 1000;
    const speedRatio = Math.max(0.15, Math.min(1, 1 - elapsedMs / (maxMs * 1.4)));
    const newStreak = isCorrect ? part.streak + 1 : 0;
    const pointsEarned = computeModePoints({
      gameMode,
      basePoints: q.points || 1000,
      speedRatio,
      newStreak,
      isCorrect,
      livesBefore,
      pin,
      qIdx: questionIndex,
    });

    answeredMap[String(questionIndex)] = {
      optionIndex,
      selectedIndices,
      orderedItems,
      isCorrect,
      pointsEarned,
      answeredAt: new Date().toISOString(),
    };

    const nextScore = part.score + pointsEarned;
    const nextCorrectCount = part.correctCount + (isCorrect ? 1 : 0);

    await sqlDb
      .update(kitestLiteParticipants)
      .set({
        score: nextScore,
        streak: newStreak,
        correctCount: nextCorrectCount,
        lastAnswerIndex: optionIndex,
        lastAnswerCorrect: isCorrect,
        lastPointsEarned: pointsEarned,
        answeredJson: JSON.stringify(answeredMap),
        updatedAt: new Date(),
      })
      .where(eq(kitestLiteParticipants.id, part.id));

    const updatedRoom = await broadcastRoomUpdate(pin);
    return res.json({
      success: true,
      isCorrect,
      pointsEarned,
      newScore: nextScore,
      streak: newStreak,
      correctOptionIndex: q.correctOptionIndex,
      correctOptionIndices: q.correctOptionIndices,
      sequenceItems: q.sequenceItems,
      explanation: q.explanation || '',
      room: updatedRoom,
    });
  });

  router.post('/rooms/:pin/minigame-score', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const participantKey = String(req.body?.participantKey || '').trim();
    const bonusPoints = Math.min(350, Math.max(0, Math.round(Number(req.body?.bonusPoints) || 0)));
    if (!participantKey) return res.status(400).json({ error: 'Ishtirokchi kaliti kerak.' });

    const partRows = await sqlDb
      .select()
      .from(kitestLiteParticipants)
      .where(
        and(
          eq(kitestLiteParticipants.roomPin, pin),
          eq(kitestLiteParticipants.participantKey, participantKey)
        )
      )
      .limit(1);
    const part = partRows[0];
    if (!part) return res.status(404).json({ error: 'Ishtirokchi topilmadi.' });

    const nextScore = part.score + bonusPoints;
    await sqlDb
      .update(kitestLiteParticipants)
      .set({ score: nextScore, lastPointsEarned: bonusPoints, updatedAt: new Date() })
      .where(eq(kitestLiteParticipants.id, part.id));

    const updatedRoom = await broadcastRoomUpdate(pin);
    return res.json({ success: true, newScore: nextScore, room: updatedRoom });
  });

  // ==========================================
  // 3. SOLO PRACTICE, BOTS & TOURNAMENTS
  // ==========================================
  router.post('/solo/complete', async (req, res) => {
    const caller = await resolveTeacherCaller(req);
    const {
      quizKey,
      sourceTestId,
      soloSessionId,
      playerName,
      avatarEmoji,
      answers,
      durationSec,
      mode,
      tournamentId,
    } = req.body || {};

    if ((!quizKey && !sourceTestId) || !Array.isArray(answers)) {
      return res.status(400).json({ error: 'Viktorina va javoblar yuborilishi shart.' });
    }

    let quizTitle = '';
    let questions: KitestLiteQuestion[] = [];

    if (quizKey) {
      const rows = await sqlDb
        .select()
        .from(quizGames)
        .where(eq(quizGames.quizKey, String(quizKey)))
        .limit(1);
      if (rows[0]) {
        quizTitle = rows[0].title;
        questions = safeJsonParse<KitestLiteQuestion[]>(rows[0].questionsJson, []);
      }
    }

    if (questions.length === 0) {
      const lookupTestId = String(
        sourceTestId || (String(quizKey || '').startsWith('test_') ? String(quizKey).slice(5) : '')
      ).trim();
      if (lookupTestId) {
        const foundTest = deps.getAppTests().find((t) => String(t.id) === lookupTestId);
        if (foundTest && Array.isArray(foundTest.questions)) {
          quizTitle = String(foundTest.title || 'KITEST Test');
          questions = foundTest.questions
            .map((q: any, idx: number) => normalizeQuestion(q, idx))
            .filter((x: KitestLiteQuestion | null): x is KitestLiteQuestion => Boolean(x));
        }
      }
    }

    if (!quizTitle || questions.length === 0) {
      return res.status(404).json({ error: 'Viktorina topilmadi.' });
    }

    let totalScore = 0;
    let correctCount = 0;
    let streak = 0;
    let fastestMs = 999999;

    const breakdown = questions.map((q, idx) => {
      const sub = answers.find((a: any) => Number(a.questionIndex) === idx) || {};
      const ok = evaluateQuestionSubmission(q, sub);
      const timeTakenMs = Math.max(400, Number(sub.timeTakenMs) || 4000);
      if (ok && timeTakenMs < fastestMs) fastestMs = timeTakenMs;
      streak = ok ? streak + 1 : 0;
      const speedBonus = ok
        ? Math.max(0.25, 1 - timeTakenMs / ((q.timeLimitSec || 20) * 1200))
        : 0;
      const pts = ok
        ? Math.round((q.points || 1000) * (0.5 + 0.5 * speedBonus)) +
          Math.min(250, (streak - 1) * 60)
        : 0;
      if (ok) correctCount += 1;
      totalScore += pts;
      return {
        questionId: q.id,
        text: q.text,
        isCorrect: ok,
        pointsEarned: pts,
        explanation: q.explanation || '',
      };
    });

    const accuracyPct =
      questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;
    const won = accuracyPct >= 60;

    // Deterministic simulated bots when mode === 'bots'
    const standings: Array<{
      name: string;
      avatarEmoji: string;
      score: number;
      accuracyPct: number;
      isUser?: boolean;
    }> = [
      {
        name: caller?.name || String(playerName || 'Siz'),
        avatarEmoji: String(avatarEmoji || '🦊'),
        score: totalScore,
        accuracyPct,
        isUser: true,
      },
    ];

    if (mode === 'bots') {
      const botNames = [
        { name: 'Alisher AI Bot', emoji: '🤖' },
        { name: 'Madina Turbo Bot', emoji: '🦉' },
        { name: 'Sardor Cyber Bot', emoji: '🦁' },
        { name: 'Zarina Mantiq Bot', emoji: '🐼' },
      ];
      const maxPossible = questions.reduce((acc, q) => acc + (q.points || 1000), 0);
      botNames.forEach((b, i) => {
        const factor = [0.82, 0.71, 0.63, 0.52][i] || 0.6;
        const botScore = Math.round(maxPossible * factor);
        standings.push({
          name: b.name,
          avatarEmoji: b.emoji,
          score: botScore,
          accuracyPct: Math.round(factor * 100),
        });
      });
    }
    standings.sort((a, b) => b.score - a.score);
    const userRank = standings.findIndex((s) => s.isUser) + 1;

    let updatedStats = null;
    let rewardPoints = 0;
    let updatedUser = null;

    if (caller?.id) {
      updatedStats = await recordQuizUserPlay({
        appUserId: caller.id,
        quizTitle,
        score: totalScore,
        correctCount,
        totalQuestions: questions.length,
        won: standings[0]?.isUser ? true : won,
        fastestMs: fastestMs < 999999 ? fastestMs : undefined,
        mode: String(mode || 'solo'),
      });

      const dedupKey = soloSessionId ? `${caller.id}::${String(soloSessionId)}` : '';
      if (!dedupKey || !claimedSoloIds.has(dedupKey)) {
        if (dedupKey) {
          claimedSoloIds.add(dedupKey);
          if (claimedSoloIds.size > 1500) {
            const first = claimedSoloIds.values().next().value;
            if (first) claimedSoloIds.delete(first);
          }
        }
        updatedUser = deps.awardUserQuizBonus?.(caller.id, 10, `${quizTitle} (KITEST QUIZ)`) || null;
        rewardPoints = updatedUser ? 10 : 0;
      }
    }

    if (tournamentId && caller?.id) {
      try {
        await sqlDb.insert(quizTournamentEntries).values({
          tournamentId: Number(tournamentId),
          appUserId: caller.id,
          userName: caller.name,
          avatarEmoji: String(avatarEmoji || '🦊'),
          score: totalScore,
          accuracyPct,
          durationSec: Math.max(1, Number(durationSec) || 20),
        });
      } catch {}
    }

    return res.json({
      success: true,
      score: totalScore,
      correctCount,
      totalQuestions: questions.length,
      accuracyPct,
      durationSec: Math.max(1, Number(durationSec) || 15),
      standings,
      userRank,
      breakdown,
      stats: updatedStats,
      rewardPoints,
      updatedUser,
    });
  });

  router.post('/bonus-game/claim', async (req, res) => {
    const caller = await resolveTeacherCaller(req);
    const cleanTitle = String(req.body?.title || 'Kahoot Bonus O‘yin').trim().slice(0, 120);
    const miniScore = Math.max(0, Math.min(2000, Math.round(Number(req.body?.miniScore) || 0)));
    const claimKey = String(req.body?.claimKey || `bonus_${Date.now()}`).trim().slice(0, 120);
    const playerName = String(req.body?.playerName || caller?.name || 'Siz').trim().slice(0, 40);
    const avatarEmoji = String(req.body?.avatarEmoji || '🦊').trim().slice(0, 8);

    const botPool = [
      { name: 'Alisher AI', avatarEmoji: '🤖', score: 350 },
      { name: 'Madina Turbo', avatarEmoji: '🦉', score: 290 },
      { name: 'Sardor Cyber', avatarEmoji: '🦁', score: 220 },
      { name: 'Zarina Mantiq', avatarEmoji: '🐼', score: 150 },
    ];
    const standings = [
      { name: playerName, avatarEmoji, score: miniScore, isUser: true },
      ...botPool.map((b) => ({ ...b, isUser: false })),
    ].sort((a, b) => b.score - a.score);
    const userRank = standings.findIndex((s) => s.isUser) + 1;

    if (!caller?.id) {
      return res.json({
        success: true,
        miniScore,
        standings,
        userRank,
        rewardPoints: 0,
        alreadyClaimed: false,
        updatedUser: null,
      });
    }

    const dedup = `${caller.id}::${claimKey}`;
    if (claimedBonusKeys.has(dedup)) {
      return res.json({
        success: true,
        miniScore,
        standings,
        userRank,
        rewardPoints: 0,
        alreadyClaimed: true,
        updatedUser: null,
      });
    }
    claimedBonusKeys.add(dedup);
    if (claimedBonusKeys.size > 1500) {
      const first = claimedBonusKeys.values().next().value;
      if (first) claimedBonusKeys.delete(first);
    }

    const updatedUser =
      deps.awardUserQuizBonus?.(caller.id, 10, `${cleanTitle} (Kahoot Bonus O'yin)`) || null;

    return res.json({
      success: true,
      miniScore,
      standings,
      userRank,
      rewardPoints: updatedUser ? 10 : 0,
      alreadyClaimed: false,
      updatedUser,
    });
  });

  router.get('/tournaments', async (_req, res) => {
    await ensureSeededQuizzesAndTournaments();
    try {
      const list = await sqlDb
        .select()
        .from(quizTournaments)
        .orderBy(desc(quizTournaments.id));
      const entries = await sqlDb
        .select()
        .from(quizTournamentEntries)
        .orderBy(desc(quizTournamentEntries.score));

      const enriched = list.map((t) => ({
        ...t,
        entries: entries.filter((e) => e.tournamentId === t.id).slice(0, 20),
      }));
      return res.json({ success: true, tournaments: enriched });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/tournaments', async (req, res) => {
    const caller = await resolveTeacherCaller(req);
    if (!caller) return res.status(401).json({ error: 'Turnir yaratish uchun kiring!' });
    const { title, description, category, subject, quizKey, prizeBadge } = req.body || {};
    if (!title) return res.status(400).json({ error: 'Turnir nomi kiritilishi shart!' });

    const [created] = await sqlDb
      .insert(quizTournaments)
      .values({
        tournamentKey: `tour_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        title: String(title).trim(),
        description: String(description || '').trim(),
        category: String(category || 'friends'),
        subject: String(subject || 'Umumiy'),
        quizKey: String(quizKey || 'quiz_demo_kitest_iq'),
        creatorAppUserId: caller.id,
        status: 'active',
        prizeBadge: String(prizeBadge || 'Turnir Kubogi 🏆'),
        endsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      })
      .returning();

    return res.status(201).json({ success: true, tournament: created });
  });

  router.get('/stats/:appUserId', async (req, res) => {
    const appUserId = String(req.params.appUserId || '').trim();
    try {
      const rows = await sqlDb
        .select()
        .from(quizUserStats)
        .where(eq(quizUserStats.appUserId, appUserId))
        .limit(1);
      const r = rows[0];
      if (!r) {
        return res.json({
          success: true,
          stats: {
            gamesPlayed: 0,
            winsCount: 0,
            winStreak: 0,
            bestWinStreak: 0,
            totalCorrect: 0,
            totalAnswered: 0,
            accuracyPct: 0,
            totalScore: 0,
            badges: [],
            history: [],
          },
        });
      }
      const accuracyPct =
        r.totalAnswered > 0 ? Math.round((r.totalCorrect / r.totalAnswered) * 100) : 0;
      return res.json({
        success: true,
        stats: {
          gamesPlayed: r.gamesPlayed,
          winsCount: r.winsCount,
          winStreak: r.winStreak,
          bestWinStreak: r.bestWinStreak,
          totalCorrect: r.totalCorrect,
          totalAnswered: r.totalAnswered,
          accuracyPct,
          totalScore: r.totalScore,
          fastestAnswerMs: r.fastestAnswerMs,
          badges: safeJsonParse<any[]>(r.badgesJson, []),
          history: safeJsonParse<any[]>(r.historyJson, []),
        },
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.get('/leaderboard', async (_req, res) => {
    try {
      const statsRows = await sqlDb
        .select()
        .from(quizUserStats)
        .orderBy(desc(quizUserStats.totalScore))
        .limit(50);
      const appUsers = deps.getAppUsers();
      const board = statsRows.map((s) => {
        const u = appUsers.find((usr) => String(usr.id) === s.appUserId);
        return {
          appUserId: s.appUserId,
          name: u?.name || 'O‘yinchi',
          username: u?.username || '',
          avatarUrl: u?.avatarUrl || '',
          gamesPlayed: s.gamesPlayed,
          winsCount: s.winsCount,
          totalScore: s.totalScore,
          accuracyPct:
            s.totalAnswered > 0
              ? Math.round((s.totalCorrect / s.totalAnswered) * 100)
              : 0,
          badges: safeJsonParse<any[]>(s.badgesJson, []),
        };
      });
      return res.json({ success: true, leaderboard: board });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // 4. MODERATION & ANTI-CHEAT REPORTS
  // ==========================================
  router.post('/reports', async (req, res) => {
    const { quizKey, roomPin, reporterAppUserId, reporterName, reason } = req.body || {};
    if (!reason || String(reason).trim().length < 3) {
      return res.status(400).json({ error: 'Shikoyat sababini kiriting.' });
    }
    const [created] = await sqlDb
      .insert(quizReports)
      .values({
        quizKey: String(quizKey || ''),
        roomPin: String(roomPin || ''),
        reporterAppUserId: String(reporterAppUserId || ''),
        reporterName: String(reporterName || 'Foydalanuvchi').slice(0, 60),
        reason: String(reason).trim().slice(0, 500),
        status: 'open',
      })
      .returning();
    return res.status(201).json({ success: true, report: created });
  });

  router.get('/reports', async (req, res) => {
    const adminToken = String(req.headers['x-admin-session'] || '').trim();
    if (!deps.verifyAdminSession(adminToken).valid) {
      return res.status(403).json({ error: 'Faqat Admin ko‘ra oladi.' });
    }
    const reports = await sqlDb
      .select()
      .from(quizReports)
      .orderBy(desc(quizReports.id))
      .limit(100);
    return res.json({ success: true, reports });
  });

  router.patch('/reports/:id', async (req, res) => {
    const adminToken = String(req.headers['x-admin-session'] || '').trim();
    if (!deps.verifyAdminSession(adminToken).valid) {
      return res.status(403).json({ error: 'Faqat Admin tasdiqlay oladi.' });
    }
    const id = Number(req.params.id);
    const status = String(req.body?.status || 'resolved');
    await sqlDb
      .update(quizReports)
      .set({ status })
      .where(eq(quizReports.id, id));
    return res.json({ success: true });
  });

  return router;
}
