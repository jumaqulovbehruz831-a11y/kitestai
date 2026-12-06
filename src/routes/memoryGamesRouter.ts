import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { desc, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db as sqlDb } from '../db/index.ts';
import { memoryCoachPlans, memoryGameResults } from '../db/schema.ts';
import { recordLearningActivity, resolveSqlUserRecord } from '../db/kitestAiRepo.ts';

export type MemoryGameType =
  | 'card_memory'
  | 'word_memory'
  | 'number_memory'
  | 'image_memory'
  | 'speed_memory'
  | 'grid_memory';

export interface MemoryGamesRouterDeps {
  getGeminiClient: () => GoogleGenAI | null;
  getAppUsers: () => any[];
  getActiveSessions: () => Map<string, { sessionToken: string; loggedInAt: string }>;
  verifyAdminSession?: (req: express.Request) => boolean;
  adminEmail: string;
  awardUserReward?: (
    userId: string,
    points: number,
    coins: number,
    stars?: number
  ) => any;
}

const VALID_GAMES: MemoryGameType[] = [
  'card_memory',
  'word_memory',
  'number_memory',
  'image_memory',
  'speed_memory',
  'grid_memory',
];

function normalizeUzWord(w: string): string {
  return String(w || '')
    .toLowerCase()
    .trim()
    .replace(/['‘’`ʻ]/g, "'")
    .replace(/[^a-z0-9'\u0400-\u04FF]/gi, '');
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function createMemoryGamesRouter(deps: MemoryGamesRouterDeps) {
  const router = express.Router();

  async function resolveCaller(req: express.Request) {
    const hasAdmin = Boolean(deps.verifyAdminSession?.(req));
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          const email = String(decoded.email || `${decoded.uid}@gmail.com`)
            .trim()
            .toLowerCase();
          const sqlUser = await resolveSqlUserRecord({
            uid: decoded.uid,
            email,
            name: String((decoded as any).name || email.split('@')[0]),
            role: hasAdmin || email === deps.adminEmail.toLowerCase() ? 'admin' : 'user',
          });
          return { sqlUser, appUserId: decoded.uid, isAdmin: hasAdmin || email === deps.adminEmail.toLowerCase() };
        } catch {}
      }
    }

    const sessionToken = String(req.headers['x-kitest-session'] || '').trim();
    const userIdHeader = String(req.headers['x-kitest-user-id'] || '').trim();
    if (sessionToken && userIdHeader) {
      const activeSessions = deps.getActiveSessions();
      const recorded = activeSessions.get(userIdHeader);
      const appUser = deps.getAppUsers().find((u) => String(u.id) === userIdHeader);
      const tokenMatches =
        sessionToken.startsWith(`sess_${userIdHeader}_`) &&
        (!recorded || recorded.sessionToken === sessionToken);

      if (appUser && tokenMatches) {
        if (!recorded) {
          activeSessions.set(userIdHeader, {
            sessionToken,
            loggedInAt: new Date().toISOString(),
          });
        }
        const email = String(appUser.email || '').trim().toLowerCase();
        const isAdmin =
          hasAdmin || appUser.role === 'admin' || email === deps.adminEmail.toLowerCase();
        const sqlUser = await resolveSqlUserRecord({
          uid: String(appUser.id),
          email: email || `${appUser.id}@kitest.uz`,
          name: appUser.name,
          username: appUser.username,
          role: isAdmin ? 'admin' : appUser.role || 'user',
          avatarUrl: appUser.avatarUrl || '',
        });
        return { sqlUser, appUserId: String(appUser.id), isAdmin };
      }
    }

    if (hasAdmin) {
      const sqlUser = await resolveSqlUserRecord({
        uid: 'kitest_root_admin',
        email: deps.adminEmail,
        name: 'Behruz Jumaqulov',
        username: 'behruz_admin',
        role: 'admin',
      });
      return { sqlUser, appUserId: 'kitest_root_admin', isAdmin: true };
    }

    return null;
  }

  function computeUserBadges(results: Array<typeof memoryGameResults.$inferSelect>) {
    const badges: Array<{ id: string; title: string; subtitle: string; earned: boolean }> = [
      {
        id: 'card_master',
        title: 'Juftlik Ustasi',
        subtitle: "Card Memory o'yinida 90%+ aniqlik",
        earned: results.some((r) => r.gameType === 'card_memory' && r.accuracyPct >= 90),
      },
      {
        id: 'word_genius',
        title: "So'z Ziyrakligi",
        subtitle: "So'zlar xotirasida 85%+ natija",
        earned: results.some((r) => r.gameType === 'word_memory' && r.accuracyPct >= 85),
      },
      {
        id: 'digit_champion',
        title: 'Raqamlar Chempioni',
        subtitle: 'Kamida 7 xonali raqam zanjirini eslab qolish',
        earned: results.some((r) => r.gameType === 'number_memory' && r.levelReached >= 7),
      },
      {
        id: 'speed_flash',
        title: 'Chaqmoq Reaksiya',
        subtitle: 'Tezkor Xotirada 6+ bosqich',
        earned: results.some((r) => r.gameType === 'speed_memory' && r.levelReached >= 6),
      },
      {
        id: 'grid_architect',
        title: 'Fazoviy Arxitektor',
        subtitle: 'Joylashuv Xotirasida 4+ bosqich',
        earned: results.some((r) => r.gameType === 'grid_memory' && r.levelReached >= 4),
      },
      {
        id: 'memory_veteran',
        title: 'Xotira Marafoni',
        subtitle: "Jami 10 marta xotira mashqini yakunlash",
        earned: results.length >= 10,
      },
    ];
    return badges;
  }

  function buildAggregates(results: Array<typeof memoryGameResults.$inferSelect>) {
    const byGame: Record<
      string,
      {
        plays: number;
        bestScore: number;
        avgAccuracy: number;
        maxLevel: number;
        lastPlayedAt: string | null;
      }
    > = {};

    for (const g of VALID_GAMES) {
      const subset = results.filter((r) => r.gameType === g);
      byGame[g] = {
        plays: subset.length,
        bestScore: subset.reduce((m, r) => Math.max(m, r.score), 0),
        avgAccuracy:
          subset.length > 0
            ? Math.round(subset.reduce((s, r) => s + r.accuracyPct, 0) / subset.length)
            : 0,
        maxLevel: subset.reduce((m, r) => Math.max(m, r.levelReached), 0),
        lastPlayedAt: subset[0]?.createdAt ? new Date(subset[0].createdAt).toISOString() : null,
      };
    }

    // 7-day activity chart
    const today = new Date();
    const dailyActivity: Array<{ date: string; label: string; plays: number; totalScore: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const isoDay = d.toISOString().slice(0, 10);
      const dayMatches = results.filter(
        (r) => r.createdAt && new Date(r.createdAt).toISOString().slice(0, 10) === isoDay
      );
      dailyActivity.push({
        date: isoDay,
        label: d.toLocaleDateString('uz-UZ', { weekday: 'short' }),
        plays: dayMatches.length,
        totalScore: dayMatches.reduce((s, r) => s + r.score, 0),
      });
    }

    // Growth percentage: last 5 vs previous 5
    let growthPct = 0;
    if (results.length >= 4) {
      const recent = results.slice(0, Math.min(5, Math.floor(results.length / 2)));
      const older = results.slice(recent.length, recent.length * 2);
      const avgRecent = recent.reduce((s, r) => s + r.score, 0) / recent.length;
      const avgOlder = older.reduce((s, r) => s + r.score, 0) / older.length;
      if (avgOlder > 0) {
        growthPct = Math.round(((avgRecent - avgOlder) / avgOlder) * 100);
      }
    }

    return {
      totalPlays: results.length,
      totalScore: results.reduce((s, r) => s + r.score, 0),
      overallAccuracy:
        results.length > 0
          ? Math.round(results.reduce((s, r) => s + r.accuracyPct, 0) / results.length)
          : 0,
      growthPct,
      byGame,
      dailyActivity,
      badges: computeUserBadges(results),
    };
  }

  // 1. User Memory Overview + Global Leaderboard
  router.get('/overview', async (req, res) => {
    try {
      const caller = await resolveCaller(req);
      const targetAppUserId = caller?.appUserId || String(req.query.userId || '').trim();

      const allRecent = await sqlDb
        .select()
        .from(memoryGameResults)
        .orderBy(desc(memoryGameResults.createdAt))
        .limit(400);

      // Build global leaderboard across users
      const leaderMap = new Map<
        string,
        {
          appUserId: string;
          userName: string;
          totalScore: number;
          plays: number;
          avgAccuracy: number;
          accSum: number;
          bestLevel: number;
        }
      >();
      for (const row of allRecent) {
        const cur = leaderMap.get(row.appUserId) || {
          appUserId: row.appUserId,
          userName: row.userName,
          totalScore: 0,
          plays: 0,
          avgAccuracy: 0,
          accSum: 0,
          bestLevel: 0,
        };
        cur.totalScore += row.score;
        cur.plays += 1;
        cur.accSum += row.accuracyPct;
        cur.avgAccuracy = Math.round(cur.accSum / cur.plays);
        cur.bestLevel = Math.max(cur.bestLevel, row.levelReached);
        leaderMap.set(row.appUserId, cur);
      }

      const leaderboard = Array.from(leaderMap.values())
        .sort((a, b) => b.totalScore - a.totalScore)
        .slice(0, 15)
        .map(({ accSum: _acc, ...rest }, idx) => ({ rank: idx + 1, ...rest }));

      if (!targetAppUserId) {
        return res.json({
          success: true,
          authenticated: false,
          recentResults: [],
          stats: buildAggregates([]),
          coachPlan: null,
          leaderboard,
        });
      }

      const userResults = await sqlDb
        .select()
        .from(memoryGameResults)
        .where(eq(memoryGameResults.appUserId, targetAppUserId))
        .orderBy(desc(memoryGameResults.createdAt))
        .limit(60);

      const [coachRow] = await sqlDb
        .select()
        .from(memoryCoachPlans)
        .where(eq(memoryCoachPlans.appUserId, targetAppUserId));

      let coachPlan: any = null;
      if (coachRow) {
        try {
          coachPlan = {
            recommendedGame: coachRow.recommendedGame,
            summary: JSON.parse(coachRow.summaryJson || '{}'),
            dailyChallenge: JSON.parse(coachRow.dailyChallengeJson || '{}'),
            updatedAt: coachRow.updatedAt,
          };
        } catch {}
      }

      res.json({
        success: true,
        authenticated: Boolean(caller),
        recentResults: userResults.slice(0, 20),
        stats: buildAggregates(userResults),
        coachPlan,
        leaderboard,
      });
    } catch (err: any) {
      console.error('[MemoryGames Overview Error]:', err);
      res.status(500).json({ error: err?.message || "Xotira statistikasini yuklab bo'lmadi." });
    }
  });

  // 2. AI-Powered Word Recall Grading (Gemini + fuzzy fallback)
  router.post('/word-check', async (req, res) => {
    const targetWords = Array.isArray(req.body?.targetWords)
      ? req.body.targetWords.map((w: any) => String(w || '').trim()).filter(Boolean)
      : [];
    const recalledInput = String(req.body?.recalledInput || '').trim();

    if (targetWords.length === 0) {
      return res.status(400).json({ error: "Maqsadli so'zlar ro'yxati bo'sh." });
    }

    const ai = deps.getGeminiClient();
    if (ai && recalledInput.length > 0) {
      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      for (const modelName of models) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: `Foydalanuvchi xotira mashqida quyidagi so'zlarni eslab qolishi kerak edi:
Maqsadli so'zlar (${targetWords.length} ta): ${targetWords.join(', ')}

Foydalanuvchi eslab yozgan matn:
"${recalledInput.slice(0, 2000)}"

QOIDALAR:
1. Imlo xatosi kichik bo'lsa (masalan "algoritim" -> "algoritm", "kitoblar" -> "kitob", o'/g' belgilari farqi), to'g'ri topilgan deb hisobla.
2. Har bir maqsadli so'z uchun topilgan ("matchedWords") va topilmagan ("missedWords") ro'yxatini aniq chiqar.
3. "accuracyPct" ni 0..100 orasida hisobla.
4. "feedbackUz" da o'zbek tilida 1-2 gaplik qisqa, dalda beruvchi tahlil yoz.`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  matchedWords: { type: Type.ARRAY, items: { type: Type.STRING } },
                  missedWords: { type: Type.ARRAY, items: { type: Type.STRING } },
                  accuracyPct: { type: Type.INTEGER },
                  feedbackUz: { type: Type.STRING },
                },
                required: ['matchedWords', 'missedWords', 'accuracyPct', 'feedbackUz'],
              },
            },
          });

          const parsed = JSON.parse(String(response.text || '{}'));
          if (Array.isArray(parsed.matchedWords)) {
            const matchedSet = new Set(
              parsed.matchedWords.map((w: any) => String(w).trim()).filter(Boolean)
            );
            const matched = targetWords.filter((tw: string) =>
              Array.from(matchedSet).some(
                (mw) => normalizeUzWord(String(mw)) === normalizeUzWord(tw)
              )
            );
            const missed = targetWords.filter((tw: string) => !matched.includes(tw));
            const accuracyPct = Math.round((matched.length / targetWords.length) * 100);
            return res.json({
              success: true,
              gradedBy: 'gemini-ai',
              matchedWords: matched,
              missedWords: missed,
              accuracyPct,
              feedbackUz:
                String(parsed.feedbackUz || '').trim() ||
                `${targetWords.length} ta so'zdan ${matched.length} tasini to'g'ri eslab qoldingiz.`,
            });
          }
        } catch (err: any) {
          console.warn(`[WordCheck] ${modelName} error:`, err?.message || err);
        }
      }
    }

    // Deterministic fuzzy fallback
    const tokens = recalledInput
      .split(/[\s,;\n.]+/)
      .map(normalizeUzWord)
      .filter(Boolean);

    const matchedWords: string[] = [];
    const missedWords: string[] = [];
    for (const tw of targetWords) {
      const nt = normalizeUzWord(tw);
      const found = tokens.some(
        (tk) => tk === nt || (nt.length >= 4 && levenshtein(tk, nt) <= 1)
      );
      if (found) matchedWords.push(tw);
      else missedWords.push(tw);
    }
    const accuracyPct = Math.round((matchedWords.length / targetWords.length) * 100);
    res.json({
      success: true,
      gradedBy: 'local-fuzzy',
      matchedWords,
      missedWords,
      accuracyPct,
      feedbackUz: `${targetWords.length} ta so'zdan ${matchedWords.length} tasini eslab qoldingiz (${accuracyPct}%).`,
    });
  });

  // 3. Persist Game Result to Cloud SQL
  router.post('/results', async (req, res) => {
    const caller = await resolveCaller(req);
    const gameType = String(req.body?.gameType || '').trim() as MemoryGameType;
    if (!VALID_GAMES.includes(gameType)) {
      return res.status(400).json({ error: "Noto'g'ri o'yin turi." });
    }

    const difficulty = ['easy', 'medium', 'hard'].includes(String(req.body?.difficulty))
      ? String(req.body.difficulty)
      : 'medium';
    const levelReached = Math.max(1, Math.round(Number(req.body?.levelReached) || 1));
    const score = Math.max(0, Math.round(Number(req.body?.score) || 0));
    const accuracyPct = Math.min(100, Math.max(0, Math.round(Number(req.body?.accuracyPct) || 0)));
    const movesCount = Math.max(0, Math.round(Number(req.body?.movesCount) || 0));
    const durationSec = Math.max(1, Math.round(Number(req.body?.durationSec) || 1));
    const detailsJson = req.body?.details ? JSON.stringify(req.body.details) : '{}';

    if (!caller) {
      return res.status(401).json({
        error: "Natijalarni doimiy saqlash va ball yig'ish uchun tizimga kiring.",
      });
    }

    try {
      const [inserted] = await sqlDb
        .insert(memoryGameResults)
        .values({
          appUserId: caller.appUserId,
          userId: caller.sqlUser.id,
          userName: caller.sqlUser.name || 'Foydalanuvchi',
          gameType,
          difficulty,
          levelReached,
          score,
          accuracyPct,
          movesCount,
          durationSec,
          detailsJson,
        })
        .returning();

      await recordLearningActivity(caller.sqlUser.id, {
        itemType: 'memory_game',
        itemId: `${gameType}_${inserted.id}`,
        subject: 'Xotira mashqi',
        title: `${gameType} (${difficulty}) — ${score} ball`,
        score,
        maxScore: Math.max(score, 1000),
        completed: accuracyPct >= 50,
        detailsJson,
      }).catch(() => {});

      const bonusPoints = Math.max(2, Math.min(40, Math.round(score / 35)));
      const bonusCoins = Math.max(1, Math.min(15, Math.round(score / 80)));
      const updatedUser = deps.awardUserReward?.(
        caller.appUserId,
        bonusPoints,
        bonusCoins,
        accuracyPct >= 90 ? 1 : 0
      );

      const userResults = await sqlDb
        .select()
        .from(memoryGameResults)
        .where(eq(memoryGameResults.appUserId, caller.appUserId))
        .orderBy(desc(memoryGameResults.createdAt))
        .limit(60);

      res.status(201).json({
        success: true,
        result: inserted,
        bonusPoints,
        bonusCoins,
        updatedUser,
        stats: buildAggregates(userResults),
      });
    } catch (err: any) {
      console.error('[MemoryGames Save Result Error]:', err);
      res.status(500).json({ error: err?.message || "Natijani saqlashda xatolik yuz berdi." });
    }
  });

  // 4. AI Xotira Murabbiysi (Memory Coach Analysis + Personalized Daily Challenge)
  router.post('/coach-analyze', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Shaxsiy AI Xotira Murabbiysi uchun tizimga kiring.' });
    }

    try {
      const userResults = await sqlDb
        .select()
        .from(memoryGameResults)
        .where(eq(memoryGameResults.appUserId, caller.appUserId))
        .orderBy(desc(memoryGameResults.createdAt))
        .limit(40);

      const stats = buildAggregates(userResults);
      const ai = deps.getGeminiClient();

      let coachSummary: any = null;

      if (ai) {
        const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
        const gameSummaryLines = Object.entries(stats.byGame).map(
          ([g, v]) =>
            `${g}: ${v.plays} marta, eng yaxshi ball ${v.bestScore}, o'rtacha aniqlik ${v.avgAccuracy}%, max bosqich ${v.maxLevel}`
        );

        const recentCompact = userResults.slice(0, 10).map((r) => ({
          game: r.gameType,
          diff: r.difficulty,
          lvl: r.levelReached,
          score: r.score,
          acc: r.accuracyPct,
          sec: r.durationSec,
        }));

        for (const modelName of models) {
          try {
            const response = await ai.models.generateContent({
              model: modelName,
              contents: `Sen KITEST platformasining "AI Xotira Murabbiysi"san.
O'quvchi: ${caller.sqlUser.name}
Jami o'yinlar: ${stats.totalPlays}
O'rtacha aniqlik: ${stats.overallAccuracy}%
O'sish dinamikasi: ${stats.growthPct}%

O'yinlar bo'yicha statistika:
${gameSummaryLines.join('\n')}

So'nggi natijalar:
${JSON.stringify(recentCompact)}

VAZIFA: O'quvchi uchun haqiqiy raqamlarga asoslangan, aniq va foydali o'zbekcha tahlil va kunlik mashq tavsiyasini tuz:
1. "headline" - 1 gaplik umumiy baho.
2. "strongestArea" - qaysi o'yin/ko'nikma eng tez va kuchli ekani.
3. "focusArea" - qaysi shakl yoki mashq turi qiyinroq bo'lgani va uni qanday yaxshilash kerakligi.
4. "digitSpanNote" - nechta raqam/element zanjirini barqaror eslab qolayotgani.
5. "growthNote" - avvalgi natijalarga nisbatan o'sish yoki barqarorlik tahlili.
6. "recommendedGame" - quyidagilardan BITTA aniq kod: card_memory | word_memory | number_memory | image_memory | speed_memory | grid_memory
7. "dailyChallenge" - bugungi kunlik maqsad (title, gameType, targetScore, targetLevel, description).
8. "tips" - 3 ta qisqa amaliy xotira mashqi maslahati.`,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    headline: { type: Type.STRING },
                    strongestArea: { type: Type.STRING },
                    focusArea: { type: Type.STRING },
                    digitSpanNote: { type: Type.STRING },
                    growthNote: { type: Type.STRING },
                    recommendedGame: { type: Type.STRING },
                    dailyChallenge: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        gameType: { type: Type.STRING },
                        targetScore: { type: Type.INTEGER },
                        targetLevel: { type: Type.INTEGER },
                        description: { type: Type.STRING },
                      },
                      required: ['title', 'gameType', 'targetScore', 'targetLevel', 'description'],
                    },
                    tips: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: [
                    'headline',
                    'strongestArea',
                    'focusArea',
                    'digitSpanNote',
                    'growthNote',
                    'recommendedGame',
                    'dailyChallenge',
                    'tips',
                  ],
                },
              },
            });

            const parsed = JSON.parse(String(response.text || '{}'));
            if (parsed.headline && parsed.dailyChallenge) {
              coachSummary = parsed;
              break;
            }
          } catch (err: any) {
            console.warn(`[MemoryCoach] ${modelName} error:`, err?.message || err);
          }
        }
      }

      if (!coachSummary) {
        // Real data-driven fallback if Gemini unavailable
        const leastPlayed = VALID_GAMES.reduce((minG, curG) =>
          (stats.byGame[curG]?.plays || 0) < (stats.byGame[minG]?.plays || 0) ? curG : minG
        , 'word_memory' as MemoryGameType);
        const digitBest = stats.byGame.number_memory?.maxLevel || 4;
        coachSummary = {
          headline:
            stats.totalPlays > 0
              ? `Siz ${stats.totalPlays} ta mashqda o'rtacha ${stats.overallAccuracy}% aniqlik ko'rsatdingiz.`
              : "Birinchi xotira mashqlarini yakunlab, shaxsiy AI tahlilini boshlang!",
          strongestArea: `Eng yuqori natija ko'rsatilgan bo'limlar o'rtacha ${stats.overallAccuracy}% aniqlik bilan davom etmoqda.`,
          focusArea: `${leastPlayed} bo'limida ko'proq mashq qilish tavsiya etiladi.`,
          digitSpanNote: `Raqamlar zanjiri darajasi: ${digitBest} ta raqam.`,
          growthNote: `So'nggi o'yinlar dinamikasi: ${stats.growthPct >= 0 ? '+' : ''}${stats.growthPct}%.`,
          recommendedGame: leastPlayed,
          dailyChallenge: {
            title: 'Kunlik Xotira Mashqi',
            gameType: leastPlayed,
            targetScore: 250,
            targetLevel: 4,
            description: "Bugun kamida 250 ball to'plab, diqqat va eslab qolish tezligini oshiring.",
          },
          tips: [
            "So'zlarni guruhlarga bo'lib (3 tadan) tasavvur bilan bog'lang.",
            'Raqamlar zanjirini juftliklarga ajratib yodlang.',
            "Har kuni kamida 10 daqiqa turli xotira o'yinlarini navbatma-navbat o'ynang.",
          ],
        };
      }

      const recGame = VALID_GAMES.includes(coachSummary.recommendedGame)
        ? coachSummary.recommendedGame
        : 'word_memory';

      const [existing] = await sqlDb
        .select()
        .from(memoryCoachPlans)
        .where(eq(memoryCoachPlans.appUserId, caller.appUserId));

      if (existing) {
        await sqlDb
          .update(memoryCoachPlans)
          .set({
            recommendedGame: recGame,
            summaryJson: JSON.stringify(coachSummary),
            dailyChallengeJson: JSON.stringify(coachSummary.dailyChallenge || {}),
            updatedAt: new Date(),
          })
          .where(eq(memoryCoachPlans.appUserId, caller.appUserId));
      } else {
        await sqlDb.insert(memoryCoachPlans).values({
          appUserId: caller.appUserId,
          userId: caller.sqlUser.id,
          recommendedGame: recGame,
          summaryJson: JSON.stringify(coachSummary),
          dailyChallengeJson: JSON.stringify(coachSummary.dailyChallenge || {}),
        });
      }

      res.json({
        success: true,
        coachPlan: {
          recommendedGame: recGame,
          summary: coachSummary,
          dailyChallenge: coachSummary.dailyChallenge,
          updatedAt: new Date().toISOString(),
        },
        stats,
      });
    } catch (err: any) {
      console.error('[MemoryCoach Analyze Error]:', err);
      res.status(500).json({ error: err?.message || "AI tahlilni yaratishda xatolik yuz berdi." });
    }
  });

  // 5. Admin Oversight Endpoint
  router.get('/admin/overview', async (req, res) => {
    if (!deps.verifyAdminSession?.(req)) {
      return res.status(403).json({ error: 'Faqat administrator uchun ruxsat berilgan.' });
    }
    try {
      const results = await sqlDb
        .select()
        .from(memoryGameResults)
        .orderBy(desc(memoryGameResults.createdAt))
        .limit(200);

      const gameCounts: Record<string, { plays: number; avgScore: number; avgAccuracy: number }> = {};
      for (const g of VALID_GAMES) {
        const sub = results.filter((r) => r.gameType === g);
        gameCounts[g] = {
          plays: sub.length,
          avgScore: sub.length > 0 ? Math.round(sub.reduce((s, r) => s + r.score, 0) / sub.length) : 0,
          avgAccuracy: sub.length > 0 ? Math.round(sub.reduce((s, r) => s + r.accuracyPct, 0) / sub.length) : 0,
        };
      }

      res.json({
        success: true,
        totalPlays: results.length,
        avgAccuracy:
          results.length > 0
            ? Math.round(results.reduce((s, r) => s + r.accuracyPct, 0) / results.length)
            : 0,
        uniquePlayers: new Set(results.map((r) => r.appUserId)).size,
        gameCounts,
        recentResults: results.slice(0, 30),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Admin xotira statistikasi xatosi.' });
    }
  });

  return router;
}
