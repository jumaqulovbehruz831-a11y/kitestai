import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, ilike, isNull, or } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db as sqlDb } from '../db/index.ts';
import {
  aiConversations,
  aiMessages,
  aiProjects,
  memoryBackups,
  memoryNodes,
  projectFiles,
  projectVersions,
  uploadedFiles,
  userMemories,
} from '../db/schema.ts';
import { resolveSqlUserRecord } from '../db/kitestAiRepo.ts';
import {
  getAiProjectDetail,
  logPlatformActivity,
  saveAiProjectWithVersion,
} from '../db/globalMemoryRepo.ts';
import {
  buildUserZipArchive,
  collectFullUserExportPayload,
  createBackupSnapshotForUser,
  getMemoryBackendStatus,
  getMemoryOverviewForUser,
  indexMemoryNode,
  MemoryNodeType,
  restoreSnapshotForUser,
  retrieveInfiniteMemoryContext,
  saveUploadedFileWithMemoryCore,
  saveUserMemoryWithEmbedding,
  SUPABASE_RLS_SCHEMA_SQL,
  verifyUserIntegrity,
} from '../services/memoryCoreService.ts';

export interface MemoryCoreRouterDeps {
  getGeminiClient: () => GoogleGenAI | null;
  getAppUsers: () => any[];
  getActiveSessions: () => Map<string, { sessionToken: string; loggedInAt: string }>;
  verifyAdminSession?: (req: express.Request) => boolean;
  adminEmail: string;
}

export function createMemoryCoreRouter(deps: MemoryCoreRouterDeps) {
  const router = express.Router();

  async function resolveVerifiedCaller(req: express.Request) {
    const hasAdminSession = Boolean(deps.verifyAdminSession?.(req));

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) {
        try {
          const decoded = await adminAuth.verifyIdToken(token);
          const email = String(decoded.email || `${decoded.uid}@gmail.com`)
            .trim()
            .toLowerCase();
          const isAdmin = hasAdminSession || email === deps.adminEmail.toLowerCase();
          const sqlUser = await resolveSqlUserRecord({
            uid: decoded.uid,
            email,
            name: String((decoded as any).name || email.split('@')[0]),
            avatarUrl: String((decoded as any).picture || ''),
            role: isAdmin ? 'admin' : 'user',
          });
          return { sqlUser, isAdmin, appUserId: decoded.uid };
        } catch {}
      }
    }

    const sessionToken = String(req.headers['x-kitest-session'] || '').trim();
    const userIdHeader = String(req.headers['x-kitest-user-id'] || '').trim();
    if (sessionToken && userIdHeader) {
      const activeSessions = deps.getActiveSessions();
      const recordedSession = activeSessions.get(userIdHeader);
      const appUsers = deps.getAppUsers();
      const appUser = appUsers.find((u) => String(u.id) === userIdHeader);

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
          hasAdminSession ||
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

    if (hasAdminSession) {
      const appUsers = deps.getAppUsers();
      const matchedAdmin = appUsers.find(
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

  // 1. Overview & Live Storage Engine Status
  router.get('/memory-core/overview', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Memory Core markazi uchun tizimga kiring.' });
    }
    try {
      const overview = await getMemoryOverviewForUser(
        caller.sqlUser.id,
        caller.appUserId || caller.sqlUser.uid
      );
      res.json({ success: true, ...overview });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Overview yuklashda xatolik." });
    }
  });

  // 2. Test/Refresh Backend Connection Status
  router.post('/memory-core/backend-check', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const backendStatus = await getMemoryBackendStatus(true);
      res.json({ success: true, backendStatus });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Ulanishni tekshirishda xatolik.' });
    }
  });

  // 3. Long-Term Memories CRUD (with embeddings, pinning, importance, category filter)
  router.get('/memory-core/memories', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const category = String(req.query.category || 'all').trim();
      const q = String(req.query.q || '').trim().toLowerCase();
      const rows = await sqlDb
        .select({
          id: userMemories.id,
          category: userMemories.category,
          title: userMemories.title,
          content: userMemories.content,
          isEnabled: userMemories.isEnabled,
          isPinned: userMemories.isPinned,
          importance: userMemories.importance,
          source: userMemories.source,
          contentHash: userMemories.contentHash,
          projectKey: userMemories.projectKey,
          lastRecalledAt: userMemories.lastRecalledAt,
          createdAt: userMemories.createdAt,
          updatedAt: userMemories.updatedAt,
        })
        .from(userMemories)
        .where(eq(userMemories.userId, caller.sqlUser.id))
        .orderBy(desc(userMemories.isPinned), desc(userMemories.updatedAt), desc(userMemories.id));

      const filtered = rows.filter((m) => {
        if (category !== 'all' && m.category !== category) return false;
        if (q && !m.title.toLowerCase().includes(q) && !m.content.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });
      res.json({ success: true, memories: filtered });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Xotiralarni olishda xatolik.' });
    }
  });

  router.post('/memory-core/memories', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    if (!title || !content) {
      return res.status(400).json({ error: 'Sarlavha va xotira matni majburiy.' });
    }
    try {
      const memory = await saveUserMemoryWithEmbedding({
        sqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId || caller.sqlUser.uid,
        category: String(req.body?.category || 'fact').trim(),
        title,
        content,
        importance: Number(req.body?.importance) || 6,
        isPinned: Boolean(req.body?.isPinned),
        isEnabled: req.body?.isEnabled !== false,
        source: String(req.body?.source || 'user'),
        projectKey: String(req.body?.projectKey || ''),
        aiClient: deps.getGeminiClient(),
      });
      res.status(201).json({ success: true, confirmedSavedAt: new Date().toISOString(), memory });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Xotirani saqlashda xatolik.' });
    }
  });

  router.patch('/memory-core/memories/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const memId = Number(req.params.id);
    if (!memId || isNaN(memId)) {
      return res.status(400).json({ error: "Noto'g'ri xotira ID." });
    }
    try {
      const existingRows = await sqlDb
        .select()
        .from(userMemories)
        .where(and(eq(userMemories.id, memId), eq(userMemories.userId, caller.sqlUser.id)))
        .limit(1);
      if (!existingRows[0]) {
        return res.status(404).json({ error: 'Xotira topilmadi.' });
      }
      const nextTitle =
        req.body?.title !== undefined
          ? String(req.body.title).trim().slice(0, 140)
          : existingRows[0].title;
      const nextContent =
        req.body?.content !== undefined
          ? String(req.body.content).trim().slice(0, 2000)
          : existingRows[0].content;
      const [updated] = await sqlDb
        .update(userMemories)
        .set({
          ...(req.body?.category !== undefined ? { category: String(req.body.category) } : {}),
          title: nextTitle,
          content: nextContent,
          ...(req.body?.isEnabled !== undefined ? { isEnabled: Boolean(req.body.isEnabled) } : {}),
          ...(req.body?.isPinned !== undefined ? { isPinned: Boolean(req.body.isPinned) } : {}),
          ...(req.body?.importance !== undefined
            ? { importance: Math.max(1, Math.min(10, Number(req.body.importance) || 5)) }
            : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(userMemories.id, memId), eq(userMemories.userId, caller.sqlUser.id)))
        .returning();

      res.json({ success: true, confirmedSavedAt: new Date().toISOString(), memory: updated });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Xotirani yangilashda xatolik.' });
    }
  });

  router.delete('/memory-core/memories/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const memId = Number(req.params.id);
    if (!memId || isNaN(memId)) {
      return res.status(400).json({ error: "Noto'g'ri xotira ID." });
    }
    try {
      const deleted = await sqlDb
        .delete(userMemories)
        .where(and(eq(userMemories.id, memId), eq(userMemories.userId, caller.sqlUser.id)))
        .returning();
      if (!deleted[0]) {
        return res.status(404).json({ error: 'Xotira topilmadi.' });
      }
      res.json({ success: true, deletedId: memId });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "O'chirishda xatolik." });
    }
  });

  // 4. Unified Memory Nodes ("Save Everything" Index + Idempotent Offline Sync)
  router.get('/memory-core/nodes', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const nodeType = String(req.query.nodeType || 'all').trim();
      const q = String(req.query.q || '').trim().toLowerCase();
      const rows = await sqlDb
        .select({
          id: memoryNodes.id,
          nodeKey: memoryNodes.nodeKey,
          nodeType: memoryNodes.nodeType,
          title: memoryNodes.title,
          summary: memoryNodes.summary,
          content: memoryNodes.content,
          tagsJson: memoryNodes.tagsJson,
          sourceRefType: memoryNodes.sourceRefType,
          sourceRefId: memoryNodes.sourceRefId,
          contentHash: memoryNodes.contentHash,
          importance: memoryNodes.importance,
          isPinned: memoryNodes.isPinned,
          syncTarget: memoryNodes.syncTarget,
          createdAt: memoryNodes.createdAt,
          updatedAt: memoryNodes.updatedAt,
        })
        .from(memoryNodes)
        .where(and(eq(memoryNodes.userId, caller.sqlUser.id), eq(memoryNodes.isArchived, false)))
        .orderBy(desc(memoryNodes.isPinned), desc(memoryNodes.updatedAt))
        .limit(200);

      const filtered = rows.filter((n) => {
        if (nodeType !== 'all' && n.nodeType !== nodeType) return false;
        if (
          q &&
          !n.title.toLowerCase().includes(q) &&
          !n.summary.toLowerCase().includes(q) &&
          !n.content.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
      res.json({ success: true, nodes: filtered });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Bilim yozuvlarini yuklashda xatolik.' });
    }
  });

  router.post('/memory-core/nodes', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const title = String(req.body?.title || '').trim();
    const content = String(req.body?.content || '').trim();
    if (!title && !content) {
      return res.status(400).json({ error: 'Sarlavha yoki mazmun talab qilinadi.' });
    }
    try {
      const result = await indexMemoryNode({
        sqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId || caller.sqlUser.uid,
        nodeType: (req.body?.nodeType || 'fact') as MemoryNodeType,
        title: title || content.slice(0, 60),
        summary: req.body?.summary ? String(req.body.summary) : undefined,
        content: content || title,
        tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
        metadata: typeof req.body?.metadata === 'object' ? req.body.metadata : {},
        sourceRefType: String(req.body?.sourceRefType || ''),
        sourceRefId: String(req.body?.sourceRefId || ''),
        clientMutationId: req.body?.clientMutationId ? String(req.body.clientMutationId) : undefined,
        importance: Number(req.body?.importance) || 5,
        isPinned: Boolean(req.body?.isPinned),
        aiClient: deps.getGeminiClient(),
      });
      res.status(201).json({
        success: true,
        confirmedSavedAt: new Date().toISOString(),
        deduplicated: Boolean(result?.deduplicated),
        node: result?.node,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Indeksga saqlashda xatolik.' });
    }
  });

  router.delete('/memory-core/nodes/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const nodeId = Number(req.params.id);
    if (!nodeId || isNaN(nodeId)) {
      return res.status(400).json({ error: "Noto'g'ri tugun ID." });
    }
    try {
      const deleted = await sqlDb
        .delete(memoryNodes)
        .where(and(eq(memoryNodes.id, nodeId), eq(memoryNodes.userId, caller.sqlUser.id)))
        .returning();
      if (!deleted[0]) {
        return res.status(404).json({ error: 'Yozuv topilmadi.' });
      }
      res.json({ success: true, deletedId: nodeId });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "O'chirishda xatolik." });
    }
  });

  // 5. Hybrid Semantic + Full-Text Universal Search
  router.post('/memory-core/search', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const query = String(req.body?.query || '').trim();
    if (!query) {
      return res.status(400).json({ error: "Qidiruv so'zini kiriting." });
    }
    try {
      const results = await retrieveInfiniteMemoryContext({
        sqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId || caller.sqlUser.uid,
        query,
        aiClient: deps.getGeminiClient(),
        limitPerType: Math.min(12, Math.max(2, Number(req.body?.limit) || 8)),
      });
      res.json({ success: true, query, ...results });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Qidiruvda xatolik.' });
    }
  });

  // 6. Full Conversation Archive & Search
  router.get('/memory-core/conversations', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const q = String(req.query.q || '').trim().toLowerCase();
      const convs = await sqlDb
        .select()
        .from(aiConversations)
        .where(eq(aiConversations.userId, caller.sqlUser.id))
        .orderBy(desc(aiConversations.updatedAt));

      const msgRows = await sqlDb
        .select({
          id: aiMessages.id,
          conversationId: aiMessages.conversationId,
          role: aiMessages.role,
          content: aiMessages.content,
          createdAt: aiMessages.createdAt,
        })
        .from(aiMessages)
        .where(eq(aiMessages.userId, caller.sqlUser.id))
        .orderBy(desc(aiMessages.id));

      const enriched = convs
        .map((c) => {
          const msgs = msgRows.filter((m) => m.conversationId === c.id);
          return {
            ...c,
            messageCount: msgs.length,
            lastMessagePreview: msgs[0]?.content?.slice(0, 180) || '',
            matchesQuery:
              !q ||
              c.title.toLowerCase().includes(q) ||
              c.activeTask.toLowerCase().includes(q) ||
              msgs.some((m) => m.content.toLowerCase().includes(q)),
          };
        })
        .filter((c) => c.matchesQuery);

      res.json({ success: true, conversations: enriched });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Suhbatlar tarixini olishda xatolik.' });
    }
  });

  router.get('/memory-core/conversations/:id', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const convId = Number(req.params.id);
    if (!convId || isNaN(convId)) {
      return res.status(400).json({ error: "Noto'g'ri suhbat ID." });
    }
    try {
      const convs = await sqlDb
        .select()
        .from(aiConversations)
        .where(and(eq(aiConversations.id, convId), eq(aiConversations.userId, caller.sqlUser.id)))
        .limit(1);
      if (!convs[0]) {
        return res.status(404).json({ error: 'Suhbat topilmadi.' });
      }
      const messages = await sqlDb
        .select()
        .from(aiMessages)
        .where(and(eq(aiMessages.conversationId, convId), eq(aiMessages.userId, caller.sqlUser.id)))
        .orderBy(aiMessages.id);
      res.json({ success: true, conversation: convs[0], messages });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Suhbat tafsilotini olishda xatolik.' });
    }
  });

  // 7. Files Vault with SHA-256 Dedupe & Text Extraction
  router.get('/memory-core/files', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const appUserId = caller.appUserId || caller.sqlUser.uid;
      const rows = await sqlDb
        .select({
          id: uploadedFiles.id,
          fileKey: uploadedFiles.fileKey,
          fileName: uploadedFiles.fileName,
          mimeType: uploadedFiles.mimeType,
          sizeBytes: uploadedFiles.sizeBytes,
          category: uploadedFiles.category,
          contentHash: uploadedFiles.contentHash,
          storageProvider: uploadedFiles.storageProvider,
          storagePath: uploadedFiles.storagePath,
          extractedText: uploadedFiles.extractedText,
          createdAt: uploadedFiles.createdAt,
        })
        .from(uploadedFiles)
        .where(and(eq(uploadedFiles.ownerAppUserId, appUserId), isNull(uploadedFiles.deletedAt)))
        .orderBy(desc(uploadedFiles.createdAt))
        .limit(150);

      res.json({
        success: true,
        files: rows.map((f) => ({
          ...f,
          extractedPreview: (f.extractedText || '').slice(0, 220),
          url: `/api/ai/studio/files/${encodeURIComponent(f.fileKey)}/raw`,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Fayllarni yuklashda xatolik.' });
    }
  });

  router.post('/memory-core/files', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const fileName = String(req.body?.fileName || '').trim();
    const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim();
    const dataBase64 = String(req.body?.dataBase64 || '').trim();
    if (!fileName || !dataBase64) {
      return res.status(400).json({ error: 'Fayl nomi va mazmuni majburiy.' });
    }
    try {
      const result = await saveUploadedFileWithMemoryCore({
        sqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId || caller.sqlUser.uid,
        fileName,
        mimeType,
        category: String(req.body?.category || 'memory_vault'),
        dataBase64,
        aiClient: deps.getGeminiClient(),
      });
      res.status(201).json({
        success: true,
        confirmedSavedAt: new Date().toISOString(),
        deduplicated: result.deduplicated,
        file: {
          fileKey: result.file.fileKey,
          fileName: result.file.fileName,
          mimeType: result.file.mimeType,
          sizeBytes: result.file.sizeBytes,
          contentHash: result.file.contentHash,
          storageProvider: result.file.storageProvider,
          url: `/api/ai/studio/files/${encodeURIComponent(result.file.fileKey)}/raw`,
        },
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Faylni saqlashda xatolik.' });
    }
  });

  router.delete('/memory-core/files/:fileKey', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const fileKey = String(req.params.fileKey || '').trim();
    try {
      const rows = await sqlDb
        .update(uploadedFiles)
        .set({ deletedAt: new Date() })
        .where(
          and(
            eq(uploadedFiles.fileKey, fileKey),
            eq(uploadedFiles.ownerAppUserId, caller.appUserId || caller.sqlUser.uid)
          )
        )
        .returning();
      if (!rows[0]) {
        return res.status(404).json({ error: 'Fayl topilmadi.' });
      }
      res.json({ success: true, deletedKey: fileKey });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Faylni o'chirishda xatolik." });
    }
  });

  // 8. Project History & Version Restore
  router.get('/memory-core/projects', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const projects = await sqlDb
        .select()
        .from(aiProjects)
        .where(and(eq(aiProjects.ownerUserId, caller.sqlUser.id), isNull(aiProjects.deletedAt)))
        .orderBy(desc(aiProjects.updatedAt));

      const detailed = [];
      for (const p of projects.slice(0, 40)) {
        const versions = await sqlDb
          .select({
            id: projectVersions.id,
            versionNumber: projectVersions.versionNumber,
            promptUsed: projectVersions.promptUsed,
            summary: projectVersions.summary,
            createdAt: projectVersions.createdAt,
          })
          .from(projectVersions)
          .where(eq(projectVersions.projectId, p.id))
          .orderBy(desc(projectVersions.versionNumber))
          .limit(20);
        const files = await sqlDb
          .select({ path: projectFiles.path, language: projectFiles.language })
          .from(projectFiles)
          .where(eq(projectFiles.projectId, p.id));
        detailed.push({
          ...p,
          filesCount: files.length,
          versions,
        });
      }
      res.json({ success: true, projects: detailed });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Loyihalar tarixini olishda xatolik.' });
    }
  });

  router.post('/memory-core/projects/:projectKey/restore/:versionId', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const projectKey = String(req.params.projectKey || '').trim();
    const versionId = Number(req.params.versionId);
    if (!projectKey || !versionId || isNaN(versionId)) {
      return res.status(400).json({ error: "Loyiha yoki versiya identifikatori noto'g'ri." });
    }
    try {
      const detail = await getAiProjectDetail(projectKey, caller.sqlUser.id, false);
      if (!detail || detail.project.ownerUserId !== caller.sqlUser.id) {
        return res.status(404).json({ error: 'Loyiha topilmadi.' });
      }
      const targetVersion = detail.versions.find((v) => v.id === versionId);
      if (!targetVersion) {
        return res.status(404).json({ error: 'Versiya topilmadi.' });
      }
      const saved = await saveAiProjectWithVersion({
        projectKey: detail.project.projectKey,
        ownerSqlUserId: caller.sqlUser.id,
        appUserId: caller.appUserId || caller.sqlUser.uid,
        title: detail.project.title,
        description: detail.project.description,
        projectType: detail.project.projectType,
        summary: `v${targetVersion.versionNumber} versiyasidan tiklandi`,
        promptUsed: targetVersion.promptUsed,
        files: targetVersion.files,
      });

      await logPlatformActivity({
        actorAppUserId: caller.appUserId || caller.sqlUser.uid,
        actorEmail: caller.sqlUser.email,
        category: 'ai_studio',
        action: 'memory_core_restore_project_version',
        message: `${detail.project.title} loyihasi v${targetVersion.versionNumber} ga tiklandi`,
      });

      res.json({ success: true, confirmedSavedAt: new Date().toISOString(), project: saved });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Versiyani tiklashda xatolik.' });
    }
  });

  // 9. Integrity Check, Backups, ZIP + JSON Export, Restore & Supabase SQL
  router.post('/memory-core/integrity-check', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const report = await verifyUserIntegrity(
        caller.sqlUser.id,
        caller.appUserId || caller.sqlUser.uid
      );
      res.json({ success: true, report });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Tekshiruvda xatolik.' });
    }
  });

  router.get('/memory-core/backups', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const backups = await sqlDb
        .select({
          id: memoryBackups.id,
          backupKey: memoryBackups.backupKey,
          backupType: memoryBackups.backupType,
          title: memoryBackups.title,
          itemCount: memoryBackups.itemCount,
          sizeBytes: memoryBackups.sizeBytes,
          checksumSha256: memoryBackups.checksumSha256,
          storageProvider: memoryBackups.storageProvider,
          createdAt: memoryBackups.createdAt,
        })
        .from(memoryBackups)
        .where(eq(memoryBackups.userId, caller.sqlUser.id))
        .orderBy(desc(memoryBackups.createdAt))
        .limit(40);
      res.json({ success: true, backups });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Zaxira nusxalarini yuklashda xatolik.' });
    }
  });

  router.post('/memory-core/backups', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const title =
        String(req.body?.title || '').trim() ||
        `Qo'lda zaxira (${new Date().toLocaleDateString('uz-UZ')})`;
      const backup = await createBackupSnapshotForUser(
        caller.sqlUser.id,
        caller.appUserId || caller.sqlUser.uid,
        'manual',
        title
      );
      res.status(201).json({
        success: true,
        confirmedSavedAt: new Date().toISOString(),
        backup: {
          id: backup.id,
          backupKey: backup.backupKey,
          backupType: backup.backupType,
          title: backup.title,
          itemCount: backup.itemCount,
          sizeBytes: backup.sizeBytes,
          checksumSha256: backup.checksumSha256,
          storageProvider: backup.storageProvider,
          createdAt: backup.createdAt,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Zaxira yaratishda xatolik.' });
    }
  });

  router.post('/memory-core/backups/:backupKey/restore', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    const backupKey = String(req.params.backupKey || '').trim();
    try {
      const rows = await sqlDb
        .select()
        .from(memoryBackups)
        .where(
          and(
            eq(memoryBackups.backupKey, backupKey),
            eq(memoryBackups.userId, caller.sqlUser.id)
          )
        )
        .limit(1);
      if (!rows[0]) {
        return res.status(404).json({ error: 'Zaxira nusxasi topilmadi.' });
      }
      const parsed = JSON.parse(rows[0].snapshotJson || '{}');
      const result = await restoreSnapshotForUser(
        caller.sqlUser.id,
        caller.appUserId || caller.sqlUser.uid,
        parsed,
        deps.getGeminiClient()
      );
      res.json({ success: true, confirmedSavedAt: new Date().toISOString(), result });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Zaxiradan tiklashda xatolik.' });
    }
  });

  router.get('/memory-core/export/json', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const payload = await collectFullUserExportPayload(
        caller.sqlUser.id,
        caller.appUserId || caller.sqlUser.uid
      );
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="kitest-memory-snapshot-${stamp}.json"`
      );
      res.send(JSON.stringify(payload, null, 2));
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'JSON eksportda xatolik.' });
    }
  });

  router.get('/memory-core/export/zip', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const archive = await buildUserZipArchive(
        caller.sqlUser.id,
        caller.appUserId || caller.sqlUser.uid
      );
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${archive.fileName}"`);
      res.setHeader('X-Content-Sha256', archive.checksumSha256);
      res.send(archive.buffer);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'ZIP eksportda xatolik.' });
    }
  });

  router.post('/memory-core/restore', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    try {
      const snapshot = req.body?.snapshot || req.body;
      const result = await restoreSnapshotForUser(
        caller.sqlUser.id,
        caller.appUserId || caller.sqlUser.uid,
        snapshot,
        deps.getGeminiClient()
      );
      await logPlatformActivity({
        actorAppUserId: caller.appUserId || caller.sqlUser.uid,
        actorEmail: caller.sqlUser.email,
        category: 'storage',
        action: 'memory_core_snapshot_restored',
        message: `Memory Core tiklandi: ${result.restoredMemories} xotira, ${result.restoredNodes} tugun, ${result.restoredConversations} suhbat`,
      });
      res.json({ success: true, confirmedSavedAt: new Date().toISOString(), result });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Snapshot tiklashda xatolik.' });
    }
  });

  router.get('/memory-core/supabase-schema', async (req, res) => {
    const caller = await resolveVerifiedCaller(req);
    if (!caller) {
      return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
    }
    res.json({ success: true, sql: SUPABASE_RLS_SCHEMA_SQL });
  });

  return router;
}
