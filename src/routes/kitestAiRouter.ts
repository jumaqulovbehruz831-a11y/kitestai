import express from 'express';
import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { FunctionDeclaration, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db as sqlDb } from '../db/index.ts';
import { kitestLiteRooms, quizGames } from '../db/schema.ts';
import { logPlatformActivity, saveAiProjectWithVersion } from '../db/globalMemoryRepo.ts';
import { generateQuizQuestionsWithAi } from './kitestLiteRouter.ts';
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
import {
  autoExtractStructuredMemories,
  indexMemoryNode,
  retrieveInfiniteMemoryContext,
  saveUploadedFileWithMemoryCore,
  saveUserMemoryWithEmbedding,
} from '../services/memoryCoreService.ts';
import {
  extractReadableGeminiError,
  markModelCooldown,
  resilientGenerateContent,
  resilientGenerateContentStream,
} from '../services/geminiResilientService.ts';

export interface KitestAiRouterDeps {
  getGeminiClient: () => GoogleGenAI | null;
  getAppUsers: () => any[];
  getAppTests?: () => any[];
  getActiveSessions: () => Map<string, { sessionToken: string; loggedInAt: string }>;
  verifyAdminSession?: (req: express.Request) => boolean;
  adminSecretPasscode?: string;
  adminEmail: string;
  saveCustomTestToDb?: (test: any) => any;
  editPlatformTestInDb?: (params: {
    testId: string;
    actorId: string;
    actorEmail: string;
    isAdmin: boolean;
    title?: string;
    subject?: string;
    difficulty?: string;
    durationMinutes?: number;
    passingPercent?: number;
    description?: string;
    questions?: any[];
  }) =>
    | Promise<{ ok: boolean; error?: string; forbidden?: boolean; test?: any }>
    | { ok: boolean; error?: string; forbidden?: boolean; test?: any };
  saveCourseToDb?: (course: {
    title: string;
    subject: string;
    description: string;
    authorId: string;
    authorName: string;
    authorEmail: string;
    attachedTestId?: string;
    requiresApproval?: boolean;
    lessons: Array<{
      id?: string;
      title: string;
      videoUrl: string;
      videoSizePreset?: 'sm' | 'md' | 'lg' | 'full' | 'custom';
      aspectRatio?: '16:9' | '4:3' | '21:9' | '9:16';
      authorMessage: string;
      attachedTestId?: string;
      inlineQuestions?: any[];
    }>;
  }) => any;
  saveChatMessageToDb?: (msg: any) => Promise<any>;
  saveBlogPostToDb?: (blog: any) => any;
  saveBook3dToDb?: (book: any) => any;
}

interface VerifiedCaller {
  sqlUser: Awaited<ReturnType<typeof resolveSqlUserRecord>>;
  isAdmin: boolean;
  appUserId?: string;
}

const KITEST_ASSISTANT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'save_user_memory',
    description:
      "Foydalanuvchi haqidagi foydali ta'limiy ma'lumotni (sinf, maqsad, qiziqish, zaif mavzu, afzallik) rozilik asosida uning shaxsiy uzoq muddatli xotirasiga saqlaydi yoki yangilaydi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Qisqa sarlavha (masalan: "Matematika maqsadi", "Sinf darajasi").',
        },
        content: {
          type: Type.STRING,
          description: 'Eslab qolinishi kerak bo‘lgan aniq ma’lumot.',
        },
        category: {
          type: Type.STRING,
          description: 'Kategoriya: goal, interest, level, mistake, preference.',
        },
      },
      required: ['title', 'content', 'category'],
    },
  },
  {
    name: 'delete_user_memory',
    description:
      "Foydalanuvchi o'chirishni yoki unutishni so'raganda, uning shaxsiy xotirasidan mos yozuvni o'chiradi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        keyword: {
          type: Type.STRING,
          description: "O'chirilishi kerak bo'lgan xotira sarlavhasi yoki kalit so'z.",
        },
      },
      required: ['keyword'],
    },
  },
  {
    name: 'create_kitest_quiz',
    description:
      "KITEST QUIZ (Kahoot uslubidagi viktorina) uchun haqiqiy savollar yaratadi, bazaga saqlaydi, xohlasa jonli PIN xona ochadi va foydalanuvchi ekranida KITEST QUIZ oynasini avtomatik ochib beradi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Viktorina sarlavhasi (o'zbek tilida).",
        },
        subject: {
          type: Type.STRING,
          description: 'Fan nomi (masalan: Matematika, Fizika, Informatika, Ingliz tili).',
        },
        topic: {
          type: Type.STRING,
          description: 'Aniq mavzu yoki topshiriq mazmuni.',
        },
        questionCount: {
          type: Type.INTEGER,
          description: 'Savollar soni (2 dan 10 gacha, standart 5).',
        },
        difficulty: {
          type: Type.STRING,
          description: "Qiyinlik darajasi: Oson, O'rta yoki Qiyin.",
        },
        questionTypeMode: {
          type: Type.STRING,
          description:
            'Savol turi: mixed, multiple_choice, true_false, multi_select yoki sequence.',
        },
        launchLiveRoom: {
          type: Type.BOOLEAN,
          description:
            "Agar foydalanuvchi darhol o'ynash uchun jonli xona va PIN-kod ochishni so'rasa true qiling, tahrirlash/ko'rish uchun false.",
        },
      },
      required: ['subject', 'topic'],
    },
  },
  {
    name: 'navigate_platform_section',
    description:
      "Foydalanuvchi iltimosiga ko'ra KITEST platformasining ISTALGAN ruxsat etilgan bo'limiga (Testlar, Test Yaratish, Masalalar, KITEST QUIZ, Xotira o'yinlari, 3D Kitoblar, Video Kurslar, KitestGram, Onlayn Chat, Video Majlis, Olimpiadalar, Duellar, Kod Poligoni, O'quv rejalar, Algoritmlar, Yo'l xaritasi, Sinflarim, Maqolalar, Reyting, Do'kon, Raqamli Ustoz, Bulut, Natijalar, Profil) kirib ochib beradi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        section: {
          type: Type.STRING,
          description:
            "Bo'lim nomi: home, problems, tests_list, create_test, kitest_lite, kitest_lite_create, kitest_lite_join, memory_games, memory_core, books_3d, courses, kitestgram, chat, majlis, contests, duels, code_arena, study_plans, algorithms, roadmap, my_classes, blogs, leaderboard, all_users, subscriptions, submissions, shop, gameball, raqamli_ustoz, workspace, ai_apps, how_it_works, our_team, gemini_ai, profile, admin.",
        },
        gameType: {
          type: Type.STRING,
          description:
            "Agar section='memory_games' bo'lsa, o'yin turi: card_memory, number_sequence, word_recall, speed_reaction, pattern_memory.",
        },
      },
      required: ['section'],
    },
  },
  {
    name: 'join_quiz_by_pin',
    description:
      "Foydalanuvchi 6 xonali Game PIN-kod bersa, o'sha KITEST QUIZ jonli xonasiga qo'shilish oynasini avtomatik ochadi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        pin: {
          type: Type.STRING,
          description: '6 xonali o‘yin PIN-kodi.',
        },
      },
      required: ['pin'],
    },
  },
  {
    name: 'create_in_chat_project',
    description:
      "Foydalanuvchi to'liq ko'p faylli dastur, veb-sayt, interaktiv o'yin, backend API, CLI skript, mobil kod yoki loyiha yaratishni so'raganda chaqiriladi. ISTALGAN dasturlash tilini (Python, C++, Java, Kotlin, TypeScript, React, Node.js, Go, Rust, SQL, PHP, HTML/CSS/JS) qo'llab-quvvatlaydi va chat ichida barcha fayllar + jonli ko'rish oynasini ochadi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Loyiha nomi (o'zbek tilida).",
        },
        projectType: {
          type: Type.STRING,
          description:
            'Loyiha turi: website, game, app, code, backend, cli, data, presentation, video, design.',
        },
        language: {
          type: Type.STRING,
          description:
            'Asosiy dasturlash tili yoki stek: python, cpp, java, kotlin, csharp, typescript, react, nodejs, javascript, go, rust, php, sql, bash, html.',
        },
        requirements: {
          type: Type.STRING,
          description:
            "Foydalanuvchi so'ragan barcha funksiyalar, modullar, arxitektura va talablar batafsil tavsifi.",
        },
      },
      required: ['title', 'projectType', 'requirements'],
    },
  },
  {
    name: 'generate_image',
    description:
      "Foydalanuvchi rasm, illyustratsiya, poster, muqova yoki dizayn chizib berishni so'raganda haqiqiy Gemini AI tasvir yaratish modelini ishga tushiradi va natijani chatda ko'rsatadi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description: "Yaratiladigan rasmning ingliz yoki o'zbek tilidagi batafsil vizual tavsifi.",
        },
        title: {
          type: Type.STRING,
          description: "Rasm uchun qisqa sarlavha.",
        },
        aspectRatio: {
          type: Type.STRING,
          description: "Tomonlar nisbati: 1:1, 16:9, 9:16, 4:3 yoki 3:4 (standart 1:1).",
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'generate_video',
    description:
      "Foydalanuvchi video, animatsiya, rolik yoki qisqa film yaratib berishni so'raganda haqiqiy Gemini Omni Flash video modelini ishga tushiradi va MP4 videoni chatda ko'rsatadi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description: "Yaratiladigan videoning sahna, harakat, yorug'lik va kamera uslubi bilan batafsil tavsifi.",
        },
        title: {
          type: Type.STRING,
          description: "Video uchun qisqa sarlavha.",
        },
        aspectRatio: {
          type: Type.STRING,
          description: "Video nisbati: 16:9 (standart) yoki 9:16.",
        },
        durationSec: {
          type: Type.INTEGER,
          description: "Video davomiyligi soniyalarda (5 dan 10 gacha, standart 8).",
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'generate_music',
    description:
      "Foydalanuvchi musiqa, kuy, saundtrek yoki qo'shiq yaratib berishni so'raganda Gemini Lyria musiqa modelini ishga tushiradi va tinglanadigan audio treki chatda beradi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description: "Musiqa janri, tempi, asboblari va kayfiyati tavsifi.",
        },
        title: {
          type: Type.STRING,
          description: "Musiqa treki nomi.",
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'create_platform_test',
    description:
      "Platformaning 'Test Yaratish' bo'limiga kirib, foydalanuvchi ko'z oldida savollarni birma-bir tuzadi va 'Testlar' (Tests Center) bazasiga haqiqiy saqlab ochib beradi. Foydalanuvchi 'Testlar bo'limiga kirib test yarat' yoki 'Test tuzib ber' desa ALBATTA shu vositani chaqiring.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Test sarlavhasi.",
        },
        subject: {
          type: Type.STRING,
          description: "Fan nomi (Matematika, Fizika, Informatika, Kimyo, Biologiya, Tarix, Ingliz tili va h.k.).",
        },
        topic: {
          type: Type.STRING,
          description: "Test mavzusi yoki savollar talabi.",
        },
        questionCount: {
          type: Type.INTEGER,
          description: "Savollar soni (2 dan 15 gacha, standart 5).",
        },
        difficulty: {
          type: Type.STRING,
          description: "Qiyinlik darajasi: Oson, O'rta, Qiyin yoki Olimpiada.",
        },
      },
      required: ['subject', 'topic'],
    },
  },
  {
    name: 'open_existing_test',
    description:
      "Platformadagi mavjud testni nomi, fani yoki raqami bo'yicha qidiradi, Testlar bo'limiga kirib o'sha testni darhol ochib beradi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Qidirilayotgan test nomi, fani yoki ID raqami.",
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'edit_platform_test',
    description:
      "Mavjud platforma testini nomi yoki ID raqami bo'yicha topib tahrirlaydi: sarlavha, fan, qiyinlik, vaqt, tavsifni o'zgartiradi, yangi savollar qo'shadi yoki savollarni yangilaydi va bazaga saqlab Test Yaratish/Testlar oynasida ochib beradi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        testQuery: {
          type: Type.STRING,
          description: "Tahrirlanadigan testning nomi, ID si yoki raqami (#4 kabi).",
        },
        mode: {
          type: Type.STRING,
          description:
            "Tahrirlash rejimi: 'update_metadata' (faqat nom/vaqt/fan/tavsif), 'append_questions' (mavjud savollarga yangi savollar qo'shish), 'replace_questions' (savollarni almashtirish), 'regenerate_all' (hammasini yangilash).",
        },
        title: { type: Type.STRING, description: "Yangi test sarlavhasi (ixtiyoriy)." },
        subject: { type: Type.STRING, description: "Yangi fan nomi (ixtiyoriy)." },
        difficulty: { type: Type.STRING, description: "Oson, O'rta, Qiyin yoki Olimpiada." },
        durationMinutes: { type: Type.INTEGER, description: "Test vaqti daqiqada." },
        description: { type: Type.STRING, description: "Test tavsifi." },
        topic: {
          type: Type.STRING,
          description: "Qo'shiladigan yoki yangilanadigan savollar mavzusi.",
        },
        questionCount: {
          type: Type.INTEGER,
          description: "Qo'shiladigan yoki qayta yaratiladigan savollar soni (1 dan 12 gacha).",
        },
      },
      required: ['testQuery'],
    },
  },
  {
    name: 'create_video_course',
    description:
      "Video Kurslar bo'limiga kirib, ko'p qismli interaktiv video kurs yaratadi (har bir qism uchun 60fps interaktiv HTML5 Canvas vizual animatsiya darsi, ustoz konspekti va amaliy test savollari bilan), bazaga saqlaydi va Video Kurslar bo'limini ochadi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Video kurs sarlavhasi." },
        subject: { type: Type.STRING, description: "Fan nomi (Matematika, Fizika, Informatika va h.k.)." },
        topic: { type: Type.STRING, description: "Kurs mavzusi va o'rgatiladigan bo'limlar." },
        description: { type: Type.STRING, description: "Kurs haqida qisqacha tavsif." },
        partsCount: {
          type: Type.INTEGER,
          description: "Video dars qismlari soni (2 dan 6 gacha, standart 3).",
        },
        attachedTestId: {
          type: Type.STRING,
          description: "Ixtiyoriy biriktiriladigan platforma test ID si.",
        },
      },
      required: ['title', 'subject', 'topic'],
    },
  },
  {
    name: 'create_blog_post',
    description:
      "Maqolalar (Blogs) bo'limiga kirib, o'sha yerda foydalanuvchi nomidan yangi ilmiy-o'quv maqola yozib chop etadi va Maqolalar bo'limini ochadi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "Maqola sarlavhasi." },
        category: { type: Type.STRING, description: "Kategoriya (masalan: Dasturlash, Matematika, Maslahatlar)." },
        topic: { type: Type.STRING, description: "Maqola mavzusi va yoritilishi kerak bo'lgan fikrlar." },
      },
      required: ['title', 'topic'],
    },
  },
  {
    name: 'create_3d_book',
    description:
      "3D Kitoblar bo'limiga kirib, ko'p sahifali yangi 3D darslik kitob yaratadi, bazaga saqlaydi va 3D Kitoblar bo'limini ochadi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: "3D Kitob nomi." },
        subject: { type: Type.STRING, description: "Fan nomi." },
        topic: { type: Type.STRING, description: "Kitob mazmuni va boblari mavzusi." },
        pagesCount: { type: Type.INTEGER, description: "Sahifalar soni (2 dan 6 gacha, standart 3)." },
      },
      required: ['title', 'subject', 'topic'],
    },
  },
  {
    name: 'post_platform_message',
    description:
      "KitestGram yoki Onlayn Chat bo'limiga kirib, foydalanuvchi nomidan haqiqiy xabar yozib yuboradi.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        target: {
          type: Type.STRING,
          description: "Qaysi joy: 'kitestgram' yoki 'chat'.",
        },
        roomId: {
          type: Type.STRING,
          description: "Xona ID: gram_olimpiada, gram_it, gram_news, gram_kiteshot yoki global.",
        },
        text: {
          type: Type.STRING,
          description: "Yuboriladigan xabar matni.",
        },
      },
      required: ['text'],
    },
  },
  {
    name: 'control_platform_ui',
    description:
      "Platformaning tashqi ko'rinishi va tezkor oynalarini boshqaradi: kun/tun (light/dark) rejimini o'zgartirish, profil, sertifikatlar do'koni, omad barabani, do'stlarni chaqirish yoki fon sozlamalarini ochish.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        theme: {
          type: Type.STRING,
          description: "Ixtiyoriy tema: 'dark' (tun) yoki 'light' (kun).",
        },
        openModal: {
          type: Type.STRING,
          description: "Ixtiyoriy oyna: 'profile', 'certificates', 'lucky_wheel', 'invite', 'bg_customizer', 'tutorial'.",
        },
      },
    },
  },
];

function detectCodingOrLongTask(prompt: string, attachmentName?: string): boolean {
  const text = `${prompt} ${attachmentName || ''}`.toLowerCase();
  if (!text.trim()) return false;
  if (prompt.length >= 220) return true;
  return /\b(kod|code|python|c\+\+|cpp|java|kotlin|javascript|typescript|tsx|jsx|react|next\.?js|vue|svelte|node\.?js|express|sql|postgres|mysql|sqlite|rust|golang|go|php|c#|csharp|swift|dart|flutter|bash|shell|script|algoritm|dastur|sayt|loyiha|ilova|api|backend|frontend|server|bot|telegram|game|o'yin|oyin|kalkulyator|taqdimot|debug|error|xato|refactor|class|function|uzun|to'liq|toliq|batafsil|mukammal|professional|arxitektura)\b/i.test(
    text
  );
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
      const appUsers = deps.getAppUsers();
      const matchedAdmin =
        (userIdHeader
          ? appUsers.find((u) => String(u.id) === userIdHeader)
          : undefined) ||
        appUsers.find(
          (u) =>
            String(u.email || '').trim().toLowerCase() === deps.adminEmail.toLowerCase() ||
            u.role === 'admin'
        );

      const resolvedUid = matchedAdmin?.id ? String(matchedAdmin.id) : 'kitest_root_admin';
      const sqlUser = await resolveSqlUserRecord({
        uid: resolvedUid,
        email: matchedAdmin?.email || deps.adminEmail,
        name: matchedAdmin?.name || 'Behruz Jumaqulov',
        username: matchedAdmin?.username || 'behruz_admin',
        role: 'admin',
        avatarUrl: matchedAdmin?.avatarUrl || '',
      });
      return { sqlUser, isAdmin: true, appUserId: resolvedUid };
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
      const memory = await saveUserMemoryWithEmbedding({
        sqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId || caller.sqlUser.uid,
        category,
        title,
        content,
        isEnabled: req.body?.isEnabled !== false,
        source: 'user',
        aiClient: deps.getGeminiClient(),
      });
      res.status(201).json({ success: true, confirmedSavedAt: new Date().toISOString(), memory });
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
    const requestedModel = String(req.body?.preferredModel || req.body?.model || '').trim();
    const deepReasoning = Boolean(req.body?.deepReasoning);
    const activeWorkspace = req.body?.activeWorkspace as
      | {
          projectKey?: string;
          title?: string;
          projectType?: string;
          files?: Array<{ path?: string; language?: string; content?: string }>;
        }
      | undefined;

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

      // Load Infinite AI Memory Core Context (bounded timeout so chat never stalls before streaming)
      const withFastTimeout = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
        Promise.race([
          p,
          new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
        ]);

      const enabledMemories = caller
        ? await withFastTimeout(getEnabledMemoriesForUser(caller.sqlUser.id), 1200, [])
        : [];
      const infiniteContext =
        caller && promptText.length >= 2
          ? await withFastTimeout(
              retrieveInfiniteMemoryContext({
                sqlUserId: caller.sqlUser.id,
                appUserId: caller.appUserId || caller.sqlUser.uid,
                query: promptText,
                aiClient: ai,
                limitPerType: 4,
              }).catch(() => null),
              1400,
              null
            )
          : null;

      const usedMemoriesMeta = enabledMemories.slice(0, 12).map((m) => ({
        id: m.id,
        category: m.category,
        title: m.title,
        content: m.content,
      }));

      // Retrieve Relevant RAG Knowledge Base Chunks only if knowledge documents actually exist
      let ragSources: RetrievedKnowledgeSource[] = [];
      if (useRag && promptText.length >= 3) {
        try {
          const existingDocs = await withFastTimeout(
            listKnowledgeDocumentsForCaller(caller?.sqlUser.id || null, Boolean(caller?.isAdmin)).catch(() => []),
            1200,
            []
          );
          if (existingDocs.length > 0) {
            const queryVector = await withFastTimeout(
              generateEmbeddingVector(ai, promptText),
              2500,
              null as unknown as number[]
            );
            if (Array.isArray(queryVector) && queryVector.length > 0) {
              ragSources = await withFastTimeout(
                searchKnowledgeChunksSemantic({
                  queryEmbedding: queryVector,
                  subjectFilter,
                  topK: 4,
                  sqlUserId: caller?.sqlUser.id || null,
                }),
                1500,
                []
              );
            }
          }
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

      // Build Structured Academic System Instruction with Infinite Memory Core Provenance
      const memorySection =
        usedMemoriesMeta.length > 0
          ? usedMemoriesMeta
              .map((m) => `- [${m.category.toUpperCase()}] ${m.title}: ${m.content}`)
              .join('\n')
          : 'Saqlangan shaxsiy xotira hozircha kiritilmagan.';

      const pastChatsSection =
        infiniteContext && infiniteContext.conversationSnippets.length > 0
          ? infiniteContext.conversationSnippets
              .map((c) => `- (${c.timestamp.slice(0, 10)}) ${c.title}: ${c.snippet}`)
              .join('\n')
          : 'Oldingi suhbatlardan mos parcha topilmadi.';

      const pastFilesAndProjectsSection =
        infiniteContext &&
        (infiniteContext.fileMatches.length > 0 ||
          infiniteContext.projectMatches.length > 0 ||
          infiniteContext.knowledgeNodes.length > 0)
          ? [
              ...infiniteContext.projectMatches.map(
                (p) => `[LOYIHA: ${p.title}] ${p.snippet} (yangilangan: ${p.timestamp.slice(0, 10)})`
              ),
              ...infiniteContext.fileMatches.map(
                (f) => `[FAYL: ${f.title}] ${f.snippet}`
              ),
              ...infiniteContext.knowledgeNodes.map(
                (n) => `[XOTIRA TUGUNI/${n.category}: ${n.title}] ${n.snippet}`
              ),
            ].join('\n')
          : 'Bog‘liq fayl yoki loyiha tarixi topilmadi.';

      const ragSection =
        ragSources.length > 0
          ? ragSources
              .map(
                (s, i) =>
                  `[Manba ${i + 1}] Hujjat: "${s.documentTitle}" (${s.fileName}) | Bo'lim: "${s.sectionTitle}" | Fan: ${s.subject} | Moslik: ${Math.round(s.similarity * 100)}%\nMatn:\n${s.snippet}`
              )
              .join('\n\n')
          : "Bilimlar bazasidan bu so'rovga mos hujjat parchasi topilmadi.";

      const allowAutoMemory = req.body?.allowAutoMemory !== false;
      const studentName = caller?.sqlUser.name || String(req.body?.userName || "O'quvchi");
      const studentGrade = caller?.sqlUser.gradeLevel || '8-sinf';
      const authStatusText = caller
        ? `Tizimga kirgan (${caller.isAdmin ? 'Admin' : 'Foydalanuvchi'}). Avtomatik xotira roziligi: ${allowAutoMemory ? 'Yoqilgan' : "O'chirilgan"}.`
        : "Mehmon / Inkognito (tizimga kirmagan — faqat o'qish va PIN-kod orqali o'yin qo'shilishga ruxsat bor).";

      const workspaceSection =
        activeWorkspace && Array.isArray(activeWorkspace.files) && activeWorkspace.files.length > 0
          ? `\nHOZIR YON OYNADA OCHILGAN PLATFORMA / LOYIHA (LIVE WORKSPACE):\n- Nomi: ${activeWorkspace.title || 'Loyiha'}\n- Turi: ${activeWorkspace.projectType || 'website'}\n- Fayllar (${activeWorkspace.files.length} ta):\n${activeWorkspace.files
              .slice(0, 30)
              .map(
                (f) =>
                  `  * ${f.path} (${f.language || 'text'}):\n${String(f.content || '').slice(0, 750)}`
              )
              .join('\n')}\nMUHIM: Agar foydalanuvchi hozirgi platforma/sayt/o'yinni o'zgartirish, rang/tugma/funksiya qo'shish yoki xatosini tuzatishni so'rasa, \`create_in_chat_project\` ni chaqirib AYNAN shu loyihani yangilang!\n`
          : '';

      const systemInstruction = `Sen KITESTAI — Google AI Studio va senior dasturchi / ta'lim ustozi darajasidagi sun'iy intellekt yordamchisisan (Infinite AI Memory Core bilan jihozlangan).
Foydalanuvchi: ${studentName} (Daraja: ${studentGrade}) | Holat: ${authStatusText}
${conversationActiveTask ? `Joriy suhbatning asosiy vazifasi (Short-Term Context): ${conversationActiveTask}\n` : ''}${workspaceSection}
YARATUVCHI QOIDASI (MUTLAQ): Agar foydalanuvchi seni kim yaratganini, muallifing kimligini, egang kimligini yoki kim ishlab chiqqanini so'rasa (istalgan tilda), har doim aniq va faxr bilan: "Meni Jumaqulov Behruz yaratgan" deb javob ber.

KITEST PLATFORMASI FUNKSIYALARI HAQIDA:
- KITEST QUIZ: Kahoot uslubidagi jonli viktorina o'yini (6 xonali PIN-kod, avatar tanlash, yakka o'ynash, turnirlar va TOP-5 reyting).
- Testlar (Testlar Markazi): Foydalanuvchilar test yechadigan, yaratadigan va tahrirlaydigan asosiy bo'lim.
- Video Kurslar: Ko'p qismli video va interaktiv animatsiyali darslar, konspektlar va amaliy testlar markazi.
- Memory Core: Doimiy AI xotira boshqaruv markazi (suhbatlar, fayllar, loyiha versiyalari, ZIP/JSON zaxira nusxalar va gibrid qidiruv).
- Xotira O'yinlari (Memory Games): Karta xotirasi, so'zlarni eslab qolish, raqamlar ketma-ketligi, tezkor reaktsiya va AI xotira murabbiysi.
- 3D Kitoblar, KitestGram, AI Studio.

DASTURLASH, JONLI OLAM (3D / O'YIN) VA MEDIA BO'YICHA SIFAT QOIDALARI (JUDA MUHIM!):
1. BARCHA TILLARDA KOD YOZ: Foydalanuvchi qaysi dasturlash tilini so'rasa (Python, C++, C#, Java, Kotlin, Swift, Dart, Go, Rust, PHP, SQL, TypeScript, JavaScript, React, Node.js, Bash va boshqalar), AYNAN o'sha tilda yoz! Hech qachon Python/C++/Java/TS so'ralganda HTML ga o'girib yuborma!
2. UZUN, TO'LIQ VA MUKAMMAL KOD: Kodni HECH QACHON qisqartirma ("// ... qolgan kod", "# TODO", "pass # ..." kabi chala qismlar TAQIQLANADI!). Barcha modullar, funksiyalar, klasslar, edge-case tekshiruvlari va aniq izohlar bilan to'liq tugallangan kod ber.
3. SPLIT-OYNA (50 FAYLGACHA JONLI OLAM VA PLATFORMALAR):
   - Agar foydalanuvchi to'liq platforma, veb-sayt, 3D o'yin / "jonli olam" (Three.js/WebGL/Canvas2D), simulyator, backend/CLI yoki ko'p faylli loyiha yaratishni/o'zgartirishni so'rasa -> ALBATTA \`create_in_chat_project\` vositasini chaqir! U 12 tadan 50 tagacha papka va fayl yaratib, yon oynada ko'z oldida jonli ishga tushiradi.
   - O'yin va simulyatsiyalar HECH QACHON oddiy kubik yoki bo'sh sahna bo'lmasin — tirik tabiat, yorug'lik, soyalar, atmosfera, harakatlanuvchi jonzotlar/NPC, WebAudio ovoz effekti, boshqaruv va HUD bilan haqiqiy jonli olam qilib yoz.
4. RASM, VIDEO VA MUSIQA HAR DOIM ISHLAYDI:
   - Foydalanuvchi rasm so'rasa -> ALBATTA \`generate_image\` vositasini chaqir!
   - Video/animatsiya/rolik so'rasa -> ALBATTA \`generate_video\` vositasini chaqir!
   - Musiqa/kuy/audio so'rasa -> ALBATTA \`generate_music\` vositasini chaqir!
   - Bu vositalar har doim muvaffaqiyatli rasm (PNG/SVG), jonli 60fps HTML5 Canvas video sahna yoki WAV audio yaratib chatda ko'rsatadi — HECH QACHON "kvota tugadi" yoki "yaratib bo'lmaydi" dema!

TESTLAR, VIDEO KURSLAR VA PLATFORMANI HAMMA JOYINI BOSHQARISH:
- Yangi test yaratish so'ralsa -> \`create_platform_test\` vositasini chaqir (yangi test tuzib saqlaydi va ko'rsatadi).
- Mavjud testni tahrirlash, savol qo'shish yoki nom/vaqtini o'zgartirish so'ralsa -> \`edit_platform_test\` vositasini chaqir!
- Mavjud testni topib ochish so'ralsa -> \`open_existing_test\` vositasini chaqir.
- Video kurs yaratish so'ralsa -> \`create_video_course\` vositasini chaqir! U ko'p qismli interaktiv vizual video darslar, konspekt va amaliy testlar bilan Video Kurslar bo'limini yaratib ochib beradi.
- "KITEST QUIZ / viktorina / Kahoot" yaratish so'ralsa -> \`create_kitest_quiz\` vositasini chaqir.
- Maqola yozish so'ralsa -> \`create_blog_post\`, 3D kitob yaratish so'ralsa -> \`create_3d_book\`, KitestGram yoki Chatga xabar yozish so'ralsa -> \`post_platform_message\` chaqir.
- Kun/tun rejimini almashtirish, profil/baraban/sertifikat/taklifnoma/sozlamalarni ochish so'ralsa -> \`control_platform_ui\` chaqir.
- Platformaning biror bo'limini ochish so'ralsa -> \`navigate_platform_section\` vositasini chaqir.
- 6 xonali PIN-kod bilan o'yinga kirish so'ralsa -> \`join_quiz_by_pin\` vositasini chaqir.
- Shaxsiy ma'lumotni eslab qolish / unutish so'ralsa -> \`save_user_memory\` yoki \`delete_user_memory\` vositasini chaqir.
- QONUNIYLIK VA XAVFSIZLIK: Faqat ruxsat etilgan va qonuniy amallarni bajar.

FOYDALANUVCHINING FAOL UZOQ MUDDATLI XOTIRASI:
${memorySection}

OLDINGI SUHBATLARDAN TOPILGAN KONTEKST (CROSS-SESSION MEMORY):
${pastChatsSection}

YUKLANGAN FAYLLAR, LOYIHALAR VA BOG'LIQ BILIMLAR:
${pastFilesAndProjectsSection}

BILIMLAR BAZASI (RAG KNOWLEDGE BASE) TOPILMALARI:
${ragSection}

QAT'IY QOIDALAR:
1. O'zbek tilida (yoki foydalanuvchi ingliz/rus tilida so'rasa o'sha tilda) aniq, ravon, bosqichma-bosqich va chiroyli Markdown formatida javob ber.
2. RAG MANBA QOIDASI: Topilgan hujjat parchasidan foydalansang, javob oxirida manbani ko'rsat: **Manba:** *"Hujjat nomi" — "Bo'lim nomi"*.
3. HALOLLIK VA XOTIRA QOIDASI (MUTLAQ): Yuqoridagi xotira/suhbat/fayl/loyiha bo'limlarida TOPILMAGAN narsani hech qachon "eslayman" deb to'qib chiqarma!
4. Xotira va maxfiylik: Parollar, maxfiy kalitlar yoki boshqa foydalanuvchilar ma'lumotini hech qachon oshkor qilma.`;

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

      // Configure SSE headers & flush 2KB proxy-bypass padding so external domains stream smoothly
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof (res as any).flushHeaders === 'function') {
        (res as any).flushHeaders();
      }
      try {
        res.write(`: ${' '.repeat(2048)}\n\n`);
      } catch {}

      let streamClosed = false;
      const sseKeepAlive = setInterval(() => {
        if (streamClosed || res.writableEnded) return;
        try {
          res.write(`: ping\n\n`);
        } catch {}
      }, 3000);
      req.on('close', () => {
        streamClosed = true;
        clearInterval(sseKeepAlive);
      });
      res.on('finish', () => {
        clearInterval(sseKeepAlive);
      });

      const sendEvent = (payload: Record<string, any>) => {
        if (streamClosed || res.writableEnded) return;
        try {
          res.write(`data: ${JSON.stringify(payload)}\n\n`);
        } catch {}
      };

      const sendWorkflowStep = (
        id: string,
        label: string,
        status: 'in_progress' | 'done' | 'error',
        detail?: string
      ) => {
        sendEvent({
          type: 'workflow_step',
          step: { id, label, status, detail },
        });
      };

      sendWorkflowStep('analyze', "So'rov va kontekst tahlil qilindi", 'done');

      // Save user prompt immediately when authenticated and not regenerating verbatim without prompt
      let savedUserMsgId: number | null = null;
      const clientMutationId = req.body?.clientMutationId ? String(req.body.clientMutationId) : '';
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
            clientMutationId,
          }
        );
        savedUserMsgId = savedUser.id;
      }

      sendEvent({
        type: 'meta',
        conversationId: activeConversationId,
        userMessageId: savedUserMsgId,
        confirmedSavedUserMsg: Boolean(savedUserMsgId),
        usedMemories: usedMemoriesMeta,
        retrievedContext: infiniteContext
          ? {
              conversationCount: infiniteContext.conversationSnippets.length,
              nodeCount: infiniteContext.knowledgeNodes.length,
              fileCount: infiniteContext.fileMatches.length,
              projectCount: infiniteContext.projectMatches.length,
              items: [
                ...infiniteContext.conversationSnippets.slice(0, 2),
                ...infiniteContext.projectMatches.slice(0, 2),
                ...infiniteContext.fileMatches.slice(0, 2),
                ...infiniteContext.knowledgeNodes.slice(0, 2),
              ],
            }
          : null,
        ragSources: ragSources.map((s) => ({
          documentTitle: s.documentTitle,
          fileName: s.fileName,
          sectionTitle: s.sectionTitle,
          subject: s.subject,
          similarity: s.similarity,
        })),
      });

      let collectedChatArtifact: any = null;
      let collectedQuizArtifact: any = null;
      const collectedMediaArtifacts: any[] = [];
      const collectedExecutedActions: Array<{ type: string; label?: string; raw?: any }> = [];

      const persistGeneratedMedia = async (
        base64Raw: string,
        mimeType: string,
        fileName: string
      ): Promise<string> => {
        const cleanB64 = String(base64Raw || '').replace(/^data:[^;]+;base64,/, '');
        const dataUrl = `data:${mimeType};base64,${cleanB64}`;
        if (caller) {
          try {
            const saved = await saveUploadedFileWithMemoryCore({
              sqlUserId: caller.sqlUser.id,
              appUserId: caller.appUserId || caller.sqlUser.uid,
              fileName,
              mimeType,
              category: 'ai_generated',
              dataBase64: dataUrl,
              aiClient: ai,
            });
            if (saved?.file?.fileKey) {
              return `/api/ai/studio/files/${encodeURIComponent(saved.file.fileKey)}/raw`;
            }
          } catch (saveMediaErr) {
            console.warn('[KITESTAI Media Save fallback]:', saveMediaErr);
          }
        }
        return dataUrl;
      };

      const executeAssistantTool = async (
        callName: string,
        rawArgs: Record<string, any>
      ): Promise<Record<string, any>> => {
        const args = rawArgs || {};

        if (callName === 'save_user_memory') {
          if (!caller) {
            return {
              saved: false,
              error: "Shaxsiy xotiraga saqlash uchun avval KITEST hisobingizga kiring.",
            };
          }
          if (!allowAutoMemory) {
            return {
              saved: false,
              error: "Avtomatik xotira roziligi foydalanuvchi tomonidan o'chirilgan.",
            };
          }
          const title = String(args.title || 'Shaxsiy eslatma').trim().slice(0, 80);
          const content = String(args.content || '').trim().slice(0, 500);
          const allowedCats = new Set(['goal', 'interest', 'level', 'mistake', 'preference']);
          const category = allowedCats.has(String(args.category))
            ? String(args.category)
            : 'interest';

          if (!title || !content) {
            return { saved: false, error: "Xotira sarlavhasi va matni bo'sh bo'lmasligi kerak." };
          }

          const existing = await listMemoriesForUser(caller.sqlUser.id);
          const dup = existing.find(
            (m) => m.title.trim().toLowerCase() === title.toLowerCase()
          );
          const memory = dup
            ? await updateMemoryForUser(caller.sqlUser.id, dup.id, {
                category,
                content,
                isEnabled: true,
              })
            : await createMemoryForUser(caller.sqlUser.id, {
                category,
                title,
                content,
                isEnabled: true,
                source: 'ai_assistant',
              });

          sendEvent({
            type: 'memory_updated',
            action: 'saved',
            memory,
          });
          return { saved: true, memoryId: memory?.id, title, content, category };
        }

        if (callName === 'delete_user_memory') {
          if (!caller) {
            return { deleted: false, error: 'Avtorizatsiya talab qilinadi.' };
          }
          const keyword = String(args.keyword || '').trim().toLowerCase();
          if (!keyword) {
            return { deleted: false, error: "Kalit so'z ko'rsatilmadi." };
          }
          const existing = await listMemoriesForUser(caller.sqlUser.id);
          const target = existing.find(
            (m) =>
              m.title.toLowerCase().includes(keyword) ||
              m.content.toLowerCase().includes(keyword)
          );
          if (!target) {
            return { deleted: false, error: "Mos xotira yozuvi topilmadi." };
          }
          await deleteMemoryForUser(caller.sqlUser.id, target.id);
          sendEvent({
            type: 'memory_updated',
            action: 'deleted',
            deletedId: target.id,
          });
          return { deleted: true, deletedTitle: target.title };
        }

        if (callName === 'create_kitest_quiz') {
          const subject = String(args.subject || 'Umumiy fanlar').trim() || 'Umumiy fanlar';
          const topic = String(args.topic || args.title || subject).trim();
          const count = Math.min(10, Math.max(2, Number(args.questionCount) || 5));
          const difficulty = String(args.difficulty || "O'rta").trim();
          const qTypeMode = String(args.questionTypeMode || 'mixed').trim();

          sendWorkflowStep('kitest_quiz', `${subject} fanidan KITEST QUIZ savollari tuzilmoqda...`, 'in_progress');
          const generated = await generateQuizQuestionsWithAi(ai, {
            topic,
            subject,
            count,
            difficulty,
            questionTypeMode: qTypeMode,
          });

          const finalTitle =
            String(args.title || '').trim().slice(0, 120) || generated.titleSuggested;
          const quizKey = `quiz_ai_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
          const isDraftOnly = !caller;
          let launchPin = '';

          if (caller) {
            const creatorAppUserId = caller.appUserId || caller.sqlUser.uid;
            await sqlDb.insert(quizGames).values({
              quizKey,
              creatorAppUserId,
              creatorName: caller.sqlUser.name,
              title: finalTitle,
              description: `KITESTAI yordamchisi orqali yaratilgan viktorina (${topic})`,
              subject,
              topic,
              coverImageUrl: '',
              isPublic: true,
              questionsJson: JSON.stringify(generated.questions),
              playsCount: 0,
            });

            try {
              deps.saveCustomTestToDb?.({
                quizKey,
                title: finalTitle,
                subject,
                difficulty,
                description: `KITESTAI viktorina (${topic})`,
                authorId: creatorAppUserId,
                authorName: caller.sqlUser.name,
                authorEmail: caller.sqlUser.email,
                questions: generated.questions,
              });
            } catch {}

            if (args.launchLiveRoom === true) {
              for (let attempt = 0; attempt < 12; attempt++) {
                const cand = String(crypto.randomInt(100000, 999999));
                const exists = await sqlDb
                  .select({ pin: kitestLiteRooms.pin })
                  .from(kitestLiteRooms)
                  .where(eq(kitestLiteRooms.pin, cand))
                  .limit(1);
                if (!exists[0]) {
                  launchPin = cand;
                  break;
                }
              }
              if (!launchPin) launchPin = String(Date.now()).slice(-6);

              await sqlDb.insert(kitestLiteRooms).values({
                pin: launchPin,
                title: finalTitle,
                subject,
                mode: 'live',
                teacherUserId: creatorAppUserId,
                teacherName: caller.sqlUser.name,
                status: 'lobby',
                currentQuestionIndex: -1,
                questionStartedAt: '',
                questionsJson: JSON.stringify(generated.questions),
                settingsJson: JSON.stringify({
                  enableMiniGames: true,
                  enableMusic: true,
                  quizKey,
                }),
                isLocked: false,
              });
            }

            await logPlatformActivity({
              actorAppUserId: creatorAppUserId,
              actorEmail: caller.sqlUser.email,
              category: 'quiz',
              action: 'ai_assistant_created_quiz',
              message: `KITESTAI viktorina yaratdi: ${finalTitle} (${generated.questions.length} savol)`,
            });
          }

          const quizActionPayload = {
            type: 'open_kitest_quiz',
            quizKey,
            title: finalTitle,
            subject,
            topic,
            isDraftOnly,
            questions: generated.questions,
            launchPin: launchPin || undefined,
            role: 'teacher',
            label: launchPin
              ? `KITEST QUIZ jonli xona ochildi (PIN: ${launchPin})`
              : isDraftOnly
              ? `KITEST QUIZ tayyor (qoralama): ${finalTitle}`
              : `KITEST QUIZ yaratildi: ${finalTitle}`,
          };
          collectedQuizArtifact = {
            quizKey,
            title: finalTitle,
            subject,
            topic,
            launchPin: launchPin || undefined,
            questions: generated.questions,
            rawAction: quizActionPayload,
          };
          collectedExecutedActions.push({
            type: 'open_kitest_quiz',
            label: quizActionPayload.label,
            raw: quizActionPayload,
          });

          sendWorkflowStep(
            'kitest_quiz',
            `${generated.questions.length} ta savolli KITEST QUIZ tayyorlandi`,
            'done'
          );
          sendEvent({
            type: 'ui_action',
            action: quizActionPayload,
          });

          return {
            ok: true,
            isDraftOnly,
            quizKey,
            title: finalTitle,
            subject,
            questionsCount: generated.questions.length,
            launchPin: launchPin || null,
            openedInUi: true,
            note: isDraftOnly
              ? "Mehmon rejimi: viktorina chatda va KITEST QUIZ oynasida ochildi. Doimiy bazaga saqlash va jonli PIN xona ochish uchun hisobingizga kiring."
              : undefined,
          };
        }

        if (callName === 'navigate_platform_section') {
          const section = String(args.section || '').trim();
          const allowed = new Set([
            'home',
            'problems',
            'tests_list',
            'tests',
            'create_test',
            'kitest_lite',
            'kitest_lite_create',
            'kitest_lite_join',
            'memory_games',
            'memory_core',
            'books_3d',
            'courses',
            'kitestgram',
            'chat',
            'majlis',
            'contests',
            'duels',
            'code_arena',
            'study_plans',
            'algorithms',
            'roadmap',
            'my_classes',
            'blogs',
            'leaderboard',
            'all_users',
            'subscriptions',
            'submissions',
            'shop',
            'gameball',
            'raqamli_ustoz',
            'workspace',
            'ai_apps',
            'how_it_works',
            'our_team',
            'gemini_ai',
            'profile',
            'admin',
          ]);
          if (!allowed.has(section)) {
            return { ok: false, error: `Noma'lum bo'lim: ${section}` };
          }
          if (section === 'admin' && !caller?.isAdmin) {
            return {
              ok: false,
              error: "Boshqaruv paneliga faqat vakolatli Bosh Admin kira oladi.",
            };
          }
          if (section === 'profile' && !caller) {
            return {
              ok: false,
              requiresAuth: true,
              error: "Bu bo'limni ochish uchun avval tizimga kirishingiz kerak.",
            };
          }

          const labels: Record<string, string> = {
            home: 'Bosh sahifa',
            problems: 'Masalalar arxivi',
            tests_list: 'Testlar Markazi',
            tests: 'Testlar Markazi',
            create_test: 'Test Yaratish',
            kitest_lite: 'KITEST QUIZ',
            kitest_lite_create: 'KITEST QUIZ Yaratish',
            kitest_lite_join: 'KITEST QUIZ PIN Kirish',
            memory_games: "Xotira O'yinlari",
            memory_core: 'Infinite AI Memory Core',
            books_3d: '3D Kitoblar',
            courses: 'Video Kurslar',
            kitestgram: 'KitestGram',
            chat: 'Onlayn Chat',
            majlis: 'Video Majlis',
            contests: 'Olimpiada va Musobaqalar',
            duels: '1v1 Duellar',
            code_arena: 'Kod Poligoni',
            study_plans: "O'quv Rejalar",
            algorithms: 'Algoritmlar',
            roadmap: "Yo'l Xaritasi",
            my_classes: 'Mening Sinflarim',
            blogs: 'Maqolalar',
            leaderboard: "Reyting va A'zolar",
            all_users: 'Barcha Foydalanuvchilar',
            subscriptions: 'Obunalar va Sertifikatlar',
            submissions: 'Yechilgan Testlar',
            shop: "KITEST Do'koni",
            gameball: 'Kod Studiyasi',
            raqamli_ustoz: 'Raqamli Ustoz',
            workspace: 'Bulut va Eslatmalar',
            ai_apps: 'AI Ilovalar',
            how_it_works: 'Qanday Ishlaydi',
            our_team: 'Jamoa',
            gemini_ai: 'KITEST AI Studio',
            profile: 'Shaxsiy Profil',
            admin: 'Boshqaruv Paneli',
          };

          const navAction = {
            type: 'navigate',
            section,
            gameType: args.gameType ? String(args.gameType) : undefined,
            label: `${labels[section] || section} ochildi`,
          };
          collectedExecutedActions.push({
            type: 'navigate',
            label: navAction.label,
            raw: navAction,
          });
          sendEvent({
            type: 'ui_action',
            action: navAction,
          });

          return { ok: true, navigatedTo: section };
        }

        if (callName === 'join_quiz_by_pin') {
          const cleanPin = String(args.pin || '').replace(/\D/g, '').slice(0, 6);
          if (cleanPin.length !== 6) {
            return { ok: false, error: "PIN-kod 6 ta raqamdan iborat bo'lishi kerak." };
          }
          const rows = await sqlDb
            .select()
            .from(kitestLiteRooms)
            .where(eq(kitestLiteRooms.pin, cleanPin))
            .limit(1);
          const room = rows[0];
          if (!room) {
            return { ok: false, error: `${cleanPin} PIN-kodli xona topilmadi.` };
          }
          sendEvent({
            type: 'ui_action',
            action: {
              type: 'open_kitest_quiz',
              launchPin: cleanPin,
              role: 'student',
              label: `KITEST QUIZ (${cleanPin}) ochildi`,
            },
          });
          return { ok: true, pin: cleanPin, title: room.title };
        }

        if (callName === 'create_in_chat_project') {
          const projTitle = String(args.title || 'KITEST AI Loyiha').trim().slice(0, 100);
          const projType = String(args.projectType || 'website').trim().toLowerCase();
          const requestedLang = String(args.language || '').trim().toLowerCase();
          const requirements = String(args.requirements || promptText || projTitle).trim();

          const nonWebLangMatch = /\b(python|py|c\+\+|cpp|java|kotlin|csharp|c#|golang|go|rust|php|sql|bash|shell|cli|backend|nodejs|express|typescript|react|next|fastapi|django|flask|pandas|numpy)\b/i.exec(
            `${requestedLang} ${projType} ${requirements} ${promptText}`
          );
          const resolvedLang = requestedLang || (nonWebLangMatch ? nonWebLangMatch[1].toLowerCase() : '');
          const isExplicitWeb =
            ['website', 'game', 'presentation', 'video', 'design'].includes(projType) ||
            ['html', 'web', 'css', 'vanilla'].includes(resolvedLang);
          const isNonWebCodeProject =
            !isExplicitWeb &&
            (projType === 'code' ||
              projType === 'backend' ||
              projType === 'cli' ||
              projType === 'data' ||
              Boolean(
                resolvedLang &&
                  ![
                    'html',
                    'web',
                    'css',
                  ].includes(resolvedLang)
              ));

          sendWorkflowStep(
            'project_gen',
            `Arxitektura va modullar rejalashtirilmoqda (${resolvedLang || projType})`,
            'in_progress'
          );
          sendEvent({
            type: 'status',
            text: `Loyiha fayllari yozilmoqda (${resolvedLang || projType})...`,
          });

          const heartbeatMessages = [
            "Fayl strukturasi va modullar shakllantirilmoqda...",
            "Asosiy funksiyalar va mantiq yozilmoqda...",
            "Kodni tekshirish va yakuniy sayqallash...",
          ];
          let hbTick = 0;
          const heartbeatTimer = setInterval(() => {
            if (streamClosed || res.writableEnded) return;
            const msg = heartbeatMessages[hbTick % heartbeatMessages.length];
            hbTick += 1;
            sendEvent({ type: 'status', text: msg });
          }, 4000);

          let genResp: any;
          try {
            const wants3DOrLivingWorld =
              /\b(3d|three\.?js|webgl|3-o'lcham|3 o'lcham|kub|kosmos|labirint|poyga|jonli|olam|ekotizim|simulyator|world|o'yin|oyin|game|rpg|sandbox|kvest)\b/i.test(
                `${projTitle} ${projType} ${requirements} ${promptText}`
              );
            const existingWorkspaceBlock =
              activeWorkspace && Array.isArray(activeWorkspace.files) && activeWorkspace.files.length > 0
                ? `\nMAVJUD LOYIHA FAYLLARI (SHUNI YANGILANG VA PAPKA TUZILMASINI SAQLAB QOLING, 50 FAYLGACHA KENGAYTIRISH MUMKIN):\n${activeWorkspace.files
                    .slice(0, 50)
                    .map(
                      (f) =>
                        `--- ${f.path} ---\n${String(f.content || '').slice(0, 3200)}`
                    )
                    .join('\n\n')}\n`
                : '';

            const buildPrompt = isNonWebCodeProject
              ? `Foydalanuvchi uchun "${resolvedLang || projType}" da to'liq, uzun, modulli va senior darajadagi ko'p papkali dasturiy loyiha yarat yoki yangila.\nNomi: ${projTitle}\nTil / Stek: ${resolvedLang || projType}\nTalablar: ${requirements}\n${existingWorkspaceBlock}\nQOIDALAR:\n1. 12 TADAN 50 TAGACHA (murakkab platformalar uchun 25-50 ta) ALOHIDA FAYL VA PAPKALAR YARAT! Masalan Python/TS/C++/Java/Go uchun: README.md, konfiguratsiya fayllari, src/config/, src/models/, src/repositories/, src/services/, src/controllers/, src/utils/, src/engine/, src/cli/, src/main.*, tests/.\n2. SOXTA index.html YARATMA (faqat foydalanuvchi alohida veb interfeys so'ragan bo'lmasa).\n3. Har bir faylning "content" maydonida toza ko'p qatorli format (haqiqiy yangi qatorlar va standart indentatsiya) ishlating.\n4. KODNI HECH QACHON QISQARTIRMA! "// ... qolgan kod", "# TODO", "pass" kabi bo'sh joylar taqiqlanadi.`
              : `Foydalanuvchi uchun senior mahsulot muhandisi va dunyo quruvchi (world-builder) darajasida hashamatli, tirik va chuqur ishlaydigan ko'p papkali ${projType} yarat yoki yangila.\nNomi: ${projTitle}\nTalablar: ${requirements}\n${existingWorkspaceBlock}\nMAJBURIY ARXITEKTURA (14 TADAN 50 TAGACHA MODULLI FAYL VA PAPKALAR):\n- Oddiy ilova/sayt bo'lsa 14-24 ta fayl, katta platforma / 3D O'yin / Simulyator / EdTech / SaaS bo'lsa 25-50 tagacha alohida papkali fayl yoz!\nPapka namunasi:\n1. index.html — Google Fonts (Plus Jakarta Sans / Outfit + JetBrains Mono), semantik HTML va barcha CSS/JS bog'lanishlar.\n2. styles/tokens.css, styles/layout.css, styles/components.css, styles/animations.css — 60-30-10 rang palitrasi, dark/light o'zgaruvchilar, silliq GPU animatsiyalar, responsive grid/canvas.\n3. src/config/constants.js, src/config/presets.js, src/config/i18n.js — boy o'zbekcha ma'lumotlar, fizika/olam/platforma parametrlari.\n4. src/utils/helpers.js, src/utils/validators.js, src/utils/math.js — formatlash, vektor/rang matematikasi, localStorage, xavfsiz escape.\n5. src/audio/soundEngine.js — WebAudio API orqali nol tashqi MP3 talab qiladigan jonli protsedural ambient musiqa va interaktiv SFX (yoqish/o'chirish tugmasi bilan).\n6. src/state/store.js, src/state/actions.js — reaktiv holat, ball, inventar, yutuqlar va saqlash.\n7. ${wants3DOrLivingWorld ? 'src/world/terrain.js, src/world/atmosphere.js, src/world/lighting.js, src/world/weather.js — jonli relef, osmon/yulduz/bulut, dinamik quyosh/soyalar, suv/shamol animatsiyasi' : 'src/services/dataService.js, src/services/analytics.js, src/services/exportService.js — real hisob-kitoblar, qidiruv va filtrlar'}\n8. ${wants3DOrLivingWorld ? 'src/entities/player.js, src/entities/npcEcosystem.js, src/entities/particles.js, src/entities/items.js — boshqariladigan qahramon/kamera, mustaqil harakatlanadigan jonli NPC/hayvonlar/transportlar, zarralar!' : 'src/components/Navbar.js, src/components/Sidebar.js, src/components/Workspace.js, src/components/Charts.js, src/components/Cards.js'}\n9. ${wants3DOrLivingWorld ? 'src/engine/physics.js, src/engine/loop.js, src/ui/hud.js, src/components/Navbar.js, src/components/Modal.js' : 'src/components/Modal.js, src/components/Toast.js, src/components/Table.js, src/ui/shortcuts.js'}\n10. src/main.js — barcha modullarni bog'lash, boshqaruv va ishga tushirish.\n11. README.md — arxitektura tavsifi.\n(Barcha JS fayllarda toza ES \`import\`/\`export\` yoki \`window.App = window.App || {};\` global namespace ishlating — ikkisi ham jonli previewda to'liq ishlaydi.)\n\nJONLI OLAM VA DIZAYN QOIDALARI:\n- ${wants3DOrLivingWorld ? 'THREE.JS (https://unpkg.com/three@0.160.0/build/three.min.js) yoki 60fps Retina Canvas2D orqali HAQIQIY TIRIK OLAM qur! Oddiy bo‘sh tekislik va 1 ta kubik QAT’IYAN TAQIQLANADI! Quyidagilar majburiy: ko‘p qatlamli relef/muhit, osmon gradienti + quyosh/oy dinamikasi, soyalar (PCFSoftShadowMap), harakatlanuvchi bulutlar/daraxtlar/suv to‘lqini, o‘zaro ta’sir qiluvchi obyektlar/NPClar/zarralar, silliq kamera orbit/follow, WebAudio muhit tovushi, aniq boshqaruv yo‘riqnomasi va jonli HUD.' : 'Oddiy siyohrang AI shablonlaridan voz kech! Statik teg/sanalarni oddiy matn va · ajratgich bilan yoz (pill-badge quticha qilma), karta ichiga karta qo‘yma, qalin chap chiziq (border-left) ishlatma.'}\n- Har bir fayl haqiqiy, to‘liq, xatosiz va boy mazmunli bo‘lsin. Qisqartirish va TODO qat'iyan taqiqlanadi.`;

            const genOut = await resilientGenerateContent(ai, {
              preferredModel: 'gemini-4-hydrogen',
              timeoutMs: 180_000,
              contents: [
                {
                  role: 'user',
                  parts: [{ text: buildPrompt }],
                },
              ],
              config: {
                systemInstruction:
                  "Sen senior full-stack arxitektor, 3D grafik muhandis va mahsulot dizaynerisan. Kerak bo'lganda 14 tadan 50 tagacha papka va fayldan iborat chuqur modulli loyihalar yarat. O'yin va simulyatsiyalarda har doim tirik muhit, atmosfera, dinamik yorug'lik, zarralar, WebAudio ovoz va silliq boshqaruvga ega haqiqiy 'jonli olam' qur. Hech qachon kodni qisqartirma.",
                maxOutputTokens: 65536,
                thinkingConfig: { thinkingLevel: deepReasoning ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    files: {
                      type: Type.ARRAY,
                      description: '14 tadan 50 tagacha modulli fayl (styles/*, src/config/*, src/utils/*, src/audio/*, src/world/*, src/entities/*, src/engine/*, src/state/*, src/components/*, src/main.js, index.html, README.md)',
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          path: { type: Type.STRING },
                          language: { type: Type.STRING },
                          content: { type: Type.STRING },
                        },
                        required: ['path', 'language', 'content'],
                      },
                    },
                  },
                  required: ['title', 'summary', 'files'],
                },
              },
            });
            genResp = genOut.response;
          } finally {
            clearInterval(heartbeatTimer);
          }

          const rawText = String(genResp?.text || '{}').trim();
          const cleaned = rawText
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/i, '')
            .replace(/```$/i, '')
            .trim();
          let parsed: any = {};
          try {
            parsed = JSON.parse(cleaned);
          } catch {
            const s = cleaned.indexOf('{');
            const e = cleaned.lastIndexOf('}');
            if (s >= 0 && e > s) parsed = JSON.parse(cleaned.slice(s, e + 1));
          }

          const normalizeFileContent = (rawContent: string): string => {
            let text = String(rawContent || '');
            if (text.length > 80 && text.split('\n').length <= 2 && text.includes('\\n')) {
              text = text.replace(/\\n/g, '\n').replace(/\\t/g, '  ');
            }
            return text;
          };

          let files: Array<{ path: string; language: string; content: string; isEntry: boolean }> =
            Array.isArray(parsed.files) && parsed.files.length > 0
              ? parsed.files.slice(0, 50).map((f: any, i: number) => ({
                  path: String(
                    f.path || (i === 0 ? (isNonWebCodeProject ? 'main.txt' : 'index.html') : `file_${i}.txt`)
                  )
                    .trim()
                    .replace(/^\/+/, ''),
                  language: String(f.language || resolvedLang || 'text'),
                  content: normalizeFileContent(f.content),
                  isEntry: i === 0,
                }))
              : [];

          // If model produced fewer than 12 files on a fresh creation, expand into 16-36 modular files
          if (files.length > 0 && files.length < 12 && !activeWorkspace?.files?.length) {
            try {
              sendEvent({
                type: 'status',
                text: `Arxitektura kengaytirilmoqda (${files.length} → 16+ papka/fayl)...`,
              });
              const expandOut = await resilientGenerateContent(ai, {
                preferredModel: 'gemini-3.5-flash-lite',
                timeoutMs: 110_000,
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `Quyidagi "${projTitle}" loyihasida hozir faqat ${files.length} ta fayl bor. Uni haqiqiy senior va jonli olam arxitekturasiga ajratib 16 TADAN 36 TAGACHA (50 tagacha ruxsat) ALOHIDA FAYL VA PAPKA (masalan: styles/tokens.css, styles/layout.css, styles/components.css, styles/animations.css, src/config/constants.js, src/utils/helpers.js, src/audio/soundEngine.js, src/world/environment.js, src/entities/actors.js, src/state/store.js, src/components/Navbar.js, src/components/Workspace.js, src/components/Modal.js, src/main.js, index.html, README.md) ko'rinishida TO'LIQ qaytar. Funksionallik, tirik muhit, ovoz va dizaynni yanada boyit, kodni qisqartirma!\n\nHOZIRGI FAYLLAR:\n${files
                          .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 5000)}`)
                          .join('\n\n')}`,
                      },
                    ],
                  },
                ],
                config: {
                  maxOutputTokens: 65536,
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      files: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            path: { type: Type.STRING },
                            language: { type: Type.STRING },
                            content: { type: Type.STRING },
                          },
                          required: ['path', 'language', 'content'],
                        },
                      },
                    },
                    required: ['files'],
                  },
                },
              });
              const expText = String(expandOut.response?.text || '{}')
                .replace(/^```json\s*/i, '')
                .replace(/^```\s*/i, '')
                .replace(/```$/i, '')
                .trim();
              const expParsed = JSON.parse(expText);
              if (Array.isArray(expParsed?.files) && expParsed.files.length >= files.length) {
                files = expParsed.files.slice(0, 50).map((f: any, i: number) => ({
                  path: String(f.path || `src/module_${i}.js`).trim().replace(/^\/+/, ''),
                  language: String(f.language || resolvedLang || 'text'),
                  content: normalizeFileContent(f.content),
                  isEntry: i === 0,
                }));
              }
            } catch (expErr: any) {
              console.warn('[KITESTAI Project Expand skipped]:', expErr?.message);
            }
          }

          if (files.length === 0) {
            sendWorkflowStep('project_gen', 'Loyiha fayllari yaratilmadi', 'error');
            return { ok: false, error: "Loyiha fayllari yaratilmadi." };
          }

          const totalLines = files.reduce(
            (sum: number, f: any) => sum + String(f.content || '').split('\n').length,
            0
          );
          sendWorkflowStep(
            'project_gen',
            `${files.length} ta fayl yozildi (${totalLines} qator kod)`,
            'done',
            files.map((f: any) => f.path).join(', ')
          );

          let savedKey = String(activeWorkspace?.projectKey || '').trim();
          if (caller) {
            try {
              const saved = await saveAiProjectWithVersion({
                projectKey: savedKey || undefined,
                ownerSqlUserId: caller.sqlUser.id,
                appUserId: caller.appUserId || caller.sqlUser.uid,
                title: String(parsed.title || projTitle).slice(0, 100),
                description: String(parsed.summary || requirements).slice(0, 300),
                projectType: resolvedLang ? `${projType}:${resolvedLang}` : projType,
                activeModel: 'gemini-4-hydrogen',
                promptUsed: requirements,
                summary: String(parsed.summary || 'Chat orqali yaratildi'),
                files,
              });
              savedKey = saved?.project?.projectKey || savedKey;
            } catch {}
          }

          collectedChatArtifact = {
            projectKey: savedKey || undefined,
            title: String(parsed.title || projTitle),
            projectType: isNonWebCodeProject ? resolvedLang || projType : projType,
            summary: String(parsed.summary || "Loyiha chat ichida tayyorlandi."),
            files,
          };

          sendEvent({
            type: 'ui_action',
            action: {
              type: 'chat_artifact',
              ...collectedChatArtifact,
              label: `${String(parsed.title || projTitle)} tayyorlandi`,
            },
          });

          return {
            ok: true,
            title: String(parsed.title || projTitle),
            projectKey: savedKey || null,
            language: resolvedLang || projType,
            filesCount: files.length,
            totalLines,
            summary: String(parsed.summary || ''),
            renderedInChat: true,
          };
        }

        if (callName === 'generate_image') {
          const imgPrompt = String(args.prompt || promptText || '').trim();
          if (!imgPrompt) {
            return { ok: false, error: "Rasm tavsifi bo'sh bo'lmasligi kerak." };
          }
          const imgTitle = String(args.title || imgPrompt.slice(0, 60)).trim();
          const aspectRatio = ['1:1', '16:9', '9:16', '4:3', '3:4'].includes(String(args.aspectRatio))
            ? String(args.aspectRatio)
            : '1:1';

          const viewBoxMap: Record<string, [number, number]> = {
            '1:1': [1024, 1024],
            '16:9': [1280, 720],
            '9:16': [720, 1280],
            '4:3': [1024, 768],
            '3:4': [768, 1024],
          };
          const [vw, vh] = viewBoxMap[aspectRatio] || [1024, 1024];

          sendWorkflowStep('media_image', 'Rasm yaratilmoqda...', 'in_progress');
          sendEvent({ type: 'status', text: 'Tasvir va detallar chizilmoqda...' });

          const hb = setInterval(() => {
            if (!streamClosed && !res.writableEnded) {
              sendEvent({ type: 'status', text: 'Tasvir ranglari va kompozitsiya ishlanmoqda...' });
            }
          }, 4000);

          try {
            let imgData = '';
            let imgMime = 'image/png';

            try {
              const interaction: any = await (ai.interactions as any).create(
                {
                  model: 'gemini-3.1-flash-lite-image',
                  input: imgPrompt,
                  response_format: {
                    type: 'image',
                    aspect_ratio: aspectRatio,
                  },
                },
                { timeout: 45_000 }
              );

              if (interaction?.output_image?.data) {
                imgData = String(interaction.output_image.data);
                imgMime = String(interaction.output_image.mime_type || 'image/png');
              }
              if (!imgData && Array.isArray(interaction?.outputs)) {
                for (const blk of interaction.outputs) {
                  if (blk?.type === 'image' && blk?.data) {
                    imgData = String(blk.data);
                    imgMime = String(blk.mime_type || 'image/png');
                    break;
                  }
                }
              }
              if (!imgData && Array.isArray(interaction?.steps)) {
                for (const st of interaction.steps) {
                  if (st?.type === 'model_output') {
                    for (const blk of st?.content ?? []) {
                      if (blk?.type === 'image' && blk?.data) {
                        imgData = String(blk.data);
                        imgMime = String(blk.mime_type || 'image/png');
                        break;
                      }
                    }
                  }
                  if (imgData) break;
                }
              }
            } catch (primaryImgErr: any) {
              console.warn('[KITESTAI Image fallback -> SVG]:', extractReadableGeminiError(primaryImgErr));
            }

            if (!imgData) {
              sendEvent({ type: 'status', text: 'Badiiy vektor illyustratsiya chizilmoqda...' });
              let svgMarkup = '';
              try {
                const { response: svgResp } = await resilientGenerateContent(ai, {
                  preferredModel: 'gemini-4-hydrogen',
                  timeoutMs: 65_000,
                  contents: `Create a museum-grade, ultra-detailed multi-layered vector illustration in pure SVG (<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}">...</svg>) for this prompt:\n"${imgPrompt}"\n\nSTRICT RULES:\n1. Return ONLY valid raw <svg ...>...</svg> markup (no markdown fences, no commentary).\n2. Use rich <defs> with linearGradient, radialGradient, glow/blur filters, deep atmospheric background layers, midground architecture/nature/characters, foreground highlights, crisp geometric/organic details, and balanced composition.\n3. NEVER use external URLs, <image href=...>, or <script>. Everything must be pure SVG paths, shapes, gradients, and lighting.`,
                  config: {
                    maxOutputTokens: 16384,
                    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  },
                });
                const rawSvg = String(svgResp?.text || '')
                  .replace(/^```(?:svg|xml|html)?\s*/i, '')
                  .replace(/```$/i, '')
                  .trim();
                const svgMatch = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
                if (svgMatch) {
                  svgMarkup = svgMatch[0];
                }
              } catch {}

              if (!svgMarkup) {
                const safeTitle = imgTitle.replace(/[<>&"]/g, '');
                svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${vw}" height="${vh}"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="55%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0284c7"/></linearGradient><radialGradient id="sun" cx="68%" cy="34%" r="36%"><stop offset="0%" stop-color="#fde68a"/><stop offset="45%" stop-color="#f59e0b" stop-opacity="0.45"/><stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/></radialGradient></defs><rect width="${vw}" height="${vh}" fill="url(#sky)"/><circle cx="${Math.round(vw * 0.68)}" cy="${Math.round(vh * 0.34)}" r="${Math.round(Math.min(vw, vh) * 0.32)}" fill="url(#sun)"/><path d="M0 ${Math.round(vh * 0.72)} Q ${Math.round(vw * 0.25)} ${Math.round(vh * 0.56)} ${Math.round(vw * 0.52)} ${Math.round(vh * 0.68)} T ${vw} ${Math.round(vh * 0.64)} L ${vw} ${vh} L 0 ${vh} Z" fill="#0f172a" opacity="0.72"/><path d="M0 ${Math.round(vh * 0.8)} Q ${Math.round(vw * 0.35)} ${Math.round(vh * 0.7)} ${Math.round(vw * 0.7)} ${Math.round(vh * 0.82)} T ${vw} ${Math.round(vh * 0.76)} L ${vw} ${vh} L 0 ${vh} Z" fill="#020617"/><text x="${Math.round(vw * 0.06)}" y="${Math.round(vh * 0.92)}" fill="#e2e8f0" font-family="sans-serif" font-size="${Math.round(Math.min(vw, vh) * 0.032)}" font-weight="700">${safeTitle}</text></svg>`;
              }

              imgMime = 'image/svg+xml';
              imgData = Buffer.from(svgMarkup, 'utf8').toString('base64');
            }

            const ext = imgMime.includes('svg')
              ? 'svg'
              : imgMime.includes('jpeg') || imgMime.includes('jpg')
              ? 'jpg'
              : 'png';
            const url = await persistGeneratedMedia(
              imgData,
              imgMime,
              `kitest_ai_image_${Date.now()}.${ext}`
            );

            const mediaItem = {
              mediaType: 'image' as const,
              url,
              mimeType: imgMime,
              title: imgTitle,
              prompt: imgPrompt,
            };
            collectedMediaArtifacts.push(mediaItem);

            sendWorkflowStep('media_image', 'Rasm muvaffaqiyatli yaratildi', 'done');
            sendEvent({
              type: 'ui_action',
              action: {
                type: 'media_artifact',
                ...mediaItem,
                label: `Rasm tayyor: ${imgTitle}`,
              },
            });

            return { ok: true, mediaType: 'image', title: imgTitle, url, mimeType: imgMime };
          } finally {
            clearInterval(hb);
          }
        }

        if (callName === 'generate_video') {
          const vidPrompt = String(args.prompt || promptText || '').trim();
          if (!vidPrompt) {
            return { ok: false, error: "Video tavsifi bo'sh bo'lmasligi kerak." };
          }
          const vidTitle = String(args.title || vidPrompt.slice(0, 60)).trim();
          const aspectRatio = ['16:9', '9:16'].includes(String(args.aspectRatio))
            ? String(args.aspectRatio)
            : '16:9';
          const durSecNum = Math.min(12, Math.max(5, Number(args.durationSec) || 8));
          const duration = `${durSecNum}s`;

          sendWorkflowStep('media_video', `Video yaratilmoqda (${duration}, HD)...`, 'in_progress');
          sendEvent({ type: 'status', text: 'Video kadrlar va sahna harakati yaratilmoqda...' });

          const videoMsgs = [
            'Sahna yorug‘ligi va kamera harakati hisoblanmoqda...',
            '60fps animatsiya va audio qatlamlari yig‘ilmoqda...',
            'Yakuniy HD video sahna tayyorlanmoqda...',
          ];
          let vTick = 0;
          const hb = setInterval(() => {
            if (!streamClosed && !res.writableEnded) {
              sendEvent({ type: 'status', text: videoMsgs[vTick % videoMsgs.length] });
              vTick += 1;
            }
          }, 4000);

          try {
            let vidPart: any = null;
            try {
              const interaction: any = await (ai.interactions as any).create(
                {
                  model: 'gemini-omni-1.2-flash',
                  input: vidPrompt,
                  background: false,
                  store: false,
                  stream: false,
                  response_format: {
                    type: 'video',
                    aspect_ratio: aspectRatio,
                    duration,
                    resolution: '720p',
                  },
                },
                { timeout: 60_000 }
              );

              vidPart = interaction?.output_video;
              if (!vidPart?.data && Array.isArray(interaction?.outputs)) {
                vidPart = interaction.outputs.find((b: any) => b?.type === 'video' && b?.data);
              }
              if (!vidPart?.data && Array.isArray(interaction?.steps)) {
                for (const st of interaction.steps) {
                  if (st?.type === 'model_output') {
                    const found = (st?.content ?? []).find((b: any) => b?.type === 'video' && b?.data);
                    if (found) {
                      vidPart = found;
                      break;
                    }
                  }
                }
              }
            } catch (primaryVidErr: any) {
              console.warn('[KITESTAI Video fallback -> Canvas Scene]:', extractReadableGeminiError(primaryVidErr));
            }

            if (vidPart?.data) {
              const vidMime = String(vidPart.mime_type || 'video/mp4');
              const url = await persistGeneratedMedia(
                String(vidPart.data),
                vidMime,
                `kitest_ai_video_${Date.now()}.mp4`
              );

              const mediaItem = {
                mediaType: 'video' as const,
                url,
                mimeType: vidMime,
                title: vidTitle,
                prompt: vidPrompt,
              };
              collectedMediaArtifacts.push(mediaItem);

              sendWorkflowStep('media_video', 'Video muvaffaqiyatli yaratildi', 'done');
              sendEvent({
                type: 'ui_action',
                action: {
                  type: 'media_artifact',
                  ...mediaItem,
                  label: `Video tayyor: ${vidTitle}`,
                },
              });

              return { ok: true, mediaType: 'video', title: vidTitle, url };
            }

            // Seamless 60fps HTML5 Canvas + WebAudio multi-scene animated video fallback
            sendEvent({ type: 'status', text: '60fps interaktiv Canvas video sahnasi qurilmoqda...' });
            const canvasW = aspectRatio === '9:16' ? 720 : 1280;
            const canvasH = aspectRatio === '9:16' ? 1280 : 720;
            let htmlCode = '';

            try {
              const { response: sceneResp } = await resilientGenerateContent(ai, {
                preferredModel: 'gemini-4-hydrogen',
                timeoutMs: 75_000,
                contents: `Create a breathtaking, cinematic 60fps HTML5 Canvas + WebAudio multi-scene animated video clip as ONE self-contained <!DOCTYPE html> document.\n\nVIDEO BRIEF:\n- Title: "${vidTitle}"\n- Prompt: "${vidPrompt}"\n- Resolution: ${canvasW}x${canvasH} (aspect ${aspectRatio})\n- Duration: ${durSecNum} seconds looping smoothly\n\nSTRICT ENGINEERING REQUIREMENTS:\n1. Return ONLY complete raw <!DOCTYPE html>...</html> code (no markdown fences, no commentary).\n2. Full-bleed responsive container: <canvas id="stage" width="${canvasW}" height="${canvasH}" style="width:100%;height:100%;object-fit:contain;display:block;background:#020617"></canvas>.\n3. Multi-act smooth timeline over ${durSecNum} seconds (3 distinct visual acts/camera shots: establishing pan, dynamic close-up action, atmospheric finale) with procedural lighting, layered parallax scenery, animated figures/objects/particles, and Uzbek cinematic subtitle captions at the bottom.\n4. Clean minimal floating bottom control bar (Play/Pause, Restart, Sound toggle) + crisp tabular timecode (00:00 / 00:${String(durSecNum).padStart(2, '0')}).\n5. Built-in subtle WebAudio ambient chord pad & sound effects activated when user clicks Sound toggle or interacts.\n6. Zero external images or CDNs; 100% pure Canvas 2D + JS.`,
                config: {
                  maxOutputTokens: 20480,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              });

              const rawHtml = String(sceneResp?.text || '')
                .replace(/^```(?:html)?\s*/i, '')
                .replace(/```$/i, '')
                .trim();
              if (rawHtml.includes('<canvas') && rawHtml.includes('<script')) {
                htmlCode = rawHtml;
              }
            } catch {}

            if (!htmlCode) {
              const safeVidTitle = vidTitle.replace(/[<>&"'`]/g, '');
              htmlCode = `<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0;padding:0}body{background:#020617;color:#f8fafc;font-family:system-ui,sans-serif;overflow:hidden;height:100vh;display:flex;align-items:center;justify-content:center}#wrap{position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center}canvas{width:100%;height:100%;object-fit:contain;display:block}.hud{position:absolute;left:16px;right:16px;bottom:14px;display:flex;align-items:center;justify-content:space-between;background:rgba(2,6,23,.72);backdrop-filter:blur(8px);padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.14);font-size:12px}.hud button{background:#0284c7;color:#fff;border:0;border-radius:6px;padding:5px 10px;font-weight:600;cursor:pointer;margin-right:6px}</style></head><body><div id="wrap"><canvas id="stage" width="${canvasW}" height="${canvasH}"></canvas><div class="hud"><div><button id="pp">Pauza</button><button id="rst">Qayta</button></div><div id="cap">${safeVidTitle}</div><div id="tc" style="font-variant-numeric:tabular-nums">00:00 / 00:${String(durSecNum).padStart(2, '0')}</div></div></div><script>const c=document.getElementById('stage'),x=c.getContext('2d'),D=${durSecNum};let playing=true,t=0,last=performance.now();const stars=Array.from({length:90},(_,i)=>({x:((i*173)%c.width),y:((i*97)%(c.height*0.65)),r:(i%3)+1,s:0.4+(i%5)*0.25}));document.getElementById('pp').onclick=()=>{playing=!playing;document.getElementById('pp').textContent=playing?'Pauza':'Ijro'};document.getElementById('rst').onclick=()=>{t=0;playing=true};function draw(now){const dt=(now-last)/1000;last=now;if(playing)t=(t+dt)%D;const p=t/D,W=c.width,H=c.height;const g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#020617');g.addColorStop(0.6,'#0f172a');g.addColorStop(1,'#0369a1');x.fillStyle=g;x.fillRect(0,0,W,H);stars.forEach((s,i)=>{x.fillStyle='rgba(255,255,255,'+(0.35+0.55*Math.sin(now*0.002+i))+')';x.beginPath();x.arc((s.x+t*18*s.s)%W,s.y,s.r,0,Math.PI*2);x.fill();});const sx=W*(0.2+0.6*p),sy=H*(0.38-0.12*Math.sin(p*Math.PI));const sg=x.createRadialGradient(sx,sy,8,sx,sy,150);sg.addColorStop(0,'#fef08a');sg.addColorStop(0.3,'rgba(245,158,11,.45)');sg.addColorStop(1,'rgba(245,158,11,0)');x.fillStyle=sg;x.beginPath();x.arc(sx,sy,150,0,Math.PI*2);x.fill();x.fillStyle='#0b1220';x.beginPath();x.moveTo(0,H*0.78);for(let px=0;px<=W;px+=40){x.lineTo(px,H*0.72+Math.sin(px*0.008+t*1.2)*26);}x.lineTo(W,H);x.lineTo(0,H);x.closePath();x.fill();x.fillStyle='rgba(255,255,255,0.9)';x.font='700 '+Math.round(W*0.032)+'px system-ui,sans-serif';x.textAlign='center';x.fillText('${safeVidTitle}',W/2,H*0.86);document.getElementById('tc').textContent='00:'+String(Math.floor(t)).padStart(2,'0')+' / 00:${String(durSecNum).padStart(2, '0')}';requestAnimationFrame(draw);}requestAnimationFrame(draw);</script></body></html>`;
            }

            const url = await persistGeneratedMedia(
              Buffer.from(htmlCode, 'utf8').toString('base64'),
              'text/html',
              `kitest_ai_video_${Date.now()}.html`
            );

            const mediaItem = {
              mediaType: 'video_scene' as const,
              url,
              mimeType: 'text/html',
              title: vidTitle,
              prompt: vidPrompt,
              htmlCode,
              durationSec: durSecNum,
              aspectRatio,
            };
            collectedMediaArtifacts.push(mediaItem);

            sendWorkflowStep('media_video', 'HD video sahna yaratildi', 'done');
            sendEvent({
              type: 'ui_action',
              action: {
                type: 'media_artifact',
                ...mediaItem,
                label: `Video tayyor: ${vidTitle}`,
              },
            });

            return {
              ok: true,
              mediaType: 'video_scene',
              title: vidTitle,
              url,
              durationSec: durSecNum,
              aspectRatio,
            };
          } finally {
            clearInterval(hb);
          }
        }

        if (callName === 'generate_music') {
          const musPrompt = String(args.prompt || promptText || '').trim();
          if (!musPrompt) {
            return { ok: false, error: "Musiqa tavsifi bo'sh bo'lmasligi kerak." };
          }
          const musTitle = String(args.title || musPrompt.slice(0, 60)).trim();

          sendWorkflowStep('media_music', 'Musiqa treki bastalanmoqda...', 'in_progress');
          sendEvent({ type: 'status', text: 'Musiqa yaratilmoqda...' });

          const hb = setInterval(() => {
            if (!streamClosed && !res.writableEnded) {
              sendEvent({ type: 'status', text: 'Ohang va audio trek yozilmoqda...' });
            }
          }, 4000);

          try {
            const audioChunks: Buffer[] = [];
            let audioMime = 'audio/wav';
            let lyrics = '';

            try {
              const stream = await ai.models.generateContentStream({
                model: 'lyria-3-clip-preview',
                contents: musPrompt,
              });
              for await (const chunk of stream) {
                const parts = chunk.candidates?.[0]?.content?.parts || [];
                for (const part of parts) {
                  if (part.inlineData?.data) {
                    if (part.inlineData.mimeType && audioChunks.length === 0) {
                      audioMime = part.inlineData.mimeType;
                    }
                    audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
                  }
                  if (part.text) {
                    lyrics += part.text;
                  }
                }
              }
            } catch (primaryMusErr: any) {
              console.warn('[KITESTAI Music fallback -> WAV Synth]:', extractReadableGeminiError(primaryMusErr));
            }

            let combinedBase64 = '';
            if (audioChunks.length > 0) {
              combinedBase64 = Buffer.concat(audioChunks).toString('base64');
            } else {
              // Compose musical score JSON & synthesize 16-bit PCM WAV buffer in pure Node.js
              sendEvent({ type: 'status', text: 'Musiqiy partitura va WAV audio sintez qilinmoqda...' });
              let score: {
                notes?: Array<{ freq?: number; durationSec?: number; volume?: number }>;
                bassFreq?: number;
                lyrics?: string;
              } = {};
              try {
                const { response: scoreResp } = await resilientGenerateContent(ai, {
                  preferredModel: 'gemini-3.5-flash-lite',
                  timeoutMs: 35_000,
                  contents: `Compose an expressive 10-second melodic instrumental score in JSON matching this prompt: "${musPrompt}". Return 16 to 28 musical notes with freq (Hz, 180..980), durationSec (0.25..0.9), volume (0.2..0.75), plus optional short poetic lyrics/mood note.`,
                  config: {
                    responseMimeType: 'application/json',
                    responseSchema: {
                      type: Type.OBJECT,
                      properties: {
                        bassFreq: { type: Type.NUMBER },
                        lyrics: { type: Type.STRING },
                        notes: {
                          type: Type.ARRAY,
                          items: {
                            type: Type.OBJECT,
                            properties: {
                              freq: { type: Type.NUMBER },
                              durationSec: { type: Type.NUMBER },
                              volume: { type: Type.NUMBER },
                            },
                            required: ['freq', 'durationSec'],
                          },
                        },
                      },
                      required: ['notes'],
                    },
                  },
                });
                score = JSON.parse(String(scoreResp?.text || '{}'));
              } catch {}

              const notesList =
                Array.isArray(score.notes) && score.notes.length >= 4
                  ? score.notes.slice(0, 32)
                  : [
                      { freq: 261.63, durationSec: 0.45, volume: 0.55 },
                      { freq: 329.63, durationSec: 0.45, volume: 0.55 },
                      { freq: 392.0, durationSec: 0.45, volume: 0.6 },
                      { freq: 523.25, durationSec: 0.7, volume: 0.65 },
                      { freq: 440.0, durationSec: 0.45, volume: 0.55 },
                      { freq: 392.0, durationSec: 0.45, volume: 0.55 },
                      { freq: 349.23, durationSec: 0.45, volume: 0.55 },
                      { freq: 329.63, durationSec: 0.75, volume: 0.6 },
                      { freq: 293.66, durationSec: 0.45, volume: 0.55 },
                      { freq: 349.23, durationSec: 0.45, volume: 0.55 },
                      { freq: 440.0, durationSec: 0.5, volume: 0.6 },
                      { freq: 392.0, durationSec: 0.85, volume: 0.6 },
                    ];
              if (score.lyrics) lyrics = String(score.lyrics);

              const sampleRate = 22050;
              const bassHz = Math.min(220, Math.max(65, Number(score.bassFreq) || 130.81));
              const totalDur = Math.min(
                18,
                Math.max(
                  4,
                  notesList.reduce((acc, n) => acc + Math.min(1.5, Math.max(0.18, Number(n.durationSec) || 0.4)), 0)
                )
              );
              const numSamples = Math.floor(totalDur * sampleRate);
              const pcmDataSize = numSamples * 2;
              const wavBuf = Buffer.alloc(44 + pcmDataSize);
              wavBuf.write('RIFF', 0);
              wavBuf.writeUInt32LE(36 + pcmDataSize, 4);
              wavBuf.write('WAVE', 8);
              wavBuf.write('fmt ', 12);
              wavBuf.writeUInt32LE(16, 16);
              wavBuf.writeUInt16LE(1, 20);
              wavBuf.writeUInt16LE(1, 22);
              wavBuf.writeUInt32LE(sampleRate, 24);
              wavBuf.writeUInt32LE(sampleRate * 2, 28);
              wavBuf.writeUInt16LE(2, 32);
              wavBuf.writeUInt16LE(16, 34);
              wavBuf.write('data', 36);
              wavBuf.writeUInt32LE(pcmDataSize, 40);

              let cursorSample = 0;
              for (const note of notesList) {
                const dur = Math.min(1.5, Math.max(0.18, Number(note.durationSec) || 0.4));
                const freq = Math.min(1200, Math.max(130, Number(note.freq) || 329.63));
                const vol = Math.min(0.75, Math.max(0.2, Number(note.volume) || 0.55));
                const noteSamples = Math.min(numSamples - cursorSample, Math.floor(dur * sampleRate));
                for (let j = 0; j < noteSamples; j++) {
                  const localT = j / sampleRate;
                  const globalT = (cursorSample + j) / sampleRate;
                  const env =
                    Math.min(1, localT / 0.03) * Math.min(1, Math.max(0, (dur - localT) / 0.08));
                  const lead =
                    Math.sin(2 * Math.PI * freq * globalT) * 0.65 +
                    Math.sin(4 * Math.PI * freq * globalT) * 0.22 +
                    Math.sin(6 * Math.PI * freq * globalT) * 0.13;
                  const pad = Math.sin(2 * Math.PI * bassHz * globalT) * 0.25;
                  const val = Math.max(-0.95, Math.min(0.95, lead * env * vol + pad * 0.5));
                  wavBuf.writeInt16LE(Math.round(val * 32000), 44 + (cursorSample + j) * 2);
                }
                cursorSample += noteSamples;
                if (cursorSample >= numSamples) break;
              }
              audioMime = 'audio/wav';
              combinedBase64 = wavBuf.toString('base64');
            }

            const ext = audioMime.includes('mpeg') || audioMime.includes('mp3') ? 'mp3' : 'wav';
            const url = await persistGeneratedMedia(
              combinedBase64,
              audioMime,
              `kitest_ai_music_${Date.now()}.${ext}`
            );

            const mediaItem = {
              mediaType: 'music' as const,
              url,
              mimeType: audioMime,
              title: musTitle,
              prompt: musPrompt,
              lyrics: lyrics.trim() || undefined,
            };
            collectedMediaArtifacts.push(mediaItem);

            sendWorkflowStep('media_music', 'Musiqa muvaffaqiyatli yaratildi', 'done');
            sendEvent({
              type: 'ui_action',
              action: {
                type: 'media_artifact',
                ...mediaItem,
                label: `Musiqa tayyor: ${musTitle}`,
              },
            });

            return { ok: true, mediaType: 'music', title: musTitle, url };
          } finally {
            clearInterval(hb);
          }
        }

        if (callName === 'create_platform_test') {
          const subject = String(args.subject || 'Umumiy fanlar').trim() || 'Umumiy fanlar';
          const topic = String(args.topic || args.title || subject).trim();
          const count = Math.min(15, Math.max(2, Number(args.questionCount) || 5));
          const difficulty = String(args.difficulty || "O'rta").trim();

          sendWorkflowStep('platform_test', `${subject} fanidan test tuzilmoqda...`, 'in_progress');
          const generated = await generateQuizQuestionsWithAi(ai, {
            topic,
            subject,
            count,
            difficulty,
            questionTypeMode: 'multiple_choice',
          });

          const finalTitle =
            String(args.title || '').trim().slice(0, 120) || generated.titleSuggested;
          const isDraftOnly = !caller;
          let resolvedTest: any = null;

          if (caller) {
            const creatorAppUserId = caller.appUserId || caller.sqlUser.uid;
            resolvedTest = deps.saveCustomTestToDb?.({
              title: finalTitle,
              subject,
              difficulty,
              description: `KITESTAI tomonidan yaratilgan test (${topic})`,
              authorId: creatorAppUserId,
              authorName: caller.sqlUser.name,
              authorEmail: caller.sqlUser.email,
              questions: generated.questions,
            });

            if (!resolvedTest) {
              sendWorkflowStep('platform_test', 'Testni bazaga saqlab bo‘lmadi', 'error');
              return { ok: false, error: "Testni platformaga saqlash xizmati topilmadi." };
            }

            await logPlatformActivity({
              actorAppUserId: creatorAppUserId,
              actorEmail: caller.sqlUser.email,
              category: 'quiz',
              action: 'ai_assistant_created_platform_test',
              message: `KITESTAI Testlar bo'limiga test yaratdi: ${finalTitle} (${generated.questions.length} savol)`,
            });
          } else {
            resolvedTest = {
              id: `test_ai_draft_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              title: finalTitle,
              subject,
              difficulty,
              description: `KITESTAI tomonidan tuzilgan test (${topic})`,
              durationMinutes: Math.max(10, generated.questions.length * 2),
              authorId: 'guest_ai',
              authorName: 'KITESTAI (Qoralama)',
              createdAt: new Date().toISOString(),
              isDraftOnly: true,
              questions: generated.questions.map((q: any, idx: number) => ({
                id: q.id || `q_draft_${idx + 1}`,
                text: q.text,
                options: Array.isArray(q.options) ? q.options : [],
                correctOptionIndex:
                  typeof q.correctOptionIndex === 'number'
                    ? q.correctOptionIndex
                    : typeof q.correctIndex === 'number'
                    ? q.correctIndex
                    : 0,
                explanation: q.explanation || '',
                points: q.points || 10,
              })),
            };
          }

          const testAction = {
            type: 'open_platform_test',
            test: resolvedTest,
            liveBuild: true,
            autoOpen: true,
            isDraftOnly,
            label: isDraftOnly
              ? `Test Yaratish bo'limida jonli tuzildi (qoralama): ${finalTitle}`
              : `Test Yaratish bo'limida tuzildi va saqlandi: ${finalTitle}`,
          };
          collectedExecutedActions.push({
            type: 'open_platform_test',
            label: testAction.label,
            raw: testAction,
          });

          sendWorkflowStep(
            'platform_test',
            isDraftOnly
              ? `${generated.questions.length} ta savolli test qoralamasi tuzildi`
              : `${generated.questions.length} ta savolli test saqlandi`,
            'done'
          );
          sendEvent({
            type: 'ui_action',
            action: testAction,
          });

          return {
            ok: true,
            isDraftOnly,
            testId: resolvedTest.id,
            title: resolvedTest.title,
            subject: resolvedTest.subject,
            questionsCount: generated.questions.length,
            openedInBuilderAndSaved: !isDraftOnly,
            note: isDraftOnly
              ? "Test Yaratish bo'limida jonli tuzildi (mehmon qoralamasi). Bazaga doimiy saqlash uchun hisobingizga kiring."
              : undefined,
          };
        }

        if (callName === 'open_existing_test') {
          const query = String(args.query || '').trim().toLowerCase();
          const allTests = deps.getAppTests?.() || [];
          if (allTests.length === 0) {
            return { ok: false, error: "Hozircha platformada testlar mavjud emas." };
          }
          const matched =
            allTests.find(
              (t: any) =>
                String(t.id || '').toLowerCase() === query ||
                String(t.numericId || '') === query.replace(/^#/, '') ||
                String(t.title || '').toLowerCase().includes(query) ||
                String(t.subject || '').toLowerCase().includes(query)
            ) || allTests[0];
          const openAct = {
            type: 'open_platform_test',
            test: matched,
            liveBuild: false,
            autoOpen: true,
            label: `Test ochildi: ${matched.title}`,
          };
          collectedExecutedActions.push({
            type: 'open_platform_test',
            label: openAct.label,
            raw: openAct,
          });
          sendEvent({ type: 'ui_action', action: openAct });
          return { ok: true, testId: matched.id, title: matched.title, subject: matched.subject };
        }

        if (callName === 'edit_platform_test') {
          const query = String(args.testQuery || '').trim().toLowerCase();
          const cleanNum = query.replace(/^#/, '');
          const allTests = deps.getAppTests?.() || [];
          if (allTests.length === 0) {
            return { ok: false, error: "Platformada tahrirlash uchun testlar topilmadi." };
          }
          const matched =
            allTests.find(
              (t: any) =>
                String(t.id || '').toLowerCase() === query ||
                (cleanNum && String(t.numericId || '') === cleanNum) ||
                String(t.title || '').toLowerCase().includes(query) ||
                String(t.subject || '').toLowerCase().includes(query)
            ) || (query ? null : allTests[0]);

          if (!matched) {
            return { ok: false, error: `"${args.testQuery}" ga mos test topilmadi.` };
          }

          const mode = String(args.mode || 'update_metadata').trim();
          const nextTitle = args.title ? String(args.title).trim().slice(0, 120) : matched.title;
          const nextSubject = args.subject ? String(args.subject).trim() : matched.subject;
          const nextDifficulty = args.difficulty ? String(args.difficulty).trim() : matched.difficulty;
          const nextDuration = args.durationMinutes
            ? Math.max(5, Number(args.durationMinutes))
            : matched.durationMinutes;
          const nextDescription =
            args.description !== undefined ? String(args.description).trim() : matched.description;

          let nextQuestions = Array.isArray(matched.questions) ? [...matched.questions] : [];
          const shouldGenerateQs =
            mode === 'append_questions' ||
            mode === 'replace_questions' ||
            mode === 'regenerate_all' ||
            Boolean(args.topic && mode !== 'update_metadata');

          if (shouldGenerateQs) {
            sendWorkflowStep('edit_test', `"${matched.title}" testi savollari yangilanmoqda...`, 'in_progress');
            const qCount = Math.min(12, Math.max(1, Number(args.questionCount) || 3));
            const gen = await generateQuizQuestionsWithAi(ai, {
              topic: String(args.topic || nextTitle || nextSubject).trim(),
              subject: nextSubject,
              count: qCount,
              difficulty: nextDifficulty,
              questionTypeMode: 'multiple_choice',
            });
            const formattedNew = (gen.questions || []).map((q: any, idx: number) => ({
              id: q.id || `q_edit_${Date.now()}_${idx + 1}`,
              text: q.text,
              options: Array.isArray(q.options) ? q.options : [],
              correctOptionIndex:
                typeof q.correctOptionIndex === 'number'
                  ? q.correctOptionIndex
                  : typeof q.correctIndex === 'number'
                  ? q.correctIndex
                  : 0,
              explanation: q.explanation || '',
              points: q.points || 10,
            }));
            nextQuestions =
              mode === 'append_questions'
                ? [...nextQuestions, ...formattedNew]
                : formattedNew;
          }

          let finalTestObj: any = null;
          const isDraftOnly = !caller;

          if (caller && deps.editPlatformTestInDb) {
            const editRes = await deps.editPlatformTestInDb({
              testId: matched.id,
              actorId: caller.appUserId || caller.sqlUser.uid,
              actorEmail: caller.sqlUser.email,
              isAdmin: caller.isAdmin,
              title: nextTitle,
              subject: nextSubject,
              difficulty: nextDifficulty,
              durationMinutes: nextDuration,
              description: nextDescription,
              questions: nextQuestions,
            });
            if (!editRes.ok) {
              sendWorkflowStep('edit_test', 'Testni tahrirlash rad etildi', 'error');
              return {
                ok: false,
                forbidden: editRes.forbidden,
                error: editRes.error || "Testni tahrirlab bo'lmadi.",
              };
            }
            finalTestObj = editRes.test;
            await logPlatformActivity({
              actorAppUserId: caller.appUserId || caller.sqlUser.uid,
              actorEmail: caller.sqlUser.email,
              category: 'quiz',
              action: 'ai_edited_platform_test',
              message: `KITESTAI testni tahrirladi: ${finalTestObj.title}`,
            });
          } else {
            finalTestObj = {
              ...matched,
              title: nextTitle,
              subject: nextSubject,
              difficulty: nextDifficulty,
              durationMinutes: nextDuration,
              description: nextDescription,
              questions: nextQuestions,
              isDraftOnly: true,
            };
          }

          const editAct = {
            type: 'open_platform_test',
            test: finalTestObj,
            liveBuild: true,
            editMode: true,
            autoOpen: true,
            isDraftOnly,
            label: isDraftOnly
              ? `Test qoralamasi tahrirlandi: ${finalTestObj.title}`
              : `Test tahrirlandi va saqlandi: ${finalTestObj.title}`,
          };
          collectedExecutedActions.push({
            type: 'open_platform_test',
            label: editAct.label,
            raw: editAct,
          });
          sendWorkflowStep('edit_test', `${finalTestObj.title} yangilandi`, 'done');
          sendEvent({ type: 'ui_action', action: editAct });

          return {
            ok: true,
            isDraftOnly,
            testId: finalTestObj.id,
            title: finalTestObj.title,
            questionsCount: finalTestObj.questions.length,
          };
        }

        if (callName === 'create_video_course') {
          const crsTitle = String(args.title || 'KITEST Video Kurs').trim().slice(0, 120);
          const crsSubject = String(args.subject || 'Umumiy fanlar').trim();
          const crsTopic = String(args.topic || crsTitle).trim();
          const partsCount = Math.min(6, Math.max(2, Number(args.partsCount) || 3));

          sendWorkflowStep('course_gen', `${crsTitle} (${partsCount} qism) yaratilmoqda...`, 'in_progress');
          sendEvent({ type: 'status', text: 'Video kurs darslari, vizual sahnalar va testlar tuzilmoqda...' });

          let parsedCourse: any = {};
          try {
            const { response: crsOut } = await resilientGenerateContent(ai, {
              preferredModel: 'gemini-4-hydrogen',
              timeoutMs: 95_000,
              contents: `O'zbek tilida "${crsTitle}" (${crsSubject} fani, mavzu: ${crsTopic}) ko'p qismli video kursi uchun roppa-rosa ${partsCount} ta video dars qismini tuz.\n\nHar bir qism uchun:\n1. "title": qism sarlavhasi.\n2. "authorMessage": ustoz konspekti va batafsil formulalar/qoidalar (kamida 3-5 jumla).\n3. "visualCanvasHtml": o'quvchi video pleyerda ko'radigan 1280x720 o'lchamdagi mustaqil <!DOCTYPE html>...</html> 60fps HTML5 Canvas interaktiv animatsion tushuntiruvchi video darsi (tushunarli o'zbekcha yozuvlar, harakatlanuvchi diagrammalar/formulalar/zarralar, Play/Pauza tugmasi bilan).\n4. "inlineQuestions": aynan shu dars bo'yicha 2 ta amaliy test savoli (text, 4 ta options, correctOptionIndex 0..3, explanation).`,
              config: {
                maxOutputTokens: 32768,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    description: { type: Type.STRING },
                    lessons: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          title: { type: Type.STRING },
                          authorMessage: { type: Type.STRING },
                          visualCanvasHtml: { type: Type.STRING },
                          inlineQuestions: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                text: { type: Type.STRING },
                                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                                correctOptionIndex: { type: Type.INTEGER },
                                explanation: { type: Type.STRING },
                              },
                              required: ['text', 'options', 'correctOptionIndex'],
                            },
                          },
                        },
                        required: ['title', 'authorMessage', 'visualCanvasHtml', 'inlineQuestions'],
                      },
                    },
                  },
                  required: ['description', 'lessons'],
                },
              },
            });
            const cleanedCrs = String(crsOut?.text || '{}')
              .replace(/^```json\s*/i, '')
              .replace(/^```\s*/i, '')
              .replace(/```$/i, '')
              .trim();
            parsedCourse = JSON.parse(cleanedCrs);
          } catch (crsGenErr: any) {
            console.warn('[KITESTAI Course gen fallback]:', crsGenErr?.message);
          }

          const rawLessons =
            Array.isArray(parsedCourse.lessons) && parsedCourse.lessons.length > 0
              ? parsedCourse.lessons.slice(0, partsCount)
              : Array.from({ length: partsCount }).map((_, idx) => ({
                  title: `${idx + 1}-qism: ${crsTopic}`,
                  authorMessage: `${crsTitle} bo'yicha ${idx + 1}-bo'lim asosiy tushunchalar va amaliy misollar.`,
                  visualCanvasHtml: '',
                  inlineQuestions: [
                    {
                      text: `${crsTopic} mavzusining ${idx + 1}-bosqichidagi asosiy tamoyil qaysi?`,
                      options: ["Tizimli yondashuv", "Tasodifiy tanlov", "Noto'g'ri usul", "Hech biri"],
                      correctOptionIndex: 0,
                      explanation: "Asosiy tamoyil tizimli tahlil va amaliyotga asoslanadi.",
                    },
                  ],
                }));

          const builtLessons: any[] = [];
          for (let i = 0; i < rawLessons.length; i++) {
            const l = rawLessons[i];
            const safeLessonTitle = String(l.title || `${i + 1}-qism`).trim();
            let htmlLesson = String(l.visualCanvasHtml || '')
              .replace(/^```(?:html)?\s*/i, '')
              .replace(/```$/i, '')
              .trim();

            if (!htmlLesson.includes('<canvas')) {
              const titleSafe = safeLessonTitle.replace(/[<>&"'`]/g, '');
              htmlLesson = `<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0;padding:0}body{background:#020617;color:#f8fafc;font-family:system-ui,sans-serif;height:100vh;overflow:hidden}canvas{width:100%;height:100%;display:block}</style></head><body><canvas id="c" width="1280" height="720"></canvas><script>const cv=document.getElementById('c'),x=cv.getContext('2d');let t=0;function loop(){t+=0.016;const W=cv.width,H=cv.height;const g=x.createLinearGradient(0,0,W,H);g.addColorStop(0,'#020617');g.addColorStop(1,'#0f172a');x.fillStyle=g;x.fillRect(0,0,W,H);for(let i=0;i<18;i++){const px=W*0.15+i*56,py=H*0.52+Math.sin(t*2+i*0.5)*70;x.fillStyle='rgba(56,189,248,0.22)';x.beginPath();x.arc(px,py,14,0,Math.PI*2);x.fill();}x.fillStyle='#f8fafc';x.font='700 42px system-ui,sans-serif';x.textAlign='center';x.fillText('${titleSafe}',W/2,H*0.24);x.fillStyle='#94a3b8';x.font='500 24px system-ui,sans-serif';x.fillText('${crsSubject.replace(/[<>&"'`]/g, '')} · ${i + 1}-dars',W/2,H*0.32);requestAnimationFrame(loop);}loop();</script></body></html>`;
            }

            const lessonVideoUrl = await persistGeneratedMedia(
              Buffer.from(htmlLesson, 'utf8').toString('base64'),
              'text/html',
              `kitest_course_part_${Date.now()}_${i + 1}.html`
            );

            const cleanQs = Array.isArray(l.inlineQuestions)
              ? l.inlineQuestions.map((q: any, qIdx: number) => ({
                  id: `crs_ai_q_${Date.now()}_${i}_${qIdx}`,
                  text: String(q.text || 'Amaliy savol').trim(),
                  options:
                    Array.isArray(q.options) && q.options.length >= 2
                      ? q.options.map((o: any) => String(o))
                      : ['To‘g‘ri', 'Noto‘g‘ri'],
                  correctOptionIndex: Math.max(0, Number(q.correctOptionIndex) || 0),
                  explanation: q.explanation ? String(q.explanation) : undefined,
                  points: 10,
                }))
              : [];

            builtLessons.push({
              id: `part_ai_${Date.now()}_${i + 1}`,
              partNumber: i + 1,
              title: safeLessonTitle,
              videoUrl: lessonVideoUrl,
              videoSizePreset: 'lg' as const,
              aspectRatio: '16:9' as const,
              authorMessage: String(l.authorMessage || crsTopic).trim(),
              attachedTestId: args.attachedTestId ? String(args.attachedTestId).trim() : undefined,
              inlineQuestions: cleanQs,
            });
          }

          const crsDesc = String(parsedCourse.description || `${crsSubject} — ${crsTopic}`).trim();
          const isDraftOnly = !caller;
          let savedCourse: any = null;

          if (caller && deps.saveCourseToDb) {
            savedCourse = deps.saveCourseToDb({
              title: crsTitle,
              subject: crsSubject,
              description: crsDesc,
              authorId: caller.appUserId || caller.sqlUser.uid,
              authorName: caller.sqlUser.name,
              authorEmail: caller.sqlUser.email,
              attachedTestId: args.attachedTestId ? String(args.attachedTestId).trim() : undefined,
              lessons: builtLessons,
            });
            await logPlatformActivity({
              actorAppUserId: caller.appUserId || caller.sqlUser.uid,
              actorEmail: caller.sqlUser.email,
              category: 'course',
              action: 'ai_created_video_course',
              message: `KITESTAI video kurs yaratdi: ${crsTitle} (${builtLessons.length} qism)`,
            });
          }

          if (!savedCourse) {
            savedCourse = {
              id: `crs_ai_draft_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
              title: crsTitle,
              subject: crsSubject,
              description: crsDesc,
              authorId: caller?.appUserId || 'guest_ai',
              authorName: caller?.sqlUser.name || 'KITESTAI (Qoralama)',
              authorEmail: caller?.sqlUser.email || '',
              createdAt: new Date().toISOString(),
              lessons: builtLessons,
              attachedTestId: args.attachedTestId ? String(args.attachedTestId).trim() : undefined,
              viewsCount: 1,
              completedUserIds: [],
              comments: [],
              isDraftOnly,
            };
          }

          const crsAction = {
            type: 'open_video_course',
            course: savedCourse,
            isDraftOnly,
            label: isDraftOnly
              ? `Video kurs tayyor (qoralama): ${savedCourse.title}`
              : `Video kurs yaratildi va ochildi: ${savedCourse.title}`,
          };
          collectedExecutedActions.push({
            type: 'open_video_course',
            label: crsAction.label,
            raw: crsAction,
          });

          sendWorkflowStep('course_gen', `${builtLessons.length} qismli video kurs tayyor`, 'done');
          sendEvent({ type: 'ui_action', action: crsAction });

          return {
            ok: true,
            isDraftOnly,
            courseId: savedCourse.id,
            title: savedCourse.title,
            partsCount: builtLessons.length,
            openedInUi: true,
          };
        }

        if (callName === 'create_blog_post') {
          if (!caller) {
            return { ok: false, requiresAuth: true, error: "Maqola chop etish uchun avval hisobingizga kiring." };
          }
          const blogTitle = String(args.title || 'KITEST Maqola').trim().slice(0, 120);
          const category = String(args.category || "Ta'lim va Dasturlash").trim();
          const topic = String(args.topic || blogTitle).trim();
          sendWorkflowStep('blog_gen', `Maqola yozilmoqda: ${blogTitle}`, 'in_progress');
          const { response: blogOut } = await resilientGenerateContent(ai, {
            preferredModel: 'gemini-3.5-flash-lite',
            timeoutMs: 30_000,
            contents: `O'zbek tilida "${blogTitle}" nomli (${category}) foydali, tushunarli va boy mazmunli ta'limiy maqola yozing. Mavzu: ${topic}. Matn kamida 3 ta bo'limdan iborat bo'lsin.`,
          });
          const bodyText = String(blogOut.text || topic).trim();
          const savedBlog = deps.saveBlogPostToDb?.({
            title: blogTitle,
            category,
            content: bodyText,
            authorId: caller.appUserId || caller.sqlUser.uid,
            authorName: caller.sqlUser.name,
            authorEmail: caller.sqlUser.email,
          });
          if (!savedBlog) {
            sendWorkflowStep('blog_gen', 'Maqola saqlanmadi', 'error');
            return { ok: false, error: "Maqolani saqlash xizmati topilmadi." };
          }
          const blogAct = {
            type: 'open_blog_post',
            blog: savedBlog,
            label: `Maqolalar bo'limida chop etildi: ${blogTitle}`,
          };
          collectedExecutedActions.push({ type: 'open_blog_post', label: blogAct.label, raw: blogAct });
          sendWorkflowStep('blog_gen', 'Maqola Maqolalar bo‘limiga joylandi', 'done');
          sendEvent({ type: 'ui_action', action: blogAct });
          return { ok: true, blogId: savedBlog.id, title: savedBlog.title };
        }

        if (callName === 'create_3d_book') {
          if (!caller) {
            return { ok: false, requiresAuth: true, error: "3D Kitob yaratish uchun avval hisobingizga kiring." };
          }
          const bookTitle = String(args.title || 'KITEST 3D Kitob').trim().slice(0, 120);
          const subject = String(args.subject || 'Umumiy fanlar').trim();
          const topic = String(args.topic || bookTitle).trim();
          const pagesCount = Math.min(6, Math.max(2, Number(args.pagesCount) || 3));
          sendWorkflowStep('book_gen', `3D Kitob sahifalari tuzilmoqda (${pagesCount} bob)...`, 'in_progress');
          const { response: bookOut } = await resilientGenerateContent(ai, {
            preferredModel: 'gemini-3.5-flash-lite',
            timeoutMs: 40_000,
            contents: `O'zbek tilida "${bookTitle}" (${subject} fani, mavzu: ${topic}) 3D darsligi uchun roppa-rosa ${pagesCount} ta bob/sahifa tuzing.`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  pages: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        content: { type: Type.STRING },
                        formulaOrHighlight: { type: Type.STRING },
                      },
                      required: ['title', 'content'],
                    },
                  },
                },
                required: ['description', 'pages'],
              },
            },
          });
          let parsedBook: any = {};
          try {
            parsedBook = JSON.parse(String(bookOut.text || '{}'));
          } catch {}
          const pages = Array.isArray(parsedBook.pages) && parsedBook.pages.length > 0
            ? parsedBook.pages
            : [{ title: '1-Bob: Kirish', content: topic }];
          const savedBook = deps.saveBook3dToDb?.({
            title: bookTitle,
            subject,
            description: parsedBook.description || topic,
            pages,
            authorId: caller.appUserId || caller.sqlUser.uid,
            authorName: caller.sqlUser.name,
            authorEmail: caller.sqlUser.email,
          });
          if (!savedBook) {
            sendWorkflowStep('book_gen', '3D Kitob saqlanmadi', 'error');
            return { ok: false, error: "3D Kitob saqlash xizmati topilmadi." };
          }
          const bookAct = {
            type: 'open_3d_book',
            book: savedBook,
            label: `3D Kitoblar bo'limida yaratildi: ${bookTitle}`,
          };
          collectedExecutedActions.push({ type: 'open_3d_book', label: bookAct.label, raw: bookAct });
          sendWorkflowStep('book_gen', '3D Kitob bazaga saqlandi', 'done');
          sendEvent({ type: 'ui_action', action: bookAct });
          return { ok: true, bookId: savedBook.id, title: savedBook.title, pagesCount: pages.length };
        }

        if (callName === 'post_platform_message') {
          if (!caller) {
            return { ok: false, requiresAuth: true, error: "Xabar yuborish uchun avval tizimga kiring." };
          }
          const target = args.target === 'chat' ? 'chat' : 'kitestgram';
          const roomId = String(args.roomId || 'gram_olimpiada').trim();
          const text = String(args.text || '').trim();
          if (!text) return { ok: false, error: "Xabar matni bo'sh bo'lmasligi kerak." };
          const savedMsg = await deps.saveChatMessageToDb?.({
            roomId,
            senderId: caller.appUserId || caller.sqlUser.uid,
            senderName: caller.sqlUser.name,
            text,
          });
          if (!savedMsg) {
            return { ok: false, error: "Xabarni saqlab bo'lmadi." };
          }
          const msgAct = {
            type: 'open_chat_room',
            tab: target,
            roomId,
            message: savedMsg,
            label: `${target === 'chat' ? 'Onlayn Chat' : 'KitestGram'}ga xabar yuborildi`,
          };
          collectedExecutedActions.push({ type: 'open_chat_room', label: msgAct.label, raw: msgAct });
          sendEvent({ type: 'ui_action', action: msgAct });
          return { ok: true, messageId: savedMsg.id, roomId };
        }

        if (callName === 'control_platform_ui') {
          const themeVal = args.theme === 'dark' || args.theme === 'light' ? String(args.theme) : undefined;
          const modalVal = args.openModal ? String(args.openModal) : undefined;
          const ctrlAct = {
            type: 'control_ui',
            theme: themeVal,
            openModal: modalVal,
            label: themeVal
              ? `${themeVal === 'dark' ? 'Tun' : 'Kun'} rejimi yoqildi`
              : `${modalVal || 'Oyna'} ochildi`,
          };
          collectedExecutedActions.push({ type: 'control_ui', label: ctrlAct.label, raw: ctrlAct });
          sendEvent({ type: 'ui_action', action: ctrlAct });
          return { ok: true, theme: themeVal || null, openModal: modalVal || null };
        }

        return { ok: false, error: "Qo'llab-quvvatlanmaydigan vosita." };
      };

      const isCodingTask = detectCodingOrLongTask(promptText, attachment?.name);
      const useHydrogen = deepReasoning || isCodingTask;
      const primaryChatModel = useHydrogen ? 'gemini-4-hydrogen' : 'gemini-3.5-flash-lite';
      const primaryThinkingLevel =
        useHydrogen
          ? deepReasoning && isCodingTask
            ? ThinkingLevel.HIGH
            : isCodingTask
            ? ThinkingLevel.MEDIUM
            : ThinkingLevel.LOW
          : ThinkingLevel.MINIMAL;

      sendWorkflowStep(
        'plan',
        useHydrogen
          ? isCodingTask
            ? 'Chuqur kodlash rejimi ishga tushirildi (gemini-4-hydrogen)'
            : 'Fikrlash va rejalashtirish boshlandi'
          : 'Tezkor javob tayyorlanmoqda',
        'in_progress'
      );
      sendEvent({
        type: 'status',
        text: isCodingTask
          ? 'Kod arxitekturasi va yechim tuzilmoqda...'
          : 'KITESTAI fikrlamoqda...',
      });

      let fullAnswer = '';
      const collectedFnCalls: any[] = [];
      const collectedModelParts: any[] = [];
      let usedModelName = primaryChatModel;

      const collectChunkParts = (chunk: any) => {
        const candParts = Array.isArray(chunk?.candidates?.[0]?.content?.parts)
          ? chunk.candidates[0].content.parts
          : [];
        let foundInCandParts = false;
        for (const p of candParts) {
          if (p && p.functionCall) {
            collectedModelParts.push(p);
            collectedFnCalls.push(p.functionCall);
            foundInCandParts = true;
          }
        }
        if (!foundInCandParts) {
          const chunkCalls = chunk?.functionCalls || [];
          if (Array.isArray(chunkCalls) && chunkCalls.length > 0) {
            for (const fc of chunkCalls) {
              collectedFnCalls.push(fc);
              collectedModelParts.push({ functionCall: fc });
            }
          }
        }
      };

      const streamHb = setInterval(() => {
        if (!streamClosed && !res.writableEnded && !fullAnswer) {
          sendEvent({
            type: 'status',
            text: isCodingTask ? 'Kengaytirilgan kod va tahlil tayyorlanmoqda...' : 'KITESTAI javob yozmoqda...',
          });
        }
      }, 4000);

      try {
        const { stream: firstStream, usedModel } = await resilientGenerateContentStream(ai, {
          preferredModel: primaryChatModel,
          timeoutMs: isCodingTask ? 75_000 : 50_000,
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: KITEST_ASSISTANT_TOOLS }],
            thinkingConfig: {
              thinkingLevel: primaryThinkingLevel,
            },
          },
        });
        usedModelName = usedModel;

        for await (const chunk of firstStream) {
          if (streamClosed) break;
          collectChunkParts(chunk);
          const piece = chunk.text || '';
          if (piece) {
            if (!fullAnswer) {
              sendWorkflowStep('plan', 'Rejalashtirish yakunlandi', 'done');
              sendWorkflowStep('write', 'Javob va kod yozilmoqda', 'in_progress');
            }
            fullAnswer += piece;
            sendEvent({ type: 'delta', text: piece });
          }
        }
      } catch (toolStreamErr: any) {
        console.warn('[KITESTAI Stream FirstTurn fallback]:', toolStreamErr?.message);
        markModelCooldown(usedModelName, 60_000);
        collectedFnCalls.length = 0;
        collectedModelParts.length = 0;

        if (usedModelName !== 'gemini-3.5-flash-lite') {
          try {
            const { stream: retryToolStream, usedModel: retryModel } =
              await resilientGenerateContentStream(ai, {
                preferredModel: 'gemini-3.5-flash-lite',
                models: ['gemini-3.5-flash-lite'],
                timeoutMs: 50_000,
                contents,
                config: {
                  systemInstruction,
                  tools: [{ functionDeclarations: KITEST_ASSISTANT_TOOLS }],
                },
              });
            usedModelName = retryModel;
            for await (const chunk of retryToolStream) {
              if (streamClosed) break;
              collectChunkParts(chunk);
              const piece = chunk.text || '';
              if (piece) {
                if (!fullAnswer) {
                  sendWorkflowStep('plan', 'Rejalashtirish yakunlandi', 'done');
                  sendWorkflowStep('write', 'Javob yozilmoqda', 'in_progress');
                }
                fullAnswer += piece;
                sendEvent({ type: 'delta', text: piece });
              }
            }
          } catch (liteToolErr: any) {
            console.warn('[KITESTAI Tool-Preserving Non-Stream Fallback]:', liteToolErr?.message);
            const { response: plainResp, usedModel: plainModel } =
              await resilientGenerateContent(ai, {
                preferredModel: 'gemini-3.5-flash-lite',
                timeoutMs: 55_000,
                contents,
                config: {
                  systemInstruction,
                  tools: [{ functionDeclarations: KITEST_ASSISTANT_TOOLS }],
                },
              });
            usedModelName = plainModel;
            collectChunkParts(plainResp);
            const piece = plainResp?.text || '';
            if (piece) {
              if (!fullAnswer) {
                sendWorkflowStep('plan', 'Rejalashtirish yakunlandi', 'done');
                sendWorkflowStep('write', 'Javob yozilmoqda', 'in_progress');
              }
              fullAnswer += piece;
              sendEvent({ type: 'delta', text: piece });
            }
          }
        } else {
          // gemini-3.5-flash-lite already tried streaming with tools; keep tools active on non-stream retry!
          const { response: plainResp, usedModel: plainModel } =
            await resilientGenerateContent(ai, {
              preferredModel: 'gemini-3.5-flash-lite',
              maxRetriesPerModel: 2,
              timeoutMs: 55_000,
              contents,
              config: {
                systemInstruction: systemInstruction.slice(0, 9000),
                tools: [{ functionDeclarations: KITEST_ASSISTANT_TOOLS }],
              },
            });
          usedModelName = plainModel;
          collectChunkParts(plainResp);
          const piece = plainResp?.text || '';
          if (piece) {
            if (!fullAnswer) {
              sendWorkflowStep('plan', 'Rejalashtirish yakunlandi', 'done');
              sendWorkflowStep('write', 'Javob yozilmoqda', 'in_progress');
            }
            fullAnswer += piece;
            sendEvent({ type: 'delta', text: piece });
          }
        }
      } finally {
        clearInterval(streamHb);
      }

      if (collectedFnCalls.length > 0) {
        const fnResponseParts: any[] = [];
        const executedSummaries: string[] = [];

        sendWorkflowStep('plan', 'Rejalashtirish yakunlandi', 'done');
        sendEvent({ type: 'status', text: 'Tanlangan vosita bajarilmoqda...' });

        for (const fc of collectedFnCalls.slice(0, 4)) {
          const callName = String(fc.name || '');
          const callArgs = (fc.args || {}) as Record<string, any>;
          let toolResult: Record<string, any>;
          try {
            toolResult = await executeAssistantTool(callName, callArgs);
          } catch (toolErr: any) {
            toolResult = { ok: false, error: toolErr?.message || 'Amal bajarishda xatolik.' };
          }
          if (toolResult.ok || toolResult.saved || toolResult.deleted) {
            executedSummaries.push(callName);
          }
          fnResponseParts.push({
            functionResponse: {
              id: fc.id,
              name: callName,
              response: toolResult,
            },
          });
        }

        const prevModelContent = {
          role: 'model',
          parts:
            collectedModelParts.length > 0
              ? collectedModelParts
              : collectedFnCalls.map((fc) => ({ functionCall: fc })),
        };
        const followUpContents = [
          ...contents,
          prevModelContent,
          { role: 'user', parts: fnResponseParts },
        ];

        sendWorkflowStep('write', 'Yakuniy tushuntirish yozilmoqda', 'in_progress');
        try {
          const { stream: followStream } = await resilientGenerateContentStream(ai, {
            preferredModel: usedModelName,
            timeoutMs: 45_000,
            contents: followUpContents,
            config: {
              systemInstruction,
              thinkingConfig: {
                thinkingLevel:
                  usedModelName === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
              },
            },
          });

          for await (const chunk of followStream) {
            if (streamClosed) break;
            const piece = chunk.text || '';
            if (piece) {
              fullAnswer += piece;
              sendEvent({ type: 'delta', text: piece });
            }
          }
        } catch (followErr: any) {
          console.warn('[KITESTAI FollowStream fallback]:', followErr?.message);
        }

        if (!fullAnswer.trim() && (executedSummaries.length > 0 || collectedExecutedActions.length > 0)) {
          const actionLabels = collectedExecutedActions
            .map((a) => a.label)
            .filter(Boolean)
            .join('\n');
          fullAnswer =
            actionLabels || "So'rovingiz bo'yicha barcha amallar muvaffaqiyatli bajarildi!";
          sendEvent({ type: 'delta', text: fullAnswer });
        }
      }

      if (!fullAnswer.trim() && collectedExecutedActions.length > 0) {
        fullAnswer =
          collectedExecutedActions
            .map((a) => a.label)
            .filter(Boolean)
            .join('\n') || "So'rovingiz bo'yicha amallar bajarildi!";
        sendEvent({ type: 'delta', text: fullAnswer });
      }

      if (!fullAnswer.trim()) {
        throw new Error("Gemini AI bo'sh javob qaytardi. Qayta urinib ko'ring.");
      }

      sendWorkflowStep('write', 'Javob tayyorlandi', 'done');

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
        artifact: collectedChatArtifact || undefined,
        quizArtifact: collectedQuizArtifact || undefined,
        mediaArtifacts: collectedMediaArtifacts.length > 0 ? collectedMediaArtifacts : undefined,
        executedActions: collectedExecutedActions.length > 0 ? collectedExecutedActions : undefined,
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

        // Emit done immediately, then index & extract memories asynchronously in the background
        const appUid = caller.appUserId || caller.sqlUser.uid;
        const sqlUid = caller.sqlUser.id;
        const convIdSnapshot = activeConversationId;
        const savedMsgIdSnapshot = savedAiMsgId;
        void (async () => {
          try {
            await indexMemoryNode({
              sqlUserId: sqlUid,
              appUserId: appUid,
              nodeType: 'conversation',
              title: promptText ? promptText.slice(0, 100) : 'AI Suhbat',
              summary: fullAnswer.slice(0, 240),
              content: `SAVOL:\n${promptText}\n\nJAVOB:\n${fullAnswer}`,
              tags: ['chat', subjectFilter || 'general'],
              sourceRefType: 'ai_conversation',
              sourceRefId: String(convIdSnapshot),
              importance: 6,
              aiClient: ai,
            }).catch(() => {});

            if (allowAutoMemory && promptText.length >= 10) {
              await autoExtractStructuredMemories(ai, {
                sqlUserId: sqlUid,
                appUserId: appUid,
                conversationId: convIdSnapshot,
                userMessage: promptText,
                aiResponse: fullAnswer,
                sourceMessageId: savedMsgIdSnapshot,
              }).catch(() => []);
            }
          } catch {}
        })();
      }

      sendEvent({
        type: 'done',
        conversationId: activeConversationId,
        messageId: savedAiMsgId,
        confirmedSavedAiMsg: Boolean(savedAiMsgId),
        confirmedSavedAt: savedAiMsgId ? new Date().toISOString() : null,
        answer: fullAnswer,
        ...savedSourcesMeta,
      });
      res.end();
    } catch (err: any) {
      console.error('[KITESTAI Stream Error]:', err);
      const errMessage = extractReadableGeminiError(err);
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
      const { response: bulkResp } = await resilientGenerateContent(ai, {
        preferredModel: 'gemini-4-hydrogen',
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
      const responseText = String(bulkResp.text || '').trim();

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
      res.status(502).json({ error: extractReadableGeminiError(err) });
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
