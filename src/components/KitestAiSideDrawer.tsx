import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import JSZip from 'jszip';
import {
  X,
  Send,
  Sparkles,
  User as UserIcon,
  Copy,
  Check,
  RotateCcw,
  Maximize2,
  Database,
  Zap,
  BookOpen,
  PlayCircle,
  MessageSquare,
  FileText,
  ArrowUpRight,
  Brain,
  Trash2,
  LayoutGrid,
  Square,
  Code2,
  Eye,
  Download,
  Rocket,
  Folder,
  FolderOpen,
  FileCode2,
  ChevronRight,
  ChevronDown,
  Terminal,
  RefreshCw,
  Monitor,
  Smartphone,
  Tablet,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Image as ImageIcon,
  Video,
  Music,
  Play,
  PanelRightOpen,
  PanelRightClose,
  Gamepad2,
  FlaskConical,
  Mic,
  AudioLines,
} from 'lucide-react';
import { User } from '../types';
import { triggerScreenEmotionBurst, triggerSantaFlightNow } from './NewYearOverlay';
import { VoiceAiModal } from './VoiceAiModal';
import { playKitestSound } from './KitestEmblem';
import { KitestAiAvatar, KitestAnimatedRibbonEmblem } from './KitestAiEmblem';
import { WinterFrostComposer } from './WinterFrostComposer';
import { AiQuillWritingIndicator, PencilRevealBlock } from './AiQuillWritingIndicator';
import { KitestVideoScenePlayer } from './KitestVideoScenePlayer';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import {
  enqueueMemoryMutation,
  sendMemoryMutationWithQueue,
} from '../utils/memoryOfflineQueue';
import {
  bundleProjectFilesToHtml,
  countDistinctFolders,
  detectPrimaryLanguageAndCommands,
  extractTestFiles,
  isWebRunnableProject,
  BundleableProjectFile,
} from '../utils/projectBundler';

interface DrawerArtifactData {
  projectKey?: string;
  title: string;
  projectType: string;
  summary: string;
  files: BundleableProjectFile[];
}

interface DrawerMediaItem {
  mediaType: 'image' | 'video' | 'music' | 'video_scene';
  url: string;
  mimeType: string;
  title: string;
  prompt?: string;
  lyrics?: string;
  htmlCode?: string;
  aspectRatio?: string;
  durationSec?: number;
}

interface DrawerQuizArtifact {
  quizKey?: string;
  title: string;
  subject: string;
  topic?: string;
  launchPin?: string;
  questions: Array<{
    id?: string;
    text: string;
    options: string[];
    correctIndex?: number;
    correctOptionIndex?: number;
    explanation?: string;
  }>;
  rawAction?: any;
}

interface DrawerWorkflowStep {
  id: string;
  label: string;
  status: 'in_progress' | 'done' | 'error';
  detail?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  artifact?: DrawerArtifactData;
  mediaArtifacts?: DrawerMediaItem[];
  quizArtifact?: DrawerQuizArtifact;
  workflowSteps?: DrawerWorkflowStep[];
  executedActions?: Array<{ label?: string; raw?: any }>;
  autoSavedMemory?: boolean;
  confirmedSaved?: boolean;
  queuedOffline?: boolean;
  retrievedCount?: number;
  isError?: boolean;
  retryPrompt?: string;
}

interface DrawerMemoryItem {
  id: number;
  category: string;
  title: string;
  content: string;
  isEnabled: boolean;
}

interface KitestAiSideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  soundEnabled?: boolean;
  onNavigateToFullTab?: () => void;
  onNavigateTab?: (tab: string) => void;
}

const STORAGE_KEY = 'kitest_side_ai_history_v2';

const DEFAULT_PROMPTS = [
  {
    label: "3D Jonli Olam yarat (Three.js)",
    prompt:
      "Three.js bilan kunduzi-kechasi almashadigan, daraxtlari, suvi, qushlari va boshqariladigan qahramoni bor 3D Jonli Olam o'yinini yarat!",
  },
  {
    label: "Platforma / Sayt yarat (ko'p faylli)",
    prompt:
      "Zamonaviy o'quv platformasi web ilovasini papkalar, modullar va testlar bilan yaratib ber, ko'z oldimda jonli ishlasin!",
  },
  {
    label: 'Python / C++ / TS + Testlar',
    prompt:
      "Python tilida Clean Architecture asosida kitoblar va testlar boshqaruvi loyihasini avtomatik pytest testlari bilan yaratib ber!",
  },
  {
    label: 'KITEST QUIZ & Test yarat',
    prompt:
      "Informatika fanidan 5 ta qiziqarli KITEST QUIZ savoli yaratib ber va KITEST QUIZni och.",
  },
];

const PLATFORM_QUICK_LINKS: Array<{
  id: string;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  {
    id: 'kitest_lite',
    label: 'KITEST QUIZ',
    desc: "Kahoot uslubida jonli viktorina",
    icon: Zap,
    accent: 'from-violet-600 to-indigo-600',
  },
  {
    id: 'books',
    label: '3D Kitoblar',
    desc: "3D darsliklar va ochiq o'qish",
    icon: BookOpen,
    accent: 'from-emerald-600 to-teal-600',
  },
  {
    id: 'courses',
    label: 'Video Academy',
    desc: "Professional video kurslar",
    icon: PlayCircle,
    accent: 'from-sky-600 to-blue-600',
  },
  {
    id: 'gram',
    label: 'KitestGram',
    desc: "Jonli ta'lim hamjamiyat chati",
    icon: MessageSquare,
    accent: 'from-fuchsia-600 to-purple-600',
  },
  {
    id: 'tests',
    label: 'Testlar',
    desc: "Olimpiada va fan testlari",
    icon: FileText,
    accent: 'from-amber-600 to-orange-600',
  },
  {
    id: 'ai',
    label: 'AI Studio',
    desc: "Sayt, o'yin va kod yaratish",
    icon: Sparkles,
    accent: 'from-indigo-600 to-cyan-600',
  },
  {
    id: 'memory_core',
    label: 'Memory Core',
    desc: "Cheksiz xotira va zaxira",
    icon: Database,
    accent: 'from-amber-600 to-orange-600',
  },
];

interface DrawerTreeNode {
  name: string;
  fullPath: string;
  folders: Map<string, DrawerTreeNode>;
  files: BundleableProjectFile[];
}

function buildDrawerFileTree(files: BundleableProjectFile[]): DrawerTreeNode {
  const root: DrawerTreeNode = { name: '', fullPath: '', folders: new Map(), files: [] };
  for (const f of files) {
    const clean = String(f.path || '').replace(/^\/+/, '');
    const parts = clean.split('/').filter(Boolean);
    if (parts.length <= 1) {
      root.files.push(f);
      continue;
    }
    let cursor = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      const nextPath = cursor.fullPath ? `${cursor.fullPath}/${seg}` : seg;
      let child = cursor.folders.get(seg);
      if (!child) {
        child = { name: seg, fullPath: nextPath, folders: new Map(), files: [] };
        cursor.folders.set(seg, child);
      }
      cursor = child;
    }
    cursor.files.push(f);
  }
  return root;
}

const DrawerFolderTree: React.FC<{
  files: BundleableProjectFile[];
  plannedPaths?: string[];
  selectedPath: string;
  onSelect: (path: string) => void;
  buildingPath?: string | null;
  completedPaths?: string[];
}> = ({ files, plannedPaths = [], selectedPath, onSelect, buildingPath, completedPaths = [] }) => {
  const existingSet = useMemo(() => new Set(files.map((f) => f.path)), [files]);
  const combinedFiles = useMemo(() => {
    const merged = [...files];
    for (const p of plannedPaths) {
      if (p && !existingSet.has(p)) {
        merged.push({ path: p, language: 'text', content: '' });
      }
    }
    return merged;
  }, [files, plannedPaths, existingSet]);
  const tree = useMemo(() => buildDrawerFileTree(combinedFiles), [combinedFiles]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const completedSet = useMemo(() => new Set(completedPaths), [completedPaths]);

  const renderNode = (node: DrawerTreeNode, depth: number): React.ReactNode => {
    const folders = Array.from(node.folders.values()).sort((a, b) => a.name.localeCompare(b.name));
    const list = [...node.files].sort((a, b) => a.path.localeCompare(b.path));
    return (
      <>
        {folders.map((folder) => {
          const isClosed = Boolean(collapsed[folder.fullPath]);
          return (
            <div key={folder.fullPath}>
              <button
                type="button"
                onClick={() =>
                  setCollapsed((p) => ({ ...p, [folder.fullPath]: !p[folder.fullPath] }))
                }
                style={{ paddingLeft: `${depth * 10 + 6}px` }}
                className="w-full py-1 pr-2 rounded-lg text-[11px] font-mono font-semibold text-slate-300 hover:bg-slate-800 flex items-center gap-1.5 text-left cursor-pointer"
              >
                {isClosed ? (
                  <ChevronRight className="w-3 h-3 shrink-0 opacity-70" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                )}
                {isClosed ? (
                  <Folder className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                )}
                <span className="truncate">{folder.name}</span>
              </button>
              {!isClosed && renderNode(folder, depth + 1)}
            </div>
          );
        })}
        {list.map((f) => {
          const name = f.path.split('/').pop() || f.path;
          const active = selectedPath === f.path;
          const isPending = !existingSet.has(f.path);
          const isWriting = buildingPath === f.path;
          const isJustDone = completedSet.has(f.path);
          return (
            <button
              key={f.path}
              type="button"
              disabled={isPending && !isWriting}
              onClick={() => {
                if (!isPending) onSelect(f.path);
              }}
              style={{ paddingLeft: `${depth * 10 + (depth > 0 ? 16 : 8)}px` }}
              className={`w-full py-1 pr-2 rounded-lg text-[11px] font-mono flex items-center justify-between gap-1 text-left transition-colors ${
                active
                  ? 'bg-indigo-600 text-white font-bold cursor-pointer'
                  : isWriting
                  ? 'bg-indigo-500/20 text-sky-300 font-semibold'
                  : isPending
                  ? 'text-slate-500 opacity-65 cursor-default'
                  : 'text-slate-300 hover:bg-slate-800/80 cursor-pointer'
              }`}
              title={f.path}
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                {isWriting ? (
                  <Loader2 className="w-3 h-3 shrink-0 animate-spin text-sky-400" />
                ) : isJustDone ? (
                  <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-400" />
                ) : (
                  <FileCode2 className="w-3 h-3 shrink-0 opacity-80" />
                )}
                <span className="truncate">{name}</span>
              </span>
              <span className="text-[10px] opacity-65 tabular-nums shrink-0">
                {isWriting ? '...' : isPending ? 'reja' : String(f.content || '').split('\n').length}
              </span>
            </button>
          );
        })}
      </>
    );
  };

  return <div className="space-y-0.5">{renderNode(tree, 0)}</div>;
};

const DrawerInlineQuizCard: React.FC<{
  quiz: DrawerQuizArtifact;
  onLaunchKahoot: () => void;
}> = ({ quiz, onLaunchKahoot }) => {
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const qs = Array.isArray(quiz.questions) ? quiz.questions : [];
  const correctTotal = qs.reduce((acc, q, i) => {
    const right =
      typeof q.correctIndex === 'number'
        ? q.correctIndex
        : typeof q.correctOptionIndex === 'number'
        ? q.correctOptionIndex
        : 0;
    return acc + (answers[i] === right ? 1 : 0);
  }, 0);

  return (
    <div className="mt-2 rounded-xl border border-indigo-200 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden text-slate-900 dark:text-slate-100">
      <div className="px-3 py-2 bg-indigo-50 dark:bg-slate-900 border-b border-indigo-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-indigo-600 dark:text-sky-400">
            {quiz.subject} · {qs.length} savol
            {quiz.launchPin ? ` · PIN ${quiz.launchPin}` : ''}
          </div>
          <div className="text-xs font-extrabold truncate">{quiz.title}</div>
        </div>
        <div className="flex items-center gap-2">
          {Object.keys(answers).length > 0 && (
            <span className="text-[11px] font-bold text-emerald-600 tabular-nums">
              {correctTotal}/{qs.length}
            </span>
          )}
          <button
            type="button"
            onClick={onLaunchKahoot}
            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>QUIZga o&apos;tish</span>
          </button>
        </div>
      </div>
      <div className="p-2.5 space-y-2.5 max-h-60 overflow-y-auto">
        {qs.map((q, qIdx) => {
          const picked = answers[qIdx];
          const hasPicked = typeof picked === 'number';
          const right =
            typeof q.correctIndex === 'number'
              ? q.correctIndex
              : typeof q.correctOptionIndex === 'number'
              ? q.correctOptionIndex
              : 0;
          return (
            <div key={q.id || qIdx} className="space-y-1.5 text-xs">
              <div className="font-semibold">
                {qIdx + 1}. {q.text}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {(q.options || []).map((opt, oIdx) => {
                  let cls =
                    'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-400';
                  if (hasPicked) {
                    if (oIdx === right) {
                      cls =
                        'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-bold';
                    } else if (picked === oIdx) {
                      cls = 'bg-rose-50 dark:bg-rose-950/60 border-rose-500 text-rose-600';
                    }
                  }
                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={hasPicked}
                      onClick={() => setAnswers((p) => ({ ...p, [qIdx]: oIdx }))}
                      className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${cls}`}
                    >
                      <strong>{String.fromCharCode(65 + oIdx)}.</strong> {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const createWelcomeMessage = (userName?: string): ChatMessage => {
  const newYearOn =
    typeof window === 'undefined' || localStorage.getItem('kitest_new_year_mode') !== 'false';
  const greetingPrefix = newYearOn
    ? `🎄❄️ **Yangi yilingiz muborak bölsin, ${userName || 'döstim'}!** ✨🎉\n\n`
    : `Assalomu alaykum, ${userName || 'döstim'}! ✨ `;
  return {
    id: 'msg_welcome',
    role: 'model',
    text: `${greetingPrefix}Men **KITESTAI** yordamçingizman (yaratuvçi: **Jumaqulov Behruz**). Sizga quvonç va ilhom bilan yordam berişga tayyorman! 🚀\n\nPlatformaning istalgan joyidan **100 tagaça faylli 3D jonli olam, web platforma**, Python/C++/Java/Rust/Go/TS dasturlar, testlar, rasmlar, video sahnalar va **KITEST QUIZ** savollarini köz oldingizda yaratib beraman!`,
    timestamp: new Date().toLocaleTimeString('uz-UZ', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
};

export const KitestAiSideDrawer: React.FC<KitestAiSideDrawerProps> = ({
  isOpen,
  onClose,
  currentUser,
  soundEnabled = true,
  onNavigateToFullTab,
  onNavigateTab,
}) => {
  const storageKey = `${STORAGE_KEY}_${currentUser?.id || 'guest'}`;

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {}
    return [createWelcomeMessage(currentUser?.name)];
  });

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingStatus, setStreamingStatus] = useState('');
  const [streamingSteps, setStreamingSteps] = useState<DrawerWorkflowStep[]>([]);
  const [typingMsgId, setTypingMsgId] = useState<string | null>(null);
  const [deepMode, setDeepMode] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [newYearOn, setNewYearOn] = useState<boolean>(
    () => typeof window === 'undefined' || localStorage.getItem('kitest_new_year_mode') !== 'false'
  );
  useEffect(() => {
    const syncNy = () => setNewYearOn(localStorage.getItem('kitest_new_year_mode') !== 'false');
    window.addEventListener('kitest:newyear-change', syncNy);
    window.addEventListener('storage', syncNy);
    return () => {
      window.removeEventListener('kitest:newyear-change', syncNy);
      window.removeEventListener('storage', syncNy);
    };
  }, []);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [enabledMemoryCount, setEnabledMemoryCount] = useState<number>(0);
  const [memoriesList, setMemoriesList] = useState<DrawerMemoryItem[]>([]);
  const [showMemoryPanel, setShowMemoryPanel] = useState(false);
  const [allowAutoMemory, setAllowAutoMemory] = useState(true);
  const [newMemTitle, setNewMemTitle] = useState('');
  const [newMemContent, setNewMemContent] = useState('');
  const [memFeedback, setMemFeedback] = useState('');
  const [savedMemIds, setSavedMemIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showQuickExplorer, setShowQuickExplorer] = useState<boolean>(false);

  // Sliding Split-Workspace state inside the Drawer (supports up to 100 files across all languages)
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [workspaceProject, setWorkspaceProject] = useState<DrawerArtifactData | null>(null);
  const [workspaceTab, setWorkspaceTab] = useState<'preview' | 'code' | 'tests' | 'console'>('preview');
  const [selectedFilePath, setSelectedFilePath] = useState('');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewNonce, setPreviewNonce] = useState(0);
  const [consoleLogs, setConsoleLogs] = useState<Array<{ type: string; text: string; time: string }>>(
    []
  );
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishMsg, setPublishMsg] = useState<string | null>(null);
  const [mobileSplitTab, setMobileSplitTab] = useState<'chat' | 'workspace'>('chat');
  const [isBuildingWorkspace, setIsBuildingWorkspace] = useState(false);
  const [buildingFilePath, setBuildingFilePath] = useState<string | null>(null);
  const [completedFilePaths, setCompletedFilePaths] = useState<string[]>([]);
  const [plannedTotalFiles, setPlannedTotalFiles] = useState<number>(0);
  const [plannedPaths, setPlannedPaths] = useState<string[]>([]);
  const [currentBatchLabel, setCurrentBatchLabel] = useState<string>('');
  const [fileSearch, setFileSearch] = useState<string>('');

  const drawerScrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const drawerAbortRef = useRef<AbortController | null>(null);
  const conversationIdRef = useRef<number | null>(conversationId);
  const skipAutoRestoreRef = useRef<boolean>(false);

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          return;
        }
      }
    } catch {}
    setMessages([createWelcomeMessage(currentUser?.name)]);
    setConversationId(null);
  }, [storageKey, currentUser?.name]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.data?.source !== 'kitest-ai-preview') return;
      const now = new Date().toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setConsoleLogs((prev) => [
        ...prev.slice(-60),
        { type: ev.data.type || 'log', text: String(ev.data.payload || ''), time: now },
      ]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const refreshDrawerMemoriesAndConv = React.useCallback(async () => {
    if (!currentUser || currentUser.isIncognito) {
      setMemoriesList([]);
      setEnabledMemoryCount(0);
      return;
    }
    try {
      const headers = await getKitestAuthHeaders();
      const [memRes, convRes] = await Promise.all([
        fetch('/api/ai/memories', { headers }),
        fetch('/api/ai/conversations', { headers }),
      ]);
      if (memRes.ok) {
        const md = await memRes.json();
        if (Array.isArray(md.memories)) {
          setMemoriesList(md.memories);
          setEnabledMemoryCount(md.memories.filter((m: any) => m.isEnabled).length);
        }
      }
      if (convRes.ok) {
        const data = await convRes.json();
        if (typeof data.enabledMemoryCount === 'number') {
          setEnabledMemoryCount(data.enabledMemoryCount);
        }
        if (
          !conversationIdRef.current &&
          !skipAutoRestoreRef.current &&
          Array.isArray(data.conversations) &&
          data.conversations.length > 0
        ) {
          const latestId = data.conversations[0].id;
          const msgRes = await fetch(`/api/ai/conversations/${latestId}/messages`, { headers });
          const msgData = await msgRes.json();
          if (msgRes.ok && Array.isArray(msgData.messages) && msgData.messages.length > 0) {
            setConversationId(latestId);
            setMessages(
              msgData.messages.map((m: any) => {
                let parsedMeta: any = {};
                try {
                  parsedMeta =
                    typeof m.sourcesJson === 'string'
                      ? JSON.parse(m.sourcesJson || '{}')
                      : m.sourcesJson || {};
                } catch {}
                return {
                  id: `sql_${m.id}`,
                  role: m.role === 'user' ? 'user' : 'model',
                  text: m.content,
                  artifact: parsedMeta?.artifact || undefined,
                  quizArtifact: parsedMeta?.quizArtifact || undefined,
                  mediaArtifacts: Array.isArray(parsedMeta?.mediaArtifacts)
                    ? parsedMeta.mediaArtifacts
                    : undefined,
                  executedActions: Array.isArray(parsedMeta?.executedActions)
                    ? parsedMeta.executedActions
                    : undefined,
                  timestamp: m.createdAt
                    ? new Date(m.createdAt).toLocaleTimeString('uz-UZ', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '',
                };
              })
            );
          }
        }
      }
    } catch {}
  }, [currentUser]);

  useEffect(() => {
    try {
      const compact = messages.slice(-30).map((m) => ({
        ...m,
        mediaArtifacts: m.mediaArtifacts?.map((med) => ({
          ...med,
          htmlCode: undefined,
        })),
      }));
      localStorage.setItem(storageKey, JSON.stringify(compact));
    } catch {}
  }, [messages, storageKey]);

  useEffect(() => {
    if (!isOpen) return;
    setTimeout(() => {
      const box = drawerScrollRef.current;
      if (box) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
      inputRef.current?.focus();
    }, 150);
    void refreshDrawerMemoriesAndConv();
  }, [isOpen, refreshDrawerMemoriesAndConv]);

  useEffect(() => {
    const onAuthOrMem = () => {
      void refreshDrawerMemoriesAndConv();
    };
    window.addEventListener('kitest:auth_ready', onAuthOrMem);
    window.addEventListener('kitest:memories_changed', onAuthOrMem);
    return () => {
      window.removeEventListener('kitest:auth_ready', onAuthOrMem);
      window.removeEventListener('kitest:memories_changed', onAuthOrMem);
    };
  }, [refreshDrawerMemoriesAndConv]);

  useEffect(() => {
    const box = drawerScrollRef.current;
    if (box) {
      box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, streamingText, isLoading]);

  const openProjectInSplitWorkspace = (art: DrawerArtifactData) => {
    const files = Array.isArray(art.files) ? art.files.slice(0, 100) : [];
    const normalized: DrawerArtifactData = { ...art, files };
    setWorkspaceProject(normalized);
    setSelectedFilePath(files[0]?.path || '');
    setWorkspaceTab('preview');
    setConsoleLogs([]);
    setPublishMsg(null);
    setPlannedPaths([]);
    setPlannedTotalFiles(files.length);
    setCurrentBatchLabel('');
    setWorkspaceOpen(true);
    setMobileSplitTab('workspace');
  };

  const handleDownloadWorkspaceZip = async (project: DrawerArtifactData) => {
    const zip = new JSZip();
    for (const f of project.files) {
      zip.file(f.path, f.content || '');
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.title || 'kitest-project')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePublishWorkspace = async (project: DrawerArtifactData) => {
    setPublishBusy(true);
    setPublishMsg(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/studio/publish', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectKey: project.projectKey || undefined,
          title: project.title,
          description: project.summary || '',
          mode: project.projectType || 'website',
          prompt: project.title,
          files: project.files,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPublishMsg(data.error || 'Naşr qilişda xatolik.');
      } else {
        const liveHref =
          data.prettyPath || `/app/${encodeURIComponent(data.slug)}/`;
        setPublishMsg(
          data.brandUrl && /^https?:\/\//i.test(data.brandUrl)
            ? data.brandUrl
            : `${window.location.origin}${liveHref}`
        );
      }
    } catch {
      setPublishMsg("Server bilan bog'lanishda xatolik.");
    } finally {
      setPublishBusy(false);
    }
  };

  const activeWorkspaceFile = useMemo(() => {
    if (!workspaceProject?.files?.length) return null;
    return (
      workspaceProject.files.find((f) => f.path === selectedFilePath) || workspaceProject.files[0]
    );
  }, [workspaceProject, selectedFilePath]);

  const workspaceHasWebEntry = useMemo(
    () => Boolean(workspaceProject?.files?.length && isWebRunnableProject(workspaceProject.files)),
    [workspaceProject]
  );

  const workspaceTestFiles = useMemo(
    () => extractTestFiles(workspaceProject?.files || []),
    [workspaceProject]
  );

  const workspaceLangMeta = useMemo(
    () =>
      detectPrimaryLanguageAndCommands(
        workspaceProject?.files || [],
        workspaceProject?.projectType
      ),
    [workspaceProject]
  );

  const filteredWorkspaceFiles = useMemo(() => {
    const list = workspaceProject?.files || [];
    const q = fileSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((f) => f.path.toLowerCase().includes(q));
  }, [workspaceProject, fileSearch]);

  const workspaceSrcDoc = useMemo(() => {
    if (!workspaceProject?.files?.length) return '';
    return bundleProjectFilesToHtml(workspaceProject.files, workspaceProject.title, {
      includeBridge: true,
      projectType: workspaceProject.projectType,
    });
  }, [workspaceProject]);

  const askGeminiRestFallback = async (
    textToSend: string,
    historyPayload: Array<{ role: 'user' | 'model'; text: string }>
  ): Promise<string> => {
    const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/ai/ask-gemini', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt: textToSend,
        history: historyPayload,
        userName: currentUser?.name || "O'quvchi",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Server xatosi (${res.status})`);
    }
    return String(data.answer || 'Javob tayyorlandi.');
  };

  const isProjectBuildIntent = (rawPrompt: string): boolean => {
    const lower = rawPrompt.toLowerCase();
    const hasBuildVerb =
      /\b(yarat|yasa|yasab|qur|tuzib|yozib|ishlab|build|create|make|generate)\b/i.test(lower);
    const hasProjectNoun =
      /\b(platforma|sayt|veb|web|o'yin|oyin|game|ilova|app|simulyator|simulyatsiya|dastur|kalkulyator|dashboard|portal|olam|dunyo|3d|python|react|typescript|c\+\+|java|kotlin|rust|golang|sql|html|tizim)\b/i.test(
        lower
      );
    const isQuizOrMediaOnly =
      /\b(viktorina|quiz|kahoot|rasm|surat|musiqa|qo'shiq|video\s*kurs|darslik|kitob)\b/i.test(
        lower
      ) && !/\b(platforma|sayt|veb|o'yin|oyin|game|ilova|simulyator|olam|dunyo|3d)\b/i.test(lower);
    return hasBuildVerb && hasProjectNoun && !isQuizOrMediaOnly;
  };

  const handleSend = async (customText?: string, options?: { isVoice?: boolean }): Promise<string> => {
    const textToSend = (customText || input).trim();
    if (!textToSend || isLoading) return '';

    skipAutoRestoreRef.current = false;
    setInput('');
    playKitestSound('click', soundEnabled);

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);
    setStreamingText('');
    setTypingMsgId(null);
    setStreamingStatus('KITESTAI ulanmoqda...');
    setStreamingSteps([{ id: 'connect', label: "So'rov tayyorlanmoqda", status: 'in_progress' }]);

    const optimisticBuildOpened = isProjectBuildIntent(textToSend);
    let receivedBuildEvents = false;
    if (optimisticBuildOpened) {
      setIsBuildingWorkspace(true);
      setBuildingFilePath(null);
      setCompletedFilePaths([]);
      setPlannedTotalFiles(0);
      setPlannedPaths([]);
      setCurrentBatchLabel('');
      setWorkspaceProject((prev) =>
        prev && workspaceOpen && prev.files.length > 0
          ? prev
          : {
              title: textToSend.slice(0, 52),
              projectType: 'website',
              summary: 'Arxitektura va modullar bitta-bitta yaratilmoqda...',
              files: [],
            }
      );
      setWorkspaceTab('code');
      setWorkspaceOpen(true);
      setMobileSplitTab('workspace');
    }

    const historyPayload = messages
      .filter((m) => m.id !== 'msg_welcome' && !m.id.startsWith('msg_welcome_'))
      .slice(-8)
      .map((m) => ({
        role: m.role,
        text: m.text,
      }));

    try {
      const headers = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
      });

      const clientMutationId = `drawer_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      let accumulated = '';
      let streamSucceeded = false;
      let nextArtifact: DrawerArtifactData | undefined = undefined;
      let nextQuizArtifact: DrawerQuizArtifact | undefined = undefined;
      const mediaArtifactsAcc: DrawerMediaItem[] = [];
      const stepsAcc: DrawerWorkflowStep[] = [];
      const upsertStep = (step: DrawerWorkflowStep) => {
        const idx = stepsAcc.findIndex((s) => s.id === step.id);
        if (idx >= 0) stepsAcc[idx] = step;
        else stepsAcc.push(step);
        setStreamingSteps([...stepsAcc]);
      };
      const executedActions: Array<{ label?: string; raw?: any }> = [];
      let autoSavedMemory = false;
      let confirmedSaved = false;
      let retrievedCount = 0;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (currentUser && !currentUser.isIncognito) {
          await enqueueMemoryMutation({
            userId: currentUser.id,
            kind: 'chat_message',
            endpoint: '/api/memory-core/nodes',
            method: 'POST',
            body: {
              nodeType: 'conversation',
              title: textToSend.slice(0, 100),
              content: `FOYDALANUVCHI XABARI (Oflayn saqlangan):\n${textToSend}`,
              tags: ['chat', 'offline_prompt'],
              clientMutationId,
            },
            lastError: 'Oflayn rejim',
          });
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `off_${Date.now()}`,
            role: 'model',
            text: "Internet aloqasi uzilgan. Xabaringiz oflayn xotira navbatiga saqlandi va tarmoq tiklanishi bilan avtomatik sinxronlanadi.",
            queuedOffline: Boolean(currentUser && !currentUser.isIncognito),
            timestamp: new Date().toLocaleTimeString('uz-UZ', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
        return "Internet aloqasi uzilgan. Xabaringiz oflayn xotira navbatiga saqlandi va tarmoq tiklanishi bilan avtomatik sinxronlanadi.";
      }

      const streamController = new AbortController();
      drawerAbortRef.current = streamController;
      let userAborted = false;
      let timedOut = false;
      let streamTimeoutId = 0;
      const armDrawerWatchdog = () => {
        window.clearTimeout(streamTimeoutId);
        streamTimeoutId = window.setTimeout(() => {
          timedOut = true;
          streamController.abort();
        }, 180000);
      };
      const maxDrawerTimeoutId = window.setTimeout(() => {
        timedOut = true;
        streamController.abort();
      }, 600000);
      armDrawerWatchdog();

      const runDrawerStream = async (attemptHeaders: Record<string, string>) => {
        const res = await fetch('/api/ai/chat-stream', {
          method: 'POST',
          headers: attemptHeaders,
          signal: streamController.signal,
          body: JSON.stringify({
            conversationId,
            message: textToSend,
            userName: currentUser?.name || "O'quvchi",
            history: historyPayload,
            useRag: true,
            allowAutoMemory,
            deepReasoning: options?.isVoice ? false : deepMode,
            isVoice: Boolean(options?.isVoice),
            preferredModel: options?.isVoice || !deepMode ? 'gemini-3.5-flash-lite' : 'gemini-helium',
            clientMutationId,
            activeWorkspace:
              workspaceOpen && workspaceProject?.files?.length
                ? {
                    projectKey: workspaceProject.projectKey || undefined,
                    title: workspaceProject.title,
                    projectType: workspaceProject.projectType,
                    files: workspaceProject.files,
                  }
                : undefined,
          }),
        });

        if (res.ok && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              buffer += decoder.decode();
              if (buffer.trim()) buffer += '\n\n';
            } else {
              armDrawerWatchdog();
              buffer += decoder.decode(value, { stream: true });
            }
            const blocks = buffer.split('\n\n');
            buffer = done ? '' : blocks.pop() || '';

            for (const block of blocks) {
              const dataLines = block
                .split('\n')
                .filter((l) => l.startsWith('data: '))
                .map((l) => l.slice(6));
              for (const raw of dataLines) {
                try {
                  const evt = JSON.parse(raw);
                  if (evt.type === 'workflow_step' && evt.step?.label) {
                    setStreamingStatus(String(evt.step.label));
                    upsertStep({
                      id: String(evt.step.id || 'step'),
                      label: String(evt.step.label),
                      status: evt.step.status || 'in_progress',
                      detail: evt.step.detail ? String(evt.step.detail) : undefined,
                    });
                  } else if (evt.type === 'status') {
                    setStreamingStatus(String(evt.text || 'KITESTAI ishlamoqda...'));
                  } else if (evt.type === 'meta') {
                    if (evt.conversationId) setConversationId(evt.conversationId);
                    if (evt.retrievedContext) {
                      const rc = evt.retrievedContext;
                      retrievedCount =
                        (Number(rc.conversationCount) || 0) +
                        (Number(rc.nodeCount) || 0) +
                        (Number(rc.fileCount) || 0) +
                        (Number(rc.projectCount) || 0);
                    }
                  } else if (evt.type === 'delta') {
                    accumulated += evt.text || '';
                    setStreamingText(accumulated);
                    setStreamingStatus('');
                  } else if (evt.type === 'memory_updated') {
                    autoSavedMemory = true;
                    void refreshDrawerMemoriesAndConv();
                    window.dispatchEvent(new Event('kitest:memories_changed'));
                  } else if (evt.type === 'project_build_start') {
                    receivedBuildEvents = true;
                    setIsBuildingWorkspace(true);
                    setBuildingFilePath(null);
                    setCompletedFilePaths([]);
                    setPlannedTotalFiles(0);
                    setPlannedPaths([]);
                    setCurrentBatchLabel('');
                    setWorkspaceProject({
                      title: String(evt.title || 'Yangi Loyiha'),
                      projectType: String(evt.projectType || 'website'),
                      summary: 'Arxitektura va modullar bitta-bitta yaratilmoqda...',
                      files: [],
                    });
                    setSelectedFilePath('');
                    setWorkspaceTab('code');
                    setWorkspaceOpen(true);
                    setMobileSplitTab('workspace');
                  } else if (evt.type === 'project_blueprint') {
                    receivedBuildEvents = true;
                    const batchPaths: string[] = Array.isArray(evt.batches)
                      ? evt.batches.flatMap((b: any) =>
                          Array.isArray(b.files) ? b.files.map((f: any) => String(f.path || '')) : []
                        )
                      : [];
                    setPlannedTotalFiles(Number(evt.totalPlannedFiles || batchPaths.length || 0));
                    setPlannedPaths(batchPaths.filter(Boolean).slice(0, 100));
                    setWorkspaceProject((prev) => ({
                      title: String(evt.title || prev?.title || 'Yangi Loyiha'),
                      projectType: String(evt.language || prev?.projectType || 'website'),
                      summary: prev?.summary || 'Modullar rejalashtirildi...',
                      files: prev?.files || [],
                    }));
                    setWorkspaceOpen(true);
                    setWorkspaceTab('code');
                    setMobileSplitTab('workspace');
                  } else if (evt.type === 'project_batch_start') {
                    receivedBuildEvents = true;
                    setCurrentBatchLabel(
                      `${Number(evt.batchIndex || 1)}/${Number(evt.totalBatches || 1)}: ${String(
                        evt.stageLabel || ''
                      )}`
                    );
                  } else if (evt.type === 'project_file_writing' && evt.path) {
                    receivedBuildEvents = true;
                    setIsBuildingWorkspace(true);
                    setBuildingFilePath(String(evt.path));
                    setWorkspaceOpen(true);
                    setWorkspaceTab('code');
                  } else if (evt.type === 'project_file_progress' && evt.path) {
                    receivedBuildEvents = true;
                    const fileItem: BundleableProjectFile = {
                      path: String(evt.path),
                      language: String(evt.language || 'text'),
                      content: String(evt.content || ''),
                      isEntry: Boolean(evt.isEntry),
                    };
                    if (Number(evt.totalPlanned) > 0) {
                      setPlannedTotalFiles(Number(evt.totalPlanned));
                    }
                    setIsBuildingWorkspace(true);
                    setBuildingFilePath(null);
                    setCompletedFilePaths((prev) =>
                      prev.includes(fileItem.path) ? prev : [...prev, fileItem.path]
                    );
                    setWorkspaceProject((prev) => {
                      const base = prev || {
                        title: 'Yangi Loyiha',
                        projectType: 'website',
                        summary: 'Fayllar bitta-bitta yaratilmoqda...',
                        files: [],
                      };
                      const existsIdx = base.files.findIndex((f) => f.path === fileItem.path);
                      const nextFiles =
                        existsIdx >= 0
                          ? base.files.map((f, idx) => (idx === existsIdx ? fileItem : f))
                          : [...base.files, fileItem].slice(0, 100);
                      return { ...base, files: nextFiles };
                    });
                    setSelectedFilePath(fileItem.path);
                    setWorkspaceTab('code');
                    setWorkspaceOpen(true);
                    setMobileSplitTab('workspace');
                  } else if (evt.type === 'ui_action' && evt.action) {
                    const act = evt.action;
                    if (act.type === 'chat_artifact' && Array.isArray(act.files)) {
                      receivedBuildEvents = true;
                      setIsBuildingWorkspace(false);
                      setBuildingFilePath(null);
                      setCurrentBatchLabel('');
                      // Open directly inside our sliding side split workspace right before the user's eyes!
                      nextArtifact = {
                        projectKey: act.projectKey,
                        title: String(act.title || 'Loyiha'),
                        projectType: String(act.projectType || 'website'),
                        summary: String(act.summary || ''),
                        files: act.files.slice(0, 100),
                      };
                      openProjectInSplitWorkspace(nextArtifact);
                    } else if (act.type === 'media_artifact' && (act.url || act.htmlCode) && act.mediaType) {
                      mediaArtifactsAcc.push({
                        mediaType: act.mediaType,
                        url: String(act.url || ''),
                        mimeType: String(act.mimeType || 'application/octet-stream'),
                        title: String(act.title || 'AI Media'),
                        prompt: act.prompt ? String(act.prompt) : undefined,
                        lyrics: act.lyrics ? String(act.lyrics) : undefined,
                        htmlCode: act.htmlCode ? String(act.htmlCode) : undefined,
                        aspectRatio: act.aspectRatio ? String(act.aspectRatio) : undefined,
                        durationSec: typeof act.durationSec === 'number' ? act.durationSec : undefined,
                      });
                    } else if (act.type === 'open_kitest_quiz') {
                      if (Array.isArray(act.questions)) {
                        nextQuizArtifact = {
                          quizKey: act.quizKey,
                          title: String(act.title || 'KITEST QUIZ'),
                          subject: String(act.subject || 'Umumiy'),
                          topic: act.topic,
                          launchPin: act.launchPin,
                          questions: act.questions,
                          rawAction: act,
                        };
                      }
                      executedActions.push({
                        label: act.label || 'KITEST QUIZ ochildi',
                        raw: act,
                      });
                      window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: act }));
                    } else {
                      executedActions.push({ label: act.label, raw: act });
                      window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: act }));
                    }
                  } else if (evt.type === 'done') {
                    accumulated = evt.answer || accumulated;
                    if (evt.confirmedSavedAiMsg) confirmedSaved = true;
                  } else if (evt.type === 'error') {
                    if (
                      executedActions.length === 0 &&
                      !nextArtifact &&
                      !nextQuizArtifact &&
                      mediaArtifactsAcc.length === 0
                    ) {
                      throw new Error(evt.error || 'AI xatosi');
                    }
                  }
                } catch (parseErr: any) {
                  if (parseErr?.message && parseErr.message !== 'Unexpected end of JSON input') {
                    throw parseErr;
                  }
                }
              }
            }
            if (done) break;
          }
          if (
            accumulated.trim() ||
            nextArtifact ||
            nextQuizArtifact ||
            mediaArtifactsAcc.length > 0 ||
            executedActions.length > 0
          ) {
            if (!accumulated.trim() && executedActions.length > 0) {
              accumulated =
                executedActions
                  .map((a) => a.label)
                  .filter(Boolean)
                  .join('\n') || "So'rovingiz bo'yicha amallar bajarildi!";
            }
            streamSucceeded = true;
          }
        }
      };

      try {
        try {
          await runDrawerStream(headers);
        } catch (sErr: any) {
          if (sErr?.name === 'AbortError' && !timedOut) {
            userAborted = true;
          }
        }

        if (!streamSucceeded && !userAborted && !timedOut) {
          try {
            setStreamingStatus("Asosiy AI kanali qayta ulanmoqda...");
            const refreshedHeaders = await getKitestAuthHeaders({
              'Content-Type': 'application/json',
            });
            await runDrawerStream(refreshedHeaders);
          } catch (retryErr: any) {
            if (retryErr?.name === 'AbortError' && !timedOut) {
              userAborted = true;
            }
          }
        }
      } finally {
        window.clearTimeout(streamTimeoutId);
        window.clearTimeout(maxDrawerTimeoutId);
      }

      if (userAborted && !accumulated.trim() && !nextArtifact) {
        return '';
      }

      if (!streamSucceeded && !userAborted) {
        setStreamingStatus('Tezkor javob tayyorlanmoqda...');
        accumulated = await askGeminiRestFallback(textToSend, historyPayload);
      }

      playKitestSound('success', soundEnabled);

      const finalVoiceReply = accumulated || 'Javob tayyorlandi!';
      const newAiMsgId = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setTypingMsgId(newAiMsgId);
      setMessages((prev) => [
        ...prev,
        {
          id: newAiMsgId,
          role: 'model',
          text: finalVoiceReply,
          artifact: nextArtifact,
          mediaArtifacts: mediaArtifactsAcc.length > 0 ? mediaArtifactsAcc : undefined,
          quizArtifact: nextQuizArtifact,
          workflowSteps: stepsAcc.length > 0 ? stepsAcc : undefined,
          executedActions: executedActions.length > 0 ? executedActions : undefined,
          autoSavedMemory,
          confirmedSaved,
          retrievedCount: retrievedCount > 0 ? retrievedCount : undefined,
          timestamp: new Date().toLocaleTimeString('uz-UZ', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
      return finalVoiceReply;
    } catch (err: any) {
      if (err?.name === 'AbortError') return '';
      let queued = false;
      if (currentUser && !currentUser.isIncognito) {
        await enqueueMemoryMutation({
          userId: currentUser.id,
          kind: 'chat_message',
          endpoint: '/api/memory-core/nodes',
          method: 'POST',
          body: {
            nodeType: 'conversation',
            title: textToSend.slice(0, 100),
            content: `FOYDALANUVCHI XABARI (Tarmoq xatosidan keyin navbatga olindi):\n${textToSend}`,
            tags: ['chat', 'retry_queue'],
          },
          lastError: err?.message || 'Tarmoq xatosi',
        });
        queued = true;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'model',
          isError: true,
          retryPrompt: textToSend,
          queuedOffline: queued,
          text: `Xatolik: ${err?.message || "Server bilan bog'lanib bo'lmadi."}${
            queued ? '\n\n(Xabaringiz oflayn xotira navbatiga saqlandi.)' : ''
          }`,
          timestamp: new Date().toLocaleTimeString('uz-UZ', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
      return `Xatolik yuz berdi: ${err?.message || "Server bilan bog'lanib bo'lmadi."}`;
    } finally {
      drawerAbortRef.current = null;
      setIsLoading(false);
      setStreamingText('');
      setStreamingStatus('');
      setStreamingSteps([]);
      setIsBuildingWorkspace(false);
      setBuildingFilePath(null);
      if (optimisticBuildOpened && !receivedBuildEvents) {
        setWorkspaceProject((prev) => {
          if (prev && prev.files.length === 0) {
            setWorkspaceOpen(false);
            return null;
          }
          return prev;
        });
      }
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    playKitestSound('coin', soundEnabled);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearChat = () => {
    playKitestSound('click', soundEnabled);
    drawerAbortRef.current?.abort();
    skipAutoRestoreRef.current = true;
    setConversationId(null);
    setStreamingText('');
    setTypingMsgId(null);
    setStreamingStatus('');
    setStreamingSteps([]);
    const fresh = [createWelcomeMessage(currentUser?.name)];
    setMessages(fresh);
    try {
      localStorage.setItem(storageKey, JSON.stringify(fresh));
    } catch {}
  };

  const renderDrawerMarkdown = (raw: string) => {
    return raw.split(/(```[\s\S]*?```)/g).map((seg, sIdx) => {
      if (seg.startsWith('```') && seg.endsWith('```')) {
        const codeLines = seg.slice(3, -3).split('\n');
        const lang = (codeLines[0] || '').trim() || 'code';
        const body = codeLines.slice(1).join('\n');
        const canRunHtml =
          lang.toLowerCase() === 'html' &&
          body.trim().length > 180 &&
          (/<!doctype\s+html/i.test(body) || /<html[\s>]/i.test(body));
        return (
          <div
            key={sIdx}
            className="rounded-lg overflow-hidden border border-slate-700/70 bg-slate-950 text-slate-100 text-[11px] my-1.5"
          >
            <div className="px-2.5 py-1 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="font-mono text-sky-300">{lang}</span>
              <div className="flex items-center gap-2">
                {canRunHtml && (
                  <button
                    type="button"
                    onClick={() =>
                      openProjectInSplitWorkspace({
                        title: 'Kod Preview',
                        projectType: 'website',
                        summary: 'Chat kodidan ishga tushirildi',
                        files: [{ path: 'index.html', language: 'html', content: body, isEntry: true }],
                      })
                    }
                    className="px-2 py-0.5 rounded bg-indigo-600 text-white font-semibold cursor-pointer"
                  >
                    Yon oynada ochish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(body)}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  Nusxalash
                </button>
              </div>
            </div>
            <pre className="p-2.5 overflow-x-auto font-mono whitespace-pre leading-relaxed">
              {body}
            </pre>
          </div>
        );
      }

      const lines = seg.split('\n');
      return (
        <div key={sIdx} className="space-y-1">
          {lines.map((line, lIdx) => {
            if (!line.trim()) return <div key={lIdx} className="h-1" />;
            const isBullet = /^\s*[-*•]\s+/.test(line);
            const numMatch = /^\s*(\d+)\.\s+(.*)$/.exec(line);
            const cleanLine = isBullet
              ? line.replace(/^\s*[-*•]\s+/, '')
              : numMatch
              ? numMatch[2]
              : line;

            const tokens = cleanLine.split(/(\*\*.*?\*\*|`[^`]+`)/g).map((tok, tIdx) => {
              if (tok.startsWith('**') && tok.endsWith('**')) {
                return (
                  <strong key={tIdx} className="font-bold">
                    {tok.slice(2, -2)}
                  </strong>
                );
              }
              if (tok.startsWith('`') && tok.endsWith('`')) {
                return (
                  <code
                    key={tIdx}
                    className="px-1 py-0.5 rounded bg-slate-200/75 dark:bg-slate-800 font-mono text-[11px] text-indigo-700 dark:text-sky-300"
                  >
                    {tok.slice(1, -1)}
                  </code>
                );
              }
              return <React.Fragment key={tIdx}>{tok}</React.Fragment>;
            });

            if (/^#{2,4}\s+/.test(line)) {
              return (
                <div key={lIdx} className="font-bold text-xs sm:text-sm pt-1">
                  {line.replace(/^#{2,4}\s+/, '')}
                </div>
              );
            }
            if (numMatch) {
              return (
                <div key={lIdx} className="flex items-start gap-1.5">
                  <span className="font-bold text-indigo-600 dark:text-sky-400 tabular-nums shrink-0">
                    {numMatch[1]}.
                  </span>
                  <span>{tokens}</span>
                </div>
              );
            }
            if (isBullet) {
              return (
                <div key={lIdx} className="flex items-start gap-1.5">
                  <span className="font-bold text-indigo-600 dark:text-sky-400 shrink-0">•</span>
                  <span>{tokens}</span>
                </div>
              );
            }
            return <p key={lIdx}>{tokens}</p>;
          })}
        </div>
      );
    });
  };

  const handleOpenFeature = (tabId: string) => {
    playKitestSound('click', soundEnabled);
    onClose();
    if (onNavigateTab) {
      onNavigateTab(tabId);
    } else if (tabId === 'ai' && onNavigateToFullTab) {
      onNavigateToFullTab();
    }
  };

  const showSplitPane = workspaceOpen && Boolean(workspaceProject);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="ai_drawer_backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs transition-opacity"
        />
      )}

      {isOpen && (
        <motion.aside
          key="ai_drawer_panel"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 280 }}
          className={`fixed top-0 right-0 bottom-0 z-50 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl text-slate-900 dark:text-slate-100 transition-[width] duration-300 ease-out ${
            showSplitPane
              ? 'w-full sm:w-[min(1240px,96vw)]'
              : 'w-full sm:w-[500px] md:w-[560px]'
          }`}
        >
          {/* Top Unified Header */}
          <header className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <KitestAiAvatar size="lg" variant="plain" surface="auto" />

              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate flex items-center gap-1.5">
                  <span>KITESTAI Yordamçi</span>
                  {typeof window !== 'undefined' &&
                    localStorage.getItem('kitest_new_year_mode') !== 'false' && (
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                        {isLoading ? '✨ Ijodda' : '🎄 Bayram'}
                      </span>
                    )}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMemoryPanel((s) => !s)}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                  title="Şaxsiy xotirani boşqariş"
                >
                  <Brain className="w-3 h-3 text-emerald-500 shrink-0" />
                  <span>
                    {enabledMemoryCount > 0 ? `${enabledMemoryCount} ta xotira faol` : 'Xotira paneli'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {workspaceProject && (
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceOpen((o) => !o);
                    setMobileSplitTab('workspace');
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    showSplitPane
                      ? 'bg-indigo-600 text-white'
                      : 'bg-indigo-50 dark:bg-slate-800 text-indigo-600 dark:text-sky-300'
                  }`}
                >
                  {showSplitPane ? (
                    <PanelRightClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelRightOpen className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    Loyiha ({workspaceProject.files.length} fayl)
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                title="Jonli ovozli suhbat"
                className="px-2.5 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 bg-slate-950 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
              >
                <AudioLines className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Suhbat</span>
              </button>

              <button
                type="button"
                onClick={() => setShowQuickExplorer((s) => !s)}
                title="Platforma bo'limlari"
                className={`px-2 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  showQuickExplorer
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bo&apos;limlar</span>
              </button>

              <button
                type="button"
                onClick={handleClearChat}
                title="Yangi suhbat"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              {onNavigateToFullTab && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateToFullTab();
                  }}
                  title="AI Studio to'liq ekran"
                  className="p-2 rounded-lg text-indigo-600 dark:text-sky-400 hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                title="Yopish"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          {/* Mobile Tab Switcher when Split Workspace is Open */}
          {showSplitPane && (
            <div className="lg:hidden px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileSplitTab('chat')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  mobileSplitTab === 'chat'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Suhbat
              </button>
              <button
                type="button"
                onClick={() => setMobileSplitTab('workspace')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  mobileSplitTab === 'workspace'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Jonli Loyiha ({workspaceProject?.files.length} fayl)
              </button>
            </div>
          )}

          {/* Split Body Container */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* LEFT PANE: Chat Stream + Memory + Explorer */}
            <div
              className={`flex flex-col min-h-0 min-w-0 ${
                showSplitPane
                  ? mobileSplitTab === 'chat'
                    ? 'w-full lg:w-[430px] lg:border-r lg:border-slate-200 lg:dark:border-slate-800 shrink-0'
                    : 'hidden lg:flex lg:w-[430px] lg:border-r lg:border-slate-200 lg:dark:border-slate-800 shrink-0'
                  : 'w-full flex-1'
              }`}
            >
              {/* Collapsible Personal Memory Quick Panel */}
              {showMemoryPanel && (
                <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/50 dark:bg-slate-900/95 space-y-2 max-h-60 overflow-y-auto shrink-0">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Shaxsiy Uzoq Muddatli Xotira</span>
                    <label className="flex items-center gap-1.5 text-[11px] font-normal cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowAutoMemory}
                        onChange={(e) => setAllowAutoMemory(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      <span>Avto-saqlash</span>
                    </label>
                  </div>
                  {!currentUser || currentUser.isIncognito ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Shaxsiy xotirani saqlash uchun tizimga kiring.
                    </p>
                  ) : (
                    <>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newMemTitle}
                          onChange={(e) => setNewMemTitle(e.target.value)}
                          placeholder="Sarlavha"
                          className="w-1/3 px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-[11px]"
                        />
                        <input
                          type="text"
                          value={newMemContent}
                          onChange={(e) => setNewMemContent(e.target.value)}
                          placeholder="AI eslab qoladigan ma'lumot..."
                          className="flex-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!newMemTitle.trim() || !newMemContent.trim()) {
                              setMemFeedback('Sarlavha va matn kiriting');
                              return;
                            }
                            const out = await sendMemoryMutationWithQueue({
                              userId: currentUser.id,
                              kind: 'memory',
                              endpoint: '/api/ai/memories',
                              method: 'POST',
                              body: {
                                title: newMemTitle.trim(),
                                category: 'goal',
                                content: newMemContent.trim(),
                                isEnabled: true,
                              },
                              getHeaders: () => getKitestAuthHeaders(),
                            });
                            if (out.ok || out.queued) {
                              setNewMemTitle('');
                              setNewMemContent('');
                              setMemFeedback(
                                out.queued ? 'Oflayn navbatga olindi' : 'Bazaga saqlandi'
                              );
                              setTimeout(() => setMemFeedback(''), 2500);
                              if (out.ok) {
                                void refreshDrawerMemoriesAndConv();
                                window.dispatchEvent(new Event('kitest:memories_changed'));
                              }
                            } else {
                              setMemFeedback(out.error || 'Xatolik');
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      {memFeedback && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          {memFeedback}
                        </div>
                      )}
                      <div className="space-y-1">
                        {memoriesList.slice(0, 6).map((m) => (
                          <div
                            key={m.id}
                            className="p-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-bold">{m.title}:</span>{' '}
                              <span className="text-slate-500 dark:text-slate-400">{m.content}</span>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                const headers = await getKitestAuthHeaders();
                                const res = await fetch(`/api/ai/memories/${m.id}`, {
                                  method: 'DELETE',
                                  headers,
                                });
                                if (res.ok) {
                                  void refreshDrawerMemoriesAndConv();
                                  window.dispatchEvent(new Event('kitest:memories_changed'));
                                }
                              }}
                              className="text-rose-500 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Collapsible Platform Features Quick Explorer */}
              {showQuickExplorer && (
                <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 shrink-0">
                  <div className="grid grid-cols-3 gap-1.5">
                    {PLATFORM_QUICK_LINKS.map((item) => {
                      const IconComp = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleOpenFeature(item.id)}
                          className="group flex flex-col items-start p-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 hover:border-indigo-400 dark:hover:border-indigo-500 text-left transition-all cursor-pointer"
                          title={item.desc}
                        >
                          <div className="flex items-center justify-between w-full mb-1">
                            <span
                              className={`w-6 h-6 rounded-lg bg-gradient-to-br ${item.accent} text-white flex items-center justify-center`}
                            >
                              <IconComp className="w-3.5 h-3.5" />
                            </span>
                            <ArrowUpRight className="w-3 h-3 text-slate-400 group-hover:text-indigo-500 transition-colors" />
                          </div>
                          <span className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight truncate w-full">
                            {item.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Messages Feed */}
              <div
                ref={drawerScrollRef}
                className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 bg-white dark:bg-slate-950"
              >
                {messages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const metaParts: string[] = [];
                  if (msg.confirmedSaved) metaParts.push('Saqlandi');
                  if (msg.queuedOffline) metaParts.push('Oflayn navbatda');
                  if (msg.retrievedCount && msg.retrievedCount > 0) {
                    metaParts.push(`${msg.retrievedCount} ta xotira`);
                  }
                  if (msg.autoSavedMemory) metaParts.push('Eslab qolindi');

                  return (
                    <motion.div
                      key={`drawer_msg_${msg.id}_${idx}`}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isUser && (
                        <KitestAiAvatar
                          size="md"
                          variant="plain"
                          surface="auto"
                          className="mt-0.5"
                        />
                      )}

                      <div
                        className={`max-w-[88%] rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed relative group ${
                          isUser
                            ? 'bg-indigo-600 text-white rounded-tr-xs'
                            : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-tl-xs'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.text, msg.id)}
                          className="absolute top-2 right-2 p-1 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                          title="Nusxa olish"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <div className="space-y-1.5 break-words pr-6">
                          {!isUser && msg.id === typingMsgId && !msg.isError ? (
                            <PencilRevealBlock
                              text={msg.text}
                              active={true}
                              renderContent={renderDrawerMarkdown}
                              onComplete={() => setTypingMsgId((cur) => (cur === msg.id ? null : cur))}
                            />
                          ) : (
                            renderDrawerMarkdown(msg.text)
                          )}
                        </div>

                        {/* Embedded Artifact Summary Card inside Drawer */}
                        {msg.artifact && (
                          <div className="mt-2.5 p-2.5 rounded-xl border border-indigo-200 dark:border-slate-700 bg-white dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-indigo-600/15 text-indigo-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                                {msg.artifact.projectType === 'game' ? (
                                  <Gamepad2 className="w-4 h-4" />
                                ) : (
                                  <Code2 className="w-4 h-4" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold truncate">{msg.artifact.title}</div>
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  {msg.artifact.files.length} fayl ·{' '}
                                  {countDistinctFolders(msg.artifact.files)} papka
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => openProjectInSplitWorkspace(msg.artifact!)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Jonli ko&apos;rish</span>
                            </button>
                          </div>
                        )}

                        {/* Embedded Media Artifacts (Images, SVGs, Video Scenes, Video, Music) */}
                        {msg.mediaArtifacts && msg.mediaArtifacts.length > 0 && (
                          <div className="mt-2.5 space-y-2.5">
                            {msg.mediaArtifacts.map((med, mIdx) =>
                              med.mediaType === 'video_scene' ? (
                                <KitestVideoScenePlayer
                                  key={`${msg.id}_med_${mIdx}`}
                                  title={med.title}
                                  url={med.url}
                                  htmlCode={med.htmlCode}
                                  aspectRatio={med.aspectRatio}
                                  durationSec={med.durationSec}
                                  compact
                                />
                              ) : (
                                <div
                                  key={`${msg.id}_med_${mIdx}`}
                                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden"
                                >
                                  <div className="px-2.5 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                                    <span className="font-bold inline-flex items-center gap-1 truncate">
                                      {med.mediaType === 'image' ? (
                                        <ImageIcon className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                      ) : med.mediaType === 'video' ? (
                                        <Video className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                      ) : (
                                        <Music className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                                      )}
                                      <span className="truncate">{med.title}</span>
                                    </span>
                                    <a
                                      href={med.url}
                                      download={`${med.title.replace(/[^a-z0-9-_]+/gi, '_')}.${
                                        med.mediaType === 'image'
                                          ? med.mimeType?.includes('svg')
                                            ? 'svg'
                                            : 'png'
                                          : med.mediaType === 'video'
                                          ? 'mp4'
                                          : 'wav'
                                      }`}
                                      className="px-2 py-0.5 rounded bg-slate-900 text-white font-semibold inline-flex items-center gap-1 shrink-0"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>Yuklash</span>
                                    </a>
                                  </div>
                                  <div className="p-2 bg-slate-50 dark:bg-black/30 flex flex-col items-center">
                                    {med.mediaType === 'image' && (
                                      <img
                                        src={med.url}
                                        alt={med.title}
                                        className="max-h-64 w-auto rounded-lg object-contain"
                                      />
                                    )}
                                    {med.mediaType === 'video' && (
                                      <video
                                        src={med.url}
                                        controls
                                        playsInline
                                        className="w-full max-h-60 rounded-lg bg-black"
                                      />
                                    )}
                                    {med.mediaType === 'music' && (
                                      <audio src={med.url} controls className="w-full" />
                                    )}
                                  </div>
                                </div>
                              )
                            )}
                          </div>
                        )}

                        {/* Embedded Playable Quiz Card */}
                        {msg.quizArtifact && (
                          <DrawerInlineQuizCard
                            quiz={msg.quizArtifact}
                            onLaunchKahoot={() => {
                              if (msg.quizArtifact?.rawAction) {
                                window.dispatchEvent(
                                  new CustomEvent('kitest:ai_action', {
                                    detail: msg.quizArtifact.rawAction,
                                  })
                                );
                              } else {
                                onNavigateTab?.('kitest_lite');
                              }
                            }}
                          />
                        )}

                        {(metaParts.length > 0 ||
                          (msg.executedActions && msg.executedActions.length > 0)) && (
                          <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] opacity-85">
                            {metaParts.length > 0 && (
                              <span
                                className={
                                  isUser
                                    ? 'text-indigo-100'
                                    : 'text-slate-500 dark:text-slate-400'
                                }
                              >
                                {metaParts.join(' · ')}
                              </span>
                            )}
                            {msg.executedActions?.map((act, aIdx) => (
                              <button
                                key={aIdx}
                                type="button"
                                onClick={() => {
                                  if (act.raw) {
                                    window.dispatchEvent(
                                      new CustomEvent('kitest:ai_action', { detail: act.raw })
                                    );
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-sky-300 text-[10px] font-bold cursor-pointer"
                              >
                                <span>{act.label || 'Amal bajarildi'}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        <div
                          className={`text-[10px] mt-1.5 flex items-center justify-between gap-2 font-mono tabular-nums ${
                            isUser
                              ? 'text-indigo-100 justify-end'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {!isUser && msg.isError && msg.retryPrompt && (
                            <button
                              type="button"
                              disabled={isLoading}
                              onClick={() => void handleSend(msg.retryPrompt)}
                              className="inline-flex items-center gap-1 font-sans text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Qayta urinish</span>
                            </button>
                          )}
                          {!isUser &&
                            currentUser &&
                            !currentUser.isIncognito &&
                            msg.id !== 'msg_welcome' &&
                            !msg.isError && (
                              <button
                                type="button"
                                disabled={savedMemIds[msg.id]}
                                onClick={async () => {
                                  try {
                                    const headers = await getKitestAuthHeaders({
                                      'Content-Type': 'application/json',
                                    });
                                    const res = await fetch('/api/ai/memories', {
                                      method: 'POST',
                                      headers,
                                      body: JSON.stringify({
                                        title: msg.text.slice(0, 48).replace(/\s+/g, ' '),
                                        category: 'interest',
                                        content: msg.text.slice(0, 320),
                                        isEnabled: true,
                                      }),
                                    });
                                    if (res.ok) {
                                      setSavedMemIds((p) => ({ ...p, [msg.id]: true }));
                                      setEnabledMemoryCount((c) => c + 1);
                                      void refreshDrawerMemoriesAndConv();
                                      window.dispatchEvent(new Event('kitest:memories_changed'));
                                    }
                                  } catch {}
                                }}
                                className="inline-flex items-center gap-1 font-sans text-[11px] text-indigo-600 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                <Brain className="w-3 h-3" />
                                <span>
                                  {savedMemIds[msg.id] ? 'Saqlandi' : 'Xotiraga saqlash'}
                                </span>
                              </button>
                            )}
                          <span>{msg.timestamp}</span>
                        </div>
                      </div>

                      {isUser && (
                        <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-1">
                          <UserIcon className="w-4 h-4" />
                        </div>
                      )}
                    </motion.div>
                  );
                })}

                {isLoading && (
                  <div className="flex gap-2.5 items-start">
                    <AiQuillWritingIndicator
                      statusText={streamingStatus || 'KITESTAI tayyorlamoqda...'}
                      showSantaHat={newYearOn}
                      compact
                      isWritingText={Boolean(streamingText)}
                    />
                    <div className="max-w-[90%] space-y-2 flex-1 min-w-0">
                      {streamingSteps.length > 0 && !streamingText && (
                        <div className="rounded-xl bg-indigo-50/70 dark:bg-slate-900 border border-indigo-200/80 dark:border-slate-700 px-3 py-2 text-[11px] space-y-1">
                          {streamingSteps.slice(-3).map((st) => (
                            <div key={st.id} className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                              {st.status === 'done' ? (
                                <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                              ) : st.status === 'error' ? (
                                <AlertTriangle className="w-3 h-3 text-rose-500 shrink-0" />
                              ) : (
                                <Loader2 className="w-3 h-3 text-indigo-500 animate-spin shrink-0" />
                              )}
                              <span className="truncate">{st.label}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {streamingText && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.14 }}
                          className="py-2.5 px-3.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200"
                        >
                          <PencilRevealBlock
                            text={streamingText}
                            active={true}
                            renderContent={renderDrawerMarkdown}
                          />
                        </motion.div>
                      )}
                    </div>
                  </div>
                )}

                {messages.length <= 1 && !isLoading && (
                  <div className="pt-2 flex flex-wrap gap-1.5">
                    {DEFAULT_PROMPTS.map((p, idx) => (
                      <button
                        key={`drawer_prompt_${idx}`}
                        type="button"
                        onClick={() => void handleSend(p.prompt)}
                        className="text-[11px] font-semibold py-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer text-left"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Drawer Composer */}
              <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                  <div className="flex items-center gap-1">
                    {['🎉', '❤️', '🔥', '❄️', '😄', '🤩'].map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => triggerScreenEmotionBurst(em, 10)}
                        title={`Emotsiya: ${em}`}
                        className="w-6 h-6 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-sm transition-transform hover:scale-125 cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        triggerSantaFlightNow();
                        triggerScreenEmotionBurst('🎄', 8);
                      }}
                      title="Qorboboni uçiriş"
                      className="px-2 h-6 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <span>🎅</span>
                      <span className="hidden sm:inline">Qorbobo</span>
                    </button>
                  </div>
                  <div className="inline-flex p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold">
                    <button
                      type="button"
                      onClick={() => setDeepMode(true)}
                      className={`px-2 py-0.5 rounded-md cursor-pointer ${
                        deepMode ? 'bg-indigo-600 text-white' : 'text-slate-500'
                      }`}
                    >
                      Pro (Çuqur)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeepMode(false)}
                      className={`px-2 py-0.5 rounded-md cursor-pointer ${
                        !deepMode ? 'bg-indigo-600 text-white' : 'text-slate-500'
                      }`}
                    >
                      Tezkor
                    </button>
                  </div>
                </div>

                <WinterFrostComposer
                  isFrozen={!input.trim() && !isLoading}
                  enabled={newYearOn}
                >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className={`kitest-rainbow-composer ${
                    messages.some((m) => m.role === 'user') || isLoading ? 'is-quiet' : ''
                  }`}
                >
                  <div className="flex items-end gap-2 rounded-[0.98rem] bg-white dark:bg-slate-950 p-1.5">
                    <div className="flex-1 relative">
                      <textarea
                        ref={inputRef}
                        rows={2}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleSend();
                          }
                        }}
                        placeholder="Platforma, öyin, kod, rasm, video kurs yoki savolingizni yozing..."
                        className="w-full py-2 px-3 rounded-xl bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none resize-none"
                      />
                    </div>

                  <button
                    type="button"
                    onClick={() => setVoiceModalOpen(true)}
                    title="Ovozli suhbat oynasini oçiş"
                    className="w-10 h-10 rounded-full font-bold text-white bg-slate-950 dark:bg-white dark:text-slate-950 hover:opacity-90 flex items-center justify-center transition-opacity cursor-pointer shrink-0"
                  >
                    <AudioLines className="w-4 h-4" />
                  </button>

                  {isLoading ? (
                    <button
                      type="button"
                      onClick={() => drawerAbortRef.current?.abort()}
                      title="To'xtatish"
                      className="p-3 rounded-xl font-bold text-white bg-rose-600 hover:bg-rose-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <Square className="w-4 h-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim()}
                      className={`p-3 rounded-xl font-bold text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                        input.trim()
                          ? 'bg-indigo-600 hover:bg-indigo-500'
                          : 'bg-slate-300 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  )}
                  </div>
                </form>
                </WinterFrostComposer>
              </div>
            </div>

            {/* RIGHT PANE: Sliding Live Split-Workspace (up to 100 files across all languages) */}
            {showSplitPane && workspaceProject && (
              <motion.section
                key={workspaceProject.projectKey || workspaceProject.title}
                initial={{ opacity: 0, x: 28 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
                className={`${
                  mobileSplitTab === 'workspace' ? 'flex w-full' : 'hidden lg:flex'
                } flex-1 min-w-0 flex-col bg-slate-950 text-slate-100`}
              >
                {/* Split Workspace Top Toolbar */}
                <div className="px-3.5 py-2.5 border-b border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-indigo-600/20 text-sky-400 flex items-center justify-center shrink-0">
                      <Code2 className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold truncate text-white">
                        {workspaceProject.title}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums truncate">
                        {workspaceLangMeta.languageLabel} · {workspaceProject.files.length} fayl ·{' '}
                        {countDistinctFolders(workspaceProject.files)} papka ·{' '}
                        {workspaceTestFiles.length} test
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewNonce((n) => n + 1)}
                      title="Qayta ishga tushirish"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadWorkspaceZip(workspaceProject)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>ZIP</span>
                    </button>
                    {workspaceHasWebEntry && (
                      <button
                        type="button"
                        disabled={publishBusy}
                        onClick={() => void handlePublishWorkspace(workspaceProject)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Rocket className="w-3.5 h-3.5" />
                        <span>{publishBusy ? '...' : 'Publish'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent('kitest:ai_action', {
                            detail: {
                              type: 'chat_artifact',
                              ...workspaceProject,
                            },
                          })
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>AI Studio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceOpen(false)}
                      title="Yon oynani yopish"
                      className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Split Workspace Tabs & Responsive Viewport */}
                <div className="px-3.5 py-2 border-b border-slate-800 bg-slate-900/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('preview')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        workspaceTab === 'preview'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{workspaceHasWebEntry ? "Jonli Ko'rish" : 'Workbench'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('code')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        workspaceTab === 'code'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Kod ({workspaceProject.files.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('tests')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        workspaceTab === 'tests'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <FlaskConical className="w-3.5 h-3.5" />
                      <span>Testlar ({workspaceTestFiles.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('console')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                        workspaceTab === 'console'
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Console ({consoleLogs.length})</span>
                    </button>
                  </div>

                  {workspaceTab === 'preview' && workspaceHasWebEntry && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('desktop')}
                        className={`p-1 rounded cursor-pointer ${
                          previewViewport === 'desktop'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('tablet')}
                        className={`p-1 rounded cursor-pointer ${
                          previewViewport === 'tablet'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Tablet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewViewport('mobile')}
                        className={`p-1 rounded cursor-pointer ${
                          previewViewport === 'mobile'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {publishMsg && (
                  <div className="mx-3.5 mt-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2">
                    {publishMsg.startsWith('http') ? (
                      <>
                        <a
                          href={publishMsg}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline truncate hover:text-white"
                        >
                          Naşr qilindi: {publishMsg}
                        </a>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(publishMsg)}
                          className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold shrink-0 cursor-pointer"
                        >
                          Nusxa
                        </button>
                      </>
                    ) : (
                      <span>{publishMsg}</span>
                    )}
                  </div>
                )}

                {/* Workspace Content Area */}
                <div className="flex-1 min-h-0 p-3 flex flex-col overflow-hidden">
                  {workspaceTab === 'preview' && (
                    <div className="flex-1 flex justify-center items-stretch min-h-0">
                      <iframe
                        key={previewNonce}
                        title={workspaceProject.title}
                        srcDoc={workspaceSrcDoc}
                        sandbox="allow-scripts allow-forms allow-modals"
                        className={`h-full rounded-xl bg-white border border-slate-800 transition-all ${
                          previewViewport === 'mobile' && workspaceHasWebEntry
                            ? 'w-[375px]'
                            : previewViewport === 'tablet' && workspaceHasWebEntry
                            ? 'w-[768px]'
                            : 'w-full'
                        }`}
                      />
                    </div>
                  )}

                  {workspaceTab === 'code' && (
                    <div className="flex-1 min-h-0 flex flex-col gap-2">
                      {isBuildingWorkspace && (
                        <div className="px-3 py-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-bold text-sky-300 min-w-0">
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              <span className="truncate">
                                {buildingFilePath
                                  ? `Yozilmoqda: ${buildingFilePath}`
                                  : currentBatchLabel
                                  ? currentBatchLabel
                                  : workspaceProject.files.length === 0
                                  ? 'Arxitektura va modullar rejalashtirilmoqda...'
                                  : 'Keyingi modul yozilmoqda...'}
                              </span>
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-slate-300 shrink-0">
                              {workspaceProject.files.length}
                              {plannedTotalFiles > 0 ? ` / ${plannedTotalFiles}` : ''} fayl
                            </span>
                          </div>
                          {plannedTotalFiles > 0 && (
                            <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className="h-full bg-indigo-500 transition-all duration-300"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.round((workspaceProject.files.length / plannedTotalFiles) * 100)
                                  )}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      )}
                      {workspaceProject.files.length === 0 && plannedPaths.length === 0 && isBuildingWorkspace ? (
                        <div className="flex-1 rounded-xl border border-slate-800 bg-slate-900/70 flex flex-col items-center justify-center p-6 text-center space-y-3">
                          <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
                          <div className="text-sm font-bold text-white">
                            Bosqichma-bosqich arxitektura tuzilmoqda
                          </div>
                          <p className="text-xs text-slate-400 max-w-sm">
                            Birinchi modul tayyor bo&apos;lishi bilan papkalar daraxti va kod shu yerda ko&apos;z oldingizda yig&apos;iladi.
                          </p>
                        </div>
                      ) : (
                        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 gap-2.5">
                          <div className="md:col-span-4 rounded-xl border border-slate-800 bg-slate-900/90 p-2 overflow-y-auto space-y-2">
                            <div className="text-[11px] font-bold text-slate-400 px-1.5 pb-1.5 border-b border-slate-800 tabular-nums flex items-center justify-between gap-2">
                              <span>
                                Papkalar ({workspaceProject.files.length}
                                {plannedPaths.length > workspaceProject.files.length
                                  ? `/${plannedPaths.length}`
                                  : ''}
                                )
                              </span>
                            </div>
                            <input
                              type="text"
                              value={fileSearch}
                              onChange={(e) => setFileSearch(e.target.value)}
                              placeholder="Fayl qidirish..."
                              className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                            />
                            <DrawerFolderTree
                              files={filteredWorkspaceFiles}
                              plannedPaths={fileSearch ? [] : plannedPaths}
                              selectedPath={activeWorkspaceFile?.path || ''}
                              onSelect={(p) => setSelectedFilePath(p)}
                              buildingPath={buildingFilePath}
                              completedPaths={completedFilePaths}
                            />
                          </div>
                          <div className="md:col-span-8 min-h-0 flex flex-col rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden">
                            {activeWorkspaceFile && (
                              <>
                                <div className="px-3 py-1.5 border-b border-slate-800 bg-slate-900 flex items-center justify-between gap-2 text-[11px] font-mono">
                                  <span className="text-sky-300 truncate">
                                    {activeWorkspaceFile.path} ·{' '}
                                    {activeWorkspaceFile.content.split('\n').length} qator
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigator.clipboard?.writeText(activeWorkspaceFile.content)
                                    }
                                    className="text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>Nusxa</span>
                                  </button>
                                </div>
                                <textarea
                                  value={activeWorkspaceFile.content}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setWorkspaceProject((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            files: prev.files.map((f) =>
                                              f.path === activeWorkspaceFile.path
                                                ? { ...f, content: val }
                                                : f
                                            ),
                                          }
                                        : null
                                    );
                                  }}
                                  spellCheck={false}
                                  className="flex-1 w-full p-3 bg-slate-950 text-slate-200 font-mono text-xs resize-none focus:outline-none leading-relaxed"
                                />
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {workspaceTab === 'tests' && (
                    <div className="flex-1 min-h-0 overflow-y-auto space-y-3">
                      <div className="p-3 rounded-xl border border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-emerald-400">
                            {workspaceLangMeta.languageLabel} · {workspaceTestFiles.length} ta test fayli
                          </div>
                          <div className="text-[11px] font-mono text-slate-300 mt-0.5">
                            $ {workspaceLangMeta.testCmd}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigator.clipboard?.writeText(workspaceLangMeta.testCmd)}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                        >
                          Buyruqni nusxalash
                        </button>
                      </div>

                      {workspaceTestFiles.length === 0 ? (
                        <div className="p-6 rounded-xl border border-slate-800 bg-slate-900/60 text-center text-xs text-slate-400">
                          Ushbu loyihada alohida test fayli hali qo&apos;shilmagan. AI ga &ldquo;loyihaga avtomatik testlar qo&apos;sh&rdquo; deb yozishingiz mumkin.
                        </div>
                      ) : (
                        workspaceTestFiles.map((tf) => (
                          <div
                            key={tf.path}
                            className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden"
                          >
                            <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 text-xs font-mono">
                              <span className="text-emerald-400 font-bold truncate">{tf.path}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedFilePath(tf.path);
                                  setWorkspaceTab('code');
                                }}
                                className="px-2 py-0.5 rounded bg-indigo-600 text-white font-sans text-[11px] font-semibold cursor-pointer"
                              >
                                Tahrirlash
                              </button>
                            </div>
                            <pre className="p-3 max-h-48 overflow-auto text-[11px] font-mono text-slate-200 whitespace-pre">
                              {tf.content}
                            </pre>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {workspaceTab === 'console' && (
                    <div className="flex-1 rounded-xl border border-slate-800 bg-slate-900/60 p-3 overflow-y-auto font-mono text-xs space-y-1.5">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                        <span className="font-bold">Live Console</span>
                        <button
                          type="button"
                          onClick={() => setConsoleLogs([])}
                          className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 cursor-pointer"
                        >
                          Tozalash
                        </button>
                      </div>
                      {consoleLogs.length === 0 ? (
                        <div className="text-slate-500 py-8 text-center">
                          Hozircha console xabarlari yo&apos;q.
                        </div>
                      ) : (
                        consoleLogs.map((l, idx) => (
                          <div
                            key={idx}
                            className={`p-2 rounded border ${
                              l.type === 'error' || l.type === 'runtime_error'
                                ? 'border-rose-500/40 bg-rose-950/30 text-rose-300'
                                : 'border-slate-800 bg-slate-950/60 text-slate-200'
                            }`}
                          >
                            <span className="opacity-60 mr-2">[{l.time}]</span>
                            <span>{l.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </motion.section>
            )}
          </div>
        </motion.aside>
      )}
      <VoiceAiModal
        isOpen={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        onVoiceCommand={(spokenText) => handleSend(spokenText, { isVoice: true })}
      />
    </AnimatePresence>
  );
};
