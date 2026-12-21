import express from 'express';
import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db as sqlDb } from '../db/index.ts';
import {
  publishedAiApps as sqlPublishedAiApps,
  uploadedFiles,
} from '../db/schema.ts';
import { resolveSqlUserRecord } from '../db/kitestAiRepo.ts';
import {
  getAiProjectDetail,
  getSystemSetting,
  listAiProjectsForUser,
  listUploadedMediaFiles,
  logPlatformActivity,
  ProjectFilePayload,
  restoreDeletedAiProject,
  saveAiProjectWithVersion,
  saveUploadedMediaFile,
  softDeleteAiProject,
} from '../db/globalMemoryRepo.ts';
import {
  indexMemoryNode,
  saveUploadedFileWithMemoryCore,
} from '../services/memoryCoreService.ts';
import {
  extractReadableGeminiError,
  resilientGenerateContent,
} from '../services/geminiResilientService.ts';
import {
  bundleProjectFilesToHtml,
  extractTestFiles,
} from '../utils/projectBundler.ts';
import { runMultiStageProjectBuild } from '../services/projectBuilderEngine.ts';

export interface AiStudioRouterDeps {
  getGeminiClient: () => GoogleGenAI | null;
  getAppUsers: () => any[];
  getActiveSessions: () => Map<string, { sessionToken: string; loggedInAt: string }>;
  verifyAdminSession: (req: express.Request) => boolean;
  adminEmail: string;
  registerPublishedApp: (appItem: {
    id: string;
    slug: string;
    title: string;
    description: string;
    mode: string;
    prompt: string;
    htmlCode: string;
    authorId: string;
    authorName: string;
    authorUsername?: string;
  }) => void;
}

export function createAiStudioRouter(deps: AiStudioRouterDeps) {
  const router = express.Router();

  async function resolveCaller(req: express.Request) {
    const isAdmin = Boolean(deps.verifyAdminSession(req));

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          const email = String(decoded.email || `${decoded.uid}@gmail.com`)
            .trim()
            .toLowerCase();
          const ownerAdmin = isAdmin || email === deps.adminEmail.toLowerCase();
          const sqlUser = await resolveSqlUserRecord({
            uid: decoded.uid,
            email,
            name: String((decoded as any).name || email.split('@')[0]),
            avatarUrl: String((decoded as any).picture || ''),
            role: ownerAdmin ? 'admin' : 'user',
          });
          return {
            sqlUser,
            isAdmin: ownerAdmin,
            appUserId: decoded.uid,
            name: sqlUser.name,
            email,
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
        const ownerAdmin =
          isAdmin || appUser.role === 'admin' || email === deps.adminEmail.toLowerCase();
        const sqlUser = await resolveSqlUserRecord({
          uid: String(appUser.id),
          email: email || `${appUser.id}@kitest.uz`,
          name: appUser.name,
          username: appUser.username,
          role: ownerAdmin ? 'admin' : appUser.role || 'user',
          avatarUrl: appUser.avatarUrl || '',
        });
        return {
          sqlUser,
          isAdmin: ownerAdmin,
          appUserId: String(appUser.id),
          name: appUser.name,
          email,
        };
      }
    }

    if (isAdmin) {
      const sqlUser = await resolveSqlUserRecord({
        uid: 'kitest_root_admin',
        email: deps.adminEmail,
        name: 'Behruz Jumaqulov',
        username: 'behruz_admin',
        role: 'admin',
      });
      return {
        sqlUser,
        isAdmin: true,
        appUserId: 'kitest_root_admin',
        name: 'Behruz Jumaqulov',
        email: deps.adminEmail,
      };
    }

    return null;
  }

  // ==========================================
  // 1. MULTI-FILE AI PROJECTS CRUD & VERSIONS
  // ==========================================
  router.get('/ai/studio/projects', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Loyihalarni ko‘rish uchun tizimga kiring.' });
    }
    try {
      const includeTrash = req.query.trash === 'true';
      const all = await listAiProjectsForUser(caller.sqlUser.id, {
        includeAllForAdmin: caller.isAdmin && req.query.scope === 'all',
        includeDeleted: true,
      });
      const active = all.filter((p) => !p.deletedAt);
      const trash = includeTrash ? all.filter((p) => Boolean(p.deletedAt)) : [];
      return res.json({ success: true, projects: active, trash });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.get('/ai/studio/projects/:key', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const detail = await getAiProjectDetail(
        String(req.params.key || ''),
        caller.sqlUser.id,
        caller.isAdmin
      );
      if (!detail) {
        return res.status(404).json({ error: 'Loyiha topilmadi.' });
      }
      return res.json({ success: true, ...detail });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/ai/studio/projects', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Loyihani saqlash uchun tizimga kiring.' });
    }
    try {
      const {
        projectKey,
        title,
        slug,
        description,
        projectType,
        themeMode,
        activeModel,
        isPublic,
        githubRepoUrl,
        promptUsed,
        summary,
        files,
        skipVersionSnapshot,
      } = req.body || {};

      if (!title || !Array.isArray(files) || files.length === 0) {
        return res.status(400).json({ error: 'Loyiha nomi va kamida 1 ta fayl kerak.' });
      }

      const saved = await saveAiProjectWithVersion({
        projectKey,
        ownerSqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId,
        title: String(title),
        slug,
        description,
        projectType,
        themeMode,
        activeModel,
        isPublic,
        githubRepoUrl,
        promptUsed,
        summary,
        files,
        skipVersionSnapshot: Boolean(skipVersionSnapshot),
      });

      await logPlatformActivity({
        actorAppUserId: caller.appUserId,
        actorEmail: caller.email,
        category: 'ai_studio',
        action: 'project_saved',
        message: `AI loyiha saqlandi: ${saved?.project?.title}`,
        details: { projectKey: saved?.project?.projectKey, filesCount: files.length },
      });

      if (saved?.project) {
        const filesDigest = files
          .slice(0, 8)
          .map((f: any) => `${f.path} (${f.language || 'text'})`)
          .join(', ');
        await indexMemoryNode({
          sqlUserId: caller.sqlUser.id,
          appUserId: caller.appUserId,
          nodeType: 'project',
          title: saved.project.title,
          summary: `${saved.project.projectType} loyihasi · ${files.length} ta fayl (${filesDigest})`,
          content: `${saved.project.description || ''}\nFayllar: ${filesDigest}\nOxirgi o'zgarish: ${summary || promptUsed || 'Yangilandi'}`,
          tags: ['ai_studio', saved.project.projectType],
          metadata: {
            projectKey: saved.project.projectKey,
            filesCount: files.length,
            latestVersion: saved.versions?.[0]?.versionNumber || 1,
          },
          sourceRefType: 'ai_project',
          sourceRefId: saved.project.projectKey,
          importance: 8,
          aiClient: deps.getGeminiClient(),
        }).catch(() => {});
      }

      return res.status(201).json({
        success: true,
        savedAt: new Date().toISOString(),
        ...saved,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/ai/studio/projects/:key/restore-version', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const versionId = Number(req.body?.versionId);
      const detail = await getAiProjectDetail(
        String(req.params.key || ''),
        caller.sqlUser.id,
        caller.isAdmin
      );
      if (!detail) {
        return res.status(404).json({ error: 'Loyiha topilmadi.' });
      }
      const targetVersion = detail.versions.find((v) => v.id === versionId);
      if (!targetVersion || !Array.isArray(targetVersion.files)) {
        return res.status(404).json({ error: 'Tanlangan versiya topilmadi.' });
      }
      const restored = await saveAiProjectWithVersion({
        projectKey: detail.project.projectKey,
        ownerSqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId,
        title: detail.project.title,
        description: detail.project.description,
        projectType: detail.project.projectType,
        themeMode: detail.project.themeMode,
        activeModel: detail.project.activeModel,
        promptUsed: targetVersion.promptUsed,
        summary: `Versiya v${targetVersion.versionNumber} tiklandi`,
        files: targetVersion.files,
      });
      return res.json({ success: true, ...restored });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.delete('/ai/studio/projects/:key', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const permanent = req.query.permanent === 'true';
    const ok = await softDeleteAiProject(
      String(req.params.key || ''),
      caller.sqlUser.id,
      caller.isAdmin,
      permanent
    );
    if (!ok) return res.status(404).json({ error: 'Loyiha topilmadi yoki ruxsat yo‘q.' });
    return res.json({ success: true, permanent });
  });

  router.post('/ai/studio/projects/:key/restore', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const ok = await restoreDeletedAiProject(
      String(req.params.key || ''),
      caller.sqlUser.id,
      caller.isAdmin
    );
    if (!ok) return res.status(404).json({ error: 'Tiklanadigan loyiha topilmadi.' });
    return res.json({ success: true });
  });

  // ==========================================
  // 2. REAL AI STUDIO MULTI-FILE BUILDER / PATCHER / AUTO-FIX
  // ==========================================
  router.post('/ai/studio/generate', async (req, res) => {
    const caller = await resolveCaller(req);
    const aiRules = await getSystemSetting('platform_ai_rules', {
      aiEnabled: true,
      defaultModel: 'gemini-4-hydrogen',
    });
    if (aiRules.aiEnabled === false && !caller?.isAdmin) {
      return res.status(403).json({
        error: "AI Studio Owner tomonidan vaqtincha to'xtatilgan.",
      });
    }

    const ai = deps.getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Server GEMINI_API_KEY sozlanmagan. AI Studio Secrets bo‘limini tekshiring.',
      });
    }

    const prompt = String(req.body?.prompt || '').trim();
    const projectType = String(req.body?.projectType || 'website').trim();
    const buildMode = (
      ['create', 'patch', 'autofix'].includes(String(req.body?.mode))
        ? String(req.body?.mode)
        : 'create'
    ) as 'create' | 'patch' | 'autofix';
    const preferredModel = String(
      req.body?.model || aiRules.defaultModel || 'gemini-4-hydrogen'
    ).trim();
    const existingFiles: ProjectFilePayload[] = Array.isArray(req.body?.existingFiles)
      ? req.body.existingFiles
      : [];
    const errorReport = String(req.body?.errorReport || '').trim();
    const attachment = req.body?.attachment as
      | { name?: string; mimeType?: string; dataUrl?: string }
      | undefined;
    const projectKey = String(req.body?.projectKey || '').trim();

    if (!prompt && buildMode !== 'autofix') {
      return res.status(400).json({ error: 'Topshiriq (prompt) matnini kiriting!' });
    }

    let clientAborted = false;
    req.on('close', () => {
      clientAborted = true;
    });

    const systemInstruction = `Sen KITEST AI STUDIO — senior full-stack arxitektor va mahsulot dizayneri darajasidagi professional muhandisisan.
Foydalanuvchi tilida (asosan O'zbek tilida) mukammal, hashamatli, 100% real ishlaydigan va ko'p papkali loyihalar yaratasan.

QAT'IY ARXITEKTURA VA 16–100 FAYL QOIDASI:
1. CREATE rejimida 16 dan 100 TAGACHA ALOHIDA FAYL VA PAPKALAR TUZILMASINI YARAT! Oddiy 2-3 ta fayl bilan cheklanish QAT'IYAN TAQIQLANADI.
2. VEB / ILOVA / 3D OLAM / O'YIN / TAQDIMOT / VIDEO LOYIHALAR UCHUN BOY PAPKA ARXITEKTURASI (16–100 ta fayl):
   - \`index.html\` (Google Fonts — \`Plus Jakarta Sans\` / \`Oxanium\` / \`JetBrains Mono\`, toza semantik tuzilma)
   - \`styles/tokens.css\`, \`styles/layout.css\`, \`styles/components.css\` (60-30-10 rang palitrasi, responsiv grid, bitta daraja soya)
   - \`src/config/constants.js\`, \`src/utils/helpers.js\`, \`src/utils/math.js\`
   - \`src/audio/soundEngine.js\` (100% WebAudio API protsedural sintez — tashqi audio URL ishlatma!)
   - \`src/world/lighting.js\`, \`src/world/environment.js\`, \`src/world/terrain.js\` (Three.js ES modul \`import * as THREE from 'three';\`, \`RoomEnvironment\` PMREM, \`ACESFilmicToneMapping\`, \`PCFSoftShadowMap\`, \`groundHeightAt(x, z)\`)
   - \`src/entities/player.js\`, \`src/entities/ecosystem.js\`, \`src/entities/particles.js\` (ko'p qismli \`THREE.Group\` kompozit modellar, WASD/sichqoncha boshqaruvi, mustaqil NPC va zarralar)
   - \`src/state/store.js\`, \`src/components/*.js\`, \`src/ui/hud.js\`, \`src/main.js\`, \`tests/*.test.js\`, \`README.md\`
3. "JONLI OLAM" (LIVING WORLD) VA SENIOR DIZAYN QOIDALARI:
   - 3D/o'yin so'ralganda toza ES modullar ishlating (\`import * as THREE from 'three';\` va \`'three/addons/environments/RoomEnvironment.js'\`), hech qachon pill-badge quticha, \`border-left: 4px\` yoki karta ichida karta ishlatmang.
   - Statik teglar va metadatani oddiy matn va \`·\` ajratgich bilan yoz.
4. BARCHA DASTURLASH TILLARI:
   - Python, C++, Java, Kotlin, TypeScript, React, Node.js, Go, Rust, SQL so'ralsa, haqiqiy ko'p papkali tuzilma va \`tests/\` avtomatik testlarini ham qo'sh.
5. HECH QACHON KODNI QISQARTIRMA! \`// ... qolgan kod\`, \`# TODO\`, bo'sh stublar TAQIQLANADI.
6. REJIMLAR:
   - CREATE: 16 dan 100 tagacha fayl va papkalardan iborat mukammal, jonli loyiha yarat.
   - PATCH: Mavjud fayllar berilgan! Faqat so'ralgan fayl(lar)ni yangila, qolgan arxitekturani saqla.
   - AUTOFIX: Xatolik matnini tahlil qilib, muammoli fayllarni tuzatib qaytar.`;

    const existingSummary =
      existingFiles.length > 0
        ? existingFiles
            .slice(0, 100)
            .map(
              (f) =>
                `--- FILE: ${f.path} (${f.language}) ---\n${f.content.slice(0, 6000)}`
            )
            .join('\n\n')
        : 'Mavjud fayllar yo‘q.';

    if (buildMode === 'create' && !attachment?.dataUrl) {
      try {
        const built = await runMultiStageProjectBuild({
          ai,
          title: prompt.slice(0, 80) || 'KITEST AI Loyiha',
          projectType,
          requirements: prompt,
          promptText: prompt,
          deepReasoning: preferredModel === 'gemini-4-hydrogen',
          existingFiles:
            existingFiles.length > 0
              ? existingFiles.slice(0, 100).map((f) => ({
                  path: f.path,
                  language: f.language,
                  content: f.content,
                  isEntry: f.isEntry,
                }))
              : undefined,
          isAborted: () => clientAborted,
        });

        if (clientAborted) return;
        if (built.files.length > 0) {
          let savedProjectBundle: any = null;
          if (caller) {
            try {
              savedProjectBundle = await saveAiProjectWithVersion({
                projectKey: projectKey || undefined,
                ownerSqlUserId: caller.sqlUser.id,
                appUserId: caller.appUserId,
                title: built.title,
                description: built.summary.slice(0, 300),
                projectType: built.projectType,
                activeModel: preferredModel,
                promptUsed: prompt,
                summary: built.summary,
                files: built.files,
              });
            } catch (err) {
              console.warn('[AI Studio] SQL save skipped:', err);
            }
          }

          await logPlatformActivity({
            actorAppUserId: caller?.appUserId,
            actorEmail: caller?.email,
            category: 'ai_studio',
            action: 'ai_create_multistage',
            message: `${built.title} (${built.files.length} ta fayl, ${built.testCount} ta test)`,
            details: { model: preferredModel, projectType: built.projectType },
          });

          return res.json({
            success: true,
            modelUsed: preferredModel,
            mode: buildMode,
            title: built.title,
            description: built.summary,
            summary: built.summary,
            steps: built.blueprint?.batches.map((b) => b.stageLabel) || [],
            files: built.files,
            testCount: built.testCount,
            updatedPaths: built.files.map((f) => f.path),
            savedProject: savedProjectBundle,
          });
        }
      } catch (multiErr: any) {
        console.warn('[AI Studio] Multi-stage create fallback triggered:', multiErr?.message);
      }
    }

    const userText =
      buildMode === 'autofix'
        ? `AUTOFIX REJIMI. Loyihadagi quyidagi xatolarni top va faqat tuzatilgan fayllarni qaytar:\nXATOLAR:\n${errorReport}\n\nMAVJUD FAYLLAR:\n${existingSummary}`
        : buildMode === 'patch'
        ? `PATCH REJIMI (Qisman tahrirlash). Mavjud loyihani to'liq qayta yozmasdan faqat so'ralgan o'zgarishga tegli fayllarni yangila:\nSO'ROV: ${prompt}\n\nMAVJUD FAYLLAR:\n${existingSummary}`
        : `YANGI LOYIHA (${projectType.toUpperCase()}).\nTOPSHIRIQ: ${prompt}\nTALAB: 16 dan 100 tagacha fayl va papkalardan iborat mukammal, jonli olamdek boy, tugallangan, real ishlaydigan senior darajadagi loyiha yarat.`;

    const parts: any[] = [{ text: userText }];
    if (attachment?.dataUrl && attachment.dataUrl.includes(',')) {
      const [meta, b64] = attachment.dataUrl.split(',');
      const mime =
        attachment.mimeType ||
        meta.match(/data:(.*?);base64/)?.[1] ||
        'image/png';
      if (mime.startsWith('image/') || mime === 'application/pdf') {
        parts.push({
          inlineData: {
            mimeType: mime,
            data: b64,
          },
        });
      } else {
        try {
          const decodedText = Buffer.from(b64, 'base64').toString('utf8').slice(0, 15000);
          parts.push({
            text: `\nBiriktirilgan fayl (${attachment.name || 'file'}):\n${decodedText}`,
          });
        } catch {}
      }
    }

    const allowedModels = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
    const candidates = [
      allowedModels.includes(preferredModel) ? preferredModel : 'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
    ].filter((v, i, a) => a.indexOf(v) === i);

    let parsedResult: any = null;
    let usedModel = candidates[0];
    let lastErr: any = null;

    try {
      const result = await resilientGenerateContent(ai, {
        models: candidates,
        contents: [{ role: 'user', parts }],
        timeoutMs: 150_000,
        config: {
          systemInstruction,
          maxOutputTokens: 65536,
          thinkingConfig: {
            thinkingLevel: buildMode === 'create' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              summary: { type: Type.STRING },
              steps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              updatedFiles: {
                type: Type.ARRAY,
                description: 'CREATE rejimida 16 dan 100 tagacha fayl (istalgan so‘ralgan dasturlash tilida: Web/3D uchun index.html + styles/ + src/*; Python/C++/Java/Kotlin/Go/Rust/SQL uchun haqiqiy modullar va tests/)',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    path: { type: Type.STRING },
                    language: { type: Type.STRING },
                    content: { type: Type.STRING },
                    isEntry: { type: Type.BOOLEAN },
                  },
                  required: ['path', 'language', 'content'],
                },
              },
            },
            required: ['title', 'summary', 'updatedFiles'],
          },
        },
      });
      usedModel = result.usedModel;
      if (clientAborted) return;
      const rawText = String(result.response.text || '{}').trim();
      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      try {
        parsedResult = JSON.parse(cleaned);
      } catch {
        const startIdx = cleaned.indexOf('{');
        const endIdx = cleaned.lastIndexOf('}');
        if (startIdx >= 0 && endIdx > startIdx) {
          parsedResult = JSON.parse(cleaned.slice(startIdx, endIdx + 1));
        } else {
          throw new Error('AI JSON javobi toliq kelmadi.');
        }
      }
    } catch (err: any) {
      lastErr = err;
      console.warn('[AI Studio] Resilient generate error:', err?.message || err);
    }

    if (clientAborted) return;
    if (!parsedResult || !Array.isArray(parsedResult.updatedFiles)) {
      await logPlatformActivity({
        actorAppUserId: caller?.appUserId,
        actorEmail: caller?.email,
        level: 'error',
        category: 'ai_studio',
        action: 'generate_failed',
        message: String(lastErr?.message || 'AI generatsiyada xatolik'),
      });
      return res.status(502).json({
        error: extractReadableGeminiError(lastErr),
      });
    }

    const normalizeFileContent = (rawContent: string): string => {
      let text = String(rawContent ?? '');
      if (text.length > 80 && text.split('\n').length <= 2 && text.includes('\\n')) {
        text = text.replace(/\\n/g, '\n').replace(/\\t/g, '  ');
      }
      return text;
    };

    // Merge updatedFiles into existingFiles when in patch/autofix mode
    const mergedMap = new Map<string, ProjectFilePayload>();
    if (buildMode === 'patch' || buildMode === 'autofix') {
      for (const f of existingFiles) {
        if (f?.path) mergedMap.set(f.path, f);
      }
    }
    for (const uf of parsedResult.updatedFiles) {
      if (!uf?.path) continue;
      const cleanPath = String(uf.path).trim().replace(/^\/+/, '');
      mergedMap.set(cleanPath, {
        path: cleanPath,
        language: String(uf.language || 'text'),
        content: normalizeFileContent(uf.content),
        isEntry: Boolean(uf.isEntry),
      });
    }
    let finalFiles = Array.from(mergedMap.values());

    if (buildMode === 'create' && finalFiles.length > 0 && finalFiles.length < 16 && !clientAborted) {
      const isNativeCode =
        ['code', 'backend', 'cli', 'data'].includes(projectType) ||
        /\b(python|c\+\+|cpp|java|kotlin|csharp|c#|go|golang|rust|php|sql)\b/i.test(prompt);
      try {
        const expOut = await resilientGenerateContent(ai, {
          models: candidates,
          timeoutMs: 95_000,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Ushbu "${parsedResult.title || prompt.slice(0, 50)}" loyihasida hozir faqat ${finalFiles.length} ta fayl bor. Uni haqiqiy senior arxitekturaga ajratib 16 dan 100 TAGACHA ALOHIDA MODULLI FAYL VA PAPKALAR (${
                    isNativeCode
                      ? "so'ralgan dasturlash tilining o'z konfiguratsiyasi, src/config/, src/models/, src/services/, src/engine/, src/utils/, src/main.*, tests/ va README.md"
                      : 'styles/tokens.css, styles/layout.css, styles/components.css, src/config/constants.js, src/utils/helpers.js, src/audio/soundEngine.js, src/world/environment.js, src/entities/ecosystem.js, src/state/store.js, src/components/*.js, src/main.js, tests/*.test.js, index.html, README.md'
                  }) ko'rinishida TO'LIQ qaytar. Kodni qisqartirma!\n\nMAVJUD FAYLLAR:\n${finalFiles
                    .map((f) => `--- ${f.path} ---\n${f.content.slice(0, 6000)}`)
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
                updatedFiles: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      path: { type: Type.STRING },
                      language: { type: Type.STRING },
                      content: { type: Type.STRING },
                      isEntry: { type: Type.BOOLEAN },
                    },
                    required: ['path', 'language', 'content'],
                  },
                },
              },
              required: ['updatedFiles'],
            },
          },
        });
        const expRaw = String(expOut.response?.text || '{}')
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const expParsed = JSON.parse(expRaw);
        if (Array.isArray(expParsed?.updatedFiles) && expParsed.updatedFiles.length >= finalFiles.length) {
          finalFiles = expParsed.updatedFiles.map((uf: any, i: number) => ({
            path: String(uf.path || `src/module_${i}.js`).trim().replace(/^\/+/, ''),
            language: String(uf.language || 'text'),
            content: normalizeFileContent(uf.content),
            isEntry: Boolean(uf.isEntry || i === 0),
          }));
        }
      } catch (expErr: any) {
        console.warn('[AI Studio] 10-file expansion skipped:', expErr?.message);
      }
    }

    let savedProjectBundle: any = null;
    if (caller && finalFiles.length > 0) {
      try {
        savedProjectBundle = await saveAiProjectWithVersion({
          projectKey: projectKey || undefined,
          ownerSqlUserId: caller.sqlUser.id,
          appUserId: caller.appUserId,
          title: String(parsedResult.title || prompt.slice(0, 60) || 'AI Loyiha'),
          description: String(parsedResult.description || ''),
          projectType,
          activeModel: usedModel,
          promptUsed: prompt || errorReport.slice(0, 300),
          summary: String(parsedResult.summary || `${buildMode} bajarildi`),
          files: finalFiles,
        });
      } catch (err) {
        console.warn('[AI Studio] SQL save skipped:', err);
      }
    }

    await logPlatformActivity({
      actorAppUserId: caller?.appUserId,
      actorEmail: caller?.email,
      category: 'ai_studio',
      action: `ai_${buildMode}`,
      message: `${parsedResult.title || 'Loyiha'} (${finalFiles.length} ta fayl)`,
      details: { model: usedModel, projectType },
    });

    return res.json({
      success: true,
      modelUsed: usedModel,
      mode: buildMode,
      title: String(parsedResult.title || 'KITEST AI Loyiha'),
      description: String(parsedResult.description || ''),
      summary: String(parsedResult.summary || 'Loyiha muvaffaqiyatli yaratildi.'),
      steps: Array.isArray(parsedResult.steps) ? parsedResult.steps : [],
      files: finalFiles,
      testCount: extractTestFiles(finalFiles).length,
      updatedPaths: parsedResult.updatedFiles.map((f: any) => f.path),
      savedProject: savedProjectBundle,
    });
  });

  // ==========================================
  // 3. PUBLISH WITH kitest.ai.studio/<nomi>/
  // ==========================================
  router.post('/ai/studio/publish', async (req, res) => {
    const caller = await resolveCaller(req);
    const { projectKey, title, customSlug, description, mode, prompt, files, htmlCode } =
      req.body || {};

    if (!title || (!htmlCode && (!Array.isArray(files) || files.length === 0))) {
      return res.status(400).json({ error: 'Nashr qilish uchun nomi va kod kerak!' });
    }

    const cleanTitle = String(title).trim().slice(0, 120);
    const rawSlug = String(customSlug || cleanTitle)
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const slugBase = (rawSlug || 'kitest-app').slice(0, 40);

    // Check slug availability or reuse author's existing slug if updating
    let finalSlug = slugBase;
    try {
      const existing = await sqlDb
        .select()
        .from(sqlPublishedAiApps)
        .where(eq(sqlPublishedAiApps.slug, finalSlug))
        .limit(1);
      if (
        existing[0] &&
        caller &&
        existing[0].authorId !== caller.appUserId &&
        !caller.isAdmin
      ) {
        finalSlug = `${slugBase.slice(0, 30)}-${crypto.randomBytes(2).toString('hex')}`;
      }
    } catch {}

    const compiledHtml =
      htmlCode && String(htmlCode).trim().length > 20
        ? String(htmlCode)
        : bundleProjectFilesToHtml(files || [], cleanTitle);

    const appId = `aiapp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const appMode = String(mode || 'app');

    deps.registerPublishedApp({
      id: appId,
      slug: finalSlug,
      title: cleanTitle,
      description: String(description || 'KITEST AI Studio loyihasi').trim().slice(0, 300),
      mode: appMode,
      prompt: String(prompt || '').slice(0, 1000),
      htmlCode: compiledHtml,
      authorId: caller?.appUserId || 'guest',
      authorName: caller?.name || 'KITEST Muallifi',
    });

    try {
      const existingSql = await sqlDb
        .select()
        .from(sqlPublishedAiApps)
        .where(eq(sqlPublishedAiApps.slug, finalSlug))
        .limit(1);
      if (existingSql[0]) {
        await sqlDb
          .update(sqlPublishedAiApps)
          .set({
            title: cleanTitle,
            description: String(description || ''),
            htmlContent: compiledHtml,
            language: appMode,
            updatedAt: new Date(),
          })
          .where(eq(sqlPublishedAiApps.slug, finalSlug));
      } else {
        await sqlDb.insert(sqlPublishedAiApps).values({
          slug: finalSlug,
          authorId: caller?.appUserId || 'guest',
          authorName: caller?.name || 'KITEST Muallifi',
          title: cleanTitle,
          description: String(description || ''),
          htmlContent: compiledHtml,
          language: appMode,
          views: 0,
        });
      }

      if (caller && projectKey && Array.isArray(files) && files.length > 0) {
        await saveAiProjectWithVersion({
          projectKey,
          ownerSqlUserId: caller.sqlUser.id,
          appUserId: caller.appUserId,
          title: cleanTitle,
          slug: finalSlug,
          description,
          isPublished: true,
          files,
          skipVersionSnapshot: true,
        });
      }
    } catch (err) {
      console.warn('[AI Studio Publish] SQL sync error:', err);
    }

    const reqOrigin =
      (process.env.APP_URL ? process.env.APP_URL.replace(/\/+$/, '') : '') ||
      `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const encodedSlug = encodeURIComponent(finalSlug);

    return res.status(201).json({
      success: true,
      slug: finalSlug,
      brandUrl: `${reqOrigin}/app/${encodedSlug}/`,
      liveUrl: `${reqOrigin}/live/${encodedSlug}`,
      livePath: `/live/${encodedSlug}`,
      prettyPath: `/app/${encodedSlug}/`,
    });
  });

  // ==========================================
  // 4. REAL GITHUB REPOSITORY PUSH
  // ==========================================
  router.post('/ai/studio/github-push', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: "GitHub'ga yuklash uchun tizimga kiring." });
    }
    const token = String(
      req.headers['x-github-token'] || req.body?.githubToken || ''
    ).trim();
    const repoNameRaw = String(req.body?.repoName || '').trim();
    const isPrivate = Boolean(req.body?.isPrivate);
    const description = String(req.body?.description || 'Created with KITEST AI Studio').trim();
    const files: ProjectFilePayload[] = Array.isArray(req.body?.files) ? req.body.files : [];
    const projectKey = String(req.body?.projectKey || '').trim();

    if (!token) {
      return res.status(400).json({
        error: 'GitHub Personal Access Token (repo huquqi bilan) kiritilishi shart!',
      });
    }
    const cleanRepoName = repoNameRaw
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!cleanRepoName || files.length === 0) {
      return res.status(400).json({ error: 'Repozitoriy nomi va kamida 1 ta fayl kerak!' });
    }

    try {
      const ghHeaders = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'KITEST-AI-Studio',
        'Content-Type': 'application/json',
      };

      const meRes = await fetch('https://api.github.com/user', { headers: ghHeaders });
      const meData: any = await meRes.json();
      if (!meRes.ok || !meData?.login) {
        return res.status(401).json({
          error: `GitHub token tekshiruvi muvaffaqiyatsiz: ${meData?.message || 'Unauthorized'}`,
        });
      }
      const ownerLogin = String(meData.login);

      // Check or create repo
      let repoUrl = `https://github.com/${ownerLogin}/${cleanRepoName}`;
      const checkRepoRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(ownerLogin)}/${encodeURIComponent(cleanRepoName)}`,
        { headers: ghHeaders }
      );
      if (checkRepoRes.status === 404) {
        const createRes = await fetch('https://api.github.com/user/repos', {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({
            name: cleanRepoName,
            description,
            private: isPrivate,
            auto_init: true,
          }),
        });
        const createData: any = await createRes.json();
        if (!createRes.ok) {
          return res.status(400).json({
            error: `GitHub repo yaratilmadi: ${createData?.message || 'Xatolik'}`,
          });
        }
        repoUrl = createData.html_url || repoUrl;
      }

      const pushedFiles: string[] = [];
      for (const f of files.slice(0, 100)) {
        const cleanPath = String(f.path || '')
          .trim()
          .replace(/^\/+/, '');
        if (!cleanPath || cleanPath.includes('..')) continue;

        let existingSha: string | undefined;
        try {
          const getRes = await fetch(
            `https://api.github.com/repos/${encodeURIComponent(ownerLogin)}/${encodeURIComponent(cleanRepoName)}/contents/${cleanPath
              .split('/')
              .map(encodeURIComponent)
              .join('/')}`,
            { headers: ghHeaders }
          );
          if (getRes.ok) {
            const getJson: any = await getRes.json();
            if (getJson?.sha) existingSha = String(getJson.sha);
          }
        } catch {}

        const putRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(ownerLogin)}/${encodeURIComponent(cleanRepoName)}/contents/${cleanPath
            .split('/')
            .map(encodeURIComponent)
            .join('/')}`,
          {
            method: 'PUT',
            headers: ghHeaders,
            body: JSON.stringify({
              message: `KITEST AI Studio: update ${cleanPath}`,
              content: Buffer.from(String(f.content ?? ''), 'utf8').toString('base64'),
              ...(existingSha ? { sha: existingSha } : {}),
            }),
          }
        );
        if (putRes.ok) {
          pushedFiles.push(cleanPath);
        }
      }

      if (projectKey) {
        try {
          await saveAiProjectWithVersion({
            projectKey,
            ownerSqlUserId: caller.sqlUser.id,
            appUserId: caller.appUserId,
            title: cleanRepoName,
            githubRepoUrl: repoUrl,
            files,
            skipVersionSnapshot: true,
          });
        } catch {}
      }

      return res.json({
        success: true,
        repoUrl,
        pushedFiles,
        message: `${pushedFiles.length} ta fayl GitHub'ga muvaffaqiyatli yuklandi!`,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || "GitHub'ga ulanishda xatolik" });
    }
  });

  // ==========================================
  // 5. PERSISTENT FILE MANAGER (IMAGES, PDF, CODE)
  // ==========================================
  router.get('/ai/studio/files', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Fayllarni ko‘rish uchun tizimga kiring.' });
    }
    try {
      const files = await listUploadedMediaFiles(
        caller.appUserId,
        caller.isAdmin && req.query.scope === 'all'
      );
      return res.json({
        success: true,
        files: files.map((f) => ({
          ...f,
          url: `/api/ai/studio/files/${encodeURIComponent(f.fileKey)}/raw`,
        })),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  router.post('/ai/studio/files', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Fayl yuklash uchun tizimga kiring.' });
    }
    try {
      const { fileName, mimeType, category, dataBase64 } = req.body || {};
      if (!fileName || !dataBase64) {
        return res.status(400).json({ error: 'Fayl nomi va ma’lumoti kerak!' });
      }
      const result = await saveUploadedFileWithMemoryCore({
        sqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId,
        fileName: String(fileName),
        mimeType: String(mimeType || 'application/octet-stream'),
        category: String(category || 'general'),
        dataBase64: String(dataBase64),
        aiClient: deps.getGeminiClient(),
      });
      const saved = result.file;
      return res.status(201).json({
        success: true,
        deduplicated: result.deduplicated,
        file: {
          fileKey: saved.fileKey,
          fileName: saved.fileName,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          category: saved.category,
          contentHash: saved.contentHash,
          storageProvider: saved.storageProvider,
          url: `/api/ai/studio/files/${encodeURIComponent(saved.fileKey)}/raw`,
          createdAt: saved.createdAt,
        },
      });
    } catch (err: any) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.get('/ai/studio/files/:key/raw', async (req, res) => {
    try {
      const rows = await sqlDb
        .select()
        .from(uploadedFiles)
        .where(eq(uploadedFiles.fileKey, String(req.params.key || '')))
        .limit(1);
      const file = rows[0];
      if (!file || file.deletedAt) {
        return res.status(404).send('Not found');
      }
      const raw = file.dataBase64.includes(',')
        ? file.dataBase64.split(',')[1]
        : file.dataBase64;
      const buf = Buffer.from(raw, 'base64');
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      return res.send(buf);
    } catch {
      return res.status(500).send('Error');
    }
  });

  router.delete('/ai/studio/files/:key', async (req, res) => {
    const caller = await resolveCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const rows = await sqlDb
        .select()
        .from(uploadedFiles)
        .where(eq(uploadedFiles.fileKey, String(req.params.key || '')))
        .limit(1);
      const file = rows[0];
      if (!file) return res.status(404).json({ error: 'Fayl topilmadi' });
      if (!caller.isAdmin && file.ownerAppUserId !== caller.appUserId) {
        return res.status(403).json({ error: 'Ruxsat rad etildi!' });
      }
      await sqlDb
        .update(uploadedFiles)
        .set({ deletedAt: new Date() })
        .where(eq(uploadedFiles.id, file.id));
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  return router;
}
