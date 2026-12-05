import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  appendMessageToConversation,
  createConversationForUser,
  createKnowledgeDocumentWithChunks,
  createMemoryForUser,
  deleteConversationForUser,
  deleteKnowledgeDocumentById,
  deleteMemoryForUser,
  getConversationForUser,
  getEnabledMemoriesForUser,
  getLearningProgressForUser,
  getMessagesForConversation,
  listConversationsForUser,
  listKnowledgeDocumentsForCaller,
  listMemoriesForUser,
  recordLearningActivity,
  resolveSqlUserRecord,
  RetrievedKnowledgeSource,
  searchKnowledgeChunksSemantic,
  truncateMessagesAfterId,
  updateConversationForUser,
  updateMemoryForUser,
  updateUserAcademicGoals,
} from '../db/kitestAiRepo.ts';
import {
  extractDocumentTextFromBase64,
  generateEmbeddingVector,
  splitTextIntoSemanticChunks,
} from '../services/ragService.ts';

export interface KitestAiRouterDeps {
  getGeminiClient: () => GoogleGenAI | null;
  getAppUsers: () => any[];
  getActiveSessions: () => Map<string, { sessionToken: string; loggedInAt: string }>;
  verifyAdminSession?: (req: express.Request) => boolean;
  adminSecretPasscode?: string;
  adminEmail: string;
}

interface VerifiedCaller {
  sqlUser: Awaited<ReturnType<typeof resolveSqlUserRecord>>;
  isAdmin: boolean;
  appUserId?: string;
}

export function createKitestAiRouter(deps: KitestAiRouterDeps) {
  const router = express.Router();

  async function resolveVerifiedCaller(
    req: express.Request
  ): Promise<VerifiedCaller | null> {
    const hasAdminSession = Boolean(deps.verifyAdminSession?.(req));
    const hasAdminPasscode = hasAdminSession;

    // 1. Verify Firebase ID Token if provided
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          const email = String(decoded.email || `${decoded.uid}@gmail.com`)
            .trim()
            .toLowerCase();
          const isAdmin =
            hasAdminPasscode || email === deps.adminEmail.toLowerCase();
          const sqlUser = await resolveSqlUserRecord({
            uid: decoded.uid,
            email,
            name: String((decoded as any).name || email.split('@')[0]),
            avatarUrl: String((decoded as any).picture || ''),
            role: isAdmin ? 'admin' : 'user',
          });
          return { sqlUser, isAdmin, appUserId: decoded.uid };
        } catch (err) {
          console.warn('[KitestAI Auth] Firebase token verification failed:', err);
        }
      }
    }

    // 2. Verify active Kitest session token bound to userId
    const sessionToken = String(req.headers['x-kitest-session'] || '').trim();
    const userIdHeader = String(req.headers['x-kitest-user-id'] || '').trim();
    if (sessionToken && userIdHeader) {
      const activeSessions = deps.getActiveSessions();
      const recordedSession = activeSessions.get(userIdHeader);

      const appUsers = deps.getAppUsers();
      const appUser = appUsers.find((u) => String(u.id) === userIdHeader);

      // Accept matching active session OR restore session token if token prefix belongs to this userId after dev server restart
      const tokenMatchesUser =
        sessionToken.startsWith(`sess_${userIdHeader}_`) &&
        (!recordedSession || recordedSession.sessionToken === sessionToken);

      if (appUser && tokenMatchesUser) {
        if (!recordedSession) {
          activeSessions.set(userIdHeader, {
            sessionToken,
            loggedInAt: new Date().toISOString(),
          });
        }
        const email = String(appUser.email || '').trim().toLowerCase();
        const isAdmin =
          hasAdminPasscode ||
          appUser.role === 'admin' ||
          email === deps.adminEmail.toLowerCase();
        const sqlUser = await resolveSqlUserRecord({
          uid: String(appUser.id),
          email: email || `${appUser.id}@kitest.uz`,
          name: appUser.name,
          username: appUser.username,
          role: isAdmin ? 'admin' : appUser.role || 'user',
          avatarUrl: appUser.avatarUrl || '',
        });
        return { sqlUser, isAdmin, appUserId: String(appUser.id) };
      }
    }

    // 3. Verified Admin Master Passcode unlock (when admin unlocks directly)
    if (hasAdminPasscode) {
      const sqlUser = await resolveSqlUserRecord({
        uid: 'kitest_root_admin',
        email: deps.adminEmail,
        name: 'Behruz Jumaqulov',
        username: 'behruz_admin',
        role: 'admin',
      });
      return { sqlUser, isAdmin: true, appUserId: 'kitest_root_admin' };
    }

    return null;
  }

  function formatGeminiError(err: any): string {
    const msg = String(err?.message || '');
    const status = Number(err?.status || err?.code || 0);
    if (status === 403 || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
      return "Gemini API kaliti yaroqsiz yoki ruxsat berilmagan. AI Studio Settings > Secrets bo'limini tekshiring.";
    }
    if (status === 429 || msg.includes('RESOURCE_EXHAUSTED')) {
      return "Gemini API so'rovlar limiti vaqtinchalik to'ldi. Birozdan so'ng qayta urinib ko'ring.";
    }
    if (status === 404 || msg.includes('NOT_FOUND')) {
      return "Tanlangan Gemini modeli topilmadi yoki qo'llab-quvvatlanmaydi.";
    }
    return msg || "Gemini AI bilan bog'lanishda kutilmagan xatolik yuz berdi.";
  }

  // ==========================================
  // 1. CONVERSATIONS & SHORT-TERM MEMORY
  // ==========================================
  router.get('/ai/conversations', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Suhbatlar tarixi uchun tizimga kiring.' });
    }
    try {
      const conversations = await listConversationsForUser(caller.sqlUser.id);
      const memories = await getEnabledMemoriesForUser(caller.sqlUser.id);
      res.json({
        success: true,
        conversations,
        enabledMemoryCount: memories.length,
        gradeLevel: caller.sqlUser.gradeLevel,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/ai/conversations', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Suhbat yaratish uchun tizimga kiring.' });
    }
    try {
      const title = String(req.body?.title || 'Yangi suhbat').trim() || 'Yangi suhbat';
      const activeTask = String(req.body?.activeTask || '').trim();
      const conversation = await createConversationForUser(
        caller.sqlUser.id,
        title,
        activeTask
      );
      res.status(201).json({ success: true, conversation });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/ai/conversations/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const convId = Number(req.params.id);
    if (!convId || isNaN(convId)) {
      return res.status(400).json({ error: "Noto'g'ri suhbat ID" });
    }
    try {
      const updated = await updateConversationForUser(caller.sqlUser.id, convId, {
        title:
          req.body?.title !== undefined ? String(req.body.title).trim() : undefined,
        activeTask:
          req.body?.activeTask !== undefined
            ? String(req.body.activeTask).trim()
            : undefined,
      });
      if (!updated) {
        return res.status(404).json({ error: 'Suhbat topilmadi.' });
      }
      res.json({ success: true, conversation: updated });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/ai/conversations/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const convId = Number(req.params.id);
    if (!convId || isNaN(convId)) {
      return res.status(400).json({ error: "Noto'g'ri suhbat ID" });
    }
    try {
      const deleted = await deleteConversationForUser(caller.sqlUser.id, convId);
      if (!deleted) {
        return res.status(404).json({ error: 'Suhbat topilmadi.' });
      }
      res.json({ success: true, deletedId: convId });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/ai/conversations/:id/messages', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const convId = Number(req.params.id);
    if (!convId || isNaN(convId)) {
      return res.status(400).json({ error: "Noto'g'ri suhbat ID" });
    }
    try {
      const conv = await getConversationForUser(caller.sqlUser.id, convId);
      if (!conv) {
        return res.status(404).json({ error: 'Suhbat topilmadi.' });
      }
      const messages = await getMessagesForConversation(caller.sqlUser.id, convId);
      res.json({ success: true, conversation: conv, messages });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // 2. LONG-TERM MEMORY CENTER
  // ==========================================
  router.get('/ai/memories', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Xotira markazi uchun tizimga kiring.' });
    }
    try {
      const memories = await listMemoriesForUser(caller.sqlUser.id);
      const conversations = await listConversationsForUser(caller.sqlUser.id);
      res.json({
        success: true,
        memories,
        recentConversations: conversations.slice(0, 6),
        profileContext: {
          gradeLevel: caller.sqlUser.gradeLevel,
          dailyGoalTarget: caller.sqlUser.dailyGoalTarget,
          dailyGoalProgress: caller.sqlUser.dailyGoalProgress,
          streakDays: caller.sqlUser.streakDays,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/ai/memories', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    const category = String(req.body?.category || 'goal').trim();
    if (!title || !content) {
      return res
        .status(400)
        .json({ error: 'Xotira sarlavhasi va mazmunini kiriting!' });
    }
    try {
      const memory = await createMemoryForUser(caller.sqlUser.id, {
        category,
        title,
        content,
        isEnabled: req.body?.isEnabled !== false,
        source: 'user',
      });
      res.status(201).json({ success: true, memory });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/ai/memories/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const memoryId = Number(req.params.id);
    if (!memoryId || isNaN(memoryId)) {
      return res.status(400).json({ error: "Noto'g'ri xotira ID" });
    }
    try {
      const memory = await updateMemoryForUser(caller.sqlUser.id, memoryId, {
        category: req.body?.category,
        title: req.body?.title,
        content: req.body?.content,
        isEnabled: req.body?.isEnabled,
      });
      if (!memory) {
        return res.status(404).json({ error: 'Xotira yozuvi topilmadi.' });
      }
      res.json({ success: true, memory });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/ai/memories/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const memoryId = Number(req.params.id);
    if (!memoryId || isNaN(memoryId)) {
      return res.status(400).json({ error: "Noto'g'ri xotira ID" });
    }
    try {
      const deleted = await deleteMemoryForUser(caller.sqlUser.id, memoryId);
      if (!deleted) {
        return res.status(404).json({ error: 'Xotira yozuvi topilmadi.' });
      }
      res.json({ success: true, deletedId: memoryId });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // 3. KNOWLEDGE BASE & VECTOR RAG PIPELINE
  // ==========================================
  router.get('/knowledge/documents', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    try {
      const documents = await listKnowledgeDocumentsForCaller(
        caller?.sqlUser.id || null,
        Boolean(caller?.isAdmin)
      );
      res.json({ success: true, documents });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/knowledge/documents', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Hujjat yuklash uchun tizimga kiring.' });
    }

    const ai = deps.getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: "GEMINI_API_KEY sozlanmagan. Vektorli bilimlar bazasini indekslash uchun API kalit kerak.",
      });
    }

    const isGlobal = req.body?.isGlobal !== false;
    if (isGlobal && !caller.isAdmin) {
      return res.status(403).json({
        error: "Umumiy bilimlar bazasiga faqat Administrator hujjat yuklashi mumkin.",
      });
    }

    const title = String(req.body?.title || req.body?.fileName || '').trim();
    const fileName = String(req.body?.fileName || `${title || 'material'}.txt`).trim();
    const mimeType = String(req.body?.mimeType || 'text/plain').trim();
    const subject = String(req.body?.subject || 'Umumiy').trim();
    const grade = String(req.body?.grade || 'Barcha sinflar').trim();
    const description = String(req.body?.description || '').trim();
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
    const directText = typeof req.body?.textContent === 'string' ? req.body.textContent.trim() : '';

    if (!title) {
      return res.status(400).json({ error: 'Hujjat nomini kiriting!' });
    }

    try {
      let extractedText = directText;
      let fileType: 'pdf' | 'docx' | 'txt' = 'txt';

      if (base64Data) {
        const parsed = await extractDocumentTextFromBase64({
          base64Content: base64Data,
          fileName,
          mimeType,
        });
        extractedText = parsed.text;
        fileType = parsed.fileType;
      }

      if (!extractedText || extractedText.length < 20) {
        return res.status(400).json({
          error: "Hujjatdan yetarli matn ajratib olinmadi. Matnli PDF, DOCX yoki TXT fayl yuklang.",
        });
      }

      const rawChunks = splitTextIntoSemanticChunks(extractedText);
      if (rawChunks.length === 0) {
        return res.status(400).json({
          error: "Hujjatni bo'laklarga ajratib bo'lmadi.",
        });
      }

      const embeddedChunks: Array<{
        chunkIndex: number;
        sectionTitle: string;
        content: string;
        embedding: number[];
      }> = [];

      for (const ch of rawChunks) {
        const vector = await generateEmbeddingVector(
          ai,
          `[${subject} | ${title} | ${ch.sectionTitle}]\n${ch.content}`
        );
        embeddedChunks.push({
          ...ch,
          embedding: vector,
        });
      }

      const document = await createKnowledgeDocumentWithChunks({
        uploadedByUserId: caller.sqlUser.id,
        title,
        fileName,
        fileType,
        subject,
        grade,
        description,
        isGlobal,
        totalChars: extractedText.length,
        chunks: embeddedChunks,
      });

      res.status(201).json({
        success: true,
        document,
        chunksIndexed: embeddedChunks.length,
      });
    } catch (err: any) {
      console.error('[Knowledge Base Upload Error]:', err);
      res.status(500).json({
        error: err?.message || 'Hujjatni indekslashda xatolik yuz berdi.',
      });
    }
  });

  router.delete('/knowledge/documents/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const docId = Number(req.params.id);
    if (!docId || isNaN(docId)) {
      return res.status(400).json({ error: "Noto'g'ri hujjat ID" });
    }
    try {
      const deleted = await deleteKnowledgeDocumentById(
        docId,
        caller.sqlUser.id,
        caller.isAdmin
      );
      if (!deleted) {
        return res.status(404).json({
          error: "Hujjat topilmadi yoki uni o'chirishga ruxsatingiz yo'q.",
        });
      }
      res.json({ success: true, deletedId: docId });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ==========================================
  // 4. LOW-LATENCY SSE STREAMING GEMINI CHAT
  //    (With Short-Term + Long-Term Memory + RAG Citations)
  // ==========================================
  router.post('/ai/chat-stream', async (req, res) => {
    const ai = deps.getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: "GEMINI_API_KEY sozlanmagan. AI Studio Settings > Secrets bo'limida kalitni ulang.",
      });
    }

    const promptText = String(req.body?.message || req.body?.prompt || '').trim();
    const attachment = req.body?.attachment as
      | { name?: string; mimeType?: string; base64Data?: string; extractedText?: string }
      | undefined;

    if (!promptText && !attachment?.base64Data && !attachment?.extractedText) {
      return res.status(400).json({ error: 'Savol matni yoki fayl yuboring!' });
    }

    const caller = await resolveVerifiedCaller(req);
    const requestedConvId = req.body?.conversationId ? Number(req.body.conversationId) : null;
    const regenerateFromMessageId = req.body?.regenerateFromMessageId
      ? Number(req.body.regenerateFromMessageId)
      : null;
    const activeTaskInput =
      typeof req.body?.activeTask === 'string' ? req.body.activeTask.trim() : undefined;
    const subjectFilter = String(req.body?.subjectFilter || 'all').trim();
    const useRag = req.body?.useRag !== false;
    const deepReasoning = Boolean(req.body?.deepReasoning);

    let activeConversationId: number | null = null;
    let shortTermHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
    let conversationActiveTask = activeTaskInput || '';

    try {
      if (caller) {
        if (requestedConvId && !isNaN(requestedConvId)) {
          const existing = await getConversationForUser(
            caller.sqlUser.id,
            requestedConvId
          );
          if (existing) {
            activeConversationId = existing.id;
            if (activeTaskInput !== undefined) {
              await updateConversationForUser(caller.sqlUser.id, existing.id, {
                activeTask: activeTaskInput,
              });
              conversationActiveTask = activeTaskInput;
            } else {
              conversationActiveTask = existing.activeTask || '';
            }
            if (regenerateFromMessageId && !isNaN(regenerateFromMessageId)) {
              await truncateMessagesAfterId(
                caller.sqlUser.id,
                existing.id,
                regenerateFromMessageId
              );
            }
            const pastMessages = await getMessagesForConversation(
              caller.sqlUser.id,
              existing.id
            );
            shortTermHistory = pastMessages.slice(-12).map((m) => ({
              role: m.role === 'user' ? 'user' : 'model',
              text: m.content,
            }));
          }
        }

        if (!activeConversationId) {
          const autoTitle = promptText
            ? promptText.slice(0, 56) + (promptText.length > 56 ? '...' : '')
            : attachment?.name || 'Yangi suhbat';
          const created = await createConversationForUser(
            caller.sqlUser.id,
            autoTitle,
            conversationActiveTask
          );
          activeConversationId = created.id;
        }
      } else if (Array.isArray(req.body?.history)) {
        shortTermHistory = req.body.history
          .slice(-8)
          .filter((h: any) => h?.text)
          .map((h: any) => ({
            role: h.role === 'user' ? 'user' : 'model',
            text: String(h.text),
          }));
      }

      // Load Long-Term Enabled Memories for authenticated user
      const enabledMemories = caller
        ? await getEnabledMemoriesForUser(caller.sqlUser.id)
        : [];
      const usedMemoriesMeta = enabledMemories.slice(0, 12).map((m) => ({
        id: m.id,
        category: m.category,
        title: m.title,
        content: m.content,
      }));

      // Retrieve Relevant RAG Knowledge Base Chunks
      let ragSources: RetrievedKnowledgeSource[] = [];
      if (useRag && promptText.length >= 3) {
        try {
          const queryVector = await generateEmbeddingVector(ai, promptText);
          ragSources = await searchKnowledgeChunksSemantic({
            queryEmbedding: queryVector,
            subjectFilter,
            topK: 4,
            sqlUserId: caller?.sqlUser.id || null,
          });
        } catch (ragErr) {
          console.warn('[RAG Search skipped]:', ragErr);
        }
      }

      // Parse file attachment if PDF/DOCX/TXT/Image
      let attachmentExtractedText = attachment?.extractedText || '';
      let attachmentInlinePart: { inlineData: { mimeType: string; data: string } } | null = null;
      if (attachment?.base64Data) {
        const mime = String(attachment.mimeType || '').toLowerCase();
        const fileName = String(attachment.name || 'file');
        const rawBase64 = attachment.base64Data.includes(',')
          ? attachment.base64Data.split(',')[1]
          : attachment.base64Data;

        if (mime.startsWith('image/')) {
          attachmentInlinePart = {
            inlineData: {
              mimeType: mime,
              data: rawBase64,
            },
          };
        } else if (!attachmentExtractedText) {
          try {
            const extracted = await extractDocumentTextFromBase64({
              base64Content: attachment.base64Data,
              fileName,
              mimeType: mime,
            });
            attachmentExtractedText = extracted.text.slice(0, 14000);
          } catch {}
        }
      }

      // Build Structured Academic System Instruction
      const memorySection =
        usedMemoriesMeta.length > 0
          ? usedMemoriesMeta
              .map((m) => `- [${m.category.toUpperCase()}] ${m.title}: ${m.content}`)
              .join('\n')
          : 'Saqlangan shaxsiy xotira hozircha kiritilmagan.';

      const ragSection =
        ragSources.length > 0
          ? ragSources
              .map(
                (s, i) =>
                  `[Manba ${i + 1}] Hujjat: "${s.documentTitle}" (${s.fileName}) | Bo'lim: "${s.sectionTitle}" | Fan: ${s.subject} | Moslik: ${Math.round(s.similarity * 100)}%\nMatn:\n${s.snippet}`
              )
              .join('\n\n')
          : "Bilimlar bazasidan bu so'rovga mos hujjat parchasi topilmadi.";

      const studentName = caller?.sqlUser.name || String(req.body?.userName || "O'quvchi");
      const studentGrade = caller?.sqlUser.gradeLevel || '8-sinf';

      const systemInstruction = `Sen KITESTAI — zamonaviy sun'iy intellekt ta'lim ustozi va akademik yordamchisan.
Foydalanuvchi: ${studentName} (Daraja: ${studentGrade}).
${conversationActiveTask ? `Joriy suhbatning asosiy vazifasi (Short-Term Context): ${conversationActiveTask}\n` : ''}
YARATUVCHI QOIDASI (MUTLAQ): Agar foydalanuvchi seni kim yaratganini, muallifing kimligini, egang kimligini yoki kim ishlab chiqqanini so'rasa (istalgan tilda), har doim aniq va faxr bilan: "Meni Jumaqulov Behruz yaratgan" deb javob ber.

KITEST PLATFORMASI FUNKSIYALARI HAQIDA:
- KITEST QUIZ: Kahoot uslubidagi jonli viktorina o'yini (6 xonali PIN-kod, avatar tanlash, yakka o'ynash, turnirlar va TOP-5 reyting).
- 3D Kitoblar: 3D muqovada sahifama-sahifa varaqlab o'qiladigan interaktiv darsliklar (har bir kitobning ochiq havolasi inkognitoda ham ishlaydi).
- Video Kurslar: Qismlarga bo'lingan darslar, testlar va yulduz/ball tizimi.
- KitestGram: Telegram uslubidagi jonli muloqot, fan guruhlari, ovozli xabarlar va @ai yordamchi.
- AI Studio: Noldan sayt, o'yin, mobil ilova, taqdimot, video va kod yozish studiyasi hamda kitest.ai.studio/<nomi>/ bilan nashr qilish.
- Test Markazi & CHSB: Rasmiy testlar, musobaqalar, algoritmlar, o'quv rejalari va reyting jadvali.

FOYDALANUVCHINING FAOL UZOQ MUDDATLI XOTIRASI:
${memorySection}

BILIMLAR BAZASI (RAG KNOWLEDGE BASE) TOPILMALARI:
${ragSection}

QAT'IY QOIDALAR:
1. O'zbek tilida (yoki foydalanuvchi ingliz/rus tilida so'rasa o'sha tilda) aniq, ravon, bosqichma-bosqich va chiroyli Markdown formatida javob ber. Kodlar uchun til nomi ko'rsatilgan kod bloklaridan (\`\`\`python, \`\`\`cpp, \`\`\`ts va h.k.) foydalan. Matematik masalalarni qadamma-qadam yechib ko'rsat.
2. RAG MANBA QOIDASI: Agar foydalanuvchi bilimlar bazasidagi darslik yoki yuklangan hujjat haqida so'rasa va topilgan parchalardan foydalansang, javob oxirida albatta manbani ko'rsat: **Manba:** *"Hujjat nomi" — "Bo'lim nomi"*.
3. HALOLLIK QOIDASI: Agar foydalanuvchi maxsus yuklangan hujjat/kitob tarkibi haqida so'rasa-yu, Bilimlar Bazasi bo'limida tegishli ma'lumot topilmagan bo'lsa, hech qachon fakt o'ylab topma! Buni ochiqchasiga ayt ("Yuklangan bilimlar bazasida bu bo'yicha aniq parcha topilmadi"), so'ngra agar umumiy ilmiy bilimga oid bo'lsa alohida umumiy tushuntirish ber.
4. Xotira va maxfiylik: Parollar, maxfiy kalitlar yoki boshqa foydalanuvchilar ma'lumotini hech qachon oshkor qilma.
5. Test tuzish so'ralsa, 4 ta aniq variant (A, B, C, D), to'g'ri javob va qisqacha izoh bilan ber.`;

      const contents: any[] = shortTermHistory.map((h) => ({
        role: h.role,
        parts: [{ text: h.text }],
      }));

      const userParts: any[] = [];
      if (attachmentInlinePart) {
        userParts.push(attachmentInlinePart);
      }
      const combinedUserPrompt = [
        promptText || 'Yuklangan faylni tahlil qilib tushuntirib ber.',
        attachmentExtractedText
          ? `\n\n--- YUKLANGAN FAYL MATNI (${attachment?.name || 'Hujjat'}) ---\n${attachmentExtractedText}`
          : '',
      ]
        .filter(Boolean)
        .join('');

      userParts.push({ text: combinedUserPrompt });
      contents.push({ role: 'user', parts: userParts });

      // Configure SSE headers
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof (res as any).flushHeaders === 'function') {
        (res as any).flushHeaders();
      }

      const sendEvent = (payload: Record<string, any>) => {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      // Save user prompt immediately when authenticated and not regenerating verbatim without prompt
      let savedUserMsgId: number | null = null;
      if (caller && activeConversationId && !regenerateFromMessageId) {
        const savedUser = await appendMessageToConversation(
          caller.sqlUser.id,
          activeConversationId,
          {
            role: 'user',
            content: promptText || attachment?.name || 'Fayl yuborildi',
            attachmentName: attachment?.name || '',
            attachmentMime: attachment?.mimeType || '',
            sourcesJson: '[]',
          }
        );
        savedUserMsgId = savedUser.id;
      }

      sendEvent({
        type: 'meta',
        conversationId: activeConversationId,
        userMessageId: savedUserMsgId,
        usedMemories: usedMemoriesMeta,
        ragSources: ragSources.map((s) => ({
          documentTitle: s.documentTitle,
          fileName: s.fileName,
          sectionTitle: s.sectionTitle,
          subject: s.subject,
          similarity: s.similarity,
        })),
      });

      const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let fullAnswer = '';
      let streamErr: any = null;

      for (const modelName of candidateModels) {
        try {
          const streamResult = await ai.models.generateContentStream({
            model: modelName,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel: deepReasoning ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
              },
            },
          });

          for await (const chunk of streamResult) {
            const piece = chunk.text || '';
            if (piece) {
              fullAnswer += piece;
              sendEvent({ type: 'delta', text: piece });
            }
          }

          if (fullAnswer.trim()) {
            streamErr = null;
            break;
          }
        } catch (err: any) {
          streamErr = err;
          console.warn(`[KITESTAI Stream] Model ${modelName} error:`, err?.message || err);
          if (fullAnswer.trim()) {
            // Partial response already streamed; stop retrying to avoid duplicate prose
            break;
          }
        }
      }

      if (!fullAnswer.trim()) {
        if (streamErr) throw streamErr;
        throw new Error("Gemini AI bo'sh javob qaytardi. Qayta urinib ko'ring.");
      }

      let savedAiMsgId: number | null = null;
      const savedSourcesMeta = {
        usedMemories: usedMemoriesMeta,
        ragSources: ragSources.map((s) => ({
          documentTitle: s.documentTitle,
          fileName: s.fileName,
          sectionTitle: s.sectionTitle,
          subject: s.subject,
          similarity: s.similarity,
        })),
      };

      if (caller && activeConversationId) {
        const savedAi = await appendMessageToConversation(
          caller.sqlUser.id,
          activeConversationId,
          {
            role: 'model',
            content: fullAnswer,
            sourcesJson: JSON.stringify(savedSourcesMeta),
          }
        );
        savedAiMsgId = savedAi.id;
      }

      sendEvent({
        type: 'done',
        conversationId: activeConversationId,
        messageId: savedAiMsgId,
        answer: fullAnswer,
        ...savedSourcesMeta,
      });
      res.end();
    } catch (err: any) {
      console.error('[KITESTAI Stream Error]:', err);
      const errMessage = formatGeminiError(err);
      if (!res.headersSent) {
        return res.status(502).json({ error: errMessage });
      }
      res.write(`data: ${JSON.stringify({ type: 'error', error: errMessage })}\n\n`);
      res.end();
    }
  });

  // ==========================================
  // 5. STRUCTURED AI BULK PARSER FOR TEST BUILDER
  // ==========================================
  router.post('/ai/parse-bulk-questions', async (req, res) => {
    const ai = deps.getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: "GEMINI_API_KEY sozlanmagan. Matnni AI orqali ajratish uchun API kalit kerak.",
      });
    }

    const rawText = String(req.body?.rawText || '').trim();
    const subject = String(req.body?.subject || 'Umumiy fanlar').trim();
    const defaultPoints = Math.max(1, Number(req.body?.defaultPoints) || 10);

    if (!rawText || rawText.length < 15) {
      return res.status(400).json({
        error: "Tahlil qilish uchun kamida 1 ta savol va variantlar matnini kiriting!",
      });
    }

    try {
      const bulkModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let responseText = '';
      let lastBulkErr: any = null;
      for (const modelName of bulkModels) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: `Quyidagi tartibsiz yoki ko'chirib olingan test matnidan BARCHA test savollarini aniq ajratib ol va KITEST JSON formatiga keltir.
Fan: "${subject}"

MATN:
${rawText.slice(0, 24000)}

TALABLAR:
1. Har bir savoldan: "text" (savol matni), "codeSnippet" (agar kod bo'lsa), 4 ta "options" (A), B), C), D) prefikslarisiz toza variant matnlari), "correctOptionIndex" (0..3, agar matnda to'g'ri javob ko'rsatilgan bo'lsa o'shani ol, ko'rsatilmagan bo'lsa o'zing ilmiy jihatdan to'g'risini aniqla!), va "explanation" (qisqa izoh) qaytar.`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    codeSnippet: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    correctOptionIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['text', 'options', 'correctOptionIndex', 'explanation'],
                },
              },
            },
          });
          responseText = String(response.text || '').trim();
          if (responseText) {
            lastBulkErr = null;
            break;
          }
        } catch (err: any) {
          lastBulkErr = err;
          console.warn(`[AI Parse Bulk] Model ${modelName} error:`, err?.message || err);
        }
      }
      if (!responseText && lastBulkErr) {
        throw lastBulkErr;
      }

      const parsed = JSON.parse(responseText || '[]');
      if (!Array.isArray(parsed) || parsed.length === 0) {
        return res.status(422).json({
          error: "Matndan test savollari ajratib olinmadi. Formatni tekshirib qayta urining.",
        });
      }

      const questions = parsed.map((item: any, idx: number) => {
        const opts =
          Array.isArray(item.options) && item.options.length >= 2
            ? item.options
                .slice(0, 6)
                .map((o: any) => String(o).replace(/^[A-Da-d][\.\)\:]\s*/, '').trim())
            : ['Variant A', 'Variant B', 'Variant C', 'Variant D'];
        const rightIdx =
          typeof item.correctOptionIndex === 'number' &&
          item.correctOptionIndex >= 0 &&
          item.correctOptionIndex < opts.length
            ? item.correctOptionIndex
            : 0;
        return {
          id: `q_parsed_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          text: String(item.text || '').trim(),
          codeSnippet:
            item.codeSnippet && String(item.codeSnippet).trim()
              ? String(item.codeSnippet).trim()
              : undefined,
          options: opts,
          correctOptionIndex: rightIdx,
          explanation: String(item.explanation || '').trim(),
          points: defaultPoints,
        };
      });

      res.json({ success: true, questions, count: questions.length });
    } catch (err: any) {
      console.error('[AI Parse Bulk Error]:', err);
      res.status(502).json({ error: formatGeminiError(err) });
    }
  });

  // ==========================================
  // 6. REAL DASHBOARD PROGRESS & GOAL ENDPOINTS
  // ==========================================
  router.get('/learning/dashboard', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const progress = await getLearningProgressForUser(caller.sqlUser.id);
      const memories = await getEnabledMemoriesForUser(caller.sqlUser.id);
      const conversations = await listConversationsForUser(caller.sqlUser.id);

      res.json({
        success: true,
        profile: {
          gradeLevel: caller.sqlUser.gradeLevel,
          dailyGoalTarget: caller.sqlUser.dailyGoalTarget,
          dailyGoalProgress: caller.sqlUser.dailyGoalProgress,
          streakDays: caller.sqlUser.streakDays,
        },
        recentProgress: progress.slice(0, 20),
        enabledMemoriesCount: memories.length,
        conversationsCount: conversations.length,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/learning/goal', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const updated = await updateUserAcademicGoals(caller.sqlUser.id, {
        gradeLevel:
          req.body?.gradeLevel !== undefined
            ? String(req.body.gradeLevel).trim()
            : undefined,
        dailyGoalTarget:
          req.body?.dailyGoalTarget !== undefined
            ? Number(req.body.dailyGoalTarget)
            : undefined,
      });
      res.json({ success: true, user: updated });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/learning/activity', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const title = String(req.body?.title || '').trim();
    const itemId = String(req.body?.itemId || '').trim();
    const itemType = String(req.body?.itemType || 'lesson').trim();
    if (!title || !itemId) {
      return res.status(400).json({ error: "Faoliyat ma'lumoti to'liq emas." });
    }
    try {
      const entry = await recordLearningActivity(caller.sqlUser.id, {
        itemType,
        itemId,
        subject: req.body?.subject,
        title,
        score: req.body?.score !== undefined ? Number(req.body.score) : undefined,
        maxScore: req.body?.maxScore !== undefined ? Number(req.body.maxScore) : undefined,
        completed: req.body?.completed !== false,
        detailsJson: req.body?.detailsJson
          ? JSON.stringify(req.body.detailsJson)
          : '{}',
      });
      res.status(201).json({ success: true, entry });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
