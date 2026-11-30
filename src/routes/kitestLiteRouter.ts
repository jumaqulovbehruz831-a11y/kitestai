import express from 'express';
import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db as sqlDb } from '../db/index.ts';
import { kitestLiteParticipants, kitestLiteRooms } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface KitestLiteQuestion {
  id: string;
  text: string;
  imageUrl?: string;
  options: string[];
  correctOptionIndex: number;
  timeLimitSec: number;
  points: number;
  explanation?: string;
}

export interface KitestLiteRouterDeps {
  getAppUsers: () => any[];
  getAppTests: () => any[];
  saveCustomTestToDb: (test: any) => void;
  getActiveSessions: () => Map<string, { sessionToken: string; loggedInAt: string }>;
  verifyAdminSession: (token?: string) => { valid: boolean; actor?: string };
  broadcastWs: (payload: Record<string, any>) => void;
  adminEmail: string;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function createKitestLiteRouter(deps: KitestLiteRouterDeps) {
  const router = express.Router();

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
      return {
        id: 'usr_admin_founder',
        name: 'Bosh Admin',
        email: deps.adminEmail,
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
        text: q.text,
        imageUrl: q.imageUrl || '',
        options: q.options,
        timeLimitSec: q.timeLimitSec || 25,
        points: q.points || 1000,
        explanation: canSeeAnswer ? q.explanation || '' : '',
        correctOptionIndex: canSeeAnswer ? q.correctOptionIndex : undefined,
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
        return {
          id: p.id,
          participantKey: p.participantKey,
          name: p.name,
          avatar,
          score: p.score,
          streak: p.streak,
          correctCount: p.correctCount,
          lastAnswerIndex: p.lastAnswerIndex,
          lastAnswerCorrect: p.lastAnswerCorrect,
          lastPointsEarned: p.lastPointsEarned,
          answeredCurrent: qIdx >= 0 ? answeredMap[String(qIdx)] !== undefined : false,
          currentAnswerOption: qIdx >= 0 ? answeredMap[String(qIdx)]?.optionIndex : undefined,
        };
      })
      .sort((a, b) => b.score - a.score || b.correctCount - a.correctCount);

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
      settings,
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

  // List saved/active rooms for an authenticated teacher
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

  // Create a KITEST LITE room (Requires KITEST Login + Premium)
  router.post('/rooms', async (req, res) => {
    const teacher = await resolveTeacherCaller(req);
    if (!teacher) {
      return res.status(401).json({
        error: 'O‘qituvchi sifatida xona ochish uchun avval KITEST hisobingizga kiring!',
      });
    }
    if (!teacher.isPremium) {
      return res.status(403).json({
        requiresPremium: true,
        error:
          'KITEST LITE O‘qituvchi studiyasidan foydalanish uchun Premium obuna faollashtirilgan bo‘lishi kerak!',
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
      title = `${subject} — KITEST LITE`;
    }

    const formattedQuestions: KitestLiteQuestion[] = rawQuestions
      .filter((q: any) => q && String(q.text || '').trim() && Array.isArray(q.options) && q.options.length >= 2)
      .map((q: any, idx: number) => ({
        id: String(q.id || `kl_q_${Date.now()}_${idx}`),
        text: String(q.text).trim(),
        imageUrl: typeof q.imageUrl === 'string' ? q.imageUrl.trim() : '',
        options: q.options.slice(0, 4).map((o: any) => String(o || '').trim()),
        correctOptionIndex: Math.min(
          Math.max(0, Number(q.correctOptionIndex ?? q.correctAnswerIndex ?? 0)),
          Math.min(3, q.options.length - 1)
        ),
        timeLimitSec: Math.min(120, Math.max(10, Number(q.timeLimitSec) || 25)),
        points: Math.min(2000, Math.max(100, Number(q.points) || 1000)),
        explanation: String(q.explanation || '').trim(),
      }));

    if (formattedQuestions.length === 0) {
      return res.status(400).json({
        error: 'Kamida 1 ta savol va variantlar kiriting yoki mavjud testdan tanlang!',
      });
    }

    // Optionally save newly created test permanently to KITEST library
    if (saveToLibrary && !sourceTestId) {
      deps.saveCustomTestToDb({
        id: `test_kl_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
        title,
        subject,
        difficulty: "O'rta",
        author: teacher.name,
        authorId: teacher.id,
        description: `KITEST LITE studiyasida ${teacher.name} tomonidan yaratilgan jonli test.`,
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

    // Generate unique 6-digit Kahoot PIN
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
    if (!pin) {
      pin = String(Date.now()).slice(-6);
    }

    const settings = {
      enableMiniGames: req.body?.enableMiniGames !== false,
      enableMusic: req.body?.enableMusic !== false,
      shuffleOptions: Boolean(req.body?.shuffleOptions),
      pointsMultiplier: Math.max(1, Number(req.body?.pointsMultiplier) || 1),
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

  // Get room state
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

  // Student fast join by PIN + Name + Avatar (NO login required!)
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
      return res.status(403).json({ error: 'O‘qituvchi ushbu xonaga kirishni vaqtincha yopgan.' });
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

    if (existingParts[0]) {
      await sqlDb
        .update(kitestLiteParticipants)
        .set({
          name,
          avatarJson: JSON.stringify(avatar),
          updatedAt: new Date(),
        })
        .where(eq(kitestLiteParticipants.id, existingParts[0].id));
    } else {
      await sqlDb.insert(kitestLiteParticipants).values({
        roomPin: pin,
        participantKey,
        name,
        avatarJson: JSON.stringify(avatar),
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
    return res.json({
      success: true,
      participantKey,
      room: roomPayload,
    });
  });

  // Student updates name/avatar while in lobby or between rounds
  router.patch('/rooms/:pin/avatar', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const participantKey = String(req.body?.participantKey || '').trim();
    const name = req.body?.name ? String(req.body.name).trim().slice(0, 32) : undefined;
    const avatar = req.body?.avatar;

    if (!participantKey) {
      return res.status(400).json({ error: 'Ishtirokchi kaliti topilmadi.' });
    }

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
    if (!rows[0]) {
      return res.status(404).json({ error: 'Xonada ishtirokchi topilmadi.' });
    }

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

  // Teacher Game Controller (start 3-2-1, next question, reveal, minigame, lock, kick, finish)
  router.post('/rooms/:pin/control', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const action = String(req.body?.action || '').trim();
    const teacher = await resolveTeacherCaller(req);
    if (!teacher) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }

    const roomRows = await sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1);
    const room = roomRows[0];
    if (!room) {
      return res.status(404).json({ error: 'Xona topilmadi.' });
    }
    if (room.teacherUserId !== teacher.id && teacher.role !== 'admin') {
      return res.status(403).json({ error: 'Faqat xona egasi (o‘qituvchi) o‘yinni boshqara oladi!' });
    }

    const questions = safeJsonParse<KitestLiteQuestion[]>(room.questionsJson, []);

    if (action === 'lock' || action === 'unlock') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({ isLocked: action === 'lock', updatedAt: new Date() })
        .where(eq(kitestLiteRooms.pin, pin));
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

      // Automatically transition from 3-2-1 countdown to live Question 1 after 3.2s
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
          }
        } catch {}
      }, 3200);

      return res.json({ success: true, room: countdownPayload });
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
      }
    } else if (action === 'finish') {
      await sqlDb
        .update(kitestLiteRooms)
        .set({ status: 'finished', updatedAt: new Date() })
        .where(eq(kitestLiteRooms.pin, pin));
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

  // Student submits an answer to a question
  router.post('/rooms/:pin/answer', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const participantKey = String(req.body?.participantKey || '').trim();
    const questionIndex = Number(req.body?.questionIndex);
    const optionIndex = Number(req.body?.optionIndex);

    if (!participantKey || Number.isNaN(questionIndex) || Number.isNaN(optionIndex)) {
      return res.status(400).json({ error: 'Javob ma’lumotlari to‘liq emas.' });
    }

    const roomRows = await sqlDb
      .select()
      .from(kitestLiteRooms)
      .where(eq(kitestLiteRooms.pin, pin))
      .limit(1);
    const room = roomRows[0];
    if (!room) {
      return res.status(404).json({ error: 'Xona topilmadi.' });
    }

    const questions = safeJsonParse<KitestLiteQuestion[]>(room.questionsJson, []);
    const q = questions[questionIndex];
    if (!q) {
      return res.status(400).json({ error: 'Savol topilmadi.' });
    }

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
    if (!part) {
      return res.status(404).json({ error: 'Ishtirokchi topilmadi.' });
    }

    const answeredMap = safeJsonParse<Record<string, any>>(part.answeredJson, {});
    if (answeredMap[String(questionIndex)] !== undefined) {
      return res.json({
        success: true,
        alreadyAnswered: true,
        isCorrect: answeredMap[String(questionIndex)].isCorrect,
        pointsEarned: answeredMap[String(questionIndex)].pointsEarned,
        correctOptionIndex: q.correctOptionIndex,
        explanation: q.explanation || '',
      });
    }

    const isCorrect = optionIndex === q.correctOptionIndex;
    const elapsedMs = room.questionStartedAt
      ? Math.max(200, Date.now() - new Date(room.questionStartedAt).getTime())
      : 3000;
    const maxMs = (q.timeLimitSec || 25) * 1000;
    const speedRatio = Math.max(0.15, Math.min(1, 1 - elapsedMs / (maxMs * 1.4)));
    const newStreak = isCorrect ? part.streak + 1 : 0;
    const streakBonus = isCorrect ? Math.min(300, (newStreak - 1) * 75) : 0;
    const pointsEarned = isCorrect
      ? Math.round((q.points || 1000) * (0.5 + 0.5 * speedRatio)) + streakBonus
      : 0;

    answeredMap[String(questionIndex)] = {
      optionIndex,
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
      explanation: q.explanation || '',
      room: updatedRoom,
    });
  });

  // Answer-driven mini-game bonus points ("keyin testni yechib o'yinlarni o'ynab")
  router.post('/rooms/:pin/minigame-score', async (req, res) => {
    const pin = String(req.params.pin || '').trim();
    const participantKey = String(req.body?.participantKey || '').trim();
    const bonusPoints = Math.min(350, Math.max(0, Math.round(Number(req.body?.bonusPoints) || 0)));

    if (!participantKey) {
      return res.status(400).json({ error: 'Ishtirokchi kaliti kerak.' });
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
    if (!part) {
      return res.status(404).json({ error: 'Ishtirokchi topilmadi.' });
    }

    const nextScore = part.score + bonusPoints;
    await sqlDb
      .update(kitestLiteParticipants)
      .set({
        score: nextScore,
        lastPointsEarned: bonusPoints,
        updatedAt: new Date(),
      })
      .where(eq(kitestLiteParticipants.id, part.id));

    const updatedRoom = await broadcastRoomUpdate(pin);
    return res.json({ success: true, newScore: nextScore, room: updatedRoom });
  });

  return router;
}
