import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  Send,
  Trash2,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Bot,
  User as UserIcon,
  Code2,
  Lightbulb,
  RefreshCw,
  Brain,
  Database,
  Paperclip,
  Plus,
  Edit3,
  MessageSquare,
  X,
  ChevronDown,
  ChevronUp,
  FileText,
  Zap,
  PanelLeft,
  Target,
  AlertCircle,
  Film,
  Presentation,
  Gamepad2,
  Globe,
  Download,
  Rocket,
  Eye,
  LayoutGrid,
} from 'lucide-react';
import { User, PublishedAiApp, AiBuildMode } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';

interface UsedMemoryRef {
  id: number;
  category: string;
  title: string;
  content: string;
}

interface RagSourceRef {
  documentTitle: string;
  fileName: string;
  sectionTitle: string;
  subject: string;
  similarity: number;
}

interface ChatMessageItem {
  id: string;
  serverId?: number;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  attachmentName?: string;
  attachmentMime?: string;
  attachmentPreviewUrl?: string;
  usedMemories?: UsedMemoryRef[];
  ragSources?: RagSourceRef[];
  isError?: boolean;
}

interface ConversationSummary {
  id: number;
  title: string;
  activeTask: string;
  updatedAt: string;
}

interface PendingAttachment {
  name: string;
  mimeType: string;
  base64Data: string;
  previewUrl?: string;
}

type StudioWorkspaceMode =
  | 'chat'
  | 'app'
  | 'video'
  | 'presentation'
  | 'game'
  | 'code'
  | 'showcase';

interface KitestAIGeminiAssistantProps {
  currentUser: User | null;
  soundEnabled?: boolean;
  initialPrompt?: string;
  initialStudioMode?: StudioWorkspaceMode;
  initialArtifact?: PublishedAiApp | null;
  onConsumeInitialPrompt?: () => void;
  onNavigateToTestMaker?: () => void;
  onNavigateToGram?: () => void;
  onNavigateToMemoryCenter?: () => void;
  onOpenPublishedApp?: (slug: string) => void;
}

const SUGGESTED_PROMPTS = [
  {
    category: 'Matematika',
    prompt:
      "Kvadrat tenglama va Vieta teoremasini hayotiy misollar hamda bosqichma-bosqich yechimlar bilan tushuntirib ber.",
  },
  {
    category: 'Dasturlash',
    prompt:
      "Python tilida QuickSort algoritmini yozib, vaqt murakkabligini O(n log n) misolida tushuntir.",
  },
  {
    category: 'Kimyo',
    prompt:
      "Oksidlanish-qaytarilish reaksiyalarini tenglashtirish usulini aniq misol bilan ko'rsatib ber.",
  },
  {
    category: 'Biologiya',
    prompt:
      "DNK replikatsiyasi va oqsil biosintezi bosqichlarini sodda tilda izohlab ber.",
  },
  {
    category: 'Ingliz tili',
    prompt:
      "IELTS Writing Task 2 uchun 8 ta akademik bog'lovchi ibora va namuna gaplar yozib ber.",
  },
  {
    category: 'Test tuzish',
    prompt:
      "Informatika fanidan algoritmlar mavzusida 3 ta 4-variantli test savoli tuzib, izohini yoz.",
  },
];

const SUBJECT_FILTERS = [
  'all',
  'Matematika',
  'Fizika',
  'Kimyo',
  'Biologiya',
  'Informatika va Algoritmlar',
  'Ingliz tili',
  'Ona tili va Adabiyot',
  'Tarix',
];

const BUILDER_TEMPLATES: Record<
  Exclude<StudioWorkspaceMode, 'chat' | 'showcase'>,
  { label: string; badge: string; titleHint: string; prompts: string[] }
> = {
  app: {
    label: 'Web Ilova & Platforma',
    badge: 'Interaktiv HTML5 Ilova',
    titleHint: 'Matematika Formula Kalkulyator & Grafik',
    prompts: [
      'O‘quvchilar uchun interaktiv kvadrat tenglama yechuvchi va grafik chizuvchi veb ilova yarat',
      'Pomodoro taymer, vazifalar ro‘yxati va ball hisoblagichli o‘quv reja platformasi yarat',
      'Kimyoviy elementlar davriy jadvali va molar massa hisoblagich yarat',
    ],
  },
  video: {
    label: 'Video & Audio Montaj',
    badge: 'HTML5 Canvas + WebAudio',
    titleHint: 'Quyosh Tizimi Animatsiyali Video Montaj',
    prompts: [
      'Quyosh tizimi sayyoralari harakati haqida musiqa (WebAudio), Play/Pause taymlayn va o‘zbekcha titrli animatsion video montaj yarat',
      'Al-Xorazmiy va algoritmlar tarixi haqida sahnali animatsion video rolik va fon musiqasi yarat',
      'DNK tuzilishi va hujayra bo‘linishi bo‘yicha rangli animatsion darslik video yarat',
    ],
  },
  presentation: {
    label: 'Prezentatsiya Deck',
    badge: 'Interaktiv Slaydlar',
    titleHint: 'Sun’iy Intellekt Kelajagi — 7 Slayd',
    prompts: [
      'Sun’iy intellekt va ta’lim mavzusida 7 slaydli, SVG diagrammali, klaviatura strelkasi bilan boshqariladigan prezentatsiya yarat',
      'Fizikadan Nyuton qonunlari bo‘yicha 6 slaydli misollar va vizual tajribali prezentatsiya yarat',
      'Startap va loyiha taqdimoti (Pitch Deck) uchun zamonaviy prezentatsiya slaydlarini tuz',
    ],
  },
  game: {
    label: 'O‘yin Studio',
    badge: 'Canvas O‘yin & WebAudio',
    titleHint: 'Tezkor Matematika Kosmos O‘yini',
    prompts: [
      'Tezkor arifmetik misollarni yechib meteoritlarni yo‘q qiladigan rangli kosmik HTML5 o‘yin yarat (WebAudio ovoz bilan)',
      'Inglizcha so‘zlarni topish va juftlash bo‘yicha taymerli xotira o‘yini yarat',
      'Fizika trayektoriyasiga asoslangan to‘pni savatga tushirish o‘quv o‘yini yarat',
    ],
  },
  code: {
    label: 'Kod & PDF Studio',
    badge: 'Kod Demo & PDF Tayyorlash',
    titleHint: 'Algoritmlar Qo‘llanma & PDF',
    prompts: [
      'Python va C++ dasturlash asoslari bo‘yicha interaktiv kod namunalari va chop etiladigan PDF konspekt yarat',
      'HTML/CSS Flexbox va Grid vizual o‘rganish maydonchasi yarat',
    ],
  },
};

export const KitestAIGeminiAssistant: React.FC<KitestAIGeminiAssistantProps> = ({
  currentUser,
  initialPrompt,
  initialStudioMode = 'chat',
  initialArtifact = null,
  onConsumeInitialPrompt,
  onNavigateToTestMaker,
  onNavigateToMemoryCenter,
  onOpenPublishedApp,
}) => {
  const [workspaceMode, setWorkspaceMode] = useState<StudioWorkspaceMode>(
    initialArtifact ? ((initialArtifact.mode as StudioWorkspaceMode) || 'app') : initialStudioMode
  );

  useEffect(() => {
    if (initialStudioMode && !initialArtifact) {
      setWorkspaceMode(initialStudioMode);
    }
  }, [initialStudioMode, initialArtifact]);

  // Chat & RAG state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [activeTask, setActiveTask] = useState<string>('');
  const [enabledMemoryCount, setEnabledMemoryCount] = useState<number>(0);
  const [studentGrade, setStudentGrade] = useState<string>('8-sinf');
  const [historyOpen, setHistoryOpen] = useState<boolean>(true);
  const [editingConvId, setEditingConvId] = useState<number | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState<string>('');

  const [messages, setMessages] = useState<ChatMessageItem[]>([
    {
      id: 'msg_welcome',
      role: 'model',
      text: `Salom, **${currentUser?.name || "O'quvchi"}**! Men **KITEST AI Studio** — Gemini, ChatGPT, Claude va DeepSeek imkoniyatlarini birlashtirgan ta'lim intellektiman.\n\nYuqoridagi bo'limlardan foydalanib:\n- **Chat & RAG**: Matematika, kod, test va fayllar (rasm, PDF, DOCX) tahlili\n- **Web Ilova, Video Montaj, Prezentatsiya, O'yin**: Bitta buyruq bilan ishlaydigan loyiha yarating va **Publish** qilib havola oling!`,
      timestamp: new Date().toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  ]);

  const [inputPrompt, setInputPrompt] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingMeta, setStreamingMeta] = useState<{
    usedMemories?: UsedMemoryRef[];
    ragSources?: RagSourceRef[];
  }>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isSpeakingId, setIsSpeakingId] = useState<string | null>(null);
  const [expandedSourcesMap, setExpandedSourcesMap] = useState<Record<string, boolean>>({});
  const [useRag, setUseRag] = useState<boolean>(true);
  const [deepReasoning, setDeepReasoning] = useState<boolean>(false);
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [taskEditing, setTaskEditing] = useState<boolean>(false);

  // Studio Artifact Builder State
  const [studioPrompt, setStudioPrompt] = useState(initialArtifact?.prompt || '');
  const [studioTitle, setStudioTitle] = useState(initialArtifact?.title || '');
  const [studioDesc, setStudioDesc] = useState(initialArtifact?.description || '');
  const [builtHtml, setBuiltHtml] = useState(initialArtifact?.htmlCode || '');
  const [studioTab, setStudioTab] = useState<'preview' | 'code'>('preview');
  const [isBuildingApp, setIsBuildingApp] = useState(false);
  const [isPublishingApp, setIsPublishingApp] = useState(false);
  const [buildError, setBuildError] = useState('');
  const [publishedLink, setPublishedLink] = useState('');
  const [publishedSlug, setPublishedSlug] = useState('');
  const [copiedPublishLink, setCopiedPublishLink] = useState(false);

  // Showcase Gallery State
  const [showcaseApps, setShowcaseApps] = useState<PublishedAiApp[]>([]);
  const [showcaseLoading, setShowcaseLoading] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const loadConversations = useCallback(async () => {
    if (!currentUser) return;
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/ai/conversations', { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.conversations)) {
        setConversations(data.conversations);
      }
      if (typeof data.enabledMemoryCount === 'number') {
        setEnabledMemoryCount(data.enabledMemoryCount);
      }
      if (data.gradeLevel) {
        setStudentGrade(data.gradeLevel);
      }
    } catch {}
  }, [currentUser]);

  const loadShowcaseApps = useCallback(async () => {
    setShowcaseLoading(true);
    try {
      const res = await fetch('/api/ai-apps');
      const data = await res.json();
      if (res.ok && Array.isArray(data.apps)) {
        setShowcaseApps(data.apps);
      }
    } catch {}
    setShowcaseLoading(false);
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (workspaceMode === 'showcase') {
      void loadShowcaseApps();
    }
  }, [workspaceMode, loadShowcaseApps]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, isStreaming]);

  const openConversation = async (conv: ConversationSummary) => {
    setWorkspaceMode('chat');
    setActiveConversationId(conv.id);
    setActiveTask(conv.activeTask || '');
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/ai/conversations/${conv.id}/messages`, { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.messages)) {
        const mapped: ChatMessageItem[] = data.messages.map((m: any) => {
          let parsedMeta: any = {};
          try {
            parsedMeta = m.sourcesJson ? JSON.parse(m.sourcesJson) : {};
          } catch {}
          return {
            id: `db_msg_${m.id}`,
            serverId: m.id,
            role: m.role === 'user' ? 'user' : 'model',
            text: m.content,
            attachmentName: m.attachmentName || undefined,
            attachmentMime: m.attachmentMime || undefined,
            usedMemories: Array.isArray(parsedMeta.usedMemories)
              ? parsedMeta.usedMemories
              : undefined,
            ragSources: Array.isArray(parsedMeta.ragSources)
              ? parsedMeta.ragSources
              : undefined,
            timestamp: m.createdAt
              ? new Date(m.createdAt).toLocaleTimeString('uz-UZ', {
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : '',
          };
        });
        setMessages(
          mapped.length > 0
            ? mapped
            : [
                {
                  id: `empty_${conv.id}`,
                  role: 'model',
                  text: `Suhbat ochildi: **${conv.title}**. Savolingizni yozing.`,
                  timestamp: '',
                },
              ]
        );
      }
    } catch {}
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    setWorkspaceMode('chat');
    setActiveConversationId(null);
    setActiveTask('');
    setStreamingText('');
    setStreamingMeta({});
    setPendingAttachment(null);
    setMessages([
      {
        id: `msg_new_${Date.now()}`,
        role: 'model',
        text: `Yangi suhbat ochildi, **${currentUser?.name || "O'quvchi"}**! Faol xotirangiz (${enabledMemoryCount} ta) va bilimlar bazasi tayyor. Nimani o'rganamiz?`,
        timestamp: new Date().toLocaleTimeString('uz-UZ', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ]);
  };

  const handleRenameConversation = async (convId: number) => {
    const trimmed = editingConvTitle.trim();
    setEditingConvId(null);
    if (!trimmed) return;
    try {
      const headers = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
      });
      const res = await fetch(`/api/ai/conversations/${convId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ title: trimmed }),
      });
      if (res.ok) {
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, title: trimmed } : c))
        );
      }
    } catch {}
  };

  const handleDeleteConversation = async (convId: number) => {
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/ai/conversations/${convId}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (activeConversationId === convId) {
          handleNewChat();
        }
      }
    } catch {}
  };

  const handleSaveActiveTask = async () => {
    setTaskEditing(false);
    if (!activeConversationId) return;
    try {
      const headers = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
      });
      await fetch(`/api/ai/conversations/${activeConversationId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ activeTask: activeTask.trim() }),
      });
    } catch {}
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || file.size > 10 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPendingAttachment({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data: dataUrl,
        previewUrl: file.type.startsWith('image/') ? dataUrl : undefined,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const streamGeminiResponse = useCallback(
    async (opts: {
      prompt: string;
      attachment?: PendingAttachment | null;
      regenerateFromMessageId?: number;
      skipUserBubble?: boolean;
    }) => {
      const query = opts.prompt.trim();
      if ((!query && !opts.attachment) || isStreaming) return;

      const userBubble: ChatMessageItem = {
        id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: query || opts.attachment?.name || 'Fayl yuborildi',
        attachmentName: opts.attachment?.name,
        attachmentMime: opts.attachment?.mimeType,
        attachmentPreviewUrl: opts.attachment?.previewUrl,
        timestamp: new Date().toLocaleTimeString('uz-UZ', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      if (!opts.skipUserBubble) {
        setMessages((prev) => [...prev, userBubble]);
      }

      setInputPrompt('');
      setPendingAttachment(null);
      setIsStreaming(true);
      setStreamingText('');
      setStreamingMeta({});

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const headers = await getKitestAuthHeaders({
          'Content-Type': 'application/json',
        });

        const shortHistory = messages
          .filter((m) => !m.isError && m.id !== 'msg_welcome')
          .slice(-10)
          .map((m) => ({ role: m.role, text: m.text }));

        const res = await fetch('/api/ai/chat-stream', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: activeConversationId,
            message: query,
            activeTask,
            subjectFilter,
            useRag,
            deepReasoning,
            regenerateFromMessageId: opts.regenerateFromMessageId,
            history: shortHistory,
            userName: currentUser?.name || "O'quvchi",
            attachment: opts.attachment
              ? {
                  name: opts.attachment.name,
                  mimeType: opts.attachment.mimeType,
                  base64Data: opts.attachment.base64Data,
                }
              : undefined,
          }),
        });

        if (!res.ok) {
          const errPayload = await res.json().catch(() => ({}));
          throw new Error(errPayload.error || `Server xatosi (${res.status})`);
        }

        const reader = res.body?.getReader();
        if (!reader) throw new Error("Stream oqimi qo'llab-quvvatlanmadi");

        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let accumulated = '';
        let latestMeta: {
          conversationId?: number | null;
          messageId?: number | null;
          usedMemories?: UsedMemoryRef[];
          ragSources?: RagSourceRef[];
        } = {};

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const chunkBlock of lines) {
            const dataLines = chunkBlock
              .split('\n')
              .filter((l) => l.startsWith('data: '))
              .map((l) => l.slice(6));

            for (const rawJson of dataLines) {
              if (!rawJson.trim()) continue;
              let evt: any = null;
              try {
                evt = JSON.parse(rawJson);
              } catch {
                continue;
              }
              if (evt.type === 'meta') {
                latestMeta = {
                  conversationId: evt.conversationId,
                  usedMemories: evt.usedMemories || [],
                  ragSources: evt.ragSources || [],
                };
                if (evt.conversationId) setActiveConversationId(evt.conversationId);
                setStreamingMeta({
                  usedMemories: evt.usedMemories || [],
                  ragSources: evt.ragSources || [],
                });
              } else if (evt.type === 'delta') {
                accumulated += evt.text || '';
                setStreamingText(accumulated);
              } else if (evt.type === 'done') {
                accumulated = evt.answer || accumulated;
                latestMeta = {
                  conversationId: evt.conversationId ?? latestMeta.conversationId,
                  messageId: evt.messageId,
                  usedMemories: evt.usedMemories || latestMeta.usedMemories || [],
                  ragSources: evt.ragSources || latestMeta.ragSources || [],
                };
                if (evt.conversationId) setActiveConversationId(evt.conversationId);
              } else if (evt.type === 'error') {
                throw new Error(evt.error || 'AI oqimida xatolik');
              }
            }
          }
        }

        const finalText = accumulated.trim();
        if (finalText) {
          setMessages((prev) => [
            ...prev,
            {
              id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              serverId: latestMeta.messageId || undefined,
              role: 'model',
              text: finalText,
              usedMemories: latestMeta.usedMemories,
              ragSources: latestMeta.ragSources,
              timestamp: new Date().toLocaleTimeString('uz-UZ', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
          ]);
          loadConversations();
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
        setMessages((prev) => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            role: 'model',
            isError: true,
            text: err?.message || "Gemini AI bilan bog'lanishda xatolik yuz berdi.",
            timestamp: new Date().toLocaleTimeString('uz-UZ', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      } finally {
        setIsStreaming(false);
        setStreamingText('');
        abortControllerRef.current = null;
        textareaRef.current?.focus();
      }
    },
    [
      isStreaming,
      messages,
      activeConversationId,
      activeTask,
      subjectFilter,
      useRag,
      deepReasoning,
      currentUser,
      loadConversations,
    ]
  );

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim() && !isStreaming) {
      const p = initialPrompt.trim();
      onConsumeInitialPrompt?.();
      streamGeminiResponse({ prompt: p });
    }
  }, [initialPrompt, isStreaming, onConsumeInitialPrompt, streamGeminiResponse]);

  const handleBuildStudioArtifact = async (overridePrompt?: string) => {
    const promptToUse = (overridePrompt ?? studioPrompt).trim();
    if (!promptToUse || isBuildingApp) return;
    if (overridePrompt) setStudioPrompt(overridePrompt);
    setBuildError('');
    setPublishedLink('');
    setPublishedSlug('');
    setIsBuildingApp(true);

    const buildMode: AiBuildMode =
      workspaceMode === 'chat' || workspaceMode === 'showcase' ? 'app' : workspaceMode;

    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/build-app', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: promptToUse,
          mode: buildMode,
          title: studioTitle.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.htmlCode) {
        setBuildError(data.error || 'Yaratishda xatolik yuz berdi.');
      } else {
        setBuiltHtml(data.htmlCode);
        setStudioTitle(data.title || studioTitle || promptToUse.slice(0, 60));
        setStudioDesc(data.description || '');
        setStudioTab('preview');
      }
    } catch {
      setBuildError("Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setIsBuildingApp(false);
    }
  };

  const handlePublishArtifact = async () => {
    if (!builtHtml.trim() || isPublishingApp) return;
    setIsPublishingApp(true);
    setBuildError('');
    const buildMode: AiBuildMode =
      workspaceMode === 'chat' || workspaceMode === 'showcase' ? 'app' : workspaceMode;
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai-apps', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: studioTitle.trim() || 'KITEST AI Loyihasi',
          description: studioDesc.trim() || 'KITEST AI Studio orqali yaratilgan loyiha',
          mode: buildMode,
          prompt: studioPrompt.trim(),
          htmlCode: builtHtml,
          authorName: currentUser?.name || 'KITEST Muallifi',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.app) {
        setBuildError(data.error || 'Publish qilishda xatolik.');
      } else {
        const slug = data.app.slug;
        setPublishedSlug(slug);
        setPublishedLink(`${window.location.origin}/?app=${encodeURIComponent(slug)}`);
        void loadShowcaseApps();
      }
    } catch {
      setBuildError("Server bilan bog'lanishda xatolik.");
    } finally {
      setIsPublishingApp(false);
    }
  };

  const handleDownloadStudioFile = (asPdfHint = false) => {
    if (!builtHtml) return;
    if (asPdfHint) {
      const printable = builtHtml.replace(
        '</body>',
        '<script>setTimeout(()=>window.print&&window.print(),300);</script></body>'
      );
      const blob = new Blob([printable], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(studioTitle || 'kitest-ai-pdf').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-print.html`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    const blob = new Blob([builtHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(studioTitle || 'kitest-ai-app').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRegenerateMessage = (aiIdx: number) => {
    if (isStreaming) return;
    let lastUserPrompt = '';
    for (let i = aiIdx - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        lastUserPrompt = messages[i].text;
        break;
      }
    }
    if (!lastUserPrompt) return;
    const targetAi = messages[aiIdx];
    const lastUserMsg = messages.slice(0, aiIdx).reverse().find((m) => m.role === 'user');
    setMessages((prev) => prev.slice(0, aiIdx));
    streamGeminiResponse({
      prompt: lastUserPrompt,
      regenerateFromMessageId: lastUserMsg?.serverId || targetAi?.serverId,
      skipUserBubble: true,
    });
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSpeakText = (id: string, text: string) => {
    if (!('speechSynthesis' in window)) return;
    if (isSpeakingId === id) {
      window.speechSynthesis.cancel();
      setIsSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const cleanSpeech = text
      .replace(/[*_#`~]/g, '')
      .replace(/\[.*?\]\(.*?\)/g, '')
      .replace(/```[\s\S]*?```/g, 'Kod bloki mavjud.');
    const utterance = new SpeechSynthesisUtterance(cleanSpeech);
    utterance.lang = 'uz-UZ';
    utterance.rate = 1.05;
    utterance.onend = () => setIsSpeakingId(null);
    utterance.onerror = () => setIsSpeakingId(null);
    setIsSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  };

  const renderTextWithFormatting = (text: string, keyPrefix: string) => {
    const lines = text.split('\n');
    return (
      <div key={keyPrefix} className="space-y-1.5 text-sm leading-relaxed">
        {lines.map((line, idx) => {
          if (!line.trim()) return <div key={`${keyPrefix}_${idx}`} className="h-1.5" />;
          if (line.startsWith('### ')) {
            return (
              <h4 key={`${keyPrefix}_${idx}`} className="text-sm font-bold text-indigo-700 dark:text-sky-300 pt-2 pb-0.5">
                {line.replace('### ', '')}
              </h4>
            );
          }
          if (line.startsWith('## ')) {
            return (
              <h3 key={`${keyPrefix}_${idx}`} className="text-base font-bold text-slate-900 dark:text-white pt-2.5 pb-1">
                {line.replace('## ', '')}
              </h3>
            );
          }
          if (line.startsWith('# ')) {
            return (
              <h2 key={`${keyPrefix}_${idx}`} className="text-lg font-bold text-slate-900 dark:text-white pt-3 pb-1 border-b border-slate-200 dark:border-slate-800">
                {line.replace('# ', '')}
              </h2>
            );
          }
          const isBullet = line.startsWith('- ') || line.startsWith('* ');
          const lineText = isBullet ? line.substring(2) : line;
          const boldParts = lineText.split(/(\*\*.*?\*\*|`[^`]+`)/g);
          return (
            <p key={`${keyPrefix}_${idx}`} className={isBullet ? 'flex items-start gap-2 pl-1.5' : ''}>
              {isBullet && <span className="text-indigo-600 dark:text-sky-400 mt-0.5 font-bold">•</span>}
              <span>
                {boldParts.map((bp, bIdx) => {
                  if (bp.startsWith('**') && bp.endsWith('**')) {
                    return <strong key={`bp_${keyPrefix}_${idx}_${bIdx}`} className="font-bold">{bp.slice(2, -2)}</strong>;
                  }
                  if (bp.startsWith('`') && bp.endsWith('`')) {
                    return (
                      <code key={`bp_${keyPrefix}_${idx}_${bIdx}`} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-sky-300 font-mono text-xs">
                        {bp.slice(1, -1)}
                      </code>
                    );
                  }
                  return bp;
                })}
              </span>
            </p>
          );
        })}
      </div>
    );
  };

  const renderFormattedContent = (content: string) => {
    const codeBlockRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match;
    while ((match = codeBlockRegex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        parts.push(renderTextWithFormatting(content.slice(lastIndex, match.index), `txt_${lastIndex}`));
      }
      const lang = match[1] || 'code';
      const code = match[2];
      const codeBlockId = `code_${match.index}_${lang}`;
      parts.push(
        <div key={codeBlockId} className="my-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-950 shadow-sm">
          <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900 border-b border-slate-800 text-xs text-slate-400">
            <span className="font-mono font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
              <Code2 className="w-3.5 h-3.5" />
              {lang}
            </span>
            <button
              type="button"
              onClick={() => handleCopyText(codeBlockId, code)}
              className="flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
            >
              {copiedId === codeBlockId ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Nusxa olindi</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Kod nusxasi</span>
                </>
              )}
            </button>
          </div>
          <pre className="p-3.5 text-xs font-mono text-emerald-300 overflow-x-auto leading-relaxed">
            <code>{code}</code>
          </pre>
        </div>
      );
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < content.length) {
      parts.push(renderTextWithFormatting(content.slice(lastIndex), `txt_${lastIndex}`));
    }
    return parts;
  };

  const currentBuilderMeta =
    workspaceMode !== 'chat' && workspaceMode !== 'showcase'
      ? BUILDER_TEMPLATES[workspaceMode]
      : null;

  return (
    <div className="flex h-[calc(100vh-7.5rem)] max-w-7xl mx-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
      {/* LEFT SIDEBAR: CONVERSATIONS + MEMORY */}
      {historyOpen && (
        <aside className="w-64 lg:w-72 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 flex flex-col">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={handleNewChat}
              className="w-full py-2.5 px-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Yangi suhbat</span>
            </button>

            {onNavigateToMemoryCenter && (
              <button
                type="button"
                onClick={onNavigateToMemoryCenter}
                className="w-full py-2 px-3 rounded-xl bg-white dark:bg-slate-900 hover:bg-indigo-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Brain className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
                  <span>Xotira Markazi</span>
                </span>
                <span className="text-[11px] font-mono font-bold text-indigo-600 dark:text-sky-400">
                  {enabledMemoryCount} faol
                </span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
            <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Suhbatlar tarixi ({conversations.length})
            </div>

            {!currentUser ? (
              <div className="p-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Suhbatlar tarixini doimiy bazada saqlash uchun tizimga kiring.
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-3 text-xs text-slate-500 dark:text-slate-400">
                Hali saqlangan suhbatlar yo&apos;q.
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = activeConversationId === conv.id && workspaceMode === 'chat';
                const isEditing = editingConvId === conv.id;
                return (
                  <div
                    key={`conv_item_${conv.id}`}
                    className={`group rounded-xl p-2 text-xs transition-colors flex items-center justify-between gap-1.5 ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-sky-300 border border-indigo-200 dark:border-indigo-800/70'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleRenameConversation(conv.id);
                        }}
                        className="flex-1 flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingConvTitle}
                          onChange={(e) => setEditingConvTitle(e.target.value)}
                          onBlur={() => handleRenameConversation(conv.id)}
                          className="w-full px-2 py-1 rounded bg-white dark:bg-slate-900 border border-indigo-400 text-xs focus:outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openConversation(conv)}
                        className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        <span className="truncate font-medium">{conv.title}</span>
                      </button>
                    )}

                    {!isEditing && (
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingConvId(conv.id);
                            setEditingConvTitle(conv.title);
                          }}
                          className="p-1 rounded hover:bg-white dark:hover:bg-slate-700 text-slate-500 hover:text-indigo-600 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConversation(conv.id)}
                          className="p-1 rounded hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="p-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
            <div className="flex items-center justify-between">
              <span>Daraja:</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">{studentGrade}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Engine:</span>
              <span className="font-mono font-semibold text-indigo-600 dark:text-sky-400">
                KITEST AI Pro
              </span>
            </div>
          </div>
        </aside>
      )}

      {/* RIGHT MAIN WORKSPACE */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Studio Mode Bar */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setHistoryOpen((p) => !p)}
                className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer"
                title="Suhbatlar paneli"
              >
                <PanelLeft className="w-4 h-4" />
              </button>

              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-500 flex items-center justify-center text-white shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>

              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>KITEST AI Studio</span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                    Onlayn
                  </span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Chat &amp; RAG · Ilova · Video Montaj · Prezentatsiya · O&apos;yin · Publish
                </p>
              </div>
            </div>

            {workspaceMode === 'chat' && (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setUseRag((p) => !p)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    useRag
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-sky-300'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>RAG</span>
                </button>

                {useRag && (
                  <select
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none"
                  >
                    {SUBJECT_FILTERS.map((s) => (
                      <option key={`rag_subj_${s}`} value={s}>
                        {s === 'all' ? 'Barcha fanlar' : s}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setDeepReasoning((p) => !p)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    deepReasoning
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Chuqur Tahlil</span>
                </button>

                {onNavigateToTestMaker && (
                  <button
                    type="button"
                    onClick={onNavigateToTestMaker}
                    className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                    <span>AI Test Tuzish</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Studio Mode Selector Strip (ChatGPT / Claude Artifacts / Gemini Studio) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'chat', label: 'Chat & RAG', icon: MessageSquare },
                { id: 'app', label: 'Ilova & Sayt', icon: Globe },
                { id: 'video', label: 'Video & Audio', icon: Film },
                { id: 'presentation', label: 'Prezentatsiya', icon: Presentation },
                { id: 'game', label: "O'yin Studio", icon: Gamepad2 },
                { id: 'code', label: 'Kod & PDF', icon: Code2 },
                { id: 'showcase', label: 'Publish Galereya', icon: LayoutGrid },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = workspaceMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setWorkspaceMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* ============================================================ */}
        {/* MODE 1: CHAT & RAG                                           */}
        {/* ============================================================ */}
        {workspaceMode === 'chat' && (
          <>
            <div className="px-4 sm:px-5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 overflow-x-auto py-0.5">
                {SUGGESTED_PROMPTS.map((item, idx) => (
                  <button
                    key={`prompt_chip_${item.category}_${idx}`}
                    type="button"
                    onClick={() => streamGeminiResponse({ prompt: item.prompt })}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {item.category}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-xs shrink-0">
                <Target className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
                {taskEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSaveActiveTask();
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={activeTask}
                      onChange={(e) => setActiveTask(e.target.value)}
                      onBlur={handleSaveActiveTask}
                      placeholder="Joriy maqsad..."
                      className="px-2 py-1 rounded bg-white dark:bg-slate-950 border border-indigo-400 text-xs w-48 focus:outline-none"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTaskEditing(true)}
                    className="text-xs text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-sky-400 cursor-pointer flex items-center gap-1"
                  >
                    <span>
                      Vazifa: <strong>{activeTask || "Belgilash"}</strong>
                    </span>
                    <Edit3 className="w-3 h-3 opacity-60" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/50 dark:bg-slate-950">
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const hasContextMeta =
                  (msg.ragSources && msg.ragSources.length > 0) ||
                  (msg.usedMemories && msg.usedMemories.length > 0);
                const sourcesExpanded = Boolean(expandedSourcesMap[msg.id]);
                return (
                  <motion.div
                    key={`pro_msg_${msg.id}_${idx}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex-shrink-0 flex items-center justify-center text-sm ${
                        isUser
                          ? 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold'
                          : msg.isError
                          ? 'bg-rose-600 text-white'
                          : 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white'
                      }`}
                    >
                      {isUser ? (
                        currentUser?.name?.charAt(0).toUpperCase() || <UserIcon className="w-4 h-4" />
                      ) : msg.isError ? (
                        <AlertCircle className="w-4 h-4" />
                      ) : (
                        <Bot className="w-4 h-4" />
                      )}
                    </div>

                    <div
                      className={`max-w-[88%] sm:max-w-[80%] rounded-2xl p-4 ${
                        isUser
                          ? 'bg-indigo-600 text-white rounded-tr-xs'
                          : msg.isError
                          ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-tl-xs'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-tl-xs shadow-xs'
                      }`}
                    >
                      {!isUser && (
                        <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800 text-xs">
                          <span className="font-bold text-indigo-600 dark:text-sky-400">
                            {msg.isError ? 'Tizim xabarlashuvi' : 'KITESTAI'}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                            {msg.timestamp}
                          </span>
                        </div>
                      )}

                      {msg.attachmentPreviewUrl && (
                        <img
                          src={msg.attachmentPreviewUrl}
                          alt={msg.attachmentName || 'Yuklangan rasm'}
                          className="max-h-52 rounded-lg mb-2.5 border border-white/20 object-contain"
                        />
                      )}
                      {msg.attachmentName && !msg.attachmentPreviewUrl && (
                        <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/10 dark:bg-white/10 text-xs font-medium">
                          <FileText className="w-3.5 h-3.5" />
                          <span>{msg.attachmentName}</span>
                        </div>
                      )}

                      <div className="text-sm">{renderFormattedContent(msg.text)}</div>

                      {!isUser && hasContextMeta && (
                        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSourcesMap((prev) => ({
                                ...prev,
                                [msg.id]: !prev[msg.id],
                              }))
                            }
                            className="text-xs font-semibold text-indigo-600 dark:text-sky-400 flex items-center gap-1.5 cursor-pointer hover:underline"
                          >
                            <Database className="w-3.5 h-3.5" />
                            <span>
                              Xotira ({msg.usedMemories?.length || 0}) va Manbalar ({msg.ragSources?.length || 0})
                            </span>
                            {sourcesExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                          {sourcesExpanded && (
                            <div className="mt-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                              {msg.ragSources?.map((src, sIdx) => (
                                <div key={`rag_src_${msg.id}_${sIdx}`} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                                  <span className="truncate">
                                    <strong>{src.documentTitle}</strong> — {src.sectionTitle}
                                  </span>
                                  <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                                    {Math.round(src.similarity * 100)}%
                                  </span>
                                </div>
                              ))}
                              {msg.usedMemories && msg.usedMemories.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {msg.usedMemories.map((mem) => (
                                    <span key={`used_mem_${msg.id}_${mem.id}`} className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-sky-300 border border-indigo-200 dark:border-indigo-800">
                                      {mem.title}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {!isUser && (
                        <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
                          <div>
                            {idx > 0 && (
                              <button
                                type="button"
                                onClick={() => handleRegenerateMessage(idx)}
                                disabled={isStreaming}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-indigo-600 dark:hover:text-sky-400 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Qayta yaratish</span>
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleSpeakText(msg.id, msg.text)}
                              className={`p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                                isSpeakingId === msg.id ? 'text-indigo-600 dark:text-amber-400' : 'text-slate-400'
                              }`}
                            >
                              {isSpeakingId === msg.id ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyText(msg.id, msg.text)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                            >
                              {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {isStreaming && (
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shrink-0">
                    <Sparkles className="w-4 h-4 animate-spin" />
                  </div>
                  <div className="max-w-[88%] sm:max-w-[80%] rounded-2xl p-4 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-slate-800 dark:text-slate-100 rounded-tl-xs shadow-xs space-y-2">
                    <div className="flex items-center justify-between gap-4 pb-1.5 border-b border-slate-100 dark:border-slate-800 text-xs">
                      <span className="font-bold text-indigo-600 dark:text-sky-400">KITESTAI · Yozmoqda...</span>
                    </div>
                    {streamingText ? (
                      renderFormattedContent(streamingText)
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">Tahlil qilinmoqda...</p>
                    )}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            <div className="p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
              {pendingAttachment && (
                <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {pendingAttachment.previewUrl ? (
                      <img src={pendingAttachment.previewUrl} alt={pendingAttachment.name} className="w-8 h-8 rounded object-cover shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-indigo-600 dark:text-sky-400 shrink-0" />
                    )}
                    <span className="truncate font-semibold">{pendingAttachment.name}</span>
                  </div>
                  <button type="button" onClick={() => setPendingAttachment(null)} className="p-1 text-slate-500 hover:text-rose-600 cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  streamGeminiResponse({ prompt: inputPrompt, attachment: pendingAttachment });
                }}
                className="flex items-end gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 focus-within:border-indigo-500"
              >
                <input ref={fileInputRef} type="file" accept="image/*,.pdf,.docx,.txt,.md" onChange={handleFilePicked} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isStreaming}
                  className="p-2.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  title="Rasm, PDF, DOCX yoki TXT fayl yuklash"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={inputPrompt}
                  onChange={(e) => setInputPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      streamGeminiResponse({ prompt: inputPrompt, attachment: pendingAttachment });
                    }
                  }}
                  placeholder="Matematika, kimyo, kod yoki yuklangan darslik bo'yicha savol yozing..."
                  className="flex-1 max-h-32 min-h-[40px] resize-none bg-transparent px-2 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none"
                />

                <button
                  type="submit"
                  disabled={(!inputPrompt.trim() && !pendingAttachment) || isStreaming}
                  className={`inline-flex items-center justify-center w-10 h-10 rounded-lg font-bold shrink-0 ${
                    (inputPrompt.trim() || pendingAttachment) && !isStreaming
                      ? 'bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </>
        )}

        {/* ============================================================ */}
        {/* MODE 2: ARTIFACT STUDIO (APP / VIDEO / SLIDES / GAME / CODE) */}
        {/* ============================================================ */}
        {currentBuilderMeta && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-950 flex flex-col gap-4">
            {/* Prompt & Controls Card */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {currentBuilderMeta.label}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {currentBuilderMeta.badge} · G&apos;oyangizni yozing, AI darhol yaratib ishga tushiradi va Publish havola beradi.
                  </p>
                </div>
              </div>

              {/* Starter Prompt Chips */}
              <div className="flex flex-wrap gap-1.5">
                {currentBuilderMeta.prompts.map((sp, i) => (
                  <button
                    key={`sp_${workspaceMode}_${i}`}
                    type="button"
                    onClick={() => handleBuildStudioArtifact(sp)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold text-indigo-700 dark:text-sky-300 text-left cursor-pointer"
                  >
                    + {sp.slice(0, 62)}...
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={studioTitle}
                  onChange={(e) => setStudioTitle(e.target.value)}
                  placeholder={`Nomi (masalan: ${currentBuilderMeta.titleHint})`}
                  className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  value={studioPrompt}
                  onChange={(e) => setStudioPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleBuildStudioArtifact();
                    }
                  }}
                  placeholder="Nimani yaratish kerak? Batafsil yozing..."
                  className="sm:col-span-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {buildError ? (
                  <span className="text-xs text-rose-500 font-semibold">{buildError}</span>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Xavfsiz HTML5 + WebAudio + Canvas muhiti
                  </span>
                )}

                <button
                  type="button"
                  disabled={!studioPrompt.trim() || isBuildingApp}
                  onClick={() => handleBuildStudioArtifact()}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isBuildingApp ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{isBuildingApp ? 'AI Yaratmoqda...' : 'AI Bilan Yaratish'}</span>
                </button>
              </div>
            </div>

            {/* Artifact Workspace: Live Sandboxed Preview + Code + Publish */}
            {builtHtml && (
              <div className="flex-1 min-h-[420px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStudioTab('preview')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        studioTab === 'preview'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Jonli Ko&apos;rish
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudioTab('code')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        studioTab === 'code'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      Kod Muharriri
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadStudioFile(false)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>HTML</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadStudioFile(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>PDF / Chop etish</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPublishingApp}
                      onClick={handlePublishArtifact}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Rocket className="w-3.5 h-3.5" />
                      <span>{isPublishingApp ? 'Yuklanmoqda...' : 'Publish (Chop etish)'}</span>
                    </button>
                  </div>
                </div>

                {publishedLink && (
                  <div className="px-4 py-2.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="font-bold text-emerald-800 dark:text-emerald-200">
                        Chop etildi:
                      </span>
                      <code className="font-mono text-emerald-700 dark:text-emerald-300 truncate">
                        {publishedLink}
                      </code>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(publishedLink);
                          setCopiedPublishLink(true);
                          setTimeout(() => setCopiedPublishLink(false), 2000);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-bold cursor-pointer"
                      >
                        {copiedPublishLink ? 'Nusxalandi!' : 'Nusxalash'}
                      </button>
                      {onOpenPublishedApp && publishedSlug && (
                        <button
                          type="button"
                          onClick={() => onOpenPublishedApp(publishedSlug)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                        >
                          Alohida Oynada Ochish
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {studioTab === 'preview' ? (
                  <iframe
                    title={studioTitle || 'KITEST AI Studio Preview'}
                    srcDoc={builtHtml}
                    sandbox="allow-scripts allow-forms allow-modals"
                    className="w-full flex-1 min-h-[380px] bg-white border-0"
                  />
                ) : (
                  <textarea
                    value={builtHtml}
                    onChange={(e) => setBuiltHtml(e.target.value)}
                    spellCheck={false}
                    className="w-full flex-1 min-h-[380px] p-4 bg-slate-950 text-emerald-300 font-mono text-xs focus:outline-none resize-none"
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* MODE 3: PUBLISHED AI APPS SHOWCASE GALEREYA                  */}
        {/* ============================================================ */}
        {workspaceMode === 'showcase' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-950 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  KITEST AI Studio Galereyasi ({showcaseApps.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Foydalanuvchilar yaratib Publish qilgan barcha ilovalar, video montajlar, prezentatsiyalar va o&apos;yinlar.
                </p>
              </div>
              <button
                type="button"
                onClick={loadShowcaseApps}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${showcaseLoading ? 'animate-spin' : ''}`} />
                <span>Yangilash</span>
              </button>
            </div>

            {showcaseApps.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
                <Sparkles className="w-8 h-8 text-indigo-500 mx-auto" />
                <p className="text-sm font-bold text-slate-800 dark:text-white">
                  Hali publish qilingan ilovalar yo&apos;q
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Yuqoridan Ilova, Video yoki O&apos;yin rejimini tanlab birinchi loyihangizni yarating!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {showcaseApps.map((app) => (
                  <div
                    key={app.slug}
                    className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-sky-300 font-bold uppercase">
                          {app.mode || app.appType || 'app'}
                        </span>
                        <span className="text-slate-400 inline-flex items-center gap-1">
                          <Eye className="w-3 h-3" />
                          {app.viewsCount || 0}
                        </span>
                      </div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white line-clamp-1">
                        {app.title}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {app.description}
                      </p>
                      <div className="text-[11px] text-slate-400">
                        Muallif: <strong className="text-slate-700 dark:text-slate-200">{app.authorName}</strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenPublishedApp) {
                            onOpenPublishedApp(app.slug);
                          }
                        }}
                        className="flex-1 py-1.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                      >
                        Ochish
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStudioTitle(`${app.title} (Remix)`);
                          setStudioDesc(app.description);
                          setStudioPrompt(app.prompt || app.title);
                          setBuiltHtml(app.htmlCode);
                          setWorkspaceMode(((app.mode || app.appType || 'app') as StudioWorkspaceMode));
                        }}
                        className="py-1.5 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                      >
                        Tahrirlash
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
