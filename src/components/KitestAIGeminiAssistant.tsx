import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import JSZip from 'jszip';
import {
  Sparkles,
  Send,
  Trash2,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Bot,
  Code2,
  RefreshCw,
  Brain,
  Database,
  Paperclip,
  Plus,
  MessageSquare,
  X,
  FileText,
  Gamepad2,
  Globe,
  Download,
  Rocket,
  Eye,
  LayoutGrid,
  FolderOpen,
  Settings,
  Smartphone,
  Monitor,
  Tablet,
  Terminal,
  AlertTriangle,
  Layers,
  Undo2,
  Redo2,
  History,
  Upload,
  Square,
  Sun,
  Moon,
  Github,
  RotateCcw,
  Wrench,
  Save,
  ExternalLink,
  CheckCircle2,
  FileCode2,
} from 'lucide-react';
import { User, PublishedAiApp } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';

export interface ProjectFileItem {
  path: string;
  language: string;
  content: string;
  isEntry?: boolean;
}

interface StudioProjectSummary {
  id: number;
  projectKey: string;
  title: string;
  slug: string;
  description: string;
  projectType: string;
  isPublished: boolean;
  deletedAt?: string | null;
  updatedAt: string;
}

interface StudioVersionItem {
  id: number;
  versionNumber: number;
  promptUsed: string;
  summary: string;
  createdAt: string;
  files: ProjectFileItem[];
}

interface UploadedMediaFile {
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
}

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
  executedActions?: Array<{ type: string; label?: string; raw?: any }>;
  autoSavedMemoryCount?: number;
  isError?: boolean;
}

interface ConversationSummary {
  id: number;
  title: string;
  activeTask: string;
  updatedAt: string;
}

interface UserMemoryItem {
  id: number;
  category: string;
  title: string;
  content: string;
  isEnabled: boolean;
  source?: string;
  updatedAt?: string;
}

interface PendingAttachment {
  name: string;
  mimeType: string;
  base64Data: string;
  previewUrl?: string;
}

type StudioSidebarSection =
  | 'new_project'
  | 'my_projects'
  | 'ai_chat'
  | 'app_builder'
  | 'website_builder'
  | 'game_builder'
  | 'code_editor'
  | 'design_studio'
  | 'database'
  | 'file_manager'
  | 'ai_memory'
  | 'settings';

type InspectorTab = 'preview' | 'code' | 'console' | 'errors' | 'components' | 'project_settings';

interface KitestAIGeminiAssistantProps {
  currentUser: User | null;
  soundEnabled?: boolean;
  initialPrompt?: string;
  initialStudioMode?: string;
  initialArtifact?: PublishedAiApp | null;
  onConsumeInitialPrompt?: () => void;
  onNavigateToTestMaker?: () => void;
  onNavigateToGram?: () => void;
  onNavigateToMemoryCenter?: () => void;
  onOpenPublishedApp?: (slug: string) => void;
}

const SIDEBAR_ITEMS: Array<{
  id: StudioSidebarSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  projectType?: string;
}> = [
  { id: 'new_project', label: 'New Project', icon: Plus, projectType: 'website' },
  { id: 'my_projects', label: 'My Projects', icon: FolderOpen },
  { id: 'ai_chat', label: 'AI Chat', icon: MessageSquare },
  { id: 'app_builder', label: 'App Builder', icon: LayoutGrid, projectType: 'app' },
  { id: 'website_builder', label: 'Website Builder', icon: Globe, projectType: 'website' },
  { id: 'game_builder', label: 'Game Builder', icon: Gamepad2, projectType: 'game' },
  { id: 'code_editor', label: 'Code Editor', icon: Code2, projectType: 'code' },
  { id: 'design_studio', label: 'Design Studio', icon: Sparkles, projectType: 'design' },
  { id: 'database', label: 'Database', icon: Database, projectType: 'database' },
  { id: 'file_manager', label: 'File Manager', icon: Upload },
  { id: 'ai_memory', label: 'AI Memory', icon: Brain },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const QUICK_BUILDER_TEMPLATES = [
  {
    type: 'game',
    title: "Kosmik Matematika O'yini",
    prompt:
      "60fps HTML5 Canvas asosida kosmik matematika o'yini yarat: misollarni yechib meteoritlarni yo'q qil, WebAudio ovoz effekti, rekord va qayta boshlash tugmalari bo'lsin.",
  },
  {
    type: 'website',
    title: "Zamonaviy Ta'lim Startapi",
    prompt:
      "KITEST Academy uchun zamonaviy responsive veb-sayt yarat: kurslar katalogi, narxlar, o'qituvchilar jamoasi, interaktiv qidiruv va dark/light rejim bilan.",
  },
  {
    type: 'app',
    title: 'Android & Web Vazifalar Ilovasi',
    prompt:
      "To'liq Pomodoro taymer, kunlik vazifalar va statistika grafikli o'quvchi ilovasi yarat (ham brauzer preview, ham Kotlin/Android namunasi bilan).",
  },
  {
    type: 'video',
    title: 'Animatsion Video & Slayd Montaj',
    prompt:
      "Quyosh tizimi sayyoralari haqida Play/Pause taymlayn, sahna almashinuvi, animatsiya va WebAudio fon musiqali interaktiv video-taqdimot yarat.",
  },
];

const STARTER_FILES: ProjectFileItem[] = [
  {
    path: 'index.html',
    language: 'html',
    isEntry: true,
    content: `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KITEST AI Studio Loyihasi</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="studio-hero">
    <p class="kicker">KITEST AI STUDIO</p>
    <h1>Yangi loyiha yaratishga tayyor</h1>
    <p class="subtitle">Chapdagi prompt maydoniga topshiriq yozing: veb-sayt, o'yin, mobil ilova, video montaj yoki ko'p tilli kod darhol shu yerda ishga tushadi.</p>
    <div class="actions">
      <button id="demoBtn" class="primary-btn">Interaktiv Test Bosish</button>
      <span id="counterText" class="counter">0 marta bosildi</span>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
  },
  {
    path: 'styles.css',
    language: 'css',
    content: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: system-ui, -apple-system, sans-serif;
  background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 100%);
  color: #f8fafc;
}
.studio-hero {
  max-width: 560px;
  padding: 36px;
  border-radius: 20px;
  background: rgba(15, 23, 42, 0.85);
  border: 1px solid rgba(148, 163, 184, 0.2);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}
.kicker {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: #38bdf8;
  margin: 0 0 8px;
}
h1 { margin: 0 0 12px; font-size: 28px; }
.subtitle { color: #cbd5e1; line-height: 1.6; margin: 0 0 24px; }
.actions { display: flex; align-items: center; gap: 16px; }
.primary-btn {
  padding: 12px 20px;
  border-radius: 10px;
  border: none;
  background: #3b82f6;
  color: white;
  font-weight: 700;
  cursor: pointer;
}
.primary-btn:hover { background: #2563eb; }
.counter { font-family: monospace; color: #93c5fd; font-size: 14px; }`,
  },
  {
    path: 'app.js',
    language: 'javascript',
    content: `let count = 0;
const btn = document.getElementById('demoBtn');
const counter = document.getElementById('counterText');
if (btn && counter) {
  btn.addEventListener('click', () => {
    count += 1;
    counter.textContent = count + ' marta bosildi';
    console.log('Tugma bosildi:', count);
  });
}`,
  },
];

function buildSandboxedDocument(files: ProjectFileItem[], title: string): string {
  const htmlFile =
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.path.endsWith('.html') || f.language === 'html');

  const cssCode = files
    .filter((f) => f.path.endsWith('.css') || f.language === 'css')
    .map((f) => `/* ${f.path} */\n${f.content}`)
    .join('\n\n');

  const jsCode = files
    .filter(
      (f) =>
        f.path.endsWith('.js') ||
        f.language === 'javascript' ||
        f.language === 'js'
    )
    .map((f) => `/* ${f.path} */\n${f.content}`)
    .join('\n\n');

  const bridgeScript = `<script>
(function(){
  const post = (type, payload) => {
    try { window.parent.postMessage({ source: 'kitest-ai-preview', type, payload }, '*'); } catch {}
  };
  const origLog = console.log;
  const origWarn = console.warn;
  const origErr = console.error;
  console.log = function(){ post('log', Array.from(arguments).map(String).join(' ')); origLog.apply(console, arguments); };
  console.warn = function(){ post('warn', Array.from(arguments).map(String).join(' ')); origWarn.apply(console, arguments); };
  console.error = function(){ post('error', Array.from(arguments).map(String).join(' ')); origErr.apply(console, arguments); };
  window.addEventListener('error', function(ev){
    post('runtime_error', (ev.message || 'Runtime Error') + (ev.lineno ? ' (Line ' + ev.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function(ev){
    post('runtime_error', 'Promise Rejection: ' + (ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason)));
  });
})();
</script>`;

  if (htmlFile) {
    let html = htmlFile.content || '';
    // Strip external relative link/script references to styles.css/app.js so sandbox doesn't 404
    html = html
      .replace(/<link[^>]+href=["']\.?\/?styles\.css["'][^>]*>/gi, '')
      .replace(/<script[^>]+src=["']\.?\/?app\.js["'][^>]*><\/script>/gi, '');

    if (html.includes('<head>')) {
      html = html.replace('<head>', `<head>\n${bridgeScript}`);
    } else {
      html = `${bridgeScript}\n${html}`;
    }
    if (cssCode) {
      const styleBlock = `<style>\n${cssCode}\n</style>`;
      html = html.includes('</head>')
        ? html.replace('</head>', `${styleBlock}\n</head>`)
        : `${styleBlock}\n${html}`;
    }
    if (jsCode) {
      const scriptBlock = `<script>\n${jsCode}\n</script>`;
      html = html.includes('</body>')
        ? html.replace('</body>', `${scriptBlock}\n</body>`)
        : `${html}\n${scriptBlock}`;
    }
    return html;
  }

  // Non-HTML project (Python, C++, Kotlin/Android, SQL, TSX, etc.)
  const blocks = files
    .map(
      (f) => `<div style="background:#0f172a;border:1px solid #1e293b;border-radius:12px;padding:16px;margin-bottom:14px;">
        <div style="font-family:monospace;font-size:12px;color:#38bdf8;margin-bottom:8px;">${f.path.replace(/</g, '&lt;')} · ${f.language}</div>
        <pre style="margin:0;overflow:auto;font-size:12px;color:#e2e8f0;white-space:pre-wrap;">${f.content
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')}</pre>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html><html lang="uz"><head><meta charset="UTF-8" />${bridgeScript}<title>${title.replace(/</g, '&lt;')}</title></head>
  <body style="margin:0;padding:24px;font-family:system-ui,sans-serif;background:#020617;color:#f8fafc;">
    <h2 style="margin:0 0 16px;font-size:18px;">${title.replace(/</g, '&lt;')} — Ko'p tilli kod ko'rinishi</h2>
    ${blocks}
  </body></html>`;
}

function mapInitialModeToSidebar(mode?: string): StudioSidebarSection {
  switch (mode) {
    case 'chat':
      return 'ai_chat';
    case 'game':
      return 'game_builder';
    case 'code':
      return 'code_editor';
    case 'showcase':
      return 'ai_memory';
    case 'app':
    case 'video':
    case 'presentation':
      return 'app_builder';
    default:
      return 'website_builder';
  }
}

export const KitestAIGeminiAssistant: React.FC<KitestAIGeminiAssistantProps> = ({
  currentUser,
  initialPrompt,
  initialStudioMode = 'website',
  initialArtifact = null,
  onConsumeInitialPrompt,
  onNavigateToTestMaker,
  onNavigateToMemoryCenter,
  onOpenPublishedApp,
}) => {
  const [studioTheme, setStudioTheme] = useState<'dark' | 'light'>('dark');
  const [sidebarSection, setSidebarSection] = useState<StudioSidebarSection>(() =>
    initialArtifact ? 'website_builder' : mapInitialModeToSidebar(initialStudioMode)
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('preview');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  // Project Workspace State
  const [activeProjectKey, setActiveProjectKey] = useState<string>('');
  const [projectTitle, setProjectTitle] = useState<string>(
    initialArtifact?.title || 'Yangi KITEST AI Loyiha'
  );
  const [projectDesc, setProjectDesc] = useState<string>(initialArtifact?.description || '');
  const [projectType, setProjectType] = useState<string>(initialArtifact?.mode || 'website');
  const [activeModel, setActiveModel] = useState<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'>(
    'gemini-4-hydrogen'
  );
  const [projectFiles, setProjectFiles] = useState<ProjectFileItem[]>(() =>
    initialArtifact?.htmlCode
      ? [{ path: 'index.html', language: 'html', content: initialArtifact.htmlCode, isEntry: true }]
      : STARTER_FILES
  );
  const [selectedFilePath, setSelectedFilePath] = useState<string>('index.html');
  const [undoStack, setUndoStack] = useState<ProjectFileItem[][]>([]);
  const [redoStack, setRedoStack] = useState<ProjectFileItem[][]>([]);

  // Builder Prompt & Pipeline State
  const [builderPrompt, setBuilderPrompt] = useState<string>(initialArtifact?.prompt || '');
  const [patchExistingMode, setPatchExistingMode] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [buildStepIndex, setBuildStepIndex] = useState<number>(0);
  const [buildStepsText, setBuildStepsText] = useState<string[]>([]);
  const [builderSummary, setBuilderSummary] = useState<string>('');
  const [builderStatusMsg, setBuilderStatusMsg] = useState<string>('');
  const [builderError, setBuilderError] = useState<string>('');
  const [builderAttachment, setBuilderAttachment] = useState<PendingAttachment | null>(null);
  const buildAbortRef = useRef<AbortController | null>(null);

  // Saved Projects, Versions, Files & Showcase
  const [savedProjects, setSavedProjects] = useState<StudioProjectSummary[]>([]);
  const [trashProjects, setTrashProjects] = useState<StudioProjectSummary[]>([]);
  const [projectVersions, setProjectVersions] = useState<StudioVersionItem[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedMediaFile[]>([]);
  const [showcaseApps, setShowcaseApps] = useState<PublishedAiApp[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  // Console & Runtime Errors from Sandbox Iframe
  const [consoleLogs, setConsoleLogs] = useState<Array<{ type: string; text: string; time: string }>>([]);
  const [runtimeErrors, setRuntimeErrors] = useState<Array<{ text: string; time: string }>>([]);

  // Publish & GitHub State
  const [customSlugInput, setCustomSlugInput] = useState<string>(initialArtifact?.slug || '');
  const [publishResult, setPublishResult] = useState<{
    slug: string;
    brandUrl: string;
    livePath: string;
    prettyPath: string;
  } | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [copiedSlugUrl, setCopiedSlugUrl] = useState(false);

  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [githubPat, setGithubPat] = useState('');
  const [githubRepoName, setGithubRepoName] = useState('kitest-ai-project');
  const [githubPrivate, setGithubPrivate] = useState(false);
  const [githubBusy, setGithubBusy] = useState(false);
  const [githubResult, setGithubResult] = useState<{ url?: string; error?: string }>({});

  // New File Creation State
  const [newFileName, setNewFileName] = useState('');
  const [isAddingFile, setIsAddingFile] = useState(false);

  // AI Chat Mode State (preserving existing /api/ai/chat-stream)
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [enabledMemoryCount, setEnabledMemoryCount] = useState<number>(0);
  const [userMemories, setUserMemories] = useState<UserMemoryItem[]>([]);
  const [memoriesLoading, setMemoriesLoading] = useState<boolean>(false);
  const [showChatMemoryPanel, setShowChatMemoryPanel] = useState<boolean>(true);
  const [newMemTitle, setNewMemTitle] = useState<string>('');
  const [newMemCategory, setNewMemCategory] = useState<string>('goal');
  const [newMemContent, setNewMemContent] = useState<string>('');
  const [editingMemId, setEditingMemId] = useState<number | null>(null);
  const [editingMemContent, setEditingMemContent] = useState<string>('');
  const [memoryFeedback, setMemoryFeedback] = useState<string>('');
  const [allowAutoMemory, setAllowAutoMemory] = useState<boolean>(true);
  const [savedMsgIds, setSavedMsgIds] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<ChatMessageItem[]>(() => {
    try {
      const saved = localStorage.getItem('kitest_studio_chat_history_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [
      {
        id: 'msg_welcome',
        role: 'model',
        text: `Assalomu alaykum, **${currentUser?.name || "Foydalanuvchi"}**! Men **KITEST AI Studio** yordamchisiman (yaratuvchi: **Jumaqulov Behruz**).\n\nHar qanday savol bering, bilimingizni tahlil qiling yoki chap menyudan **Website / App / Game / Code Builder** ga o'tib to'liq loyihalar yarating.`,
        timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
      },
    ];
  });
  const [chatInput, setChatInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [chatAttachment, setChatAttachment] = useState<PendingAttachment | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatMessagesBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('kitest_studio_chat_history_v1', JSON.stringify(messages.slice(-40)));
    } catch {}
  }, [messages]);

  useEffect(() => {
    if (initialPrompt) {
      setBuilderPrompt(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.data?.source !== 'kitest-ai-preview') return;
      const now = new Date().toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      if (ev.data.type === 'runtime_error' || ev.data.type === 'error') {
        setRuntimeErrors((prev) => [
          { text: String(ev.data.payload || 'Xatolik'), time: now },
          ...prev.slice(0, 29),
        ]);
      }
      setConsoleLogs((prev) => [
        ...prev.slice(-79),
        { type: ev.data.type || 'log', text: String(ev.data.payload || ''), time: now },
      ]);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const loadStudioProjects = useCallback(async () => {
    if (!currentUser) return;
    setLoadingProjects(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/ai/studio/projects?trash=true', { headers });
      const data = await res.json();
      if (res.ok && data.success) {
        setSavedProjects(Array.isArray(data.projects) ? data.projects : []);
        setTrashProjects(Array.isArray(data.trash) ? data.trash : []);
      }
    } catch {}
    setLoadingProjects(false);
  }, [currentUser]);

  const loadUploadedFiles = useCallback(async () => {
    if (!currentUser) return;
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/ai/studio/files', { headers });
      const data = await res.json();
      if (res.ok && Array.isArray(data.files)) {
        setUploadedFiles(data.files);
      }
    } catch {}
  }, [currentUser]);

  const loadShowcaseApps = useCallback(async () => {
    try {
      const res = await fetch('/api/ai-apps');
      const data = await res.json();
      if (res.ok && Array.isArray(data.apps)) {
        setShowcaseApps(data.apps);
      }
    } catch {}
  }, []);

  const loadMemories = useCallback(async () => {
    if (!currentUser || currentUser.isIncognito) {
      setUserMemories([]);
      return;
    }
    setMemoriesLoading(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/ai/memories', { headers });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.memories)) {
          setUserMemories(data.memories);
          setEnabledMemoryCount(data.memories.filter((m: any) => m.isEnabled).length);
        }
      }
    } catch {}
    setMemoriesLoading(false);
  }, [currentUser]);

  const loadConversationMessages = useCallback(async (convId: number) => {
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/ai/conversations/${convId}/messages`, { headers });
      const d = await res.json();
      if (res.ok && Array.isArray(d.messages) && d.messages.length > 0) {
        setActiveConversationId(convId);
        setMessages(
          d.messages.map((m: any) => ({
            id: `m_${m.id}`,
            serverId: Number(m.id),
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
    } catch {}
  }, []);

  const loadConversations = useCallback(async () => {
    if (!currentUser || currentUser.isIncognito) return;
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/ai/conversations', { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.conversations)) {
        setConversations(data.conversations);
        if (activeConversationId === null && data.conversations.length > 0) {
          void loadConversationMessages(data.conversations[0].id);
        }
      }
      if (typeof data.enabledMemoryCount === 'number') setEnabledMemoryCount(data.enabledMemoryCount);
    } catch {}
  }, [currentUser, activeConversationId, loadConversationMessages]);

  useEffect(() => {
    void loadStudioProjects();
    void loadUploadedFiles();
    void loadShowcaseApps();
    void loadMemories();
    void loadConversations();
  }, [loadStudioProjects, loadUploadedFiles, loadShowcaseApps, loadMemories, loadConversations]);

  useEffect(() => {
    const onSyncReady = () => {
      void loadMemories();
      void loadConversations();
    };
    window.addEventListener('kitest:auth_ready', onSyncReady);
    window.addEventListener('kitest:memories_changed', onSyncReady);
    return () => {
      window.removeEventListener('kitest:auth_ready', onSyncReady);
      window.removeEventListener('kitest:memories_changed', onSyncReady);
    };
  }, [loadMemories, loadConversations]);

  useEffect(() => {
    const box = chatMessagesBoxRef.current;
    if (box) {
      box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, streamingText]);

  useEffect(() => {
    if (!isGenerating) return;
    const timer = setInterval(() => {
      setBuildStepIndex((p) => (p < 4 ? p + 1 : 4));
    }, 1800);
    return () => clearInterval(timer);
  }, [isGenerating]);

  const activeFile = useMemo(
    () => projectFiles.find((f) => f.path === selectedFilePath) || projectFiles[0],
    [projectFiles, selectedFilePath]
  );

  const previewSrcDoc = useMemo(
    () => buildSandboxedDocument(projectFiles, projectTitle),
    [projectFiles, projectTitle]
  );

  const extractedComponents = useMemo(() => {
    const items: Array<{ file: string; symbols: string[] }> = [];
    for (const f of projectFiles) {
      const matches = new Set<string>();
      const fnRegex = /(?:function|class|const|def|CREATE TABLE)\s+([A-Za-z0-9_]+)/g;
      let m: RegExpExecArray | null;
      while ((m = fnRegex.exec(f.content)) !== null) {
        if (m[1]) matches.add(m[1]);
        if (matches.size >= 12) break;
      }
      const sectionRegex = /id=["']([^"']+)["']/g;
      while ((m = sectionRegex.exec(f.content)) !== null) {
        if (m[1]) matches.add(`#${m[1]}`);
        if (matches.size >= 18) break;
      }
      items.push({ file: f.path, symbols: Array.from(matches) });
    }
    return items;
  }, [projectFiles]);

  const pushFilesWithUndo = (nextFiles: ProjectFileItem[]) => {
    setUndoStack((prev) => [...prev.slice(-15), projectFiles]);
    setRedoStack([]);
    setProjectFiles(nextFiles);
    if (nextFiles.length > 0 && !nextFiles.some((f) => f.path === selectedFilePath)) {
      setSelectedFilePath(nextFiles[0].path);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, projectFiles]);
    setUndoStack((u) => u.slice(0, -1));
    setProjectFiles(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, projectFiles]);
    setRedoStack((r) => r.slice(0, -1));
    setProjectFiles(next);
  };

  const handleOpenProject = async (projKey: string) => {
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/ai/studio/projects/${encodeURIComponent(projKey)}`, { headers });
      const data = await res.json();
      if (res.ok && data.project) {
        setActiveProjectKey(data.project.projectKey);
        setProjectTitle(data.project.title);
        setProjectDesc(data.project.description || '');
        setProjectType(data.project.projectType || 'website');
        setCustomSlugInput(data.project.slug || '');
        if (Array.isArray(data.files) && data.files.length > 0) {
          setProjectFiles(data.files);
          setSelectedFilePath(data.files[0].path);
        }
        setProjectVersions(Array.isArray(data.versions) ? data.versions : []);
        setSidebarSection('website_builder');
        setInspectorTab('preview');
        setPatchExistingMode(true);
        setBuilderStatusMsg(`Loyiha ochildi: ${data.project.title}`);
      }
    } catch {}
  };

  const handleSaveProjectToCloud = async () => {
    if (!currentUser) {
      setBuilderError('Loyihani Cloud SQL xotiraga saqlash uchun avval tizimga kiring.');
      return;
    }
    setBuilderError('');
    setBuilderStatusMsg('');
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/studio/projects', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectKey: activeProjectKey || undefined,
          title: projectTitle.trim() || 'KITEST AI Loyiha',
          slug: customSlugInput.trim() || undefined,
          description: projectDesc,
          projectType,
          themeMode: studioTheme,
          activeModel,
          promptUsed: builderPrompt,
          summary: 'Foydalanuvchi tomonidan saqlandi',
          files: projectFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBuilderError(data.error || 'Saqlashda xatolik yuz berdi.');
        return;
      }
      if (data.project?.projectKey) {
        setActiveProjectKey(data.project.projectKey);
        setProjectVersions(Array.isArray(data.versions) ? data.versions : projectVersions);
      }
      setBuilderStatusMsg('Saqlandi');
      void loadStudioProjects();
    } catch {
      setBuilderError("Server bilan bog'lanishda xatolik.");
    }
  };

  const handleGenerateProject = async (modeOverride?: 'create' | 'patch' | 'autofix', errText?: string) => {
    const mode = modeOverride || (patchExistingMode && activeProjectKey ? 'patch' : 'create');
    if (mode !== 'autofix' && !builderPrompt.trim()) {
      setBuilderError('Loyiha uchun topshiriq yozing!');
      return;
    }

    setBuilderError('');
    setBuilderStatusMsg('');
    setIsGenerating(true);
    setBuildStepIndex(0);
    setConsoleLogs([]);
    setRuntimeErrors([]);

    const controller = new AbortController();
    buildAbortRef.current = controller;

    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/studio/generate', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          projectKey: activeProjectKey || undefined,
          prompt: builderPrompt.trim(),
          projectType,
          mode,
          model: activeModel,
          existingFiles: mode === 'patch' || mode === 'autofix' ? projectFiles : undefined,
          errorReport: errText || undefined,
          attachment: builderAttachment
            ? {
                name: builderAttachment.name,
                mimeType: builderAttachment.mimeType,
                dataUrl: builderAttachment.base64Data,
              }
            : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setBuilderError(data.error || 'AI generatsiyada xatolik yuz berdi.');
        return;
      }

      if (Array.isArray(data.files) && data.files.length > 0) {
        pushFilesWithUndo(data.files);
      }
      if (data.title) setProjectTitle(data.title);
      if (data.description) setProjectDesc(data.description);
      if (data.summary) setBuilderSummary(data.summary);
      if (Array.isArray(data.steps)) setBuildStepsText(data.steps);
      if (data.savedProject?.project?.projectKey) {
        setActiveProjectKey(data.savedProject.project.projectKey);
        setCustomSlugInput(data.savedProject.project.slug || '');
        if (Array.isArray(data.savedProject.versions)) {
          setProjectVersions(data.savedProject.versions);
        }
        setBuilderStatusMsg('Saqlandi');
        void loadStudioProjects();
      } else {
        setBuilderStatusMsg('Tayyor');
      }
      setPatchExistingMode(true);
      setInspectorTab('preview');
      setBuilderAttachment(null);
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setBuilderStatusMsg("Generatsiya to'xtatildi.");
      } else {
        setBuilderError(err?.message || "Server bilan bog'lanishda xatolik.");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePublishProject = async () => {
    setIsPublishing(true);
    setBuilderError('');
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/studio/publish', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectKey: activeProjectKey || undefined,
          title: projectTitle.trim() || 'KITEST AI Loyiha',
          customSlug: customSlugInput.trim() || undefined,
          description: projectDesc,
          mode: projectType,
          prompt: builderPrompt,
          files: projectFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBuilderError(data.error || 'Publish qilishda xatolik.');
      } else {
        setPublishResult({
          slug: data.slug,
          brandUrl: data.brandUrl,
          livePath: data.livePath,
          prettyPath: data.prettyPath,
        });
        setCustomSlugInput(data.slug);
        void loadShowcaseApps();
      }
    } catch {
      setBuilderError("Server bilan bog'lanishda xatolik.");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDownloadZip = async () => {
    const zip = new JSZip();
    for (const f of projectFiles) {
      zip.file(f.path, f.content || '');
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(customSlugInput || projectTitle || 'kitest-ai-project')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePushToGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    setGithubBusy(true);
    setGithubResult({});
    try {
      const headers = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
        'x-github-token': githubPat.trim(),
      });
      const res = await fetch('/api/ai/studio/github-push', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectKey: activeProjectKey || undefined,
          repoName: githubRepoName.trim(),
          isPrivate: githubPrivate,
          description: projectDesc || projectTitle,
          files: projectFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setGithubResult({ error: data.error || "GitHub'ga yuklashda xatolik." });
      } else {
        setGithubResult({ url: data.repoUrl });
        setGithubPat('');
      }
    } catch {
      setGithubResult({ error: "Tarmoq xatosi." });
    } finally {
      setGithubBusy(false);
    }
  };

  const handleUploadMediaFile = async (e: React.ChangeEvent<HTMLInputElement>, insertToProject = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setBuilderError("Fayl hajmi 8 MB dan oshmasligi kerak!");
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (insertToProject) {
        setBuilderAttachment({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data: dataUrl,
          previewUrl: file.type.startsWith('image/') ? dataUrl : undefined,
        });
      }
      if (currentUser) {
        try {
          const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
          const res = await fetch('/api/ai/studio/files', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              fileName: file.name,
              mimeType: file.type || 'application/octet-stream',
              dataUrl,
              projectKey: activeProjectKey || undefined,
            }),
          });
          if (res.ok) {
            void loadUploadedFiles();
          }
        } catch {}
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // AI Chat Stream handler (reuses /api/ai/chat-stream)
  const handleSendChat = async () => {
    const q = chatInput.trim();
    if ((!q && !chatAttachment) || isStreaming) return;
    const userMsg: ChatMessageItem = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: q || chatAttachment?.name || 'Fayl',
      attachmentName: chatAttachment?.name,
      attachmentMime: chatAttachment?.mimeType,
      attachmentPreviewUrl: chatAttachment?.previewUrl,
      timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((p) => [...p, userMsg]);
    setChatInput('');
    const attachCopy = chatAttachment;
    setChatAttachment(null);
    setIsStreaming(true);
    setStreamingText('');

    const controller = new AbortController();
    chatAbortRef.current = controller;

    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const historyPayload = messages
        .filter((m) => m.id !== 'msg_welcome')
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));
      let acc = '';
      let nextConvId = activeConversationId;
      let streamOk = false;
      const executedActions: Array<{ type: string; label?: string; raw?: any }> = [];
      let autoSavedMemCount = 0;

      try {
        const res = await fetch('/api/ai/chat-stream', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: activeConversationId,
            message: q,
            useRag: true,
            allowAutoMemory,
            history: historyPayload,
            userName: currentUser?.name || "Foydalanuvchi",
            attachment: attachCopy
              ? { name: attachCopy.name, mimeType: attachCopy.mimeType, base64Data: attachCopy.base64Data }
              : undefined,
          }),
        });
        if (res.ok && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder('utf-8');
          let buf = '';
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const blocks = buf.split('\n\n');
            buf = blocks.pop() || '';
            for (const blk of blocks) {
              for (const line of blk.split('\n')) {
                if (!line.startsWith('data: ')) continue;
                let evt: any = null;
                try {
                  evt = JSON.parse(line.slice(6));
                } catch {
                  continue;
                }
                if (evt.conversationId) nextConvId = evt.conversationId;
                if (evt.type === 'delta') {
                  acc += evt.text || '';
                  setStreamingText(acc);
                } else if (evt.type === 'memory_updated') {
                  autoSavedMemCount += 1;
                  void loadMemories();
                  window.dispatchEvent(new Event('kitest:memories_changed'));
                } else if (evt.type === 'ui_action' && evt.action) {
                  executedActions.push({
                    type: String(evt.action.type || 'action'),
                    label: evt.action.label,
                    raw: evt.action,
                  });
                  window.dispatchEvent(
                    new CustomEvent('kitest:ai_action', { detail: evt.action })
                  );
                } else if (evt.type === 'done') {
                  acc = evt.answer || acc;
                } else if (evt.type === 'error') {
                  throw new Error(evt.error || 'AI xatosi');
                }
              }
            }
          }
          if (acc.trim()) streamOk = true;
        }
      } catch (streamErr: any) {
        if (streamErr?.name === 'AbortError') throw streamErr;
      }

      if (!streamOk) {
        const fallbackRes = await fetch('/api/ai/ask-gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: q || (attachCopy ? `${attachCopy.name} faylini tahlil qil` : ''),
            history: historyPayload,
            userName: currentUser?.name || "Foydalanuvchi",
          }),
        });
        const fallbackData = await fallbackRes.json().catch(() => ({}));
        if (!fallbackRes.ok) {
          throw new Error(fallbackData.error || 'AI javob berishda xatolik.');
        }
        acc = String(fallbackData.answer || 'Javob tayyorlandi.');
      }

      if (nextConvId) setActiveConversationId(nextConvId);
      setMessages((p) => [
        ...p,
        {
          id: `m_${Date.now()}`,
          role: 'model',
          text: acc.trim() || 'Javob tayyorlandi.',
          executedActions: executedActions.length > 0 ? executedActions : undefined,
          autoSavedMemoryCount: autoSavedMemCount > 0 ? autoSavedMemCount : undefined,
          timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      void loadConversations();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setMessages((p) => [
          ...p,
          {
            id: `err_${Date.now()}`,
            role: 'model',
            isError: true,
            text: err?.message || 'AI javob berishda xatolik.',
            timestamp: '',
          },
        ]);
      }
    } finally {
      setIsStreaming(false);
      setStreamingText('');
    }
  };

  const handleCreateMemory = async (e?: React.FormEvent, customPayload?: { title: string; category: string; content: string; msgId?: string }) => {
    e?.preventDefault();
    if (!currentUser || currentUser.isIncognito) {
      setMemoryFeedback("Shaxsiy xotirani saqlash uchun hisobingizga kiring.");
      return;
    }
    const title = (customPayload?.title ?? newMemTitle).trim();
    const content = (customPayload?.content ?? newMemContent).trim();
    const category = customPayload?.category ?? newMemCategory;
    if (!title || !content) {
      setMemoryFeedback("Xotira sarlavhasi va mazmunini kiriting.");
      return;
    }
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/memories', {
        method: 'POST',
        headers,
        body: JSON.stringify({ title, category, content, isEnabled: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (!customPayload) {
          setNewMemTitle('');
          setNewMemContent('');
        } else if (customPayload.msgId) {
          setSavedMsgIds((p) => ({ ...p, [customPayload.msgId!]: true }));
        }
        setMemoryFeedback("Xotiraga saqlandi.");
        setTimeout(() => setMemoryFeedback(''), 2500);
        void loadMemories();
        window.dispatchEvent(new Event('kitest:memories_changed'));
      } else {
        setMemoryFeedback(data.error || "Xotiraga saqlashda xatolik yuz berdi.");
      }
    } catch {
      setMemoryFeedback("Server bilan bog'lanishda xatolik.");
    }
  };

  const handleToggleMemory = async (mem: UserMemoryItem) => {
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/ai/memories/${mem.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ isEnabled: !mem.isEnabled }),
      });
      if (res.ok) {
        void loadMemories();
        window.dispatchEvent(new Event('kitest:memories_changed'));
      }
    } catch {}
  };

  const handleSaveEditedMemory = async (id: number) => {
    if (!editingMemContent.trim()) return;
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/ai/memories/${id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ content: editingMemContent.trim() }),
      });
      if (res.ok) {
        setEditingMemId(null);
        setEditingMemContent('');
        void loadMemories();
        window.dispatchEvent(new Event('kitest:memories_changed'));
      }
    } catch {}
  };

  const handleDeleteMemory = async (id: number) => {
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/ai/memories/${id}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        void loadMemories();
        window.dispatchEvent(new Event('kitest:memories_changed'));
      }
    } catch {}
  };

  const isDark = studioTheme === 'dark';
  const surfaceBg = isDark ? 'bg-[#090d16] text-slate-100 border-slate-800' : 'bg-slate-50 text-slate-900 border-slate-200';
  const panelBg = isDark ? 'bg-[#0f1523] border-slate-800' : 'bg-white border-slate-200';
  const inputBg = isDark ? 'bg-[#090d16] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-slate-900';

  const isBuilderView = [
    'new_project',
    'app_builder',
    'website_builder',
    'game_builder',
    'code_editor',
    'design_studio',
    'database',
  ].includes(sidebarSection);

  return (
    <div className={`rounded-2xl border overflow-hidden flex flex-col h-[calc(100dvh-7.5rem)] max-h-[calc(100dvh-7.5rem)] min-h-[560px] ${surfaceBg}`}>
      {/* Top Studio Bar */}
      <header className={`h-14 px-4 border-b flex items-center justify-between gap-3 shrink-0 ${panelBg}`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight truncate">KITEST AI STUDIO</span>
              <span className="text-xs text-slate-400 truncate hidden sm:inline">
                / {projectTitle}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="p-2 rounded-lg border border-slate-700/40 hover:bg-slate-800/40 disabled:opacity-40 cursor-pointer"
            title="Ortga (Undo)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="p-2 rounded-lg border border-slate-700/40 hover:bg-slate-800/40 disabled:opacity-40 cursor-pointer"
            title="Oldinga (Redo)"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleSaveProjectToCloud}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Saqlash</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">ZIP</span>
          </button>

          <button
            type="button"
            onClick={() => setGithubModalOpen(true)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Github className="w-3.5 h-3.5" />
            <span className="hidden md:inline">GitHub</span>
          </button>

          <button
            type="button"
            onClick={handlePublishProject}
            disabled={isPublishing}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Rocket className="w-3.5 h-3.5" />
            <span>{isPublishing ? 'Nashr...' : 'Publish'}</span>
          </button>

          <button
            type="button"
            onClick={() => setStudioTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="p-2 rounded-lg border border-slate-700/40 hover:bg-slate-800/40 cursor-pointer"
            title="Light / Dark Rejim"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
          </button>
        </div>
      </header>

      {/* Main 3-Pane Layout */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* 1. LEFT 12-ITEM SIDEBAR */}
        <aside className={`w-full lg:w-56 border-b lg:border-b-0 lg:border-r p-2.5 flex lg:flex-col gap-1 overflow-x-auto shrink-0 ${panelBg}`}>
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = sidebarSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSidebarSection(item.id);
                  if (item.id === 'new_project') {
                    setActiveProjectKey('');
                    setProjectTitle('Yangi KITEST AI Loyiha');
                    setProjectFiles(STARTER_FILES);
                    setSelectedFilePath('index.html');
                    setPatchExistingMode(false);
                    setPublishResult(null);
                    setBuilderStatusMsg('');
                  } else if (item.projectType) {
                    setProjectType(item.projectType);
                    if (item.id === 'code_editor') setInspectorTab('code');
                  }
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white'
                    : isDark
                    ? 'text-slate-300 hover:bg-slate-800/70'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* 2. CENTER + RIGHT WORKSPACE */}
        {isBuilderView && (
          <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 min-w-0 min-h-0 overflow-hidden">
            {/* CENTER COMPOSER & BUILD STATUS */}
            <section className={`xl:col-span-5 border-b xl:border-b-0 xl:border-r p-4 flex flex-col gap-4 min-h-0 overflow-y-auto ${panelBg}`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold">AI Loyiha Yaratuvchi</h2>
                  <p className="text-xs text-slate-400">
                    Barcha dasturlash tillari, o&apos;yin, sayt, backend va mobil ilovalar
                  </p>
                </div>
                <select
                  value={activeModel}
                  onChange={(e) => setActiveModel(e.target.value as any)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono ${inputBg}`}
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                  <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
                </select>
              </div>

              {/* Project Meta & Mode */}
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="Loyiha nomi..."
                  className={`px-3 py-2 rounded-lg border text-xs font-semibold ${inputBg}`}
                />
                <select
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value)}
                  className={`px-3 py-2 rounded-lg border text-xs ${inputBg}`}
                >
                  <option value="website">Veb-sayt / Landing</option>
                  <option value="app">Full-stack Veb Ilova</option>
                  <option value="game">O&apos;yin (2D / 3D Canvas)</option>
                  <option value="mobile">Android / Mobil Ilova</option>
                  <option value="video">Video &amp; Audio Montaj</option>
                  <option value="presentation">Prezentatsiya Deck</option>
                  <option value="code">Python / C++ / Java / SQL</option>
                  <option value="design">UI/UX Dizayn Tizimi</option>
                </select>
              </div>

              {/* Big Prompt Box */}
              <div className="flex-1 flex flex-col gap-2">
                <textarea
                  rows={6}
                  value={builderPrompt}
                  onChange={(e) => setBuilderPrompt(e.target.value)}
                  placeholder="Masalan: Menga Roblox'ga o'xshagan multiplayer o'yin yarat — yoki: Fon rangini ko'k gradientga o'zgartir..."
                  className={`w-full flex-1 min-h-[150px] p-3.5 rounded-xl border text-sm leading-relaxed resize-y ${inputBg}`}
                />

                {builderAttachment && (
                  <div className="px-3 py-2 rounded-lg bg-blue-600/15 border border-blue-500/30 flex items-center justify-between text-xs">
                    <span className="truncate font-mono">{builderAttachment.name}</span>
                    <button type="button" onClick={() => setBuilderAttachment(null)} className="cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-2 rounded-lg border border-slate-700/50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-800/40">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>Rasm / Fayl</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => void handleUploadMediaFile(e, true)}
                      />
                    </label>

                    <label className="flex items-center gap-1.5 text-xs cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={patchExistingMode}
                        onChange={(e) => setPatchExistingMode(e.target.checked)}
                        className="accent-blue-600"
                      />
                      <span>Qisman tahrir (Patch)</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    {isGenerating ? (
                      <button
                        type="button"
                        onClick={() => buildAbortRef.current?.abort()}
                        className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleGenerateProject()}
                        className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{patchExistingMode ? 'O‘zgartirish' : 'Generate'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Build Progress / Summary */}
              {isGenerating && (
                <div className="p-3.5 rounded-xl bg-blue-600/10 border border-blue-500/30 space-y-2 text-xs">
                  <div className="font-bold text-blue-400 flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>AI Loyiha Qurmoqda...</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1 text-[11px] text-center">
                    {['Reja', 'Dizayn', 'Kod', 'Tekshiruv', 'Preview'].map((label, i) => (
                      <div
                        key={label}
                        className={`py-1 rounded font-semibold ${
                          i <= buildStepIndex
                            ? 'bg-blue-600 text-white'
                            : isDark
                            ? 'bg-slate-800 text-slate-400'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {builderError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-400 font-semibold">
                  {builderError}
                </div>
              )}

              {builderStatusMsg && (
                <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-400 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{builderStatusMsg}</span>
                </div>
              )}

              {publishResult && (
                <div className="p-3.5 rounded-xl bg-blue-600/15 border border-blue-500/40 space-y-2 text-xs">
                  <div className="font-bold text-blue-300">Sayt Internetga Chiqarildi!</div>
                  <div className="font-mono text-[11px] break-all">{publishResult.brandUrl}</div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(`${window.location.origin}${publishResult.prettyPath}`);
                        setCopiedSlugUrl(true);
                        setTimeout(() => setCopiedSlugUrl(false), 2000);
                      }}
                      className="px-3 py-1 rounded bg-slate-800 text-white font-semibold cursor-pointer"
                    >
                      {copiedSlugUrl ? 'Nusxalandi' : 'Havolani Nusxalash'}
                    </button>
                    {onOpenPublishedApp && (
                      <button
                        type="button"
                        onClick={() => onOpenPublishedApp(publishResult.slug)}
                        className="px-3 py-1 rounded bg-blue-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Ochish</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {builderSummary && (
                <div className={`p-3 rounded-xl border text-xs space-y-1.5 ${inputBg}`}>
                  <div className="font-bold">AI Xulosasi:</div>
                  <p className="opacity-85 leading-relaxed">{builderSummary}</p>
                  {buildStepsText.length > 0 && (
                    <ul className="list-disc pl-4 space-y-0.5 opacity-80">
                      {buildStepsText.slice(0, 5).map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Quick Templates */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Tezkor Shablonlar
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {QUICK_BUILDER_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.title}
                      type="button"
                      onClick={() => {
                        setProjectType(tpl.type);
                        setProjectTitle(tpl.title);
                        setBuilderPrompt(tpl.prompt);
                      }}
                      className={`p-2 rounded-lg border text-left text-xs hover:border-blue-500 transition-colors cursor-pointer ${inputBg}`}
                    >
                      <div className="font-bold truncate">{tpl.title}</div>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* RIGHT 6-TAB INSPECTOR */}
            <section className="xl:col-span-7 flex flex-col min-h-0 overflow-hidden min-w-0">
              <div className={`px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${panelBg}`}>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'preview', label: 'Live Preview', icon: Eye },
                      { id: 'code', label: `Code (${projectFiles.length})`, icon: Code2 },
                      { id: 'console', label: `Console (${consoleLogs.length})`, icon: Terminal },
                      { id: 'errors', label: `Errors (${runtimeErrors.length})`, icon: AlertTriangle },
                      { id: 'components', label: 'Components', icon: Layers },
                      { id: 'project_settings', label: 'Project Settings', icon: Settings },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setInspectorTab(t.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                          inspectorTab === t.id
                            ? 'bg-blue-600 text-white'
                            : isDark
                            ? 'text-slate-300 hover:bg-slate-800'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {inspectorTab === 'preview' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('desktop')}
                      className={`p-1.5 rounded cursor-pointer ${previewViewport === 'desktop' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
                      title="Desktop"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('tablet')}
                      className={`p-1.5 rounded cursor-pointer ${previewViewport === 'tablet' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
                      title="Tablet"
                    >
                      <Tablet className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('mobile')}
                      className={`p-1.5 rounded cursor-pointer ${previewViewport === 'mobile' ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
                      title="Mobile"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1 p-3 overflow-auto flex flex-col">
                {inspectorTab === 'preview' && (
                  <div className="flex-1 flex justify-center items-stretch">
                    <iframe
                      title={projectTitle}
                      srcDoc={previewSrcDoc}
                      sandbox="allow-scripts allow-forms allow-modals"
                      className={`border rounded-xl bg-white min-h-[560px] transition-all ${
                        previewViewport === 'mobile'
                          ? 'w-[375px]'
                          : previewViewport === 'tablet'
                          ? 'w-[768px]'
                          : 'w-full'
                      }`}
                    />
                  </div>
                )}

                {inspectorTab === 'code' && (
                  <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 min-h-[540px]">
                    <div className={`md:col-span-4 rounded-xl border p-2.5 flex flex-col gap-1.5 ${panelBg}`}>
                      <div className="flex items-center justify-between pb-1 border-b border-slate-700/40">
                        <span className="text-xs font-bold">Fayllar</span>
                        <button
                          type="button"
                          onClick={() => setIsAddingFile(!isAddingFile)}
                          className="p-1 rounded hover:bg-slate-700/40 cursor-pointer"
                          title="Yangi fayl"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {isAddingFile && (
                        <div className="flex gap-1 my-1">
                          <input
                            type="text"
                            value={newFileName}
                            onChange={(e) => setNewFileName(e.target.value)}
                            placeholder="main.py / App.tsx"
                            className={`flex-1 px-2 py-1 rounded border text-xs font-mono ${inputBg}`}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const clean = newFileName.trim().replace(/^\/+/, '');
                              if (!clean) return;
                              const ext = clean.split('.').pop() || 'text';
                              pushFilesWithUndo([
                                ...projectFiles,
                                { path: clean, language: ext, content: '' },
                              ]);
                              setSelectedFilePath(clean);
                              setNewFileName('');
                              setIsAddingFile(false);
                            }}
                            className="px-2 py-1 rounded bg-blue-600 text-white text-xs font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      )}

                      {projectFiles.map((f) => (
                        <div
                          key={f.path}
                          className={`px-2.5 py-2 rounded-lg text-xs font-mono flex items-center justify-between gap-2 cursor-pointer ${
                            activeFile?.path === f.path
                              ? 'bg-blue-600 text-white'
                              : isDark
                              ? 'hover:bg-slate-800 text-slate-300'
                              : 'hover:bg-slate-100 text-slate-700'
                          }`}
                          onClick={() => setSelectedFilePath(f.path)}
                        >
                          <span className="truncate flex items-center gap-1.5">
                            <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                            {f.path}
                          </span>
                          {projectFiles.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                pushFilesWithUndo(projectFiles.filter((x) => x.path !== f.path));
                              }}
                              className="opacity-70 hover:opacity-100 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="md:col-span-8 flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold">
                          {activeFile?.path} ({activeFile?.language})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (activeFile) {
                              navigator.clipboard?.writeText(activeFile.content);
                            }
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Nusxalash</span>
                        </button>
                      </div>
                      <textarea
                        value={activeFile?.content || ''}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setProjectFiles((prev) =>
                            prev.map((f) =>
                              f.path === activeFile?.path ? { ...f, content: nextVal } : f
                            )
                          );
                        }}
                        spellCheck={false}
                        className={`flex-1 min-h-[480px] p-3.5 rounded-xl border font-mono text-xs leading-relaxed resize-none ${inputBg}`}
                      />
                    </div>
                  </div>
                )}

                {inspectorTab === 'console' && (
                  <div className={`flex-1 rounded-xl border p-3.5 space-y-2 font-mono text-xs ${panelBg}`}>
                    <div className="flex items-center justify-between pb-2 border-b border-slate-700/40">
                      <span className="font-bold">Live Console Chiqishlari</span>
                      <button
                        type="button"
                        onClick={() => setConsoleLogs([])}
                        className="px-2.5 py-1 rounded bg-slate-800 text-white cursor-pointer"
                      >
                        Tozalash
                      </button>
                    </div>
                    {consoleLogs.length === 0 ? (
                      <div className="text-slate-400 py-8 text-center">
                        Console yozuvlari hali yo&apos;q. Preview bilan ishlang.
                      </div>
                    ) : (
                      consoleLogs.map((l, idx) => (
                        <div
                          key={idx}
                          className={`p-2 rounded border ${
                            l.type === 'error' || l.type === 'runtime_error'
                              ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                              : l.type === 'warn'
                              ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                              : 'border-slate-700/40 text-slate-300'
                          }`}
                        >
                          <span className="opacity-60 mr-2">[{l.time}]</span>
                          <span>{l.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {inspectorTab === 'errors' && (
                  <div className={`flex-1 rounded-xl border p-4 space-y-3 ${panelBg}`}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold">Xatolar va AI Auto-Fix</h3>
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() =>
                          void handleGenerateProject(
                            'autofix',
                            runtimeErrors.map((e) => e.text).join('\n') ||
                              'Koddagi barcha potensial xatolarni tekshir va yaxshila.'
                          )
                        }
                        className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>AI Auto-Fix</span>
                      </button>
                    </div>
                    {runtimeErrors.length === 0 ? (
                      <div className="p-6 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold text-center">
                        Hozircha runtime xatolar aniqlanmadi.
                      </div>
                    ) : (
                      runtimeErrors.map((err, idx) => (
                        <div key={idx} className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs font-mono text-rose-300">
                          [{err.time}] {err.text}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {inspectorTab === 'components' && (
                  <div className={`flex-1 rounded-xl border p-4 space-y-3 ${panelBg}`}>
                    <h3 className="text-sm font-bold">Loyiha Komponentlari va Tuzilmasi</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {extractedComponents.map((c) => (
                        <div key={c.file} className={`p-3 rounded-xl border text-xs space-y-1.5 ${inputBg}`}>
                          <div className="font-mono font-bold text-blue-400">{c.file}</div>
                          {c.symbols.length === 0 ? (
                            <div className="text-slate-400">Asosiy hujjat</div>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {c.symbols.map((sym) => (
                                <span key={sym} className="px-2 py-0.5 rounded bg-blue-500/15 font-mono text-[11px]">
                                  {sym}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {inspectorTab === 'project_settings' && (
                  <div className={`flex-1 rounded-xl border p-4 space-y-5 ${panelBg}`}>
                    <div className="space-y-2">
                      <h3 className="text-sm font-bold">kitest.ai.studio/nomi/ Nashr Manzili</h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono text-slate-400">https://kitest.ai.studio/</span>
                        <input
                          type="text"
                          value={customSlugInput}
                          onChange={(e) => setCustomSlugInput(e.target.value)}
                          placeholder="mening-loyiham"
                          className={`flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border text-xs font-mono ${inputBg}`}
                        />
                        <button
                          type="button"
                          onClick={handlePublishProject}
                          className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Publish
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-slate-700/40 pt-4">
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <History className="w-4 h-4 text-blue-400" />
                        <span>Versiyalar Tarixi ({projectVersions.length})</span>
                      </h3>
                      {projectVersions.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          Loyihani saqlaganingizda versiya tarixi shu yerda ko&apos;rinadi.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-72 overflow-y-auto">
                          {projectVersions.map((v) => (
                            <div
                              key={v.id}
                              className={`p-3 rounded-lg border flex items-center justify-between gap-2 text-xs ${inputBg}`}
                            >
                              <div className="min-w-0">
                                <div className="font-bold">
                                  v{v.versionNumber} · {v.summary || 'Versiya'}
                                </div>
                                <div className="text-[11px] text-slate-400 truncate">
                                  {new Date(v.createdAt).toLocaleString('uz-UZ')}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!activeProjectKey) return;
                                  const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
                                  const res = await fetch(
                                    `/api/ai/studio/projects/${encodeURIComponent(activeProjectKey)}/restore-version`,
                                    {
                                      method: 'POST',
                                      headers,
                                      body: JSON.stringify({ versionId: v.id }),
                                    }
                                  );
                                  const data = await res.json();
                                  if (res.ok && Array.isArray(data.files)) {
                                    pushFilesWithUndo(data.files);
                                    setBuilderStatusMsg(`v${v.versionNumber} versiyasi tiklandi`);
                                  }
                                }}
                                className="px-3 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer shrink-0"
                              >
                                Tiklash
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* MY PROJECTS + 30-DAY TRASH */}
        {sidebarSection === 'my_projects' && (
          <div className="flex-1 p-5 space-y-6 overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold">Saqlangan Loyihalar (Global SQL Xotira)</h2>
                <p className="text-xs text-slate-400">
                  Barcha loyihalaringiz va fayllaringiz Cloud SQL da doimiy saqlanadi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadStudioProjects()}
                className="px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                {loadingProjects ? 'Yuklanmoqda...' : 'Yangilash'}
              </button>
            </div>

            {savedProjects.length === 0 ? (
              <div className={`p-8 rounded-2xl border text-center text-xs text-slate-400 ${panelBg}`}>
                Hali saqlangan AI Studio loyihalari yo&apos;q. Yangi loyiha yarating!
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {savedProjects.map((p) => (
                  <div key={p.projectKey} className={`p-4 rounded-xl border space-y-3 ${panelBg}`}>
                    <div>
                      <div className="text-[11px] font-mono text-blue-400 uppercase">{p.projectType}</div>
                      <h3 className="text-sm font-extrabold truncate">{p.title}</h3>
                      <p className="text-xs text-slate-400 line-clamp-2 mt-1">{p.description || 'KITEST AI Loyiha'}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-700/30">
                      <button
                        type="button"
                        onClick={() => void handleOpenProject(p.projectKey)}
                        className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Studiyada Ochish
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const headers = await getKitestAuthHeaders();
                          await fetch(`/api/ai/studio/projects/${encodeURIComponent(p.projectKey)}`, {
                            method: 'DELETE',
                            headers,
                          });
                          void loadStudioProjects();
                        }}
                        className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        title="Savatga yuborish (30 kun)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {trashProjects.length > 0 && (
              <div className="space-y-3 pt-4 border-t border-slate-700/40">
                <h3 className="text-sm font-bold text-amber-400">
                  O&apos;chirilgan Loyihalar (30 kun ichida tiklash mumkin)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {trashProjects.map((tp) => (
                    <div key={tp.projectKey} className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${panelBg}`}>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{tp.title}</div>
                        <div className="text-[11px] text-slate-400">{tp.projectType}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const headers = await getKitestAuthHeaders();
                          await fetch(`/api/ai/studio/projects/${encodeURIComponent(tp.projectKey)}/restore`, {
                            method: 'POST',
                            headers,
                          });
                          void loadStudioProjects();
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Tiklash</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI CHAT */}
        {sidebarSection === 'ai_chat' && (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
            <div className={`md:col-span-3 border-b md:border-b-0 md:border-r p-3 flex flex-col gap-2 min-h-0 overflow-hidden ${panelBg}`}>
              <button
                type="button"
                onClick={() => {
                  setActiveConversationId(null);
                  setMessages([
                    {
                      id: `c_${Date.now()}`,
                      role: 'model',
                      text: 'Yangi suhbat ochildi! Savolingizni yozing.',
                      timestamp: '',
                    },
                  ]);
                }}
                className="w-full py-2 px-3 rounded-lg bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Yangi Suhbat</span>
              </button>
              <div className="text-[11px] font-semibold text-slate-400 px-1 pt-1">
                Suhbatlar tarixi ({conversations.length})
              </div>
              <div className="flex-1 space-y-1 min-h-0 overflow-y-auto">
                {conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void loadConversationMessages(c.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs truncate cursor-pointer ${
                      activeConversationId === c.id ? 'bg-blue-600/20 text-blue-400 font-bold' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            </div>

            <div className={`${showChatMemoryPanel ? 'md:col-span-6' : 'md:col-span-9'} flex flex-col p-4 gap-3 min-h-0 overflow-hidden`}>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-700/30 shrink-0">
                <div className="text-xs font-bold flex items-center gap-2">
                  <Bot className="w-4 h-4 text-blue-400" />
                  <span>KITEST AI Ustoz · {enabledMemoryCount} ta shaxsiy xotira faol</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowChatMemoryPanel((s) => !s)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      showChatMemoryPanel ? 'bg-indigo-600 text-white border-indigo-500' : inputBg
                    }`}
                  >
                    <Brain className="w-3.5 h-3.5" />
                    <span>Xotira ({userMemories.length})</span>
                  </button>
                </div>
              </div>

              <div
                ref={chatMessagesBoxRef}
                className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1"
              >
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-2xl text-sm max-w-3xl ${
                      m.role === 'user'
                        ? 'ml-auto bg-blue-600 text-white'
                        : isDark
                        ? 'bg-[#0f1523] border border-slate-800'
                        : 'bg-white border border-slate-200'
                    }`}
                  >
                    <div className="whitespace-pre-wrap leading-relaxed">{m.text}</div>
                    {((m.executedActions && m.executedActions.length > 0) ||
                      (m.autoSavedMemoryCount && m.autoSavedMemoryCount > 0)) && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {m.autoSavedMemoryCount && m.autoSavedMemoryCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 text-[11px] font-bold">
                            <Brain className="w-3 h-3" />
                            <span>Xotiraga avtomatik saqlandi</span>
                          </span>
                        )}
                        {m.executedActions?.map((act, aIdx) => (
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
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 text-[11px] font-bold cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>{act.label || 'Amal bajarildi'}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {m.role === 'model' && (
                      <div className="flex flex-wrap items-center gap-3 mt-2 pt-1.5 border-t border-slate-700/20 text-xs opacity-80">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(m.text);
                            setCopiedMsgId(m.id);
                            setTimeout(() => setCopiedMsgId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          {copiedMsgId === m.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>Nusxalash</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!('speechSynthesis' in window)) return;
                            if (speakingMsgId === m.id) {
                              window.speechSynthesis.cancel();
                              setSpeakingMsgId(null);
                            } else {
                              window.speechSynthesis.cancel();
                              const utt = new SpeechSynthesisUtterance(m.text.slice(0, 1200));
                              utt.lang = 'uz-UZ';
                              utt.onend = () => setSpeakingMsgId(null);
                              setSpeakingMsgId(m.id);
                              window.speechSynthesis.speak(utt);
                            }
                          }}
                          className="inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          {speakingMsgId === m.id ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                          <span>O&apos;qib berish</span>
                        </button>
                        {currentUser && !currentUser.isIncognito && m.id !== 'msg_welcome' && !m.isError && (
                          <button
                            type="button"
                            disabled={savedMsgIds[m.id]}
                            onClick={() =>
                              void handleCreateMemory(undefined, {
                                title: m.text.slice(0, 48).replace(/\s+/g, ' '),
                                category: 'interest',
                                content: m.text.slice(0, 320),
                                msgId: m.id,
                              })
                            }
                            className="inline-flex items-center gap-1 text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            <Brain className="w-3.5 h-3.5" />
                            <span>{savedMsgIds[m.id] ? 'Xotiraga saqlandi' : 'Xotiraga saqlash'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {streamingText && (
                  <div className={`p-3.5 rounded-2xl text-sm max-w-3xl ${panelBg} border`}>
                    <div className="whitespace-pre-wrap leading-relaxed">{streamingText}</div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 shrink-0">
                {[
                  { label: 'Dars tushuntirish', text: "Menga kvadrat tenglama va diskriminant mavzusini noldan oddiy misollar bilan tushuntir." },
                  { label: 'Test tuzish', text: "Matematika fanidan 5 ta test savoli va to'g'ri javoblar kalitini tuzib ber." },
                  { label: 'Bilim tahlili', text: "Mening avvalgi suhbatlarim va qiziqishlarim asosida o'rganish rejamni tuzib ber." },
                  { label: "O'yin yaratish", text: "HTML5 va JavaScriptda oddiy matematik Viktorina o'yini kodini yozib ber." },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setChatInput(chip.text)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${inputBg}`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="flex items-end gap-2 pt-2 border-t border-slate-700/30 shrink-0">
                <label className="p-2.5 rounded-xl border border-slate-700/50 cursor-pointer shrink-0">
                  <Paperclip className="w-4 h-4" />
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const rd = new FileReader();
                      rd.onload = () =>
                        setChatAttachment({
                          name: f.name,
                          mimeType: f.type,
                          base64Data: String(rd.result || ''),
                        });
                      rd.readAsDataURL(f);
                    }}
                  />
                </label>
                <textarea
                  rows={2}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendChat();
                    }
                  }}
                  placeholder={chatAttachment ? `Fayl: ${chatAttachment.name}` : 'Savolingizni yozing...'}
                  className={`flex-1 p-3 rounded-xl border text-sm resize-none ${inputBg}`}
                />
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={() => chatAbortRef.current?.abort()}
                    className="px-4 py-3 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSendChat()}
                    className="px-4 py-3 rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {showChatMemoryPanel && (
              <aside className={`md:col-span-3 border-t md:border-t-0 md:border-l p-3 flex flex-col gap-2.5 min-h-0 overflow-hidden ${panelBg}`}>
                <div className="flex items-center justify-between shrink-0">
                  <span className="text-xs font-extrabold">Shaxsiy AI Xotira</span>
                  <span className="text-[11px] font-mono text-indigo-400">{enabledMemoryCount} faol</span>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={allowAutoMemory}
                    onChange={(e) => setAllowAutoMemory(e.target.checked)}
                    className="accent-indigo-500"
                  />
                  <span>Suhbatdan rozilik bilan avtomatik eslab qolish</span>
                </label>
                <p className="text-[11px] text-slate-400 leading-snug shrink-0">
                  Ma&apos;lumotlar faqat sizning hisobingizga bog&apos;lanadi.
                </p>

                {!currentUser || currentUser.isIncognito ? (
                  <div className="p-3 rounded-lg border border-slate-700/40 text-xs text-slate-400">
                    Xotirani saqlash va ko&apos;rish uchun hisobingizga kiring.
                  </div>
                ) : (
                  <>
                    <form onSubmit={(e) => void handleCreateMemory(e)} className="space-y-1.5 shrink-0">
                      <input
                        type="text"
                        value={newMemTitle}
                        onChange={(e) => setNewMemTitle(e.target.value)}
                        placeholder="Sarlavha (mas. Matematika maqsadi)"
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${inputBg}`}
                      />
                      <select
                        value={newMemCategory}
                        onChange={(e) => setNewMemCategory(e.target.value)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${inputBg}`}
                      >
                        <option value="goal">O&apos;quv maqsadi</option>
                        <option value="interest">Qiziqish</option>
                        <option value="level">Bilim darajasi</option>
                        <option value="mistake">Xato va zaif mavzu</option>
                        <option value="preference">Afzallik</option>
                      </select>
                      <textarea
                        rows={2}
                        value={newMemContent}
                        onChange={(e) => setNewMemContent(e.target.value)}
                        placeholder="AI eslab qolishi kerak bo'lgan ma'lumot..."
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-xs resize-none ${inputBg}`}
                      />
                      <button
                        type="submit"
                        className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        Rozilik bilan saqlash
                      </button>
                      {memoryFeedback && (
                        <div className="text-[11px] text-emerald-400 font-semibold">{memoryFeedback}</div>
                      )}
                    </form>

                    <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pt-1">
                      {memoriesLoading ? (
                        <div className="text-xs text-slate-400">Yuklanmoqda...</div>
                      ) : userMemories.length === 0 ? (
                        <div className="text-xs text-slate-400">Hali xotira yozuvi yo&apos;q.</div>
                      ) : (
                        userMemories.map((mem) => (
                          <div key={mem.id} className={`p-2.5 rounded-lg border space-y-1.5 text-xs ${inputBg}`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold truncate">{mem.title}</span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleMemory(mem)}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                    mem.isEnabled ? 'bg-emerald-600/20 text-emerald-400' : 'bg-slate-700/40 text-slate-400'
                                  }`}
                                >
                                  {mem.isEnabled ? 'Faol' : "O'chiq"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMemory(mem.id)}
                                  className="text-rose-400 cursor-pointer"
                                  title="O'chirish"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {editingMemId === mem.id ? (
                              <div className="space-y-1">
                                <textarea
                                  rows={2}
                                  value={editingMemContent}
                                  onChange={(e) => setEditingMemContent(e.target.value)}
                                  className={`w-full p-1.5 rounded border text-[11px] ${inputBg}`}
                                />
                                <div className="flex gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveEditedMemory(mem.id)}
                                    className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    Saqlash
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMemId(null)}
                                    className="px-2 py-0.5 rounded bg-slate-700 text-white text-[11px] cursor-pointer"
                                  >
                                    Bekor
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div
                                onClick={() => {
                                  setEditingMemId(mem.id);
                                  setEditingMemContent(mem.content);
                                }}
                                className="text-[11px] text-slate-400 leading-snug cursor-pointer hover:text-slate-200"
                                title="Tahrirlash uchun bosing"
                              >
                                {mem.content}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </aside>
            )}
          </div>
        )}

        {/* FILE MANAGER */}
        {sidebarSection === 'file_manager' && (
          <div className="flex-1 p-5 space-y-4 min-h-0 overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold">Global Media &amp; Fayl Boshqaruvi</h2>
                <p className="text-xs text-slate-400">Yuklangan barcha rasmlar va fayllar Cloud SQL bazada saqlanadi.</p>
              </div>
              <label className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <Upload className="w-4 h-4" />
                <span>Yangi Fayl Yuklash</span>
                <input type="file" className="hidden" onChange={(e) => void handleUploadMediaFile(e, false)} />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {uploadedFiles.map((uf) => (
                <div key={uf.fileKey} className={`p-3 rounded-xl border space-y-2 ${panelBg}`}>
                  {uf.mimeType.startsWith('image/') && (
                    <img src={uf.url} alt={uf.fileName} className="w-full h-36 object-cover rounded-lg" />
                  )}
                  <div className="text-xs font-bold truncate">{uf.fileName}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {(uf.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigator.clipboard?.writeText(uf.url)}
                      className="px-2.5 py-1 rounded bg-slate-800 text-white text-xs cursor-pointer"
                    >
                      URL Nusxalash
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const headers = await getKitestAuthHeaders();
                        await fetch(`/api/ai/studio/files/${encodeURIComponent(uf.fileKey)}`, {
                          method: 'DELETE',
                          headers,
                        });
                        void loadUploadedFiles();
                      }}
                      className="text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AI MEMORY & PUBLISHED SHOWCASE */}
        {sidebarSection === 'ai_memory' && (
          <div className="flex-1 p-5 space-y-6 min-h-0 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold">Shaxsiy AI Xotira &amp; Nashr Qilingan Ilovalar</h2>
                <p className="text-xs text-slate-400">
                  Faol shaxsiy xotira yozuvlari: {enabledMemoryCount} ta · Shaxsiy ma&apos;lumotlar faqat sizga ko&apos;rinadi
                </p>
              </div>
              <div className="flex gap-2">
                {onNavigateToMemoryCenter && (
                  <button
                    type="button"
                    onClick={onNavigateToMemoryCenter}
                    className="px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Xotira O&apos;yinlari
                  </button>
                )}
                {onNavigateToTestMaker && (
                  <button
                    type="button"
                    onClick={onNavigateToTestMaker}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Test Yaratish
                  </button>
                )}
              </div>
            </div>

            {/* Persistent User Memory CRUD Card */}
            <div className={`p-4 rounded-xl border space-y-4 ${panelBg}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Brain className="w-4 h-4 text-indigo-400" />
                  <span>Uzoq Muddatli AI Xotira (Cloud SQL)</span>
                </h3>
                <span className="text-xs font-mono text-slate-400">{userMemories.length} yozuv</span>
              </div>

              {currentUser && !currentUser.isIncognito ? (
                <>
                  <form onSubmit={(e) => void handleCreateMemory(e)} className="grid grid-cols-1 md:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={newMemTitle}
                      onChange={(e) => setNewMemTitle(e.target.value)}
                      placeholder="Xotira sarlavhasi..."
                      className={`md:col-span-3 px-3 py-2 rounded-lg border text-xs ${inputBg}`}
                    />
                    <select
                      value={newMemCategory}
                      onChange={(e) => setNewMemCategory(e.target.value)}
                      className={`md:col-span-2 px-3 py-2 rounded-lg border text-xs ${inputBg}`}
                    >
                      <option value="goal">Maqsad</option>
                      <option value="interest">Qiziqish</option>
                      <option value="level">Bilim darajasi</option>
                      <option value="mistake">Zaif mavzu</option>
                      <option value="preference">Afzallik</option>
                    </select>
                    <input
                      type="text"
                      value={newMemContent}
                      onChange={(e) => setNewMemContent(e.target.value)}
                      placeholder="Rozilik asosida AI eslab qolishi kerak bo'lgan ma'lumot..."
                      className={`md:col-span-5 px-3 py-2 rounded-lg border text-xs ${inputBg}`}
                    />
                    <button
                      type="submit"
                      className="md:col-span-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                    >
                      Saqlash
                    </button>
                  </form>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {userMemories.map((mem) => (
                      <div key={mem.id} className={`p-3 rounded-xl border space-y-2 text-xs ${inputBg}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-bold truncate">
                            {mem.title} <span className="text-[11px] font-normal text-slate-400">· {mem.category}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleMemory(mem)}
                              className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                                mem.isEnabled ? 'bg-emerald-600/20 text-emerald-400' : 'bg-slate-700/40 text-slate-400'
                              }`}
                            >
                              {mem.isEnabled ? 'Faol' : "O'chiq"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMemId(mem.id);
                                setEditingMemContent(mem.content);
                              }}
                              className="text-blue-400 text-[11px] font-semibold cursor-pointer"
                            >
                              Tahrir
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteMemory(mem.id)}
                              className="text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {editingMemId === mem.id ? (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={editingMemContent}
                              onChange={(e) => setEditingMemContent(e.target.value)}
                              className={`flex-1 px-2.5 py-1.5 rounded border text-xs ${inputBg}`}
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveEditedMemory(mem.id)}
                              className="px-3 py-1 rounded bg-blue-600 text-white font-bold cursor-pointer"
                            >
                              OK
                            </button>
                          </div>
                        ) : (
                          <p className="text-slate-400 leading-relaxed">{mem.content}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-400">
                  Shaxsiy AI xotirasidan foydalanish uchun tizimga kiring.
                </p>
              )}
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-bold">Nashr Qilingan Ilovalar ({showcaseApps.length})</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {showcaseApps.map((app) => (
                  <div key={app.slug} className={`p-4 rounded-xl border space-y-2 ${panelBg}`}>
                    <div className="text-[11px] font-mono text-blue-400">
                      kitest.ai.studio/{app.slug}/
                    </div>
                    <h3 className="text-sm font-extrabold truncate">{app.title}</h3>
                    <p className="text-xs text-slate-400 line-clamp-2">{app.description}</p>
                    <div className="flex gap-2 pt-2">
                      {onOpenPublishedApp && (
                        <button
                          type="button"
                          onClick={() => onOpenPublishedApp(app.slug)}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Ochish
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setProjectTitle(app.title);
                          setProjectDesc(app.description || '');
                          setProjectFiles([
                            { path: 'index.html', language: 'html', content: app.htmlCode, isEntry: true },
                          ]);
                          setSidebarSection('website_builder');
                          setInspectorTab('preview');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Remix
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* STUDIO SETTINGS */}
        {sidebarSection === 'settings' && (
          <div className="flex-1 p-5 max-w-2xl space-y-4">
            <h2 className="text-lg font-extrabold">KITEST AI Studio Sozlamalari</h2>
            <div className={`p-4 rounded-xl border space-y-4 ${panelBg}`}>
              <div className="flex items-center justify-between text-xs">
                <span>Standart AI Model</span>
                <select
                  value={activeModel}
                  onChange={(e) => setActiveModel(e.target.value as any)}
                  className={`px-3 py-1.5 rounded-lg border font-mono ${inputBg}`}
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                  <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Interfeys Rangi</span>
                <button
                  type="button"
                  onClick={() => setStudioTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold cursor-pointer"
                >
                  {isDark ? 'Dark Rejim' : 'Light Rejim'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* GITHUB PUSH MODAL */}
      {githubModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handlePushToGithub}
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 ${panelBg}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <Github className="w-5 h-5" />
                <span>GitHub Repozitoriyga Yuklash</span>
              </h3>
              <button type="button" onClick={() => setGithubModalOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Token brauzerda saqlanmaydi, faqat bir martalik GitHub API ulanishi uchun ishlatiladi.
            </p>
            <input
              type="text"
              required
              value={githubRepoName}
              onChange={(e) => setGithubRepoName(e.target.value)}
              placeholder="Repozitoriy nomi (masalan: kitest-app)"
              className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputBg}`}
            />
            <input
              type="password"
              required
              value={githubPat}
              onChange={(e) => setGithubPat(e.target.value)}
              placeholder="GitHub Personal Access Token (ghp_...)"
              className={`w-full px-3 py-2 rounded-lg border text-xs font-mono ${inputBg}`}
            />
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={githubPrivate}
                onChange={(e) => setGithubPrivate(e.target.checked)}
              />
              <span>Yopiq (Private) repozitoriy</span>
            </label>

            {githubResult.error && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 text-rose-400 text-xs">{githubResult.error}</div>
            )}
            {githubResult.url && (
              <div className="p-2.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs space-y-1">
                <div>Muvaffaqiyatli yuklandi!</div>
                <a href={githubResult.url} target="_blank" rel="noreferrer" className="underline font-mono">
                  {githubResult.url}
                </a>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGithubModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Yopish
              </button>
              <button
                type="submit"
                disabled={githubBusy}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                {githubBusy ? 'Yuklanmoqda...' : 'GitHubga Push Qilish'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
