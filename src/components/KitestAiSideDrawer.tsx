import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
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
} from 'lucide-react';
import { User } from '../types';
import { playKitestSound } from './KitestEmblem';
import { KitestAiAvatar, KitestAnimatedRibbonEmblem } from './KitestAiEmblem';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import {
  enqueueMemoryMutation,
  sendMemoryMutationWithQueue,
} from '../utils/memoryOfflineQueue';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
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
    label: 'Testlar bo‘limiga kirib test yarat',
    prompt:
      "Test Yaratish bo'limiga kirib, Matematika fanidan 5 ta savolli testni ko'z oldimda yaratib saqlab ber!",
  },
  {
    label: 'KITEST QUIZ yaratib ber',
    prompt:
      "Informatika fanidan 4 ta qiziqarli KITEST QUIZ savoli yaratib ber va KITEST QUIZni och.",
  },
  {
    label: '3D Kitob yarat',
    prompt:
      "3D Kitoblar bo'limiga kirib Fizika asoslari haqida 3 sahifali 3D kitob yaratib ber.",
  },
  {
    label: 'Seni kim yaratgan?',
    prompt: 'Seni kim yaratgan?',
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
    label: 'Video Kurslar',
    desc: "Zamonaviy video darsliklar",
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

const createWelcomeMessage = (userName?: string): ChatMessage => ({
  id: 'msg_welcome',
  role: 'model',
  text: `Assalomu alaykum, ${userName || "do'stim"}! Men **KITESTAI** yordamchingizman (yaratuvchi: **Jumaqulov Behruz**).\n\nPlatforma bo'limlari, testlar, 3D kitoblar, KITEST QUIZ yoki istalgan fan bo'yicha yordam beraman. Pastdagi bo'lim tugmalaridan istalgan qismga darhol o'tishingiz ham mumkin.`,
  timestamp: new Date().toLocaleTimeString('uz-UZ', {
    hour: '2-digit',
    minute: '2-digit',
  }),
});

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
              msgData.messages.map((m: any) => ({
                id: `sql_${m.id}`,
                role: m.role === 'user' ? 'user' : 'model',
                text: m.content,
                timestamp: m.createdAt
                  ? new Date(m.createdAt).toLocaleTimeString('uz-UZ', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '',
              }))
            );
          }
        }
      }
    } catch {}
  }, [currentUser]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-40)));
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

  const askGeminiRestFallback = async (
    textToSend: string,
    historyPayload: Array<{ role: 'user' | 'model'; text: string }>
  ): Promise<string> => {
    const res = await fetch('/api/ai/ask-gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    return String(data.answer || "Javob tayyorlandi.");
  };

  const handleSend = async (customText?: string) => {
    const textToSend = (customText || input).trim();
    if (!textToSend || isLoading) return;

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
    setStreamingStatus('KITESTAI ulanmoqda...');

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
        return;
      }

      const streamController = new AbortController();
      drawerAbortRef.current = streamController;
      let userAborted = false;
      let streamTimeoutId = 0;
      const armDrawerWatchdog = () => {
        window.clearTimeout(streamTimeoutId);
        streamTimeoutId = window.setTimeout(() => streamController.abort(), 65000);
      };
      const maxDrawerTimeoutId = window.setTimeout(() => streamController.abort(), 240000);
      armDrawerWatchdog();
      try {
        const res = await fetch('/api/ai/chat-stream', {
          method: 'POST',
          headers,
          signal: streamController.signal,
          body: JSON.stringify({
            conversationId,
            message: textToSend,
            userName: currentUser?.name || "O'quvchi",
            history: historyPayload,
            useRag: true,
            allowAutoMemory,
            preferredModel: 'gemini-3.5-flash-lite',
            clientMutationId,
          }),
        });

        if (res.ok && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buffer = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            armDrawerWatchdog();
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() || '';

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
                  } else if (evt.type === 'ui_action' && evt.action) {
                    executedActions.push({ label: evt.action.label, raw: evt.action });
                    window.dispatchEvent(
                      new CustomEvent('kitest:ai_action', { detail: evt.action })
                    );
                  } else if (evt.type === 'done') {
                    accumulated = evt.answer || accumulated;
                    if (evt.confirmedSavedAiMsg) confirmedSaved = true;
                  } else if (evt.type === 'error') {
                    if (executedActions.length === 0) {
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
          }
          if (accumulated.trim() || executedActions.length > 0) {
            if (!accumulated.trim() && executedActions.length > 0) {
              accumulated = executedActions
                .map((a) => a.label)
                .filter(Boolean)
                .join('\n') || "So'rovingiz bo'yicha amallar bajarildi!";
            }
            streamSucceeded = true;
          }
        }
      } catch (sErr: any) {
        if (sErr?.name === 'AbortError') {
          userAborted = true;
        }
      } finally {
        window.clearTimeout(streamTimeoutId);
        window.clearTimeout(maxDrawerTimeoutId);
      }

      if (userAborted && !accumulated.trim()) {
        return;
      }

      if (!streamSucceeded && !userAborted) {
        setStreamingStatus('Tezkor javob tayyorlanmoqda...');
        accumulated = await askGeminiRestFallback(textToSend, historyPayload);
      }

      playKitestSound('success', soundEnabled);

      setMessages((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          role: 'model',
          text: accumulated || "Javob bo'sh qaytdi.",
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
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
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
          text: `Xatolik: ${err?.message || "Server bilan bog'lanib bo'lmadi."}${queued ? '\n\n(Xabaringiz oflayn xotira navbatiga saqlandi.)' : ''}`,
          timestamp: new Date().toLocaleTimeString('uz-UZ', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } finally {
      drawerAbortRef.current = null;
      setIsLoading(false);
      setStreamingText('');
      setStreamingStatus('');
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
    setStreamingStatus('');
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
        return (
          <div
            key={sIdx}
            className="rounded-lg overflow-hidden border border-slate-700/70 bg-slate-950 text-slate-100 text-[11px] my-1.5"
          >
            <div className="px-2.5 py-1 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <span className="font-mono text-sky-300">{lang}</span>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(body)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                Nusxalash
              </button>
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

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="ai_drawer_backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs transition-opacity"
        />
      )}

      {isOpen && (
        <motion.aside
          key="ai_drawer_panel"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 26, stiffness: 260 }}
          className="fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[460px] md:w-[500px] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl text-slate-900 dark:text-slate-100"
        >
          <header className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <KitestAiAvatar size="md" variant="squircle" surface="auto" />

              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight truncate">
                  KITESTAI Yordamchi
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMemoryPanel((s) => !s)}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                  title="Shaxsiy xotirani boshqarish"
                >
                  <Brain className="w-3 h-3 text-emerald-500 shrink-0" />
                  <span>
                    {enabledMemoryCount > 0
                      ? `${enabledMemoryCount} ta xotira faol`
                      : 'Xotira paneli'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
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
                          setMemFeedback("Sarlavha va matn kiriting");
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
                            out.queued
                              ? 'Oflayn navbatga olindi'
                              : 'Bazaga saqlandi'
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
                  {memFeedback && <div className="text-[10px] text-emerald-600 dark:text-emerald-400">{memFeedback}</div>}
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
                            const res = await fetch(`/api/ai/memories/${m.id}`, { method: 'DELETE', headers });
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
                    <KitestAiAvatar size="sm" variant="squircle" surface="auto" className="mt-1" />
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed relative group ${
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
                      {renderDrawerMarkdown(msg.text)}
                    </div>

                    {(metaParts.length > 0 || (msg.executedActions && msg.executedActions.length > 0)) && (
                      <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] opacity-75">
                        {metaParts.length > 0 && (
                          <span className={isUser ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}>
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
                        isUser ? 'text-indigo-100 justify-end' : 'text-slate-400 dark:text-slate-500'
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
                      {!isUser && currentUser && !currentUser.isIncognito && msg.id !== 'msg_welcome' && !msg.isError && (
                        <button
                          type="button"
                          disabled={savedMemIds[msg.id]}
                          onClick={async () => {
                            try {
                              const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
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
                          <span>{savedMemIds[msg.id] ? 'Saqlandi' : 'Xotiraga saqlash'}</span>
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
              <div className="flex gap-3 items-start">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white dark:bg-slate-800 border border-amber-300/80 dark:border-amber-400/50 shrink-0 shadow-xs">
                  <KitestAnimatedRibbonEmblem size={24} loop />
                </span>
                <div className="max-w-[85%] py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                  {streamingText
                    ? renderDrawerMarkdown(streamingText)
                    : streamingStatus || 'KITESTAI javob tayyorlamoqda...'}
                </div>
              </div>
            )}
            {messages.length <= 1 && !isLoading && (
              <div className="pt-2 flex flex-wrap gap-1.5">
                {DEFAULT_PROMPTS.map((p, idx) => (
                  <button
                    key={`drawer_prompt_${idx}`}
                    type="button"
                    onClick={() => handleSend(p.prompt)}
                    className="text-[11px] font-semibold py-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-end gap-2"
            >
              <div className="flex-1 relative">
                <textarea
                  ref={inputRef}
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="KITEST funksiyalari yoki fan bo'yicha savolingizni yozing..."
                  className="w-full py-2.5 px-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-indigo-500 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none resize-none transition-colors"
                />
              </div>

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
            </form>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
