import crypto from 'crypto';
import { and, asc, cosineDistance, desc, eq, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiConversations,
  aiMessages,
  knowledgeChunks,
  knowledgeDocuments,
  learningProgress,
  userMemories,
  users,
} from './schema.ts';

export async function resolveSqlUserRecord(params: {
  uid: string;
  email: string;
  name?: string;
  username?: string;
  role?: string;
  avatarUrl?: string;
}) {
  try {
    const cleanUid = String(params.uid).trim();
    const cleanEmail = String(params.email || `${cleanUid}@kitest.uz`)
      .trim()
      .toLowerCase();

    const existingByUid = await db
      .select()
      .from(users)
      .where(eq(users.uid, cleanUid))
      .limit(1);

    const existing =
      existingByUid[0]
        ? existingByUid
        : await db
            .select()
            .from(users)
            .where(eq(users.email, cleanEmail))
            .limit(1);

    if (existing[0]) {
      const updated = await db
        .update(users)
        .set({
          email: cleanEmail || existing[0].email,
          ...(params.name ? { name: params.name } : {}),
          ...(params.role ? { role: params.role } : {}),
          ...(params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return updated[0];
    }

    const baseUsername =
      (params.username || cleanEmail.split('@')[0] || 'user')
        .replace(/[^a-z0-9_]/gi, '_')
        .toLowerCase() || 'user';

    let finalUsername = baseUsername;
    const collision = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, finalUsername))
      .limit(1);
    if (collision[0]) {
      finalUsername = `${baseUsername.slice(0, 40)}_${cleanUid.replace(/[^a-z0-9]/gi, '').slice(-5) || Date.now().toString().slice(-4)}`;
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: cleanUid,
        email: cleanEmail || `${cleanUid}@kitest.uz`,
        name: params.name || cleanEmail.split('@')[0] || 'Foydalanuvchi',
        username: finalUsername,
        role: params.role || 'user',
        avatarUrl: params.avatarUrl || '',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail || `${cleanUid}@kitest.uz`,
          updatedAt: new Date(),
        },
      })
      .returning();

    return inserted[0];
  } catch (error) {
    console.error('resolveSqlUserRecord error:', error);
    throw new Error('Foydalanuvchi bazasini sinxronlashda xatolik yuz berdi.', {
      cause: error,
    });
  }
}

export async function updateUserAcademicGoals(
  sqlUserId: number,
  data: {
    gradeLevel?: string;
    dailyGoalTarget?: number;
    dailyGoalProgress?: number;
    streakDays?: number;
  }
) {
  try {
    const result = await db
      .update(users)
      .set({
        ...(data.gradeLevel !== undefined ? { gradeLevel: data.gradeLevel } : {}),
        ...(data.dailyGoalTarget !== undefined
          ? { dailyGoalTarget: Math.max(1, Math.min(20, data.dailyGoalTarget)) }
          : {}),
        ...(data.dailyGoalProgress !== undefined
          ? { dailyGoalProgress: Math.max(0, data.dailyGoalProgress) }
          : {}),
        ...(data.streakDays !== undefined ? { streakDays: Math.max(0, data.streakDays) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, sqlUserId))
      .returning();
    return result[0] || null;
  } catch (error) {
    console.error('updateUserAcademicGoals error:', error);
    throw new Error("Kunlik maqsadni yangilashda xatolik yuz berdi.", { cause: error });
  }
}

export async function listConversationsForUser(sqlUserId: number) {
  try {
    return await db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.userId, sqlUserId))
      .orderBy(desc(aiConversations.updatedAt), desc(aiConversations.id));
  } catch (error) {
    console.error('listConversationsForUser error:', error);
    throw new Error('Suhbatlar tarixini yuklashda xatolik yuz berdi.', { cause: error });
  }
}

export async function getConversationForUser(sqlUserId: number, conversationId: number) {
  try {
    const rows = await db
      .select()
      .from(aiConversations)
      .where(
        and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, sqlUserId))
      )
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('getConversationForUser error:', error);
    throw new Error('Suhbatni olishda xatolik yuz berdi.', { cause: error });
  }
}

export async function createConversationForUser(
  sqlUserId: number,
  title = 'Yangi suhbat',
  activeTask = ''
) {
  try {
    const rows = await db
      .insert(aiConversations)
      .values({
        userId: sqlUserId,
        title: title.slice(0, 120) || 'Yangi suhbat',
        activeTask: activeTask.slice(0, 300),
      })
      .returning();
    return rows[0];
  } catch (error) {
    console.error('createConversationForUser error:', error);
    throw new Error('Yangi suhbat yaratishda xatolik yuz berdi.', { cause: error });
  }
}

export async function updateConversationForUser(
  sqlUserId: number,
  conversationId: number,
  data: { title?: string; activeTask?: string; summary?: string }
) {
  try {
    const rows = await db
      .update(aiConversations)
      .set({
        ...(data.title !== undefined ? { title: data.title.slice(0, 120) } : {}),
        ...(data.activeTask !== undefined
          ? { activeTask: data.activeTask.slice(0, 300) }
          : {}),
        ...(data.summary !== undefined ? { summary: data.summary } : {}),
        updatedAt: new Date(),
      })
      .where(
        and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, sqlUserId))
      )
      .returning();
    return rows[0] || null;
  } catch (error) {
    console.error('updateConversationForUser error:', error);
    throw new Error('Suhbatni yangilashda xatolik yuz berdi.', { cause: error });
  }
}

export async function deleteConversationForUser(
  sqlUserId: number,
  conversationId: number
) {
  try {
    const rows = await db
      .delete(aiConversations)
      .where(
        and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, sqlUserId))
      )
      .returning();
    return rows[0] || null;
  } catch (error) {
    console.error('deleteConversationForUser error:', error);
    throw new Error("Suhbatni o'chirishda xatolik yuz berdi.", { cause: error });
  }
}

export async function getMessagesForConversation(
  sqlUserId: number,
  conversationId: number
) {
  try {
    return await db
      .select()
      .from(aiMessages)
      .where(
        and(
          eq(aiMessages.conversationId, conversationId),
          eq(aiMessages.userId, sqlUserId)
        )
      )
      .orderBy(asc(aiMessages.id));
  } catch (error) {
    console.error('getMessagesForConversation error:', error);
    throw new Error('Xabarlarni yuklashda xatolik yuz berdi.', { cause: error });
  }
}

export async function appendMessageToConversation(
  sqlUserId: number,
  conversationId: number,
  data: {
    role: 'user' | 'model';
    content: string;
    attachmentName?: string;
    attachmentMime?: string;
    sourcesJson?: string;
    clientMutationId?: string;
  }
) {
  try {
    if (data.clientMutationId) {
      const existing = await db
        .select()
        .from(aiMessages)
        .where(
          and(
            eq(aiMessages.userId, sqlUserId),
            eq(aiMessages.conversationId, conversationId),
            eq(aiMessages.clientMutationId, data.clientMutationId)
          )
        )
        .limit(1);
      if (existing[0]) {
        return existing[0];
      }
    }

    const contentHash = crypto
      .createHash('sha256')
      .update(String(data.content || ''))
      .digest('hex');

    const rows = await db
      .insert(aiMessages)
      .values({
        userId: sqlUserId,
        conversationId,
        role: data.role,
        content: data.content,
        attachmentName: data.attachmentName || '',
        attachmentMime: data.attachmentMime || '',
        sourcesJson: data.sourcesJson || '[]',
        contentHash,
        clientMutationId: data.clientMutationId || '',
      })
      .returning();

    await db
      .update(aiConversations)
      .set({ updatedAt: new Date() })
      .where(eq(aiConversations.id, conversationId));

    return rows[0];
  } catch (error) {
    console.error('appendMessageToConversation error:', error);
    throw new Error('Xabarni bazaga saqlashda xatolik yuz berdi.', { cause: error });
  }
}

export async function truncateMessagesAfterId(
  sqlUserId: number,
  conversationId: number,
  fromMessageIdInclusive: number
) {
  try {
    await db
      .delete(aiMessages)
      .where(
        and(
          eq(aiMessages.userId, sqlUserId),
          eq(aiMessages.conversationId, conversationId),
          sql`${aiMessages.id} >= ${fromMessageIdInclusive}`
        )
      );
  } catch (error) {
    console.error('truncateMessagesAfterId error:', error);
    throw new Error('Xabarlarni qayta yaratishda xatolik yuz berdi.', { cause: error });
  }
}

export async function listMemoriesForUser(sqlUserId: number) {
  try {
    return await db
      .select()
      .from(userMemories)
      .where(eq(userMemories.userId, sqlUserId))
      .orderBy(desc(userMemories.updatedAt), desc(userMemories.id));
  } catch (error) {
    console.error('listMemoriesForUser error:', error);
    throw new Error('Xotira yozuvlarini yuklashda xatolik yuz berdi.', { cause: error });
  }
}

export async function getEnabledMemoriesForUser(sqlUserId: number) {
  try {
    return await db
      .select()
      .from(userMemories)
      .where(
        and(eq(userMemories.userId, sqlUserId), eq(userMemories.isEnabled, true))
      )
      .orderBy(desc(userMemories.updatedAt));
  } catch (error) {
    console.error('getEnabledMemoriesForUser error:', error);
    throw new Error('Faol xotiralarni olishda xatolik yuz berdi.', { cause: error });
  }
}

export async function createMemoryForUser(
  sqlUserId: number,
  data: {
    category: string;
    title: string;
    content: string;
    isEnabled?: boolean;
    source?: string;
    conversationId?: number | null;
  }
) {
  try {
    const rows = await db
      .insert(userMemories)
      .values({
        userId: sqlUserId,
        category: data.category || 'goal',
        title: data.title.trim().slice(0, 140),
        content: data.content.trim().slice(0, 1500),
        isEnabled: data.isEnabled !== false,
        source: data.source || 'user',
        conversationId: data.conversationId ?? null,
      })
      .returning();
    return rows[0];
  } catch (error) {
    console.error('createMemoryForUser error:', error);
    throw new Error('Xotira yozuvini saqlashda xatolik yuz berdi.', { cause: error });
  }
}

export async function updateMemoryForUser(
  sqlUserId: number,
  memoryId: number,
  data: {
    category?: string;
    title?: string;
    content?: string;
    isEnabled?: boolean;
  }
) {
  try {
    const rows = await db
      .update(userMemories)
      .set({
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.title !== undefined ? { title: data.title.trim().slice(0, 140) } : {}),
        ...(data.content !== undefined ? { content: data.content.trim().slice(0, 1500) } : {}),
        ...(data.isEnabled !== undefined ? { isEnabled: Boolean(data.isEnabled) } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(userMemories.id, memoryId), eq(userMemories.userId, sqlUserId)))
      .returning();
    return rows[0] || null;
  } catch (error) {
    console.error('updateMemoryForUser error:', error);
    throw new Error('Xotirani yangilashda xatolik yuz berdi.', { cause: error });
  }
}

export async function deleteMemoryForUser(sqlUserId: number, memoryId: number) {
  try {
    const rows = await db
      .delete(userMemories)
      .where(and(eq(userMemories.id, memoryId), eq(userMemories.userId, sqlUserId)))
      .returning();
    return rows[0] || null;
  } catch (error) {
    console.error('deleteMemoryForUser error:', error);
    throw new Error("Xotirani o'chirishda xatolik yuz berdi.", { cause: error });
  }
}

export async function createKnowledgeDocumentWithChunks(params: {
  uploadedByUserId: number;
  title: string;
  fileName: string;
  fileType: string;
  subject: string;
  grade: string;
  description: string;
  isGlobal: boolean;
  totalChars: number;
  chunks: Array<{
    chunkIndex: number;
    sectionTitle: string;
    content: string;
    embedding: number[];
  }>;
}) {
  try {
    const insertedDoc = await db
      .insert(knowledgeDocuments)
      .values({
        uploadedByUserId: params.uploadedByUserId,
        title: params.title,
        fileName: params.fileName,
        fileType: params.fileType,
        subject: params.subject || 'Umumiy',
        grade: params.grade || 'Barcha sinflar',
        description: params.description || '',
        chunkCount: params.chunks.length,
        totalChars: params.totalChars,
        isGlobal: params.isGlobal,
      })
      .returning();

    const doc = insertedDoc[0];

    if (params.chunks.length > 0) {
      await db.insert(knowledgeChunks).values(
        params.chunks.map((c) => ({
          documentId: doc.id,
          chunkIndex: c.chunkIndex,
          sectionTitle: c.sectionTitle,
          content: c.content,
          embedding: c.embedding,
        }))
      );
    }

    return doc;
  } catch (error) {
    console.error('createKnowledgeDocumentWithChunks error:', error);
    throw new Error('Hujjatni bilimlar bazasiga saqlashda xatolik yuz berdi.', {
      cause: error,
    });
  }
}

export async function listKnowledgeDocumentsForCaller(
  sqlUserId?: number | null,
  isAdmin = false
) {
  try {
    if (isAdmin) {
      return await db
        .select()
        .from(knowledgeDocuments)
        .orderBy(desc(knowledgeDocuments.createdAt), desc(knowledgeDocuments.id));
    }

    if (sqlUserId) {
      return await db
        .select()
        .from(knowledgeDocuments)
        .where(
          or(
            eq(knowledgeDocuments.isGlobal, true),
            eq(knowledgeDocuments.uploadedByUserId, sqlUserId)
          )
        )
        .orderBy(desc(knowledgeDocuments.createdAt), desc(knowledgeDocuments.id));
    }

    return await db
      .select()
      .from(knowledgeDocuments)
      .where(eq(knowledgeDocuments.isGlobal, true))
      .orderBy(desc(knowledgeDocuments.createdAt), desc(knowledgeDocuments.id));
  } catch (error) {
    console.error('listKnowledgeDocumentsForCaller error:', error);
    throw new Error("Bilimlar bazasi hujjatlarini olishda xatolik.", { cause: error });
  }
}

export async function deleteKnowledgeDocumentById(
  docId: number,
  sqlUserId: number,
  isAdmin: boolean
) {
  try {
    const condition = isAdmin
      ? eq(knowledgeDocuments.id, docId)
      : and(
          eq(knowledgeDocuments.id, docId),
          eq(knowledgeDocuments.uploadedByUserId, sqlUserId)
        );
    const rows = await db
      .delete(knowledgeDocuments)
      .where(condition)
      .returning();
    return rows[0] || null;
  } catch (error) {
    console.error('deleteKnowledgeDocumentById error:', error);
    throw new Error("Hujjatni o'chirishda xatolik yuz berdi.", { cause: error });
  }
}

export interface RetrievedKnowledgeSource {
  documentId: number;
  documentTitle: string;
  fileName: string;
  subject: string;
  sectionTitle: string;
  snippet: string;
  similarity: number;
}

export async function searchKnowledgeChunksSemantic(params: {
  queryEmbedding: number[];
  subjectFilter?: string;
  topK?: number;
  sqlUserId?: number | null;
}): Promise<RetrievedKnowledgeSource[]> {
  try {
    const limitK = Math.max(1, Math.min(8, params.topK || 4));
    const similarityExpr = sql<number>`1 - (${cosineDistance(
      knowledgeChunks.embedding,
      params.queryEmbedding
    )})`;

    const visibilityClause = params.sqlUserId
      ? or(
          eq(knowledgeDocuments.isGlobal, true),
          eq(knowledgeDocuments.uploadedByUserId, params.sqlUserId)
        )
      : eq(knowledgeDocuments.isGlobal, true);

    const whereClause =
      params.subjectFilter &&
      params.subjectFilter !== 'all' &&
      params.subjectFilter !== 'Umumiy'
        ? and(visibilityClause, eq(knowledgeDocuments.subject, params.subjectFilter))
        : visibilityClause;

    const rows = await db
      .select({
        documentId: knowledgeDocuments.id,
        documentTitle: knowledgeDocuments.title,
        fileName: knowledgeDocuments.fileName,
        subject: knowledgeDocuments.subject,
        sectionTitle: knowledgeChunks.sectionTitle,
        content: knowledgeChunks.content,
        similarity: similarityExpr,
      })
      .from(knowledgeChunks)
      .innerJoin(
        knowledgeDocuments,
        eq(knowledgeChunks.documentId, knowledgeDocuments.id)
      )
      .where(whereClause)
      .orderBy(desc(similarityExpr))
      .limit(limitK);

    return rows
      .filter((r) => Number(r.similarity) >= 0.42)
      .map((r) => ({
        documentId: r.documentId,
        documentTitle: r.documentTitle,
        fileName: r.fileName,
        subject: r.subject,
        sectionTitle: r.sectionTitle,
        snippet: r.content,
        similarity: Math.round(Number(r.similarity) * 100) / 100,
      }));
  } catch (error) {
    console.error('searchKnowledgeChunksSemantic error:', error);
    return [];
  }
}

export async function recordLearningActivity(
  sqlUserId: number,
  data: {
    itemType: string;
    itemId: string;
    subject?: string;
    title: string;
    score?: number;
    maxScore?: number;
    completed?: boolean;
    detailsJson?: string;
  }
) {
  try {
    const rows = await db
      .insert(learningProgress)
      .values({
        userId: sqlUserId,
        itemType: data.itemType,
        itemId: data.itemId,
        subject: data.subject || 'Umumiy',
        title: data.title,
        score: data.score ?? 0,
        maxScore: data.maxScore ?? 100,
        completed: data.completed !== false,
        detailsJson: data.detailsJson || '{}',
      })
      .returning();

    if (data.completed !== false) {
      await db
        .update(users)
        .set({
          dailyGoalProgress: sql`${users.dailyGoalProgress} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(users.id, sqlUserId));
    }

    return rows[0];
  } catch (error) {
    console.error('recordLearningActivity error:', error);
    throw new Error("O'quv faoliyatini saqlashda xatolik yuz berdi.", { cause: error });
  }
}

export async function getLearningProgressForUser(sqlUserId: number) {
  try {
    return await db
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.userId, sqlUserId))
      .orderBy(desc(learningProgress.createdAt), desc(learningProgress.id))
      .limit(100);
  } catch (error) {
    console.error('getLearningProgressForUser error:', error);
    throw new Error("O'quv statistikasi bazasini yuklashda xatolik yuz berdi.", {
      cause: error,
    });
  }
}
