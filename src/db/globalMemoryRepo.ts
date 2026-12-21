import crypto from 'crypto';
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { db as sqlDb } from './index.ts';
import {
  activityLogs,
  aiConversations,
  aiProjects,
  books3d,
  kitestgramMessages,
  knowledgeDocuments,
  platformNotifications,
  platformSubmissions,
  platformTests,
  projectFiles,
  projectVersions,
  quizGames,
  quizTournaments,
  systemSettings,
  uploadedFiles,
  users,
  videoCourses,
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
  category?: 'platform' | 'ai_studio' | 'quiz' | 'course' | 'auth' | 'storage';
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

// ==========================================
// PERMANENT CLOUD SQL MIRRORS FOR MEMBERS, 3D BOOKS, COURSES & KITESTGRAM
// ==========================================
export function makeBookSlug(title: string, idHint?: string): string {
  const base = String(title || 'kitest-kitob')
    .toLowerCase()
    .replace(/['‘’`ʻ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'kitest-kitob';
  const suffix = idHint ? `-${String(idHint).replace(/[^a-z0-9]/gi, '').slice(-5).toLowerCase()}` : '';
  return `${base}${suffix}`;
}

export async function upsertUserSnapshotToSql(user: any): Promise<boolean> {
  if (!user || !user.id) return false;
  try {
    const cleanUid = String(user.id).trim();
    const cleanEmail = String(user.email || `${cleanUid}@kitest.uz`).trim().toLowerCase();
    const desiredUsername =
      String(user.username || cleanEmail.split('@')[0] || 'user')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_') || `user_${cleanUid.slice(-5)}`;
    const nowIso = new Date().toISOString();
    const snapshotWithTimestamp = {
      ...user,
      id: cleanUid,
      email: cleanEmail,
      updatedAt: user.updatedAt || nowIso,
    };
    const serializedProfile = JSON.stringify(snapshotWithTimestamp);

    // Match by exact uid first; if missing, match by email so we never duplicate the same account
    const existingByUid = await sqlDb
      .select({ id: users.id, uid: users.uid, email: users.email, username: users.username })
      .from(users)
      .where(eq(users.uid, cleanUid))
      .limit(1);

    const existing =
      existingByUid.length > 0
        ? existingByUid
        : await sqlDb
            .select({ id: users.id, uid: users.uid, email: users.email, username: users.username })
            .from(users)
            .where(eq(users.email, cleanEmail))
            .limit(1);

    // Ensure username does not collide with a different user row
    let safeUsername = desiredUsername;
    const usernameCollision = await sqlDb
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, safeUsername))
      .limit(1);
    if (
      usernameCollision.length > 0 &&
      (!existing[0] || usernameCollision[0].id !== existing[0].id)
    ) {
      safeUsername = `${desiredUsername.slice(0, 42)}_${cleanUid.replace(/[^a-z0-9]/gi, '').slice(-5)}`;
    }

    const rowValues = {
      email: cleanEmail,
      username: safeUsername,
      name: String(user.name || 'Foydalanuvchi'),
      role: String(user.role || 'user'),
      bio: String(user.bio || ''),
      region: String(user.region || 'Toshkent shahri'),
      district: String(user.district || 'Yunusobod tumani'),
      institution: String(user.institution || 'KITEST Ishtirokchisi'),
      avatarUrl: String(user.avatarUrl || ''),
      rating: Number(user.rating) || 0,
      totalScore: Number(user.totalScore) || 0,
      coins: Number(user.coins) || 0,
      stars: Number(user.stars) || 0,
      profileJson: serializedProfile,
      updatedAt: new Date(),
    };

    if (existing.length > 0) {
      // Preserve existing SQL uid to keep foreign keys (notes, aiConversations, etc.) intact
      const preservedUid = existing[0].uid || cleanUid;
      const persistedProfile =
        preservedUid === cleanUid
          ? serializedProfile
          : JSON.stringify({ ...snapshotWithTimestamp, id: preservedUid });
      await sqlDb
        .update(users)
        .set({
          ...rowValues,
          profileJson: persistedProfile,
        })
        .where(eq(users.id, existing[0].id));
    } else {
      await sqlDb
        .insert(users)
        .values({
          uid: cleanUid,
          ...rowValues,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: rowValues,
        });
    }
    return true;
  } catch (err) {
    console.error('[GlobalMemory] upsertUserSnapshotToSql failed:', err);
    return false;
  }
}

export async function deleteSqlUserByUid(uid: string): Promise<void> {
  if (!uid) return;
  try {
    await sqlDb.delete(users).where(eq(users.uid, String(uid)));
  } catch (err) {
    console.warn('[GlobalMemory] deleteSqlUserByUid warning:', err);
  }
}

export async function deleteSqlUserByUidOrEmail(uid?: string, email?: string): Promise<void> {
  try {
    const cleanUid = String(uid || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (cleanUid) {
      await sqlDb.delete(users).where(eq(users.uid, cleanUid));
    }
    if (cleanEmail) {
      await sqlDb.delete(users).where(eq(users.email, cleanEmail));
    }
  } catch (err) {
    console.warn('[GlobalMemory] deleteSqlUserByUidOrEmail warning:', err);
  }
}

function hydrateSqlUserRow(r: any): any | null {
  if (!r || !r.uid || r.uid === 'kitest_root_admin' || String(r.uid).startsWith('incognito_')) {
    return null;
  }
  let parsed: any = null;
  try {
    if (r.profileJson && r.profileJson !== '{}') {
      parsed = JSON.parse(r.profileJson);
    }
  } catch {}
  const fallbackEmail = String(r.email || `${r.uid}@kitest.uz`).trim().toLowerCase();
  if (parsed && typeof parsed === 'object') {
    return {
      ...parsed,
      id: r.uid || parsed.id,
      email: (parsed.email || fallbackEmail).trim().toLowerCase(),
      username: parsed.username || r.username || fallbackEmail.split('@')[0],
      name: parsed.name || r.name || 'Foydalanuvchi',
      role: parsed.role || r.role || 'user',
      updatedAt:
        parsed.updatedAt ||
        (r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString()),
    };
  }
  return {
    id: r.uid,
    name: r.name || 'Foydalanuvchi',
    username: r.username || fallbackEmail.split('@')[0],
    email: fallbackEmail,
    password: 'sql_hydrated_account',
    role: r.role || 'user',
    rating: r.rating || 0,
    ratingTitle: 'Ishtirokchi',
    rank: 1,
    solvedCount: 0,
    submissionsCount: 0,
    totalScore: r.totalScore || 0,
    coins: r.coins || 0,
    stars: r.stars || 0,
    bio: r.bio || '',
    region: r.region || 'Toshkent shahri',
    district: r.district || 'Yunusobod tumani',
    institution: r.institution || 'KITEST Ishtirokchisi',
    avatarUrl: r.avatarUrl || '',
    followersUserIds: [],
    followingUserIds: [],
    purchasedCertificates: [],
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : new Date().toISOString(),
    isBanned: false,
  };
}

export async function loadAllUserSnapshotsFromSqlResult(): Promise<{ users: any[]; ok: boolean }> {
  try {
    const rows = await sqlDb.select().from(users);
    const hydrated: any[] = [];
    for (const r of rows) {
      const u = hydrateSqlUserRow(r);
      if (u) hydrated.push(u);
    }
    return { users: hydrated, ok: true };
  } catch (err) {
    console.warn('[GlobalMemory] loadAllUserSnapshotsFromSql warning:', err);
    return { users: [], ok: false };
  }
}

export async function loadAllUserSnapshotsFromSql(): Promise<any[]> {
  const res = await loadAllUserSnapshotsFromSqlResult();
  return res.users;
}

export async function upsertBook3dToSql(book: any): Promise<void> {
  if (!book || !book.id) return;
  try {
    const bookKey = String(book.id);
    const slug = String(book.slug || makeBookSlug(book.title, bookKey));
    book.slug = slug;
    const existing = await sqlDb
      .select({ id: books3d.id })
      .from(books3d)
      .where(eq(books3d.bookKey, bookKey))
      .limit(1);

    const payload = {
      bookKey,
      slug,
      title: String(book.title || 'KITEST 3D Kitob'),
      subject: String(book.subject || 'Umumiy fanlar'),
      authorName: String(book.authorName || 'Behruz Jumaqulov'),
      authorEmail: String(book.authorEmail || ''),
      coverColor: String(book.coverColor || 'from-sky-600 via-indigo-700 to-slate-900'),
      coverSubtitle: String(book.coverSubtitle || 'KITEST 3D DARSLIK'),
      description: String(book.description || ''),
      pagesJson: JSON.stringify(Array.isArray(book.pages) ? book.pages : []),
      viewsCount: Number(book.viewsCount) || 0,
      likesJson: JSON.stringify(Array.isArray(book.likesUserIds) ? book.likesUserIds : []),
      isPublic: book.isPublic !== false,
      updatedAt: new Date(),
    };

    if (existing.length > 0) {
      await sqlDb.update(books3d).set(payload).where(eq(books3d.id, existing[0].id));
    } else {
      await sqlDb.insert(books3d).values(payload);
    }
  } catch (err) {
    console.warn('[GlobalMemory] upsertBook3dToSql warning:', err);
  }
}

export async function deleteBook3dFromSql(bookKey: string): Promise<void> {
  if (!bookKey) return;
  try {
    await sqlDb.delete(books3d).where(eq(books3d.bookKey, String(bookKey)));
  } catch {}
}

export async function loadAllBooks3dFromSql(): Promise<any[]> {
  try {
    const rows = await sqlDb.select().from(books3d).orderBy(desc(books3d.id));
    return rows.map((r) => ({
      id: r.bookKey,
      slug: r.slug,
      title: r.title,
      subject: r.subject,
      authorName: r.authorName,
      authorEmail: r.authorEmail,
      coverColor: r.coverColor,
      coverSubtitle: r.coverSubtitle,
      description: r.description,
      pages: (() => {
        try {
          return JSON.parse(r.pagesJson || '[]');
        } catch {
          return [];
        }
      })(),
      viewsCount: r.viewsCount || 0,
      likesUserIds: (() => {
        try {
          return JSON.parse(r.likesJson || '[]');
        } catch {
          return [];
        }
      })(),
      isPublic: r.isPublic !== false,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    }));
  } catch (err) {
    console.warn('[GlobalMemory] loadAllBooks3dFromSql warning:', err);
    return [];
  }
}

export async function upsertVideoCourseToSql(course: any): Promise<void> {
  if (!course || !course.id) return;
  try {
    const courseKey = String(course.id);
    const existing = await sqlDb
      .select({ id: videoCourses.id })
      .from(videoCourses)
      .where(eq(videoCourses.courseKey, courseKey))
      .limit(1);

    const payload = {
      courseKey,
      title: String(course.title || 'KITEST Video Kurs'),
      subject: String(course.subject || 'Umumiy fanlar'),
      description: String(course.description || ''),
      authorId: String(course.authorId || 'admin'),
      authorName: String(course.authorName || 'KITEST Ustoz'),
      authorEmail: String(course.authorEmail || ''),
      authorAvatarUrl: String(course.authorAvatarUrl || ''),
      lessonsJson: JSON.stringify(Array.isArray(course.lessons) ? course.lessons : []),
      commentsJson: JSON.stringify(Array.isArray(course.comments) ? course.comments : []),
      enrolledUserIdsJson: JSON.stringify(Array.isArray(course.enrolledUserIds) ? course.enrolledUserIds : []),
      pendingUserIdsJson: JSON.stringify(Array.isArray(course.pendingEnrollmentUserIds) ? course.pendingEnrollmentUserIds : []),
      completedUserIdsJson: JSON.stringify(Array.isArray(course.completedUserIds) ? course.completedUserIds : []),
      attachedTestId: String(course.attachedTestId || ''),
      requiresApproval: Boolean(course.requiresApproval),
      viewsCount: Number(course.viewsCount) || 0,
      updatedAt: new Date(),
    };

    if (existing.length > 0) {
      await sqlDb.update(videoCourses).set(payload).where(eq(videoCourses.id, existing[0].id));
    } else {
      await sqlDb.insert(videoCourses).values(payload);
    }
  } catch (err) {
    console.warn('[GlobalMemory] upsertVideoCourseToSql warning:', err);
  }
}

export async function deleteVideoCourseFromSql(courseKey: string): Promise<void> {
  if (!courseKey) return;
  try {
    await sqlDb.delete(videoCourses).where(eq(videoCourses.courseKey, String(courseKey)));
  } catch {}
}

export async function loadAllVideoCoursesFromSql(): Promise<any[]> {
  try {
    const rows = await sqlDb.select().from(videoCourses).orderBy(desc(videoCourses.id));
    return rows.map((r) => ({
      id: r.courseKey,
      title: r.title,
      subject: r.subject,
      description: r.description,
      authorId: r.authorId,
      authorName: r.authorName,
      authorEmail: r.authorEmail,
      authorAvatarUrl: r.authorAvatarUrl || undefined,
      lessons: (() => {
        try {
          return JSON.parse(r.lessonsJson || '[]');
        } catch {
          return [];
        }
      })(),
      comments: (() => {
        try {
          return JSON.parse(r.commentsJson || '[]');
        } catch {
          return [];
        }
      })(),
      enrolledUserIds: (() => {
        try {
          return JSON.parse(r.enrolledUserIdsJson || '[]');
        } catch {
          return [];
        }
      })(),
      pendingEnrollmentUserIds: (() => {
        try {
          return JSON.parse(r.pendingUserIdsJson || '[]');
        } catch {
          return [];
        }
      })(),
      completedUserIds: (() => {
        try {
          return JSON.parse(r.completedUserIdsJson || '[]');
        } catch {
          return [];
        }
      })(),
      attachedTestId: r.attachedTestId || undefined,
      requiresApproval: Boolean(r.requiresApproval),
      viewsCount: r.viewsCount || 0,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    }));
  } catch (err) {
    console.warn('[GlobalMemory] loadAllVideoCoursesFromSql warning:', err);
    return [];
  }
}

export async function upsertKitestgramMessageToSql(msg: any): Promise<void> {
  if (!msg || !msg.id) return;
  try {
    const msgKey = String(msg.id);
    const existing = await sqlDb
      .select({ id: kitestgramMessages.id })
      .from(kitestgramMessages)
      .where(eq(kitestgramMessages.msgKey, msgKey))
      .limit(1);

    const payload = {
      msgKey,
      roomId: String(msg.roomId || 'global'),
      senderId: String(msg.senderId || 'user'),
      senderName: String(msg.senderName || 'Foydalanuvchi'),
      senderUsername: String(msg.senderUsername || 'user'),
      senderRole: String(msg.senderRole || 'user'),
      senderAvatarUrl: String(msg.senderAvatarUrl || ''),
      recipientId: String(msg.recipientId || ''),
      text: String(msg.text || ''),
      payloadJson: JSON.stringify(msg),
      isPinned: Boolean(msg.isPinned),
      isAi: Boolean(msg.isAi),
    };

    if (existing.length > 0) {
      await sqlDb.update(kitestgramMessages).set(payload).where(eq(kitestgramMessages.id, existing[0].id));
    } else {
      await sqlDb.insert(kitestgramMessages).values(payload);
    }
  } catch (err) {
    console.warn('[GlobalMemory] upsertKitestgramMessageToSql warning:', err);
  }
}

export async function deleteKitestgramMessageFromSql(msgKey: string): Promise<void> {
  if (!msgKey) return;
  try {
    await sqlDb.delete(kitestgramMessages).where(eq(kitestgramMessages.msgKey, String(msgKey)));
  } catch {}
}

export async function loadRecentKitestgramMessagesFromSql(limitCount = 300): Promise<any[]> {
  try {
    const rows = await sqlDb
      .select()
      .from(kitestgramMessages)
      .orderBy(desc(kitestgramMessages.id))
      .limit(limitCount);
    return rows
      .reverse()
      .map((r) => {
        try {
          return JSON.parse(r.payloadJson || '{}');
        } catch {
          return null;
        }
      })
      .filter((m) => m && m.id);
  } catch (err) {
    console.warn('[GlobalMemory] loadRecentKitestgramMessagesFromSql warning:', err);
    return [];
  }
}

export async function upsertPlatformTestToSql(test: any): Promise<void> {
  if (!test || !test.id) return;
  try {
    const testKey = String(test.id);
    const existing = await sqlDb
      .select({ id: platformTests.id })
      .from(platformTests)
      .where(eq(platformTests.testKey, testKey))
      .limit(1);

    const payload = {
      testKey,
      numericId: Number(test.numericId) || parseInt(testKey, 10) || 1,
      title: String(test.title || 'KITEST Test'),
      subject: String(test.subject || 'Umumiy fanlar'),
      difficulty: String(test.difficulty || "O'rta"),
      authorId: String(test.authorId || 'admin'),
      authorName: String(test.authorName || 'KITEST Muallifi'),
      authorEmail: String(test.authorEmail || ''),
      totalAttempts: Number(test.totalAttempts) || 0,
      passedAttempts: Number(test.passedAttempts) || 0,
      payloadJson: JSON.stringify(test),
      updatedAt: new Date(),
    };

    if (existing.length > 0) {
      await sqlDb.update(platformTests).set(payload).where(eq(platformTests.id, existing[0].id));
    } else {
      await sqlDb.insert(platformTests).values(payload);
    }
  } catch (err) {
    console.warn('[GlobalMemory] upsertPlatformTestToSql warning:', err);
  }
}

export async function deletePlatformTestFromSql(testKey: string): Promise<void> {
  if (!testKey) return;
  try {
    await sqlDb.delete(platformTests).where(eq(platformTests.testKey, String(testKey)));
  } catch {}
}

export async function loadAllPlatformTestsFromSql(): Promise<any[]> {
  try {
    const rows = await sqlDb
      .select()
      .from(platformTests)
      .orderBy(platformTests.numericId, platformTests.id);
    return rows
      .map((r) => {
        try {
          const parsed = JSON.parse(r.payloadJson || '{}');
          if (!parsed || !parsed.id) return null;
          return parsed;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch (err) {
    console.warn('[GlobalMemory] loadAllPlatformTestsFromSql warning:', err);
    return [];
  }
}

export async function upsertPlatformSubmissionToSql(submission: any): Promise<void> {
  if (!submission || !submission.id) return;
  try {
    const submissionKey = String(submission.id);
    const existing = await sqlDb
      .select({ id: platformSubmissions.id })
      .from(platformSubmissions)
      .where(eq(platformSubmissions.submissionKey, submissionKey))
      .limit(1);

    const payload = {
      submissionKey,
      testId: String(submission.testId || ''),
      userId: String(submission.userId || ''),
      username: String(submission.username || ''),
      verdict: String(submission.verdict || 'Accepted'),
      earnedPoints: Number(submission.earnedPoints) || 0,
      addedPoints: Number(submission.addedPoints) || 0,
      isFirstAttempt: Boolean(submission.isFirstAttempt),
      payloadJson: JSON.stringify(submission),
    };

    if (existing.length > 0) {
      await sqlDb
        .update(platformSubmissions)
        .set(payload)
        .where(eq(platformSubmissions.id, existing[0].id));
    } else {
      await sqlDb.insert(platformSubmissions).values(payload);
    }
  } catch (err) {
    console.warn('[GlobalMemory] upsertPlatformSubmissionToSql warning:', err);
  }
}

export async function loadAllPlatformSubmissionsFromSql(limitCount = 1500): Promise<any[]> {
  try {
    const rows = await sqlDb
      .select()
      .from(platformSubmissions)
      .orderBy(desc(platformSubmissions.id))
      .limit(limitCount);
    return rows
      .map((r) => {
        try {
          const parsed = JSON.parse(r.payloadJson || '{}');
          return parsed && parsed.id ? parsed : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch (err) {
    console.warn('[GlobalMemory] loadAllPlatformSubmissionsFromSql warning:', err);
    return [];
  }
}

export async function upsertPlatformNotificationToSql(notif: any): Promise<void> {
  if (!notif || !notif.id) return;
  try {
    const notifKey = String(notif.id);
    const existing = await sqlDb
      .select({ id: platformNotifications.id })
      .from(platformNotifications)
      .where(eq(platformNotifications.notifKey, notifKey))
      .limit(1);

    const payload = {
      notifKey,
      userId: String(notif.userId || 'all'),
      title: String(notif.title || 'Bildirishnoma'),
      text: String(notif.text || ''),
      icon: String(notif.icon || '🔔'),
      tab: String(notif.tab || 'home'),
      linkUrl: String(notif.linkUrl || ''),
      readByJson: JSON.stringify(Array.isArray(notif.readBy) ? notif.readBy : []),
    };

    if (existing.length > 0) {
      await sqlDb
        .update(platformNotifications)
        .set(payload)
        .where(eq(platformNotifications.id, existing[0].id));
    } else {
      await sqlDb.insert(platformNotifications).values(payload);
    }
  } catch (err) {
    console.warn('[GlobalMemory] upsertPlatformNotificationToSql warning:', err);
  }
}

export async function loadRecentPlatformNotificationsFromSql(limitCount = 200): Promise<any[]> {
  try {
    const rows = await sqlDb
      .select()
      .from(platformNotifications)
      .orderBy(desc(platformNotifications.id))
      .limit(limitCount);
    return rows.map((r) => ({
      id: r.notifKey,
      userId: r.userId && r.userId !== 'all' ? r.userId : undefined,
      title: r.title,
      text: r.text,
      icon: r.icon || '🔔',
      tab: r.tab || 'home',
      linkUrl: r.linkUrl || undefined,
      readBy: (() => {
        try {
          return JSON.parse(r.readByJson || '[]');
        } catch {
          return [];
        }
      })(),
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
    }));
  } catch (err) {
    console.warn('[GlobalMemory] loadRecentPlatformNotificationsFromSql warning:', err);
    return [];
  }
}
