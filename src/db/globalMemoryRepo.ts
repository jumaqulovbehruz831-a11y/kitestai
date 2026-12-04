import crypto from 'crypto';
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { db as sqlDb } from './index.ts';
import {
  activityLogs,
  aiConversations,
  aiProjects,
  knowledgeDocuments,
  projectFiles,
  projectVersions,
  quizGames,
  quizTournaments,
  systemSettings,
  uploadedFiles,
  users,
} from './schema.ts';

export interface ProjectFilePayload {
  path: string;
  language: string;
  content: string;
  isEntry?: boolean;
}

export async function logPlatformActivity(params: {
  actorAppUserId?: string;
  actorEmail?: string;
  level?: 'info' | 'warn' | 'error';
  category?: 'platform' | 'ai_studio' | 'quiz' | 'auth' | 'storage';
  action: string;
  message?: string;
  details?: Record<string, any>;
}): Promise<void> {
  try {
    await sqlDb.insert(activityLogs).values({
      actorAppUserId: String(params.actorAppUserId || ''),
      actorEmail: String(params.actorEmail || ''),
      level: params.level || 'info',
      category: params.category || 'platform',
      action: String(params.action || 'event'),
      message: String(params.message || ''),
      detailsJson: JSON.stringify(params.details || {}),
    });
  } catch (err) {
    console.warn('[GlobalMemory] logPlatformActivity error:', err);
  }
}

export async function listAiProjectsForUser(
  ownerSqlUserId: number,
  options?: { includeAllForAdmin?: boolean; includeDeleted?: boolean }
) {
  const rows = await sqlDb
    .select()
    .from(aiProjects)
    .orderBy(desc(aiProjects.updatedAt));

  return rows.filter((p) => {
    const owned = options?.includeAllForAdmin || p.ownerUserId === ownerSqlUserId;
    if (!owned) return false;
    if (options?.includeDeleted) return true;
    return !p.deletedAt;
  });
}

export async function getAiProjectDetail(
  projectKey: string,
  callerSqlUserId: number,
  isAdmin = false
) {
  const rows = await sqlDb
    .select()
    .from(aiProjects)
    .where(eq(aiProjects.projectKey, projectKey))
    .limit(1);
  const project = rows[0];
  if (!project) return null;
  if (!isAdmin && project.ownerUserId !== callerSqlUserId && !project.isPublic) {
    return null;
  }

  const files = await sqlDb
    .select()
    .from(projectFiles)
    .where(eq(projectFiles.projectId, project.id));

  const versions = await sqlDb
    .select()
    .from(projectVersions)
    .where(eq(projectVersions.projectId, project.id))
    .orderBy(desc(projectVersions.versionNumber))
    .limit(30);

  return {
    project,
    files: files.map((f) => ({
      path: f.path,
      language: f.language,
      content: f.content,
      isEntry: f.isEntry,
    })),
    versions: versions.map((v) => ({
      id: v.id,
      versionNumber: v.versionNumber,
      promptUsed: v.promptUsed,
      summary: v.summary,
      createdAt: v.createdAt,
      files: (() => {
        try {
          return JSON.parse(v.filesSnapshotJson || '[]') as ProjectFilePayload[];
        } catch {
          return [];
        }
      })(),
    })),
  };
}

export async function saveAiProjectWithVersion(params: {
  projectKey?: string;
  ownerSqlUserId: number;
  appUserId: string;
  title: string;
  slug?: string;
  description?: string;
  projectType?: string;
  themeMode?: string;
  activeModel?: string;
  isPublic?: boolean;
  isPublished?: boolean;
  githubRepoUrl?: string;
  metadata?: Record<string, any>;
  promptUsed?: string;
  summary?: string;
  files: ProjectFilePayload[];
  skipVersionSnapshot?: boolean;
}) {
  const cleanKey =
    (params.projectKey || '').trim() ||
    `proj_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  const existingRows = await sqlDb
    .select()
    .from(aiProjects)
    .where(eq(aiProjects.projectKey, cleanKey))
    .limit(1);

  let projectRow = existingRows[0];

  if (projectRow) {
    const [updated] = await sqlDb
      .update(aiProjects)
      .set({
        title: params.title.trim().slice(0, 140) || projectRow.title,
        slug: params.slug !== undefined ? params.slug.trim() : projectRow.slug,
        description:
          params.description !== undefined
            ? params.description.trim().slice(0, 500)
            : projectRow.description,
        projectType: params.projectType || projectRow.projectType,
        themeMode: params.themeMode || projectRow.themeMode,
        activeModel: params.activeModel || projectRow.activeModel,
        isPublic: params.isPublic !== undefined ? params.isPublic : projectRow.isPublic,
        isPublished:
          params.isPublished !== undefined ? params.isPublished : projectRow.isPublished,
        githubRepoUrl:
          params.githubRepoUrl !== undefined
            ? params.githubRepoUrl
            : projectRow.githubRepoUrl,
        metadataJson: params.metadata
          ? JSON.stringify(params.metadata)
          : projectRow.metadataJson,
        deletedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(aiProjects.id, projectRow.id))
      .returning();
    projectRow = updated;
  } else {
    const [inserted] = await sqlDb
      .insert(aiProjects)
      .values({
        projectKey: cleanKey,
        ownerUserId: params.ownerSqlUserId,
        appUserId: params.appUserId,
        title: params.title.trim().slice(0, 140) || 'Yangi AI Loyiha',
        slug: (params.slug || '').trim(),
        description: (params.description || '').trim().slice(0, 500),
        projectType: params.projectType || 'website',
        themeMode: params.themeMode || 'dark',
        activeModel: params.activeModel || 'gemini-4-hydrogen',
        isPublic: params.isPublic !== undefined ? params.isPublic : true,
        isPublished: Boolean(params.isPublished),
        githubRepoUrl: (params.githubRepoUrl || '').trim(),
        metadataJson: JSON.stringify(params.metadata || {}),
      })
      .returning();
    projectRow = inserted;
  }

  const normalizedFiles = (params.files || [])
    .filter((f) => f && f.path)
    .map((f, idx) => ({
      path: String(f.path).trim().replace(/^\/+/, ''),
      language: String(f.language || 'text').trim(),
      content: String(f.content ?? ''),
      isEntry: Boolean(f.isEntry || (idx === 0 && !params.files.some((x) => x.isEntry))),
    }));

  await sqlDb.delete(projectFiles).where(eq(projectFiles.projectId, projectRow.id));
  if (normalizedFiles.length > 0) {
    await sqlDb.insert(projectFiles).values(
      normalizedFiles.map((f) => ({
        projectId: projectRow.id,
        path: f.path,
        language: f.language,
        content: f.content,
        isEntry: f.isEntry,
      }))
    );
  }

  if (!params.skipVersionSnapshot && normalizedFiles.length > 0) {
    const existingVersions = await sqlDb
      .select({ versionNumber: projectVersions.versionNumber })
      .from(projectVersions)
      .where(eq(projectVersions.projectId, projectRow.id))
      .orderBy(desc(projectVersions.versionNumber))
      .limit(1);

    const nextVersion = (existingVersions[0]?.versionNumber || 0) + 1;
    await sqlDb.insert(projectVersions).values({
      projectId: projectRow.id,
      versionNumber: nextVersion,
      promptUsed: String(params.promptUsed || '').slice(0, 2000),
      summary: String(params.summary || `Versiya v${nextVersion}`).slice(0, 300),
      filesSnapshotJson: JSON.stringify(normalizedFiles),
    });
  }

  return getAiProjectDetail(projectRow.projectKey, params.ownerSqlUserId, true);
}

export async function softDeleteAiProject(
  projectKey: string,
  ownerSqlUserId: number,
  isAdmin = false,
  permanent = false
): Promise<boolean> {
  const rows = await sqlDb
    .select()
    .from(aiProjects)
    .where(eq(aiProjects.projectKey, projectKey))
    .limit(1);
  const project = rows[0];
  if (!project) return false;
  if (!isAdmin && project.ownerUserId !== ownerSqlUserId) return false;

  if (permanent) {
    await sqlDb.delete(aiProjects).where(eq(aiProjects.id, project.id));
  } else {
    await sqlDb
      .update(aiProjects)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(aiProjects.id, project.id));
  }
  return true;
}

export async function restoreDeletedAiProject(
  projectKey: string,
  ownerSqlUserId: number,
  isAdmin = false
): Promise<boolean> {
  const rows = await sqlDb
    .select()
    .from(aiProjects)
    .where(eq(aiProjects.projectKey, projectKey))
    .limit(1);
  const project = rows[0];
  if (!project) return false;
  if (!isAdmin && project.ownerUserId !== ownerSqlUserId) return false;

  await sqlDb
    .update(aiProjects)
    .set({ deletedAt: null, updatedAt: new Date() })
    .where(eq(aiProjects.id, project.id));
  return true;
}

export async function saveUploadedMediaFile(params: {
  ownerAppUserId: string;
  fileName: string;
  mimeType: string;
  category: string;
  dataBase64: string;
}) {
  const cleanData = String(params.dataBase64 || '');
  const sizeBytes = Buffer.byteLength(cleanData, 'utf8');
  if (sizeBytes > 8 * 1024 * 1024) {
    throw new Error("Fayl hajmi 8 MB dan oshmasligi kerak!");
  }
  const fileKey = `file_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const [inserted] = await sqlDb
    .insert(uploadedFiles)
    .values({
      fileKey,
      ownerAppUserId: params.ownerAppUserId,
      fileName: params.fileName.slice(0, 180),
      mimeType: params.mimeType.slice(0, 120),
      sizeBytes,
      category: params.category || 'general',
      dataBase64: cleanData,
    })
    .returning();
  return inserted;
}

export async function listUploadedMediaFiles(
  ownerAppUserId?: string,
  includeAll = false,
  includeDeleted = false
) {
  const rows = await sqlDb
    .select({
      id: uploadedFiles.id,
      fileKey: uploadedFiles.fileKey,
      ownerAppUserId: uploadedFiles.ownerAppUserId,
      fileName: uploadedFiles.fileName,
      mimeType: uploadedFiles.mimeType,
      sizeBytes: uploadedFiles.sizeBytes,
      category: uploadedFiles.category,
      deletedAt: uploadedFiles.deletedAt,
      createdAt: uploadedFiles.createdAt,
    })
    .from(uploadedFiles)
    .orderBy(desc(uploadedFiles.createdAt))
    .limit(200);

  return rows.filter((f) => {
    if (!includeAll && ownerAppUserId && f.ownerAppUserId !== ownerAppUserId) {
      return false;
    }
    if (!includeDeleted && f.deletedAt) return false;
    return true;
  });
}

export async function getSystemSetting<T = Record<string, any>>(
  settingKey: string,
  fallback: T
): Promise<T> {
  try {
    const rows = await sqlDb
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.settingKey, settingKey))
      .limit(1);
    if (rows[0]?.valueJson) {
      return { ...fallback, ...JSON.parse(rows[0].valueJson) };
    }
  } catch {}
  return fallback;
}

export async function setSystemSetting(
  settingKey: string,
  value: Record<string, any>,
  updatedBy: string
): Promise<void> {
  const serialized = JSON.stringify(value || {});
  const existing = await sqlDb
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.settingKey, settingKey))
    .limit(1);

  if (existing.length > 0) {
    await sqlDb
      .update(systemSettings)
      .set({ valueJson: serialized, updatedBy, updatedAt: new Date() })
      .where(eq(systemSettings.settingKey, settingKey));
  } else {
    await sqlDb.insert(systemSettings).values({
      settingKey,
      valueJson: serialized,
      updatedBy,
    });
  }
}

export async function getStorageAndDbOverview() {
  try {
    const [
      sqlUsers,
      projects,
      files,
      uploads,
      chats,
      docs,
      quizzes,
      tournaments,
      logs,
    ] = await Promise.all([
      sqlDb.select({ id: users.id }).from(users),
      sqlDb
        .select({ id: aiProjects.id, deletedAt: aiProjects.deletedAt })
        .from(aiProjects),
      sqlDb.select({ id: projectFiles.id }).from(projectFiles),
      sqlDb
        .select({
          id: uploadedFiles.id,
          sizeBytes: uploadedFiles.sizeBytes,
          deletedAt: uploadedFiles.deletedAt,
        })
        .from(uploadedFiles),
      sqlDb.select({ id: aiConversations.id }).from(aiConversations),
      sqlDb.select({ id: knowledgeDocuments.id }).from(knowledgeDocuments),
      sqlDb
        .select({ id: quizGames.id, deletedAt: quizGames.deletedAt })
        .from(quizGames),
      sqlDb.select({ id: quizTournaments.id }).from(quizTournaments),
      sqlDb
        .select()
        .from(activityLogs)
        .orderBy(desc(activityLogs.id))
        .limit(60),
    ]);

    const totalUploadBytes = uploads.reduce((acc, u) => acc + (u.sizeBytes || 0), 0);
    return {
      counts: {
        sqlUsers: sqlUsers.length,
        activeProjects: projects.filter((p) => !p.deletedAt).length,
        trashedProjects: projects.filter((p) => p.deletedAt).length,
        projectFiles: files.length,
        uploadedFiles: uploads.filter((u) => !u.deletedAt).length,
        totalUploadMb: Number((totalUploadBytes / (1024 * 1024)).toFixed(2)),
        aiConversations: chats.length,
        knowledgeDocuments: docs.length,
        quizGames: quizzes.filter((q) => !q.deletedAt).length,
        quizTournaments: tournaments.length,
      },
      recentLogs: logs.map((l) => ({
        id: l.id,
        actorEmail: l.actorEmail,
        level: l.level,
        category: l.category,
        action: l.action,
        message: l.message,
        createdAt: l.createdAt,
      })),
    };
  } catch (err) {
    console.warn('[GlobalMemory] getStorageAndDbOverview error:', err);
    return {
      counts: {
        sqlUsers: 0,
        activeProjects: 0,
        trashedProjects: 0,
        projectFiles: 0,
        uploadedFiles: 0,
        totalUploadMb: 0,
        aiConversations: 0,
        knowledgeDocuments: 0,
        quizGames: 0,
        quizTournaments: 0,
      },
      recentLogs: [],
    };
  }
}

export async function purgeExpiredTrashRecords() {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  try {
    const trashedProjects = await sqlDb
      .select()
      .from(aiProjects)
      .where(isNotNull(aiProjects.deletedAt));
    for (const p of trashedProjects) {
      if (p.deletedAt && new Date(p.deletedAt) < cutoff) {
        await sqlDb.delete(aiProjects).where(eq(aiProjects.id, p.id));
      }
    }
    const trashedQuizzes = await sqlDb
      .select()
      .from(quizGames)
      .where(isNotNull(quizGames.deletedAt));
    for (const q of trashedQuizzes) {
      if (q.deletedAt && new Date(q.deletedAt) < cutoff) {
        await sqlDb.delete(quizGames).where(eq(quizGames.id, q.id));
      }
    }
  } catch {}
}
