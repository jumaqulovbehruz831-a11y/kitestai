import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  Plus,
  Trash2,
  Edit3,
  Pin,
  PinOff,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Download,
  Upload,
  FileArchive,
  FileJson,
  Database,
  ShieldCheck,
  History,
  FolderGit2,
  MessageSquare,
  FileText,
  Brain,
  Copy,
  Check,
  Wifi,
  WifiOff,
  RotateCcw,
  Lock,
  Layers,
  X,
} from 'lucide-react';
import { User } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import { KitestAiAvatar, KitestEmblemLoader } from './KitestAiEmblem';
import {
  flushMemoryOfflineQueue,
  getPendingMemoryQueue,
  QueuedMemoryMutation,
  sendMemoryMutationWithQueue,
} from '../utils/memoryOfflineQueue';

interface MemoryCoreViewProps {
  currentUser: User | null;
  onRequireLogin: () => void;
  onNavigateTab?: (tab: any) => void;
}

type MemoryTab = 'overview' | 'memories' | 'search' | 'files_projects' | 'backups';

interface BackendStatusInfo {
  activeEngine: 'supabase' | 'cloudsql';
  supabaseConfigured: boolean;
  supabaseReachable: boolean;
  supabaseUrlMasked: string;
  supabaseBucket: string;
  supabaseError?: string;
  checkedAt: string;
}

interface OverviewStats {
  totalMemories: number;
  enabledMemories: number;
  pinnedMemories: number;
  totalConversations: number;
  totalMessages: number;
  totalMemoryNodes: number;
  totalKnowledgeLinks: number;
  totalFiles: number;
  totalProjects: number;
  totalProjectVersions: number;
  totalBackups: number;
  totalStorageBytes: number;
  verifiedHashCount: number;
}

interface MemoryItem {
  id: number;
  category: string;
  title: string;
  content: string;
  isEnabled: boolean;
  isPinned: boolean;
  importance: number;
  source: string;
  contentHash: string;
  lastRecalledAt?: string | null;
  updatedAt: string;
}

interface MemoryNodeItem {
  id: number;
  nodeKey: string;
  nodeType: string;
  title: string;
  summary: string;
  content: string;
  contentHash: string;
  importance: number;
  isPinned: boolean;
  syncTarget: string;
  updatedAt: string;
}

interface BackupItem {
  id: number;
  backupKey: string;
  backupType: string;
  title: string;
  itemCount: number;
  sizeBytes: number;
  checksumSha256: string;
  storageProvider: string;
  createdAt: string;
}

const MEMORY_CATEGORIES = [
  { id: 'all', label: 'Barchasi' },
  { id: 'goal', label: 'Maqsadlar' },
  { id: 'interest', label: 'Qiziqishlar' },
  { id: 'level', label: 'Bilim darajasi' },
  { id: 'preference', label: 'Afzalliklar' },
  { id: 'fact', label: 'Faktlar' },
  { id: 'decision', label: 'Qarorlar' },
  { id: 'research', label: 'Tadqiqot' },
  { id: 'task', label: 'Vazifalar' },
  { id: 'mistake', label: 'Xatolar tahlili' },
  { id: 'project', label: 'Loyihalar' },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('uz-UZ', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

export const MemoryCoreView: React.FC<MemoryCoreViewProps> = ({
  currentUser,
  onRequireLogin,
  onNavigateTab,
}) => {
  const [activeTab, setActiveTab] = useState<MemoryTab>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [backendStatus, setBackendStatus] = useState<BackendStatusInfo | null>(null);
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [nodes, setNodes] = useState<MemoryNodeItem[]>([]);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedConv, setSelectedConv] = useState<{ conversation: any; messages: any[] } | null>(null);
  const [filesList, setFilesList] = useState<any[]>([]);
  const [projectsList, setProjectsList] = useState<any[]>([]);
  const [supabaseSql, setSupabaseSql] = useState<string>('');
  const [copiedSql, setCopiedSql] = useState<boolean>(false);

  // Offline queue & live sync indicator
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingQueue, setPendingQueue] = useState<QueuedMemoryMutation[]>([]);
  const [saveNotice, setSaveNotice] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'queued' | 'error';
    text: string;
  }>({ status: 'idle', text: '' });

  // Filters & search
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [memoryQuery, setMemoryQuery] = useState<string>('');
  const [universalQuery, setUniversalQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<any | null>(null);
  const [searching, setSearching] = useState<boolean>(false);

  // Add / Edit Memory Modal
  const [composerOpen, setComposerOpen] = useState<boolean>(false);
  const [editingMemory, setEditingMemory] = useState<MemoryItem | null>(null);
  const [formCategory, setFormCategory] = useState<string>('fact');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formContent, setFormContent] = useState<string>('');
  const [formPinned, setFormPinned] = useState<boolean>(false);
  const [formImportance, setFormImportance] = useState<number>(7);

  // Integrity check state
  const [integrityReport, setIntegrityReport] = useState<any | null>(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState<boolean>(false);
  const [busyExport, setBusyExport] = useState<boolean>(false);

  const fileUploadRef = useRef<HTMLInputElement>(null);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const refreshQueueCount = useCallback(async () => {
    if (!currentUser) {
      setPendingQueue([]);
      return;
    }
    const q = await getPendingMemoryQueue(currentUser.id);
    setPendingQueue(q);
  }, [currentUser]);

  const loadAllMemoryCore = useCallback(async () => {
    if (!currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const headers = await getKitestAuthHeaders();
      const [ovRes, memRes, nodeRes, convRes, fileRes, projRes, bakRes] = await Promise.all([
        fetch('/api/memory-core/overview', { headers }),
        fetch('/api/memory-core/memories', { headers }),
        fetch('/api/memory-core/nodes', { headers }),
        fetch('/api/memory-core/conversations', { headers }),
        fetch('/api/memory-core/files', { headers }),
        fetch('/api/memory-core/projects', { headers }),
        fetch('/api/memory-core/backups', { headers }),
      ]);

      const [ovJson, memJson, nodeJson, convJson, fileJson, projJson, bakJson] =
        await Promise.all([
          ovRes.json().catch(() => ({})),
          memRes.json().catch(() => ({})),
          nodeRes.json().catch(() => ({})),
          convRes.json().catch(() => ({})),
          fileRes.json().catch(() => ({})),
          projRes.json().catch(() => ({})),
          bakRes.json().catch(() => ({})),
        ]);

      if (ovJson?.success) {
        setBackendStatus(ovJson.backendStatus);
        setStats(ovJson.stats);
      }
      if (Array.isArray(memJson?.memories)) setMemories(memJson.memories);
      if (Array.isArray(nodeJson?.nodes)) setNodes(nodeJson.nodes);
      if (Array.isArray(convJson?.conversations)) setConversations(convJson.conversations);
      if (Array.isArray(fileJson?.files)) setFilesList(fileJson.files);
      if (Array.isArray(projJson?.projects)) setProjectsList(projJson.projects);
      if (Array.isArray(bakJson?.backups)) setBackups(bakJson.backups);
    } catch {
      setSaveNotice({
        status: 'error',
        text: "Ma'lumotlarni yuklashda tarmoq xatoligi yuz berdi.",
      });
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  const handleFlushQueue = useCallback(async () => {
    if (!currentUser) return;
    const res = await flushMemoryOfflineQueue(currentUser.id, () =>
      getKitestAuthHeaders()
    );
    await refreshQueueCount();
    if (res.syncedCount > 0) {
      setSaveNotice({
        status: 'saved',
        text: `Oflayn navbatdan ${res.syncedCount} ta yozuv bazaga sinxronlandi.`,
      });
      await loadAllMemoryCore();
    }
  }, [currentUser, refreshQueueCount, loadAllMemoryCore]);

  useEffect(() => {
    loadAllMemoryCore();
    refreshQueueCount();
  }, [loadAllMemoryCore, refreshQueueCount]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void handleFlushQueue();
    };
    const onOffline = () => setIsOnline(false);
    const onQueueEvent = () => {
      void refreshQueueCount();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('kitest:memory_sync_updated', onQueueEvent);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('kitest:memory_sync_updated', onQueueEvent);
    };
  }, [handleFlushQueue, refreshQueueCount]);

  useEffect(() => {
    if (activeTab === 'backups' && !supabaseSql && currentUser) {
      getKitestAuthHeaders()
        .then((headers) => fetch('/api/memory-core/supabase-schema', { headers }))
        .then((r) => r.json())
        .then((d) => {
          if (d?.sql) setSupabaseSql(d.sql);
        })
        .catch(() => {});
    }
  }, [activeTab, supabaseSql, currentUser]);

  const filteredMemories = useMemo(() => {
    const q = memoryQuery.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (q && !m.title.toLowerCase().includes(q) && !m.content.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [memories, categoryFilter, memoryQuery]);

  const openCreateMemory = () => {
    setEditingMemory(null);
    setFormCategory('fact');
    setFormTitle('');
    setFormContent('');
    setFormPinned(false);
    setFormImportance(7);
    setComposerOpen(true);
  };

  const openEditMemory = (m: MemoryItem) => {
    setEditingMemory(m);
    setFormCategory(m.category);
    setFormTitle(m.title);
    setFormContent(m.content);
    setFormPinned(m.isPinned);
    setFormImportance(m.importance || 6);
    setComposerOpen(true);
  };

  const handleSubmitMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !formTitle.trim() || !formContent.trim()) return;
    setSaveNotice({ status: 'saving', text: 'Bazaga saqlanmoqda...' });

    const endpoint = editingMemory
      ? `/api/memory-core/memories/${editingMemory.id}`
      : '/api/memory-core/memories';
    const method = editingMemory ? 'PATCH' : 'POST';

    const result = await sendMemoryMutationWithQueue({
      userId: currentUser.id,
      kind: 'memory',
      endpoint,
      method,
      body: {
        category: formCategory,
        title: formTitle.trim(),
        content: formContent.trim(),
        isPinned: formPinned,
        importance: formImportance,
        isEnabled: true,
      },
      getHeaders: () => getKitestAuthHeaders(),
    });

    if (result.ok) {
      setComposerOpen(false);
      setSaveNotice({
        status: 'saved',
        text: 'Bazaga tasdiqlab saqlandi.',
      });
      await loadAllMemoryCore();
    } else if (result.queued) {
      setComposerOpen(false);
      await refreshQueueCount();
      setSaveNotice({
        status: 'queued',
        text: "Internet uzilgani sababli navbatga olindi — ulanish tiklanganda avtomatik saqlanadi.",
      });
    } else {
      setSaveNotice({
        status: 'error',
        text: result.error || 'Saqlashda xatolik yuz berdi.',
      });
    }
  };

  const handleToggleMemoryFlag = async (
    m: MemoryItem,
    patch: { isEnabled?: boolean; isPinned?: boolean }
  ) => {
    if (!currentUser) return;
    setSaveNotice({ status: 'saving', text: 'Yangilanmoqda...' });
    const res = await sendMemoryMutationWithQueue({
      userId: currentUser.id,
      kind: 'memory',
      endpoint: `/api/memory-core/memories/${m.id}`,
      method: 'PATCH',
      body: patch,
      getHeaders: () => getKitestAuthHeaders(),
    });
    if (res.ok) {
      setSaveNotice({ status: 'saved', text: 'Xotira yangilandi.' });
      await loadAllMemoryCore();
    } else if (res.queued) {
      await refreshQueueCount();
      setSaveNotice({ status: 'queued', text: 'Oflayn navbatga saqlandi.' });
    }
  };

  const handleDeleteMemory = async (id: number) => {
    if (!currentUser) return;
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/memory-core/memories/${id}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        setMemories((prev) => prev.filter((m) => m.id !== id));
        setSaveNotice({ status: 'saved', text: "Xotira bazadan o'chirildi." });
        void loadAllMemoryCore();
      }
    } catch {
      setSaveNotice({ status: 'error', text: "O'chirishda xatolik." });
    }
  };

  const handleUniversalSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!currentUser || !universalQuery.trim()) return;
    setSearching(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/memory-core/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ query: universalQuery.trim(), limit: 10 }),
      });
      const data = await res.json();
      if (data?.success) {
        setSearchResults(data);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleOpenConversation = async (convId: number) => {
    if (!currentUser) return;
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/memory-core/conversations/${convId}`, { headers });
      const data = await res.json();
      if (data?.success) {
        setSelectedConv({ conversation: data.conversation, messages: data.messages || [] });
      }
    } catch {}
  };

  const handleUploadVaultFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    if (file.size > 6 * 1024 * 1024) {
      setSaveNotice({ status: 'error', text: 'Fayl hajmi 6 MB dan oshmasligi kerak.' });
      return;
    }
    setSaveNotice({ status: 'saving', text: `${file.name} indekslanmoqda...` });
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const headers = await getKitestAuthHeaders();
        const res = await fetch('/api/memory-core/files', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            category: 'memory_vault',
            dataBase64: String(reader.result || ''),
          }),
        });
        const data = await res.json();
        if (res.ok) {
          setSaveNotice({
            status: 'saved',
            text: data.deduplicated
              ? `${file.name} (SHA-256 dublikat aniqlandi — mavjud yozuv bilan bog'landi).`
              : `${file.name} saqlandi va vektorli indeksga qo'shildi.`,
          });
          await loadAllMemoryCore();
        } else {
          setSaveNotice({ status: 'error', text: data?.error || 'Fayl saqlanmadi.' });
        }
      } catch {
        setSaveNotice({ status: 'error', text: 'Fayl yuklashda xatolik.' });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDeleteFile = async (fileKey: string) => {
    if (!currentUser) return;
    const headers = await getKitestAuthHeaders();
    const res = await fetch(`/api/memory-core/files/${encodeURIComponent(fileKey)}`, {
      method: 'DELETE',
      headers,
    });
    if (res.ok) {
      setFilesList((prev) => prev.filter((f) => f.fileKey !== fileKey));
      setSaveNotice({ status: 'saved', text: "Fayl arxivdan o'chirildi." });
    }
  };

  const handleRestoreProjectVersion = async (projectKey: string, versionId: number) => {
    if (!currentUser) return;
    setSaveNotice({ status: 'saving', text: 'Loyiha versiyasi tiklanmoqda...' });
    const headers = await getKitestAuthHeaders();
    const res = await fetch(
      `/api/memory-core/projects/${encodeURIComponent(projectKey)}/restore/${versionId}`,
      { method: 'POST', headers }
    );
    const data = await res.json();
    if (res.ok) {
      setSaveNotice({ status: 'saved', text: 'Loyiha versiyasi muvaffaqiyatli tiklandi.' });
      await loadAllMemoryCore();
    } else {
      setSaveNotice({ status: 'error', text: data?.error || 'Tiklashda xatolik.' });
    }
  };

  const handleCreateBackup = async () => {
    if (!currentUser) return;
    setSaveNotice({ status: 'saving', text: 'Zaxira snapshot yaratilmoqda...' });
    const headers = await getKitestAuthHeaders();
    const res = await fetch('/api/memory-core/backups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        title: `KITEST Snapshot (${new Date().toLocaleString('uz-UZ')})`,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setSaveNotice({ status: 'saved', text: 'Zaxira nusxa yaratildi va SHA-256 bilan muhrlandi.' });
      await loadAllMemoryCore();
    } else {
      setSaveNotice({ status: 'error', text: data?.error || 'Zaxira yaratishda xatolik.' });
    }
  };

  const handleDownloadExport = async (kind: 'zip' | 'json') => {
    if (!currentUser) return;
    setBusyExport(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/memory-core/export/${kind}`, { headers });
      if (!res.ok) {
        setSaveNotice({ status: 'error', text: 'Eksport qilishda xatolik yuz berdi.' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download =
        kind === 'zip'
          ? `kitest-memory-core-${stamp}.zip`
          : `kitest-memory-snapshot-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setSaveNotice({
        status: 'saved',
        text: `${kind.toUpperCase()} eksport fayli yuklab olindi.`,
      });
    } finally {
      setBusyExport(false);
    }
  };

  const handleRestoreFromFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    setSaveNotice({ status: 'saving', text: 'Snapshot tekshirilmoqda va tiklanmoqda...' });
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/memory-core/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ snapshot: parsed }),
      });
      const data = await res.json();
      if (res.ok) {
        setSaveNotice({
          status: 'saved',
          text: `Tiklandi: ${data.result?.restoredMemories || 0} xotira, ${data.result?.restoredNodes || 0} tugun, ${data.result?.restoredConversations || 0} suhbat.`,
        });
        await loadAllMemoryCore();
      } else {
        setSaveNotice({ status: 'error', text: data?.error || 'Snapshot tiklanmadi.' });
      }
    } catch {
      setSaveNotice({ status: 'error', text: "JSON snapshot fayli o'qib bo'lmadi." });
    }
    e.target.value = '';
  };

  const handleRestoreBackupRow = async (backupKey: string) => {
    if (!currentUser) return;
    setSaveNotice({ status: 'saving', text: 'Zaxira nusxadan tiklanmoqda...' });
    const headers = await getKitestAuthHeaders();
    const res = await fetch(
      `/api/memory-core/backups/${encodeURIComponent(backupKey)}/restore`,
      { method: 'POST', headers }
    );
    const data = await res.json();
    if (res.ok) {
      setSaveNotice({
        status: 'saved',
        text: `Zaxiradan tiklandi: ${data.result?.restoredMemories || 0} xotira, ${data.result?.restoredNodes || 0} tugun.`,
      });
      await loadAllMemoryCore();
    } else {
      setSaveNotice({ status: 'error', text: data?.error || 'Tiklashda xatolik.' });
    }
  };

  const handleRunIntegrityCheck = async () => {
    if (!currentUser) return;
    setCheckingIntegrity(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/memory-core/integrity-check', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (data?.success) {
        setIntegrityReport(data.report);
        setSaveNotice({
          status: data.report.allHealthy ? 'saved' : 'error',
          text: data.report.allHealthy
            ? 'SHA-256 yaxlitlik tekshiruvi: barcha fayl va yozuvlar sog‘lom.'
            : 'Ayrim yozuvlarda xesh tafovuti aniqlandi.',
        });
      }
    } finally {
      setCheckingIntegrity(false);
    }
  };

  const handleCopySql = () => {
    if (!supabaseSql) return;
    navigator.clipboard.writeText(supabaseSql).then(() => {
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    });
  };

  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto my-8 p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-5">
        <div className="flex justify-center">
          <KitestAiAvatar size="xl" variant="circle" surface="auto" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            KITEST Infinite AI Memory Core
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
            Har bir suhbat, yuklangan fayl, kod loyihasi va shaxsiy bilim izlari faqat sizning
            hisobingizga bog‘langan himoyalangan doimiy xotira markazida saqlanadi.
          </p>
        </div>
        <button
          type="button"
          onClick={onRequireLogin}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Lock className="w-4 h-4" />
          <span>Memory Core uchun tizimga kirish</span>
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5 pb-12">
      {/* Top Bar Contract: Breadcrumb left + max 2 primary single-line actions right */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <KitestAiAvatar size="lg" variant="squircle" surface="auto" />
          <div className="min-w-0">
            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              KITEST / Memory Core · Doimiy AI Xotira Markazi
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
              Infinite AI Memory Core
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openCreateMemory}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Yangi Xotira</span>
          </button>
          <button
            type="button"
            onClick={handleCreateBackup}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4 text-amber-400" />
            <span>Zaxira Yaratish</span>
          </button>
        </div>
      </div>

      {/* Honest Live Backend, Sync & Offline Retry Queue Strip */}
      <div className="px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <span
              className={`w-2 h-2 rounded-full ${
                backendStatus?.activeEngine === 'supabase'
                  ? 'bg-emerald-500'
                  : 'bg-amber-500'
              }`}
            />
            {backendStatus?.activeEngine === 'supabase'
              ? `Supabase ulangan (${backendStatus.supabaseUrlMasked})`
              : 'Faol baza: Cloud SQL PostgreSQL + pgvector'}
          </span>

          <span className="text-slate-300 dark:text-slate-700">|</span>

          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              isOnline ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {isOnline ? 'Onlayn avtomatik saqlash faol' : 'Oflayn — lokal navbat faol'}
          </span>

          {pendingQueue.length > 0 && (
            <>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <button
                type="button"
                onClick={handleFlushQueue}
                className="text-amber-600 dark:text-amber-400 font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">{pendingQueue.length}</span> ta kutayotgan yozuvni sinxronlash
              </button>
            </>
          )}
        </div>

        {saveNotice.status !== 'idle' && (
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${
              saveNotice.status === 'saved'
                ? 'text-emerald-600 dark:text-emerald-400'
                : saveNotice.status === 'queued'
                ? 'text-amber-600 dark:text-amber-400'
                : saveNotice.status === 'error'
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-blue-600 dark:text-sky-400'
            }`}
          >
            {saveNotice.status === 'saved' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
            {saveNotice.status === 'queued' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            {saveNotice.status === 'error' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            {saveNotice.status === 'saving' && <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />}
            <span>{saveNotice.text}</span>
          </div>
        )}
      </div>

      {/* Section Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-2">
        {(
          [
            { id: 'overview', label: 'Umumiy Holat', icon: Layers },
            { id: 'memories', label: 'Xotiralar', icon: Brain },
            { id: 'search', label: 'Suhbatlar & Qidiruv', icon: Search },
            { id: 'files_projects', label: 'Fayllar & Loyihalar', icon: FolderGit2 },
            { id: 'backups', label: 'Zaxira, ZIP/JSON & Supabase', icon: FileArchive },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {loading && !stats && (
        <KitestEmblemLoader label="Memory Core yuklanmoqda..." size={68} />
      )}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Structured Tabular Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {[
              {
                label: 'SHAXSIY XOTIRA',
                val: stats?.totalMemories ?? 0,
                sub: `${stats?.pinnedMemories ?? 0} ta qadalgan`,
              },
              {
                label: 'SUHBAT & XABARLAR',
                val: stats?.totalMessages ?? 0,
                sub: `${stats?.totalConversations ?? 0} ta suhbat`,
              },
              {
                label: 'INDEKSLANGAN TUGUN',
                val: stats?.totalMemoryNodes ?? 0,
                sub: `${stats?.totalKnowledgeLinks ?? 0} ta bog'lanish`,
              },
              {
                label: 'FAYL & LOYIHALAR',
                val: (stats?.totalFiles ?? 0) + (stats?.totalProjects ?? 0),
                sub: `${stats?.totalProjectVersions ?? 0} ta kod versiyasi`,
              },
              {
                label: 'BAND QILINGAN HAJM',
                val: formatBytes(stats?.totalStorageBytes ?? 0),
                sub: `${stats?.totalBackups ?? 0} ta snapshot`,
              },
              {
                label: 'SHA-256 HIMOYA',
                val: stats?.verifiedHashCount ?? 0,
                sub: 'Xeshlangan yozuvlar',
              },
            ].map((item, idx) => (
              <div key={idx} className="p-4 space-y-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {item.label}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {loading ? '—' : item.val}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {item.sub}
                </div>
              </div>
            ))}
          </div>

          {/* Integrity & Recent Indexed Knowledge Timeline */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Avtomatik Indekslangan Bilimlar Tarixi
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Suhbatlar, yuklangan hujjatlar, loyiha o‘zgarishlari va faktlar SHA-256 hamda
                  vektorli indeks bilan saqlanadi.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunIntegrityCheck}
                  disabled={checkingIntegrity}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{checkingIntegrity ? 'Tekshirilmoqda...' : 'SHA-256 Tekshirish'}</span>
                </button>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('gemini_ai')}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    AI Studio&apos;ni ochish
                  </button>
                )}
              </div>
            </div>

            {integrityReport && (
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Fayllar: {integrityReport.files.verified}/{integrityReport.files.total}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Tugunlar: {integrityReport.memoryNodes.verified}/{integrityReport.memoryNodes.total}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  Zaxiralar: {integrityReport.backups.verified}/{integrityReport.backups.total}
                </span>
                <span className="text-slate-500">
                  Tekshirildi: {formatShortDate(integrityReport.checkedAt)}
                </span>
              </div>
            )}

            {loading ? (
              <div className="p-4 space-y-2">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-10 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse"
                  />
                ))}
              </div>
            ) : nodes.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Hali indekslangan bilim tugunlari yo‘q. AI Ustoz bilan suhbatlashing yoki birinchi
                  xotirani qo‘shing.
                </p>
                <button
                  type="button"
                  onClick={openCreateMemory}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Birinchi xotirani saqlash
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {nodes.slice(0, 20).map((n) => (
                  <div
                    key={n.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                        <span className="text-blue-600 dark:text-sky-400 font-semibold">
                          {n.nodeType}
                        </span>
                        <span>·</span>
                        <span>{n.syncTarget}</span>
                        <span>·</span>
                        <span className="truncate max-w-[140px]">
                          #{n.contentHash ? n.contentHash.slice(0, 10) : '—'}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {n.title}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                        {n.summary}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {formatShortDate(n.updatedAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MEMORIES MANAGER */}
      {activeTab === 'memories' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {MEMORY_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryFilter(c.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    categoryFilter === c.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={memoryQuery}
                onChange={(e) => setMemoryQuery(e.target.value)}
                placeholder="Xotiralardan qidirish..."
                className="w-full py-1.5 pl-8 pr-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {filteredMemories.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Mos xotira yozuvlari topilmadi.
                </p>
                <button
                  type="button"
                  onClick={openCreateMemory}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Yangi xotira qo&apos;shish
                </button>
              </div>
            ) : (
              filteredMemories.map((m) => (
                <div
                  key={m.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                      <span className="text-blue-600 dark:text-sky-400 font-semibold">
                        {m.category}
                      </span>
                      <span>·</span>
                      <span>Muhimlik {m.importance}/10</span>
                      <span>·</span>
                      <span>Manba: {m.source}</span>
                      {m.isPinned && (
                        <>
                          <span>·</span>
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">
                            QADALGAN
                          </span>
                        </>
                      )}
                      {!m.isEnabled && (
                        <>
                          <span>·</span>
                          <span className="text-rose-500 font-semibold">O&apos;CHIRILGAN</span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {m.title}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap">
                      {m.content}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleMemoryFlag(m, { isPinned: !m.isPinned })}
                      title={m.isPinned ? 'Qadashni yechish' : 'Yuqoriga qadash'}
                      className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
                        m.isPinned
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-400'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {m.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleMemoryFlag(m, { isEnabled: !m.isEnabled })}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {m.isEnabled ? 'Faol' : 'Nofaol'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditMemory(m)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-blue-600 dark:hover:text-sky-400 cursor-pointer"
                      title="Tahrirlash"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMemory(m.id)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      title="O'chirish"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: HYBRID SEMANTIC + FULL-TEXT SEARCH & CONVERSATION ARCHIVE */}
      {activeTab === 'search' && (
        <div className="space-y-5">
          <form onSubmit={handleUniversalSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={universalQuery}
                onChange={(e) => setUniversalQuery(e.target.value)}
                placeholder="Barcha oldingi suhbatlar, fayllar, loyihalar va faktlar ichidan ma'no bo'yicha qidiring..."
                className="w-full py-2.5 pl-10 pr-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {searching ? 'Qidirilmoqda...' : 'Gibrid Qidiruv'}
            </button>
          </form>

          {searchResults && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  &ldquo;{searchResults.query}&rdquo; bo&apos;yicha topildi:{' '}
                  <span className="font-mono tabular-nums">{searchResults.totalMatched}</span> ta
                  natija
                </span>
                <button
                  type="button"
                  onClick={() => setSearchResults(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Tozalash
                </button>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {[
                  ...(searchResults.memories || []),
                  ...(searchResults.conversationSnippets || []),
                  ...(searchResults.knowledgeNodes || []),
                  ...(searchResults.fileMatches || []),
                  ...(searchResults.projectMatches || []),
                ].map((item: any, idx: number) => (
                  <div key={idx} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                        <span className="text-blue-600 dark:text-sky-400 font-semibold">
                          {item.sourceType}
                        </span>{' '}
                        · {item.category} · Moslik {Math.round((item.score || 0) * 100)}%
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {item.snippet}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      {formatShortDate(item.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Full Conversation Archive + Transcript Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between">
                <span>Barcha Suhbatlar Arxivi ({conversations.length})</span>
                <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[480px] overflow-y-auto">
                {conversations.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Hozircha saqlangan suhbatlar mavjud emas.
                  </div>
                ) : (
                  conversations.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleOpenConversation(c.id)}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer space-y-1 ${
                        selectedConv?.conversation?.id === c.id
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {c.title}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                          {c.messageCount} xabar
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {c.lastMessagePreview || 'Bo‘sh suhbat'}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[540px]">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white">
                {selectedConv
                  ? selectedConv.conversation.title
                  : 'To‘liq suhbat mazmunini ko‘rish uchun chapdan tanlang'}
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {!selectedConv ? (
                  <div className="text-xs text-slate-500 py-12 text-center">
                    Har bir suhbatdagi foydalanuvchi xabarlari va KITESTAI javoblari SHA-256 xeshi
                    bilan saqlanadi.
                  </div>
                ) : (
                  selectedConv.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`p-3 rounded-xl border text-xs space-y-1 ${
                        msg.role === 'user'
                          ? 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                          : 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200/70 dark:border-blue-900/50'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase text-slate-500">
                        <span>{msg.role === 'user' ? 'FOYDALANUVCHI' : 'KITESTAI'}</span>
                        <span className="tabular-nums">{formatShortDate(msg.createdAt)}</span>
                      </div>
                      <div className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FILES VAULT & PROJECT VERSION HISTORY */}
      {activeTab === 'files_projects' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Uploaded Files Vault */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Fayllar va Hujjatlar Ombori ({filesList.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  SHA-256 dublikat tekshiruvi + avtomatik matn ajratish
                </p>
              </div>
              <input
                ref={fileUploadRef}
                type="file"
                onChange={handleUploadVaultFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileUploadRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Fayl Yuklash</span>
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
              {filesList.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Hozircha saqlangan fayllar yo&apos;q. PDF, DOCX, TXT, kod yoki rasm yuklang.
                </div>
              ) : (
                filesList.map((f) => (
                  <div
                    key={f.fileKey}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[11px] font-mono uppercase text-slate-500">
                        <span>{f.storageProvider || 'cloudsql'}</span>
                        <span>·</span>
                        <span className="tabular-nums">{formatBytes(f.sizeBytes)}</span>
                        {f.contentHash && (
                          <>
                            <span>·</span>
                            <span>sha256:{String(f.contentHash).slice(0, 8)}</span>
                          </>
                        )}
                      </div>
                      <a
                        href={f.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-blue-600 dark:text-sky-400 hover:underline flex items-center gap-1.5 truncate"
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{f.fileName}</span>
                      </a>
                      {f.extractedPreview && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {f.extractedPreview}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFile(f.fileKey)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Project Version History */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Loyihalar &amp; Versiyalar Tarixi ({projectsList.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Har bir kod o‘zgarishi saqlanadi va istalgan versiyaga qaytarish mumkin
                </p>
              </div>
              <History className="w-4 h-4 text-slate-400" />
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[520px] overflow-y-auto">
              {projectsList.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  AI Studio&apos;da yaratilgan loyihalar va versiyalar bu yerda avtomatik ko&apos;rinadi.
                </div>
              ) : (
                projectsList.map((p) => (
                  <div key={p.projectKey} className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {p.title}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {p.projectType} · {p.filesCount} fayl · {(p.versions || []).length} versiya
                        </div>
                      </div>
                    </div>
                    {(p.versions || []).length > 0 && (
                      <div className="space-y-1.5 pl-3 border-l border-slate-200 dark:border-slate-800">
                        {p.versions.slice(0, 5).map((v: any) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-bold text-blue-600 dark:text-sky-400">
                                v{v.versionNumber}
                              </span>{' '}
                              <span className="text-slate-700 dark:text-slate-300 truncate">
                                {v.summary || v.promptUsed || 'Saqlangan versiya'}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRestoreProjectVersion(p.projectKey, v.id)}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Tiklash</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: BACKUPS, ZIP + JSON EXPORT/RESTORE & SUPABASE SQL */}
      {activeTab === 'backups' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <FileArchive className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                <span>To&apos;liq ZIP Arxiv Eksport</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Barcha xotiralar, suhbatlar, kod fayllari, versiyalar, yuklangan fayllar va SQL
                sxemani bitta ZIP arxivga yuklab oling.
              </p>
              <button
                type="button"
                disabled={busyExport}
                onClick={() => handleDownloadExport('zip')}
                className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ZIP Arxivni Yuklab Olish</span>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <FileJson className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>JSON Snapshot Eksport</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Barcha ma&apos;lumotlarni tuzilgan yagona JSON snapshot ko&apos;rinishida saqlab
                qo&apos;ying.
              </p>
              <button
                type="button"
                disabled={busyExport}
                onClick={() => handleDownloadExport('json')}
                className="w-full py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON Snapshot Yuklash</span>
              </button>
            </div>

            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Upload className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Snapshotdan Tiklash</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Tiklashdan oldin avtomatik xavfsizlik nusxasi olinadi — hech qanday ma&apos;lumot
                yo&apos;qolmaydi.
              </p>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreFromFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => restoreInputRef.current?.click()}
                className="w-full py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>JSON Fayldan Tiklash</span>
              </button>
            </div>
          </div>

          {/* Saved Checkpoints Table */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Saqlangan Zaxira Nusxalari ({backups.length})
              </span>
              <button
                type="button"
                onClick={handleCreateBackup}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Hozir Zaxira Olish
              </button>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {backups.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Hali zaxira nusxasi yaratilmagan. Birinchi snapshotni yarating.
                </div>
              ) : (
                backups.map((b) => (
                  <div
                    key={b.backupKey}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white">{b.title}</div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {b.backupType} · {b.itemCount} yozuv · {formatBytes(b.sizeBytes)} · sha256:
                        {b.checksumSha256.slice(0, 10)} · {formatShortDate(b.createdAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreBackupRow(b.backupKey)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Shu nusxadan tiklash
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* External Supabase Connection Guide & RLS SQL */}
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Tashqi Supabase PostgreSQL + Storage + RLS Sozlamasi
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  AI Studio <strong>Settings &gt; Secrets</strong> bo‘limida{' '}
                  <code className="font-mono">SUPABASE_URL</code>,{' '}
                  <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> va{' '}
                  <code className="font-mono">SUPABASE_STORAGE_BUCKET</code> o‘zgaruvchilarini
                  kiriting, so‘ngra quyidagi SQL skriptni Supabase SQL Editor&apos;da ishga
                  tushiring.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopySql}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedSql ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedSql ? 'Nusxalandi' : 'SQL Skriptni Nusxalash'}</span>
              </button>
            </div>
            <pre className="p-4 text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 overflow-x-auto max-h-72 leading-relaxed">
              {supabaseSql || '-- SQL yuklanmoqda...'}
            </pre>
          </div>
        </div>
      )}

      {/* Create / Edit Memory Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitMemory}
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {editingMemory ? 'Xotirani Tahrirlash' : "Yangi Doimiy Xotira Qo'shish"}
              </h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Kategoriya
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  {MEMORY_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Muhimlik (1-10)
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={formImportance}
                  onChange={(e) => setFormImportance(Number(e.target.value) || 5)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Sarlavha
              </label>
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Masalan: IELTS va Matematika maqsadim"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Aniq mazmun
              </label>
              <textarea
                required
                rows={4}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                placeholder="KITESTAI doim eslab qolishi kerak bo'lgan ma'lumot..."
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={formPinned}
                onChange={(e) => setFormPinned(e.target.checked)}
                className="rounded"
              />
              <span>Doimo ustuvor kontekstda qadab qo&apos;yish</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
