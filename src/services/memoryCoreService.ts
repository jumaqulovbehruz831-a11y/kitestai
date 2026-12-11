import crypto from 'crypto';
import JSZip from 'jszip';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { and, cosineDistance, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { db as sqlDb } from '../db/index.ts';
import {
  aiConversations,
  aiMessages,
  aiProjects,
  learningProgress,
  memoryBackups,
  memoryLinks,
  memoryNodes,
  projectFiles,
  projectVersions,
  uploadedFiles,
  userMemories,
} from '../db/schema.ts';
import {
  extractDocumentTextFromBase64,
  generateEmbeddingVector,
} from './ragService.ts';
import { resilientGenerateContent } from './geminiResilientService.ts';

export type MemoryNodeType =
  | 'conversation'
  | 'message'
  | 'file'
  | 'project'
  | 'version'
  | 'memory'
  | 'fact'
  | 'decision'
  | 'research'
  | 'task'
  | 'learning'
  | 'generated';

export interface MemoryBackendStatus {
  activeEngine: 'supabase' | 'cloudsql';
  supabaseConfigured: boolean;
  supabaseReachable: boolean;
  supabaseUrlMasked: string;
  supabaseBucket: string;
  supabaseError?: string;
  checkedAt: string;
}

export interface RetrievedMemoryContextItem {
  sourceType: 'memory' | 'conversation' | 'node' | 'file' | 'project';
  refId: string;
  title: string;
  category: string;
  snippet: string;
  timestamp: string;
  score: number;
  isPinned?: boolean;
}

export interface InfiniteMemoryRetrievalResult {
  memories: RetrievedMemoryContextItem[];
  conversationSnippets: RetrievedMemoryContextItem[];
  knowledgeNodes: RetrievedMemoryContextItem[];
  fileMatches: RetrievedMemoryContextItem[];
  projectMatches: RetrievedMemoryContextItem[];
  totalMatched: number;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

let cachedSupabaseStatus: { status: MemoryBackendStatus; expiresAt: number } | null = null;

function getSupabaseConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const bucket = String(process.env.SUPABASE_STORAGE_BUCKET || 'kitest-memory-core').trim() || 'kitest-memory-core';
  return { url, serviceKey, bucket };
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, serviceKey } = getSupabaseConfig();
  if (!url || !serviceKey) return null;
  try {
    return createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  } catch {
    return null;
  }
}

export async function getMemoryBackendStatus(forceRefresh = false): Promise<MemoryBackendStatus> {
  if (!forceRefresh && cachedSupabaseStatus && Date.now() < cachedSupabaseStatus.expiresAt) {
    return cachedSupabaseStatus.status;
  }

  const { url, serviceKey, bucket } = getSupabaseConfig();
  let maskedUrl = '';
  if (url) {
    try {
      const parsed = new URL(url);
      maskedUrl = `${parsed.protocol}//${parsed.host}`;
    } catch {
      maskedUrl = 'invalid-url';
    }
  }

  if (!url || !serviceKey) {
    const status: MemoryBackendStatus = {
      activeEngine: 'cloudsql',
      supabaseConfigured: false,
      supabaseReachable: false,
      supabaseUrlMasked: '',
      supabaseBucket: bucket,
      checkedAt: new Date().toISOString(),
    };
    cachedSupabaseStatus = { status, expiresAt: Date.now() + 20_000 };
    return status;
  }

  const client = getSupabaseAdminClient();
  if (!client) {
    const status: MemoryBackendStatus = {
      activeEngine: 'cloudsql',
      supabaseConfigured: true,
      supabaseReachable: false,
      supabaseUrlMasked: maskedUrl,
      supabaseBucket: bucket,
      supabaseError: 'Supabase client yaratib bo‘lmadi.',
      checkedAt: new Date().toISOString(),
    };
    cachedSupabaseStatus = { status, expiresAt: Date.now() + 20_000 };
    return status;
  }

  try {
    const { error } = await client.from('memory_nodes').select('id').limit(1);
    if (error && !error.message.toLowerCase().includes('does not exist')) {
      const status: MemoryBackendStatus = {
        activeEngine: 'cloudsql',
        supabaseConfigured: true,
        supabaseReachable: false,
        supabaseUrlMasked: maskedUrl,
        supabaseBucket: bucket,
        supabaseError: error.message,
        checkedAt: new Date().toISOString(),
      };
      cachedSupabaseStatus = { status, expiresAt: Date.now() + 20_000 };
      return status;
    }

    const status: MemoryBackendStatus = {
      activeEngine: 'supabase',
      supabaseConfigured: true,
      supabaseReachable: true,
      supabaseUrlMasked: maskedUrl,
      supabaseBucket: bucket,
      checkedAt: new Date().toISOString(),
    };
    cachedSupabaseStatus = { status, expiresAt: Date.now() + 30_000 };
    return status;
  } catch (err: any) {
    const status: MemoryBackendStatus = {
      activeEngine: 'cloudsql',
      supabaseConfigured: true,
      supabaseReachable: false,
      supabaseUrlMasked: maskedUrl,
      supabaseBucket: bucket,
      supabaseError: err?.message || 'Supabase ulanish xatoligi',
      checkedAt: new Date().toISOString(),
    };
    cachedSupabaseStatus = { status, expiresAt: Date.now() + 20_000 };
    return status;
  }
}

async function mirrorMemoryNodeToSupabase(payload: {
  nodeKey: string;
  appUserId: string;
  nodeType: string;
  title: string;
  summary: string;
  content: string;
  tagsJson: string;
  metadataJson: string;
  sourceRefType: string;
  sourceRefId: string;
  contentHash: string;
  importance: number;
  isPinned: boolean;
  embedding?: number[] | null;
}) {
  const sb = getSupabaseAdminClient();
  if (!sb) return false;
  try {
    const { error } = await sb.from('memory_nodes').upsert(
      {
        node_key: payload.nodeKey,
        app_user_id: payload.appUserId,
        node_type: payload.nodeType,
        title: payload.title,
        summary: payload.summary,
        content: payload.content,
        tags_json: payload.tagsJson,
        metadata_json: payload.metadataJson,
        source_ref_type: payload.sourceRefType,
        source_ref_id: payload.sourceRefId,
        content_hash: payload.contentHash,
        importance: payload.importance,
        is_pinned: payload.isPinned,
        embedding: payload.embedding || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'node_key' }
    );
    return !error;
  } catch {
    return false;
  }
}

async function uploadFileToSupabaseStorage(params: {
  appUserId: string;
  fileKey: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
}): Promise<{ uploaded: boolean; storagePath: string }> {
  const sb = getSupabaseAdminClient();
  const { bucket } = getSupabaseConfig();
  if (!sb) return { uploaded: false, storagePath: '' };
  try {
    const raw = params.base64Data.includes(',')
      ? params.base64Data.split(',')[1]
      : params.base64Data;
    const buffer = Buffer.from(raw, 'base64');
    const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${params.appUserId}/${params.fileKey}_${safeName}`;
    const { error } = await sb.storage
      .from(bucket)
      .upload(storagePath, buffer, {
        contentType: params.mimeType || 'application/octet-stream',
        upsert: true,
      });
    if (error) {
      return { uploaded: false, storagePath: '' };
    }
    return { uploaded: true, storagePath };
  } catch {
    return { uploaded: false, storagePath: '' };
  }
}

export async function indexMemoryNode(params: {
  sqlUserId: number;
  appUserId: string;
  nodeType: MemoryNodeType;
  title: string;
  summary?: string;
  content: string;
  tags?: string[];
  metadata?: Record<string, any>;
  sourceRefType?: string;
  sourceRefId?: string;
  clientMutationId?: string;
  importance?: number;
  isPinned?: boolean;
  relatedNodeId?: number;
  relationType?: string;
  aiClient?: GoogleGenAI | null;
}) {
  const cleanTitle = String(params.title || 'Xotira yozuvi').trim().slice(0, 180);
  const cleanContent = String(params.content || '').trim();
  if (!cleanContent && !cleanTitle) return null;

  const cleanSummary = String(
    params.summary || cleanContent.slice(0, 260)
  ).trim();
  const contentHash = sha256Hex(`${params.nodeType}::${cleanTitle}::${cleanContent}`);

  // Idempotency check via clientMutationId
  if (params.clientMutationId) {
    const byMutation = await sqlDb
      .select()
      .from(memoryNodes)
      .where(
        and(
          eq(memoryNodes.userId, params.sqlUserId),
          eq(memoryNodes.clientMutationId, params.clientMutationId)
        )
      )
      .limit(1);
    if (byMutation[0]) {
      return { node: byMutation[0], deduplicated: true };
    }
  }

  // Duplicate check via SHA-256 contentHash for exact same nodeType
  const byHash = await sqlDb
    .select()
    .from(memoryNodes)
    .where(
      and(
        eq(memoryNodes.userId, params.sqlUserId),
        eq(memoryNodes.contentHash, contentHash),
        eq(memoryNodes.nodeType, params.nodeType)
      )
    )
    .limit(1);

  if (byHash[0]) {
    const [touched] = await sqlDb
      .update(memoryNodes)
      .set({ updatedAt: new Date() })
      .where(eq(memoryNodes.id, byHash[0].id))
      .returning();
    return { node: touched, deduplicated: true };
  }

  let embedding: number[] | null = null;
  if (params.aiClient) {
    try {
      embedding = await generateEmbeddingVector(
        params.aiClient,
        `[${params.nodeType}] ${cleanTitle}\n${cleanContent.slice(0, 4000)}`
      );
    } catch {
      embedding = null;
    }
  }

  const backend = await getMemoryBackendStatus();
  const syncTarget = backend.activeEngine === 'supabase' ? 'supabase' : 'cloudsql';
  const nodeKey = `mnode_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const tagsJson = JSON.stringify((params.tags || []).slice(0, 16));
  const metadataJson = JSON.stringify(params.metadata || {});

  const [inserted] = await sqlDb
    .insert(memoryNodes)
    .values({
      nodeKey,
      userId: params.sqlUserId,
      appUserId: params.appUserId,
      nodeType: params.nodeType,
      title: cleanTitle,
      summary: cleanSummary,
      content: cleanContent.slice(0, 40000),
      tagsJson,
      metadataJson,
      sourceRefType: String(params.sourceRefType || ''),
      sourceRefId: String(params.sourceRefId || ''),
      contentHash,
      clientMutationId: String(params.clientMutationId || ''),
      embedding,
      importance: Math.max(1, Math.min(10, Number(params.importance) || 5)),
      isPinned: Boolean(params.isPinned),
      isArchived: false,
      syncTarget,
    })
    .returning();

  if (params.relatedNodeId && inserted) {
    await sqlDb
      .insert(memoryLinks)
      .values({
        userId: params.sqlUserId,
        fromNodeId: inserted.id,
        toNodeId: params.relatedNodeId,
        relationType: params.relationType || 'related_to',
        weight: 1,
      })
      .catch(() => {});
  }

  if (backend.activeEngine === 'supabase') {
    await mirrorMemoryNodeToSupabase({
      nodeKey,
      appUserId: params.appUserId,
      nodeType: params.nodeType,
      title: cleanTitle,
      summary: cleanSummary,
      content: cleanContent.slice(0, 40000),
      tagsJson,
      metadataJson,
      sourceRefType: String(params.sourceRefType || ''),
      sourceRefId: String(params.sourceRefId || ''),
      contentHash,
      importance: inserted.importance,
      isPinned: inserted.isPinned,
      embedding,
    });
  }

  return { node: inserted, deduplicated: false };
}

export async function saveUserMemoryWithEmbedding(params: {
  sqlUserId: number;
  appUserId: string;
  category: string;
  title: string;
  content: string;
  importance?: number;
  isPinned?: boolean;
  isEnabled?: boolean;
  source?: string;
  conversationId?: number | null;
  projectKey?: string;
  sourceMessageId?: number | null;
  aiClient?: GoogleGenAI | null;
}) {
  const cleanTitle = String(params.title || '').trim().slice(0, 140);
  const cleanContent = String(params.content || '').trim().slice(0, 2000);
  const contentHash = sha256Hex(`${params.category}::${cleanTitle}::${cleanContent}`);

  let embedding: number[] | null = null;
  if (params.aiClient) {
    try {
      embedding = await generateEmbeddingVector(
        params.aiClient,
        `[${params.category}] ${cleanTitle}: ${cleanContent}`
      );
    } catch {
      embedding = null;
    }
  }

  // Deduplicate by exact hash or matching title
  const existing = await sqlDb
    .select()
    .from(userMemories)
    .where(eq(userMemories.userId, params.sqlUserId));

  const dup = existing.find(
    (m) =>
      (m.contentHash && m.contentHash === contentHash) ||
      m.title.trim().toLowerCase() === cleanTitle.toLowerCase()
  );

  let savedRow;
  if (dup) {
    const [updated] = await sqlDb
      .update(userMemories)
      .set({
        category: params.category || dup.category,
        content: cleanContent || dup.content,
        contentHash,
        importance: params.importance ?? dup.importance,
        isPinned: params.isPinned !== undefined ? params.isPinned : dup.isPinned,
        isEnabled: params.isEnabled !== undefined ? params.isEnabled : true,
        ...(embedding ? { embedding } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(userMemories.id, dup.id), eq(userMemories.userId, params.sqlUserId)))
      .returning();
    savedRow = updated;
  } else {
    const [inserted] = await sqlDb
      .insert(userMemories)
      .values({
        userId: params.sqlUserId,
        category: params.category || 'fact',
        title: cleanTitle,
        content: cleanContent,
        isEnabled: params.isEnabled !== false,
        source: params.source || 'user',
        conversationId: params.conversationId ?? null,
        embedding,
        importance: Math.max(1, Math.min(10, Number(params.importance) || 6)),
        isPinned: Boolean(params.isPinned),
        contentHash,
        projectKey: String(params.projectKey || ''),
        sourceMessageId: params.sourceMessageId ?? null,
      })
      .returning();
    savedRow = inserted;
  }

  // Also index into unified memory_nodes graph
  await indexMemoryNode({
    sqlUserId: params.sqlUserId,
    appUserId: params.appUserId,
    nodeType: 'memory',
    title: cleanTitle,
    content: cleanContent,
    tags: [params.category || 'fact'],
    metadata: { memoryId: savedRow.id, category: savedRow.category },
    sourceRefType: 'user_memory',
    sourceRefId: String(savedRow.id),
    importance: savedRow.importance,
    isPinned: savedRow.isPinned,
    aiClient: params.aiClient,
  }).catch(() => {});

  return savedRow;
}

export async function retrieveInfiniteMemoryContext(params: {
  sqlUserId: number;
  appUserId: string;
  query: string;
  aiClient?: GoogleGenAI | null;
  limitPerType?: number;
}): Promise<InfiniteMemoryRetrievalResult> {
  const q = String(params.query || '').trim();
  const limitK = Math.max(2, Math.min(12, params.limitPerType || 6));

  let queryEmbedding: number[] | null = null;
  if (params.aiClient && q.length >= 2) {
    try {
      queryEmbedding = await generateEmbeddingVector(params.aiClient, q);
    } catch {
      queryEmbedding = null;
    }
  }

  const tokens = q
    .toLowerCase()
    .split(/[^a-zA-Z0-9а-яА-ЯўқғҳЎҚҒҲ_]+/)
    .filter((t) => t.length >= 3)
    .slice(0, 5);

  const scoreByTokens = (text: string): number => {
    if (!q) return 0.3;
    const lower = text.toLowerCase();
    if (lower.includes(q.toLowerCase())) return 0.92;
    if (tokens.length === 0) return 0.25;
    let hits = 0;
    for (const tk of tokens) {
      if (lower.includes(tk)) hits++;
    }
    return hits > 0 ? Math.min(0.88, 0.4 + (hits / tokens.length) * 0.45) : 0.15;
  };

  // 1. User Memories (pinned + semantic + keyword)
  const allMemories = await sqlDb
    .select()
    .from(userMemories)
    .where(and(eq(userMemories.userId, params.sqlUserId), eq(userMemories.isEnabled, true)))
    .orderBy(desc(userMemories.isPinned), desc(userMemories.importance), desc(userMemories.updatedAt));

  let semanticMemMap = new Map<number, number>();
  if (queryEmbedding) {
    try {
      const simExpr = sql<number>`1 - (${cosineDistance(userMemories.embedding, queryEmbedding)})`;
      const simRows = await sqlDb
        .select({ id: userMemories.id, sim: simExpr })
        .from(userMemories)
        .where(and(eq(userMemories.userId, params.sqlUserId), eq(userMemories.isEnabled, true)))
        .orderBy(desc(simExpr))
        .limit(12);
      for (const r of simRows) {
        if (Number.isFinite(Number(r.sim))) {
          semanticMemMap.set(r.id, Math.max(0, Number(r.sim)));
        }
      }
    } catch {}
  }

  const rankedMemories: RetrievedMemoryContextItem[] = allMemories
    .map((m) => {
      const sem = semanticMemMap.get(m.id) || 0;
      const kw = scoreByTokens(`${m.title} ${m.content} ${m.category}`);
      const boost = (m.isPinned ? 0.25 : 0) + (m.importance || 5) * 0.015;
      const total = Math.max(sem, kw) + boost;
      return {
        sourceType: 'memory' as const,
        refId: String(m.id),
        title: m.title,
        category: m.category,
        snippet: m.content,
        timestamp: m.updatedAt ? new Date(m.updatedAt).toISOString() : new Date().toISOString(),
        score: Math.round(Math.min(1, total) * 100) / 100,
        isPinned: m.isPinned,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(limitK, 8));

  // Mark recalled timestamps non-blockingly
  if (rankedMemories.length > 0) {
    const recalledIds = rankedMemories.slice(0, 5).map((m) => Number(m.refId)).filter(Boolean);
    if (recalledIds.length > 0) {
      sqlDb
        .update(userMemories)
        .set({ lastRecalledAt: new Date() })
        .where(
          and(
            eq(userMemories.userId, params.sqlUserId),
            sql`${userMemories.id} = ANY(${sql.raw(`ARRAY[${recalledIds.join(',')}]`)})`
          )
        )
        .catch(() => {});
    }
  }

  // 2. Semantic + Full-text search in memory_nodes
  let knowledgeNodes: RetrievedMemoryContextItem[] = [];
  if (queryEmbedding) {
    try {
      const simExpr = sql<number>`1 - (${cosineDistance(memoryNodes.embedding, queryEmbedding)})`;
      const semNodes = await sqlDb
        .select({
          id: memoryNodes.id,
          nodeType: memoryNodes.nodeType,
          title: memoryNodes.title,
          summary: memoryNodes.summary,
          content: memoryNodes.content,
          createdAt: memoryNodes.createdAt,
          isPinned: memoryNodes.isPinned,
          sim: simExpr,
        })
        .from(memoryNodes)
        .where(and(eq(memoryNodes.userId, params.sqlUserId), eq(memoryNodes.isArchived, false)))
        .orderBy(desc(simExpr))
        .limit(limitK);

      for (const r of semNodes) {
        const sim = Number(r.sim);
        if (Number.isFinite(sim) && sim >= 0.42) {
          knowledgeNodes.push({
            sourceType: 'node',
            refId: String(r.id),
            title: r.title,
            category: r.nodeType,
            snippet: (r.summary || r.content).slice(0, 360),
            timestamp: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
            score: Math.round(sim * 100) / 100,
            isPinned: r.isPinned,
          });
        }
      }
    } catch {}
  }

  if (knowledgeNodes.length < limitK && tokens.length > 0) {
    const kwConditions = tokens.map((tk) =>
      or(ilike(memoryNodes.title, `%${tk}%`), ilike(memoryNodes.content, `%${tk}%`))
    );
    const kwNodes = await sqlDb
      .select()
      .from(memoryNodes)
      .where(
        and(
          eq(memoryNodes.userId, params.sqlUserId),
          eq(memoryNodes.isArchived, false),
          or(...kwConditions)
        )
      )
      .orderBy(desc(memoryNodes.updatedAt))
      .limit(limitK);

    const seenIds = new Set(knowledgeNodes.map((k) => k.refId));
    for (const r of kwNodes) {
      if (seenIds.has(String(r.id))) continue;
      knowledgeNodes.push({
        sourceType: 'node',
        refId: String(r.id),
        title: r.title,
        category: r.nodeType,
        snippet: (r.summary || r.content).slice(0, 360),
        timestamp: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        score: scoreByTokens(`${r.title} ${r.content}`),
        isPinned: r.isPinned,
      });
    }
  }
  if (knowledgeNodes.length === 0) {
    const fallbackNodes = await sqlDb
      .select()
      .from(memoryNodes)
      .where(and(eq(memoryNodes.userId, params.sqlUserId), eq(memoryNodes.isArchived, false)))
      .orderBy(desc(memoryNodes.isPinned), desc(memoryNodes.importance), desc(memoryNodes.updatedAt))
      .limit(limitK);
    for (const r of fallbackNodes) {
      knowledgeNodes.push({
        sourceType: 'node',
        refId: String(r.id),
        title: r.title,
        category: r.nodeType,
        snippet: (r.summary || r.content).slice(0, 360),
        timestamp: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
        score: r.isPinned ? 0.8 : 0.65,
        isPinned: r.isPinned,
      });
    }
  }
  knowledgeNodes = knowledgeNodes.slice(0, limitK);

  // 3. Past Conversations & Messages across ALL sessions
  let conversationSnippets: RetrievedMemoryContextItem[] = [];
  if (q.length >= 2) {
    const msgSearchRows = await sqlDb
      .select({
        msgId: aiMessages.id,
        convId: aiConversations.id,
        convTitle: aiConversations.title,
        role: aiMessages.role,
        content: aiMessages.content,
        createdAt: aiMessages.createdAt,
      })
      .from(aiMessages)
      .innerJoin(aiConversations, eq(aiMessages.conversationId, aiConversations.id))
      .where(
        and(
          eq(aiMessages.userId, params.sqlUserId),
          tokens.length > 0
            ? or(...tokens.map((tk) => ilike(aiMessages.content, `%${tk}%`)))
            : ilike(aiMessages.content, `%${q}%`)
        )
      )
      .orderBy(desc(aiMessages.createdAt))
      .limit(limitK);

    conversationSnippets = msgSearchRows.map((m) => ({
      sourceType: 'conversation' as const,
      refId: `${m.convId}:${m.msgId}`,
      title: `${m.convTitle} (${m.role === 'user' ? 'Siz' : 'KITESTAI'})`,
      category: 'chat_history',
      snippet: m.content.slice(0, 360),
      timestamp: m.createdAt ? new Date(m.createdAt).toISOString() : new Date().toISOString(),
      score: scoreByTokens(`${m.convTitle} ${m.content}`),
    }));
  }

  if (conversationSnippets.length === 0) {
    const recentMsgs = await sqlDb
      .select({
        msgId: aiMessages.id,
        convId: aiConversations.id,
        convTitle: aiConversations.title,
        role: aiMessages.role,
        content: aiMessages.content,
        createdAt: aiMessages.createdAt,
      })
      .from(aiMessages)
      .innerJoin(aiConversations, eq(aiMessages.conversationId, aiConversations.id))
      .where(eq(aiMessages.userId, params.sqlUserId))
      .orderBy(desc(aiMessages.createdAt))
      .limit(limitK);

    conversationSnippets = recentMsgs.map((m) => ({
      sourceType: 'conversation' as const,
      refId: `${m.convId}:${m.msgId}`,
      title: `${m.convTitle} (${m.role === 'user' ? 'Siz' : 'KITESTAI'})`,
      category: 'chat_history',
      snippet: m.content.slice(0, 360),
      timestamp: m.createdAt ? new Date(m.createdAt).toISOString() : new Date().toISOString(),
      score: 0.6,
    }));
  }

  // 4. Uploaded Files (name + extractedText)
  const fileRows = await sqlDb
    .select({
      fileKey: uploadedFiles.fileKey,
      fileName: uploadedFiles.fileName,
      mimeType: uploadedFiles.mimeType,
      category: uploadedFiles.category,
      extractedText: uploadedFiles.extractedText,
      createdAt: uploadedFiles.createdAt,
    })
    .from(uploadedFiles)
    .where(
      and(
        eq(uploadedFiles.ownerAppUserId, params.appUserId),
        isNull(uploadedFiles.deletedAt)
      )
    )
    .orderBy(desc(uploadedFiles.createdAt))
    .limit(40);

  const mappedFiles: RetrievedMemoryContextItem[] = fileRows.map((f) => ({
    sourceType: 'file' as const,
    refId: f.fileKey,
    title: f.fileName,
    category: f.category || f.mimeType,
    snippet: (f.extractedText || `${f.fileName} (${f.mimeType})`).slice(0, 320),
    timestamp: f.createdAt ? new Date(f.createdAt).toISOString() : new Date().toISOString(),
    score: scoreByTokens(`${f.fileName} ${f.extractedText || ''}`),
  }));
  const matchedFiles = mappedFiles
    .filter((f) => !q || f.score >= 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, limitK);
  const fileMatches = matchedFiles.length > 0 ? matchedFiles : mappedFiles.slice(0, 2);

  // 5. Projects & Recent Versions
  const projRows = await sqlDb
    .select()
    .from(aiProjects)
    .where(and(eq(aiProjects.ownerUserId, params.sqlUserId), isNull(aiProjects.deletedAt)))
    .orderBy(desc(aiProjects.updatedAt))
    .limit(25);

  const mappedProjects: RetrievedMemoryContextItem[] = projRows.map((p) => ({
    sourceType: 'project' as const,
    refId: p.projectKey,
    title: p.title,
    category: p.projectType,
    snippet: (p.description || `${p.title} (${p.projectType})`).slice(0, 320),
    timestamp: p.updatedAt ? new Date(p.updatedAt).toISOString() : new Date().toISOString(),
    score: scoreByTokens(`${p.title} ${p.description} ${p.projectType}`),
  }));
  const matchedProjects = mappedProjects
    .filter((p) => !q || p.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limitK);
  const projectMatches = matchedProjects.length > 0 ? matchedProjects : mappedProjects.slice(0, 2);

  const totalMatched =
    rankedMemories.length +
    conversationSnippets.length +
    knowledgeNodes.length +
    fileMatches.length +
    projectMatches.length;

  return {
    memories: rankedMemories,
    conversationSnippets,
    knowledgeNodes,
    fileMatches,
    projectMatches,
    totalMatched,
  };
}

export async function autoExtractStructuredMemories(
  ai: GoogleGenAI | null,
  params: {
    sqlUserId: number;
    appUserId: string;
    conversationId: number | null;
    userMessage: string;
    aiResponse: string;
    sourceMessageId?: number | null;
  }
) {
  if (!ai) return [];
  const uMsg = String(params.userMessage || '').trim();
  const aMsg = String(params.aiResponse || '').trim();
  if (uMsg.length < 8) return [];

  try {
    const { response: resp } = await resilientGenerateContent(ai, {
      preferredModel: 'gemini-3.1-flash-lite',
      contents: `Quyidagi suhbat qismidan foydalanuvchi uchun UZOQ MUDDATLI foydali ma'lumotlar bormi (faqat aniq faktlar, o'quv darajasi, qiziqishlar, afzalliklar, qarorlar, loyiha talablari, xatolar yoki tadqiqot natijalari)?
Agar shunday aniq, kelajakda kerak bo'ladigan fakt bo'lmasa bo'sh massiv [] qaytar. Oddiy salom-alik yoki bir martalik savollarni SAQLAMA.

FOYDALANUVCHI XABARI:
${uMsg.slice(0, 2500)}

AI JAVOBI:
${aMsg.slice(0, 2500)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              category: { type: Type.STRING },
              title: { type: Type.STRING },
              content: { type: Type.STRING },
              importance: { type: Type.INTEGER },
            },
            required: ['category', 'title', 'content'],
          },
        },
      },
    });

    const parsed = JSON.parse(String(resp.text || '[]'));
    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    const allowedCats = new Set([
      'goal',
      'interest',
      'level',
      'mistake',
      'preference',
      'fact',
      'decision',
      'research',
      'task',
      'project',
    ]);

    const savedList = [];
    for (const item of parsed.slice(0, 3)) {
      const title = String(item?.title || '').trim();
      const content = String(item?.content || '').trim();
      if (!title || !content) continue;
      const category = allowedCats.has(String(item?.category))
        ? String(item.category)
        : 'fact';
      const saved = await saveUserMemoryWithEmbedding({
        sqlUserId: params.sqlUserId,
        appUserId: params.appUserId,
        category,
        title,
        content,
        importance: Number(item?.importance) || 6,
        source: 'auto_extract',
        conversationId: params.conversationId,
        sourceMessageId: params.sourceMessageId ?? null,
        aiClient: ai,
      });
      savedList.push(saved);
    }
    return savedList;
  } catch {
    return [];
  }
}

export async function getMemoryOverviewForUser(sqlUserId: number, appUserId: string) {
  const [
    memoriesRows,
    convsRows,
    msgsRows,
    nodesRows,
    linksRows,
    filesRows,
    projectsRows,
    backupsRows,
    backendStatus,
  ] = await Promise.all([
    sqlDb.select().from(userMemories).where(eq(userMemories.userId, sqlUserId)),
    sqlDb.select().from(aiConversations).where(eq(aiConversations.userId, sqlUserId)),
    sqlDb.select({ id: aiMessages.id, content: aiMessages.content }).from(aiMessages).where(eq(aiMessages.userId, sqlUserId)),
    sqlDb.select({ id: memoryNodes.id, nodeType: memoryNodes.nodeType, contentHash: memoryNodes.contentHash, syncTarget: memoryNodes.syncTarget }).from(memoryNodes).where(eq(memoryNodes.userId, sqlUserId)),
    sqlDb.select({ id: memoryLinks.id }).from(memoryLinks).where(eq(memoryLinks.userId, sqlUserId)),
    sqlDb
      .select({ id: uploadedFiles.id, sizeBytes: uploadedFiles.sizeBytes, contentHash: uploadedFiles.contentHash, storageProvider: uploadedFiles.storageProvider, deletedAt: uploadedFiles.deletedAt })
      .from(uploadedFiles)
      .where(and(eq(uploadedFiles.ownerAppUserId, appUserId), isNull(uploadedFiles.deletedAt))),
    sqlDb
      .select({ id: aiProjects.id, deletedAt: aiProjects.deletedAt })
      .from(aiProjects)
      .where(and(eq(aiProjects.ownerUserId, sqlUserId), isNull(aiProjects.deletedAt))),
    sqlDb
      .select({
        id: memoryBackups.id,
        backupKey: memoryBackups.backupKey,
        title: memoryBackups.title,
        backupType: memoryBackups.backupType,
        itemCount: memoryBackups.itemCount,
        sizeBytes: memoryBackups.sizeBytes,
        checksumSha256: memoryBackups.checksumSha256,
        storageProvider: memoryBackups.storageProvider,
        createdAt: memoryBackups.createdAt,
      })
      .from(memoryBackups)
      .where(eq(memoryBackups.userId, sqlUserId))
      .orderBy(desc(memoryBackups.createdAt))
      .limit(30),
    getMemoryBackendStatus(),
  ]);

  let versionCount = 0;
  if (projectsRows.length > 0) {
    const projectIds = projectsRows.map((p) => p.id);
    const vRows = await sqlDb
      .select({ id: projectVersions.id })
      .from(projectVersions)
      .where(sql`${projectVersions.projectId} = ANY(${sql.raw(`ARRAY[${projectIds.join(',')}]`)})`);
    versionCount = vRows.length;
  }

  const fileBytes = filesRows.reduce((sum, f) => sum + (f.sizeBytes || 0), 0);
  const msgBytes = msgsRows.reduce((sum, m) => sum + Buffer.byteLength(m.content || '', 'utf8'), 0);
  const memBytes = memoriesRows.reduce(
    (sum, m) => sum + Buffer.byteLength(`${m.title}${m.content}`, 'utf8'),
    0
  );

  return {
    backendStatus,
    stats: {
      totalMemories: memoriesRows.length,
      enabledMemories: memoriesRows.filter((m) => m.isEnabled).length,
      pinnedMemories: memoriesRows.filter((m) => m.isPinned).length,
      totalConversations: convsRows.length,
      totalMessages: msgsRows.length,
      totalMemoryNodes: nodesRows.length,
      totalKnowledgeLinks: linksRows.length,
      totalFiles: filesRows.length,
      totalProjects: projectsRows.length,
      totalProjectVersions: versionCount,
      totalBackups: backupsRows.length,
      totalStorageBytes: fileBytes + msgBytes + memBytes,
      verifiedHashCount:
        memoriesRows.filter((m) => Boolean(m.contentHash)).length +
        filesRows.filter((f) => Boolean(f.contentHash)).length +
        nodesRows.filter((n) => Boolean(n.contentHash)).length,
    },
    recentBackups: backupsRows,
  };
}

export async function collectFullUserExportPayload(sqlUserId: number, appUserId: string) {
  const [memoriesRows, convRows, msgRows, nodeRows, linkRows, filesRows, projectsRows, learningRows] =
    await Promise.all([
      sqlDb.select().from(userMemories).where(eq(userMemories.userId, sqlUserId)).orderBy(desc(userMemories.updatedAt)),
      sqlDb.select().from(aiConversations).where(eq(aiConversations.userId, sqlUserId)).orderBy(desc(aiConversations.updatedAt)),
      sqlDb.select().from(aiMessages).where(eq(aiMessages.userId, sqlUserId)).orderBy(aiMessages.id),
      sqlDb.select().from(memoryNodes).where(eq(memoryNodes.userId, sqlUserId)).orderBy(desc(memoryNodes.updatedAt)),
      sqlDb.select().from(memoryLinks).where(eq(memoryLinks.userId, sqlUserId)),
      sqlDb
        .select()
        .from(uploadedFiles)
        .where(and(eq(uploadedFiles.ownerAppUserId, appUserId), isNull(uploadedFiles.deletedAt)))
        .orderBy(desc(uploadedFiles.createdAt)),
      sqlDb
        .select()
        .from(aiProjects)
        .where(and(eq(aiProjects.ownerUserId, sqlUserId), isNull(aiProjects.deletedAt)))
        .orderBy(desc(aiProjects.updatedAt)),
      sqlDb.select().from(learningProgress).where(eq(learningProgress.userId, sqlUserId)),
    ]);

  const projectDetails: Array<{
    project: typeof projectsRows[number];
    files: any[];
    versions: any[];
  }> = [];

  for (const proj of projectsRows) {
    const [pFiles, pVersions] = await Promise.all([
      sqlDb.select().from(projectFiles).where(eq(projectFiles.projectId, proj.id)),
      sqlDb
        .select()
        .from(projectVersions)
        .where(eq(projectVersions.projectId, proj.id))
        .orderBy(desc(projectVersions.versionNumber)),
    ]);
    projectDetails.push({ project: proj, files: pFiles, versions: pVersions });
  }

  const sanitizedMemories = memoriesRows.map(({ embedding: _emb, ...rest }) => rest);
  const sanitizedNodes = nodeRows.map(({ embedding: _emb, ...rest }) => rest);

  const exportBody = {
    schemaVersion: 'kitest-infinite-memory-v1',
    exportedAt: new Date().toISOString(),
    appUserId,
    counts: {
      memories: sanitizedMemories.length,
      conversations: convRows.length,
      messages: msgRows.length,
      memoryNodes: sanitizedNodes.length,
      files: filesRows.length,
      projects: projectDetails.length,
      learningActivities: learningRows.length,
    },
    memories: sanitizedMemories,
    conversations: convRows.map((c) => ({
      ...c,
      messages: msgRows.filter((m) => m.conversationId === c.id),
    })),
    memoryNodes: sanitizedNodes,
    memoryLinks: linkRows,
    files: filesRows.map((f) => ({
      fileKey: f.fileKey,
      fileName: f.fileName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      category: f.category,
      contentHash: f.contentHash,
      storageProvider: f.storageProvider,
      storagePath: f.storagePath,
      extractedText: f.extractedText,
      dataBase64: f.sizeBytes <= 2 * 1024 * 1024 ? f.dataBase64 : '',
      createdAt: f.createdAt,
    })),
    projects: projectDetails,
    learningProgress: learningRows,
  };

  return exportBody;
}

export async function createBackupSnapshotForUser(
  sqlUserId: number,
  appUserId: string,
  backupType: 'auto' | 'manual' | 'pre_restore' = 'manual',
  title = 'KITEST Infinite Memory Snapshot'
) {
  const payload = await collectFullUserExportPayload(sqlUserId, appUserId);
  const serialized = JSON.stringify(payload);
  const sizeBytes = Buffer.byteLength(serialized, 'utf8');
  const checksumSha256 = sha256Hex(serialized);
  const backupKey = `bak_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const itemCount =
    payload.counts.memories +
    payload.counts.messages +
    payload.counts.memoryNodes +
    payload.counts.files +
    payload.counts.projects;

  const backend = await getMemoryBackendStatus();

  const [created] = await sqlDb
    .insert(memoryBackups)
    .values({
      backupKey,
      userId: sqlUserId,
      appUserId,
      backupType,
      title: title.slice(0, 160),
      itemCount,
      sizeBytes,
      checksumSha256,
      storageProvider: backend.activeEngine,
      snapshotJson: serialized,
    })
    .returning();

  return created;
}

export async function buildUserZipArchive(sqlUserId: number, appUserId: string): Promise<{
  buffer: Buffer;
  fileName: string;
  checksumSha256: string;
}> {
  const payload = await collectFullUserExportPayload(sqlUserId, appUserId);
  const zip = new JSZip();

  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        schemaVersion: payload.schemaVersion,
        exportedAt: payload.exportedAt,
        appUserId: payload.appUserId,
        counts: payload.counts,
      },
      null,
      2
    )
  );
  zip.file('memories.json', JSON.stringify(payload.memories, null, 2));
  zip.file('memory_nodes.json', JSON.stringify(payload.memoryNodes, null, 2));
  zip.file('memory_links.json', JSON.stringify(payload.memoryLinks, null, 2));
  zip.file('learning_progress.json', JSON.stringify(payload.learningProgress, null, 2));
  zip.file('supabase_schema_rls.sql', SUPABASE_RLS_SCHEMA_SQL);

  const convFolder = zip.folder('conversations');
  for (const conv of payload.conversations) {
    convFolder?.file(`conv_${conv.id}.json`, JSON.stringify(conv, null, 2));
  }

  const projectsFolder = zip.folder('projects');
  for (const item of payload.projects) {
    const pDir = projectsFolder?.folder(item.project.projectKey || `proj_${item.project.id}`);
    pDir?.file('project.json', JSON.stringify(item.project, null, 2));
    pDir?.file('versions.json', JSON.stringify(item.versions, null, 2));
    const filesSub = pDir?.folder('files');
    for (const f of item.files) {
      filesSub?.file(f.path.replace(/^\/+/, ''), f.content || '');
    }
  }

  const filesFolder = zip.folder('files');
  filesFolder?.file(
    'metadata.json',
    JSON.stringify(
      payload.files.map(({ dataBase64: _b64, ...meta }) => meta),
      null,
      2
    )
  );
  for (const f of payload.files) {
    if (f.extractedText) {
      filesFolder?.file(`extracted/${f.fileKey}_${f.fileName}.txt`, f.extractedText);
    }
    if (f.dataBase64) {
      const raw = f.dataBase64.includes(',') ? f.dataBase64.split(',')[1] : f.dataBase64;
      filesFolder?.file(`binary/${f.fileKey}_${f.fileName}`, raw, { base64: true });
    }
  }

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  const checksumSha256 = sha256Hex(buffer);
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    buffer,
    fileName: `kitest-memory-core-${stamp}.zip`,
    checksumSha256,
  };
}

export async function restoreSnapshotForUser(
  sqlUserId: number,
  appUserId: string,
  snapshotPayload: any,
  aiClient?: GoogleGenAI | null
) {
  if (!snapshotPayload || typeof snapshotPayload !== 'object') {
    throw new Error("Tiklash fayli noto'g'ri JSON formatida.");
  }

  // Always save an automatic pre-restore checkpoint so nothing can be lost
  await createBackupSnapshotForUser(
    sqlUserId,
    appUserId,
    'pre_restore',
    `Tiklashdan oldingi avtomatik nusxa (${new Date().toLocaleString('uz-UZ')})`
  );

  let restoredMemories = 0;
  let restoredNodes = 0;
  let restoredConversations = 0;
  let restoredMessages = 0;

  if (Array.isArray(snapshotPayload.memories)) {
    for (const m of snapshotPayload.memories.slice(0, 500)) {
      if (!m?.title || !m?.content) continue;
      await saveUserMemoryWithEmbedding({
        sqlUserId,
        appUserId,
        category: String(m.category || 'fact'),
        title: String(m.title),
        content: String(m.content),
        importance: Number(m.importance) || 6,
        isPinned: Boolean(m.isPinned),
        isEnabled: m.isEnabled !== false,
        source: 'restore',
        aiClient,
      });
      restoredMemories++;
    }
  }

  if (Array.isArray(snapshotPayload.memoryNodes)) {
    for (const n of snapshotPayload.memoryNodes.slice(0, 600)) {
      if (!n?.title || !n?.content) continue;
      const res = await indexMemoryNode({
        sqlUserId,
        appUserId,
        nodeType: (n.nodeType || 'fact') as MemoryNodeType,
        title: String(n.title),
        summary: String(n.summary || ''),
        content: String(n.content),
        importance: Number(n.importance) || 5,
        isPinned: Boolean(n.isPinned),
        sourceRefType: String(n.sourceRefType || 'restore'),
        sourceRefId: String(n.sourceRefId || ''),
        aiClient,
      });
      if (res && !res.deduplicated) restoredNodes++;
    }
  }

  if (Array.isArray(snapshotPayload.conversations)) {
    const existingConvs = await sqlDb
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.userId, sqlUserId));

    for (const conv of snapshotPayload.conversations.slice(0, 200)) {
      if (!conv?.title) continue;
      const already = existingConvs.find(
        (c) => c.title === conv.title && c.activeTask === (conv.activeTask || '')
      );
      let convId = already?.id;
      if (!convId) {
        const [createdConv] = await sqlDb
          .insert(aiConversations)
          .values({
            userId: sqlUserId,
            title: String(conv.title).slice(0, 120),
            activeTask: String(conv.activeTask || '').slice(0, 300),
            summary: String(conv.summary || ''),
          })
          .returning();
        convId = createdConv.id;
        restoredConversations++;
      }

      if (Array.isArray(conv.messages)) {
        const existingMsgs = await sqlDb
          .select({ contentHash: aiMessages.contentHash, content: aiMessages.content })
          .from(aiMessages)
          .where(eq(aiMessages.conversationId, convId));
        const seenHashes = new Set(
          existingMsgs.map((em) => em.contentHash || sha256Hex(em.content))
        );

        for (const msg of conv.messages.slice(0, 400)) {
          const text = String(msg?.content || '');
          if (!text) continue;
          const h = msg.contentHash || sha256Hex(text);
          if (seenHashes.has(h)) continue;
          seenHashes.add(h);
          await sqlDb.insert(aiMessages).values({
            conversationId: convId,
            userId: sqlUserId,
            role: msg.role === 'user' ? 'user' : 'model',
            content: text,
            attachmentName: String(msg.attachmentName || ''),
            attachmentMime: String(msg.attachmentMime || ''),
            sourcesJson: String(msg.sourcesJson || '[]'),
            contentHash: h,
          });
          restoredMessages++;
        }
      }
    }
  }

  return {
    restoredMemories,
    restoredNodes,
    restoredConversations,
    restoredMessages,
  };
}

export async function verifyUserIntegrity(sqlUserId: number, appUserId: string) {
  const [filesRows, nodesRows, backupsRows] = await Promise.all([
    sqlDb
      .select()
      .from(uploadedFiles)
      .where(and(eq(uploadedFiles.ownerAppUserId, appUserId), isNull(uploadedFiles.deletedAt))),
    sqlDb.select().from(memoryNodes).where(eq(memoryNodes.userId, sqlUserId)),
    sqlDb.select().from(memoryBackups).where(eq(memoryBackups.userId, sqlUserId)),
  ]);

  let filesVerified = 0;
  let filesTampered = 0;
  let filesBackfilled = 0;

  for (const f of filesRows) {
    const computed = sha256Hex(f.dataBase64 || '');
    if (!f.contentHash) {
      await sqlDb
        .update(uploadedFiles)
        .set({ contentHash: computed })
        .where(eq(uploadedFiles.id, f.id));
      filesBackfilled++;
      filesVerified++;
    } else if (f.contentHash === computed) {
      filesVerified++;
    } else {
      filesTampered++;
    }
  }

  let nodesVerified = 0;
  let nodesBackfilled = 0;
  let nodesTampered = 0;
  for (const n of nodesRows) {
    const computed = sha256Hex(`${n.nodeType}::${n.title}::${n.content}`);
    if (!n.contentHash) {
      await sqlDb
        .update(memoryNodes)
        .set({ contentHash: computed })
        .where(eq(memoryNodes.id, n.id));
      nodesBackfilled++;
      nodesVerified++;
    } else if (n.contentHash === computed) {
      nodesVerified++;
    } else {
      nodesTampered++;
    }
  }

  let backupsVerified = 0;
  let backupsTampered = 0;
  for (const b of backupsRows) {
    const computed = sha256Hex(b.snapshotJson || '');
    if (b.checksumSha256 && b.checksumSha256 === computed) {
      backupsVerified++;
    } else {
      backupsTampered++;
    }
  }

  return {
    checkedAt: new Date().toISOString(),
    files: { total: filesRows.length, verified: filesVerified, backfilled: filesBackfilled, tampered: filesTampered },
    memoryNodes: { total: nodesRows.length, verified: nodesVerified, backfilled: nodesBackfilled, tampered: nodesTampered },
    backups: { total: backupsRows.length, verified: backupsVerified, tampered: backupsTampered },
    allHealthy: filesTampered === 0 && nodesTampered === 0 && backupsTampered === 0,
  };
}

export async function saveUploadedFileWithMemoryCore(params: {
  sqlUserId: number;
  appUserId: string;
  fileName: string;
  mimeType: string;
  category: string;
  dataBase64: string;
  aiClient?: GoogleGenAI | null;
}) {
  const cleanData = String(params.dataBase64 || '');
  const sizeBytes = Buffer.byteLength(cleanData, 'utf8');
  const maxBytes = params.category === 'ai_generated' ? 32 * 1024 * 1024 : 8 * 1024 * 1024;
  if (sizeBytes > maxBytes) {
    throw new Error(`Fayl hajmi ${Math.round(maxBytes / (1024 * 1024))} MB dan oshmasligi kerak!`);
  }
  const contentHash = sha256Hex(cleanData);

  // Deduplicate exact same uploaded file for this user
  const existing = await sqlDb
    .select()
    .from(uploadedFiles)
    .where(
      and(
        eq(uploadedFiles.ownerAppUserId, params.appUserId),
        eq(uploadedFiles.contentHash, contentHash),
        isNull(uploadedFiles.deletedAt)
      )
    )
    .limit(1);

  if (existing[0]) {
    return { file: existing[0], deduplicated: true };
  }

  let extractedText = '';
  const lowerMime = params.mimeType.toLowerCase();
  if (
    lowerMime.includes('pdf') ||
    lowerMime.includes('word') ||
    lowerMime.includes('text') ||
    params.fileName.match(/\.(txt|md|json|csv|pdf|docx|js|ts|tsx|py|html|css)$/i)
  ) {
    try {
      const parsed = await extractDocumentTextFromBase64({
        base64Content: cleanData,
        fileName: params.fileName,
        mimeType: params.mimeType,
      });
      extractedText = parsed.text.slice(0, 24000);
    } catch {}
  }

  const fileKey = `file_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  let storageProvider = 'cloudsql';
  let storagePath = '';

  const sbRes = await uploadFileToSupabaseStorage({
    appUserId: params.appUserId,
    fileKey,
    fileName: params.fileName,
    mimeType: params.mimeType,
    base64Data: cleanData,
  });
  if (sbRes.uploaded) {
    storageProvider = 'supabase';
    storagePath = sbRes.storagePath;
  }

  const [inserted] = await sqlDb
    .insert(uploadedFiles)
    .values({
      fileKey,
      ownerAppUserId: params.appUserId,
      fileName: params.fileName.slice(0, 180),
      mimeType: params.mimeType.slice(0, 120),
      sizeBytes,
      category: params.category || 'general',
      dataBase64: cleanData,
      contentHash,
      storageProvider,
      storagePath,
      extractedText,
    })
    .returning();

  await indexMemoryNode({
    sqlUserId: params.sqlUserId,
    appUserId: params.appUserId,
    nodeType: 'file',
    title: params.fileName,
    summary: extractedText
      ? extractedText.slice(0, 240)
      : `${params.fileName} (${Math.round(sizeBytes / 1024)} KB, ${params.mimeType})`,
    content: extractedText || `${params.fileName} | MIME: ${params.mimeType} | SHA-256: ${contentHash}`,
    tags: ['file', params.category || 'general'],
    metadata: { fileKey, mimeType: params.mimeType, sizeBytes, storageProvider, storagePath },
    sourceRefType: 'uploaded_file',
    sourceRefId: fileKey,
    importance: 7,
    aiClient: params.aiClient,
  }).catch(() => {});

  return { file: inserted, deduplicated: false };
}

export const SUPABASE_RLS_SCHEMA_SQL = `-- KITEST Infinite AI Memory Core — External Supabase Schema & Row Level Security
-- Run this in your Supabase SQL Editor, then configure SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
-- and SUPABASE_STORAGE_BUCKET in AI Studio Settings > Secrets.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. User Long-Term Memories
CREATE TABLE IF NOT EXISTS public.user_memories (
  id BIGSERIAL PRIMARY KEY,
  app_user_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'fact',
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  importance INTEGER NOT NULL DEFAULT 5,
  content_hash TEXT NOT NULL DEFAULT '',
  embedding vector(768),
  search_tsv tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Unified Infinite Memory Nodes ("Save Everything")
CREATE TABLE IF NOT EXISTS public.memory_nodes (
  id BIGSERIAL PRIMARY KEY,
  node_key TEXT NOT NULL UNIQUE,
  app_user_id TEXT NOT NULL,
  node_type TEXT NOT NULL DEFAULT 'fact',
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  source_ref_type TEXT NOT NULL DEFAULT '',
  source_ref_id TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL DEFAULT '',
  importance INTEGER NOT NULL DEFAULT 5,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  embedding vector(768),
  search_tsv tsvector GENERATED ALWAYS AS (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(summary, '') || ' ' || coalesce(content, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Automatic Indexes (Vector + Full-Text + User Isolation)
CREATE INDEX IF NOT EXISTS idx_memory_nodes_user ON public.memory_nodes (app_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_memory_nodes_tsv ON public.memory_nodes USING GIN (search_tsv);
CREATE INDEX IF NOT EXISTS idx_user_memories_user ON public.user_memories (app_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_memories_tsv ON public.user_memories USING GIN (search_tsv);

-- 4. Row Level Security (Strict Per-User Isolation)
ALTER TABLE public.user_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_nodes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own memories" ON public.user_memories;
CREATE POLICY "Users read own memories" ON public.user_memories
  FOR SELECT USING (auth.uid()::text = app_user_id);

DROP POLICY IF EXISTS "Users modify own memories" ON public.user_memories;
CREATE POLICY "Users modify own memories" ON public.user_memories
  FOR ALL USING (auth.uid()::text = app_user_id)
  WITH CHECK (auth.uid()::text = app_user_id);

DROP POLICY IF EXISTS "Users read own memory nodes" ON public.memory_nodes;
CREATE POLICY "Users read own memory nodes" ON public.memory_nodes
  FOR SELECT USING (auth.uid()::text = app_user_id);

DROP POLICY IF EXISTS "Users modify own memory nodes" ON public.memory_nodes;
CREATE POLICY "Users modify own memory nodes" ON public.memory_nodes
  FOR ALL USING (auth.uid()::text = app_user_id)
  WITH CHECK (auth.uid()::text = app_user_id);

-- 5. Private Supabase Storage Bucket for Uploaded Files & Archives
INSERT INTO storage.buckets (id, name, public)
VALUES ('kitest-memory-core', 'kitest-memory-core', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users manage own memory files" ON storage.objects;
CREATE POLICY "Users manage own memory files" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'kitest-memory-core' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'kitest-memory-core' AND (storage.foldername(name))[1] = auth.uid()::text);
`;
