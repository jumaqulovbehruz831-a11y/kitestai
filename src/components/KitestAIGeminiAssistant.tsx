import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import JSZip from 'jszip';
import {
  Send,
  Trash2,
  Copy,
  Check,
  Volume2,
  VolumeX,
  Code2,
  RefreshCw,
  Brain,
  Database,
  Paperclip,
  Plus,
  MessageSquare,
  X,
  Gamepad2,
  Download,
  Rocket,
  Eye,
  FolderOpen,
  Settings,
  Smartphone,
  Monitor,
  Tablet,
  Terminal,
  AlertTriangle,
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
  ClipboardCheck,
  Trophy,
  HelpCircle,
  Crown,
  BarChart3,
  GraduationCap,
  Award,
  CheckSquare,
  PanelLeft,
  ChevronDown,
  Play,
  Sparkles,
} from 'lucide-react';
import { User, PublishedAiApp } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import {
  KitestAiAvatar,
  KitestAiEmblemMark,
  KitestAnimatedRibbonEmblem,
} from './KitestAiEmblem';
import {
  enqueueMemoryMutation,
  sendMemoryMutationWithQueue,
} from '../utils/memoryOfflineQueue';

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

interface ChatArtifactData {
  projectKey?: string;
  title: string;
  projectType: string;
  summary: string;
  files: ProjectFileItem[];
}

interface ChatQuizQuestion {
  id?: string;
  text: string;
  options: string[];
  correctIndex?: number;
  correctOptionIndex?: number;
  explanation?: string;
}

interface ChatQuizArtifactData {
  quizKey?: string;
  title: string;
  subject: string;
  topic?: string;
  launchPin?: string;
  questions: ChatQuizQuestion[];
  rawAction?: any;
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
  artifact?: ChatArtifactData;
  quizArtifact?: ChatQuizArtifactData;
  executedActions?: Array<{ type: string; label?: string; raw?: any }>;
  autoSavedMemoryCount?: number;
  confirmedSaved?: boolean;
  queuedOffline?: boolean;
  retrievedCount?: number;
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
  | 'chat'
  | 'tasks_tests'
  | 'certificates'
  | 'projects'
  | 'memory'
  | 'settings'
  | 'help';

type InspectorTab = 'preview' | 'code' | 'console' | 'errors' | 'project_settings';

interface KitestAIGeminiAssistantProps {
  currentUser: User | null;
  soundEnabled?: boolean;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onlineUsersCount?: number;
  initialPrompt?: string;
  initialStudioMode?: string;
  initialArtifact?: PublishedAiApp | null;
  onConsumeInitialPrompt?: () => void;
  onNavigateToTestMaker?: () => void;
  onNavigateToGram?: () => void;
  onNavigateToMemoryCenter?: () => void;
  onOpenPublishedApp?: (slug: string) => void;
  onOpenCertificatesStore?: () => void;
  onOpenPremium?: () => void;
  onOpenProfile?: () => void;
  onNavigateTab?: (tab: string) => void;
}

const CHAT_STORAGE_KEY = 'kitest_ai_chat_v2';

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
  const origErr = console.error;
  console.log = function(){ post('log', Array.from(arguments).map(String).join(' ')); origLog.apply(console, arguments); };
  console.error = function(){ post('error', Array.from(arguments).map(String).join(' ')); origErr.apply(console, arguments); };
  window.addEventListener('error', function(ev){
    post('runtime_error', (ev.message || 'Runtime Error') + (ev.lineno ? ' (Line ' + ev.lineno + ')' : ''));
  });
})();
</script>`;

  if (htmlFile) {
    let html = htmlFile.content || '';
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
    <h2 style="margin:0 0 16px;font-size:18px;">${title.replace(/</g, '&lt;')}</h2>
    ${blocks}
  </body></html>`;
}

function extractRunnableHtmlFromMarkdown(text: string): ProjectFileItem[] | null {
  const htmlMatch = text.match(/```html\s*([\s\S]*?)```/i);
  if (htmlMatch && htmlMatch[1] && htmlMatch[1].trim().length > 40) {
    return [
      {
        path: 'index.html',
        language: 'html',
        content: htmlMatch[1].trim(),
        isEntry: true,
      },
    ];
  }
  return null;
}

const InlineChatQuizCard: React.FC<{
  quiz: ChatQuizArtifactData;
  isDark: boolean;
  onLaunchKahoot: () => void;
}> = ({ quiz, isDark, onLaunchKahoot }) => {
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const questions = Array.isArray(quiz.questions) ? quiz.questions : [];
  const answeredCount = Object.keys(selectedAnswers).length;
  const correctTotal = questions.reduce((acc, q, idx) => {
    const right =
      typeof q.correctIndex === 'number'
        ? q.correctIndex
        : typeof q.correctOptionIndex === 'number'
        ? q.correctOptionIndex
        : 0;
    return acc + (selectedAnswers[idx] === right ? 1 : 0);
  }, 0);

  return (
    <div
      className={`rounded-2xl border overflow-hidden shadow-sm ${
        isDark ? 'bg-slate-900 border-slate-700/80' : 'bg-white border-indigo-200/80'
      }`}
    >
      <div
        className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${
          isDark
            ? 'bg-indigo-950/50 border-slate-800'
            : 'bg-gradient-to-r from-[#eef0ff] to-[#f4f7ff] border-indigo-100'
        }`}
      >
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#4f5bff] dark:text-indigo-300">
            {quiz.subject || 'Viktorina'} · {questions.length} savol
            {quiz.launchPin ? ` · PIN: ${quiz.launchPin}` : ''}
          </div>
          <h4 className="text-sm font-extrabold truncate text-slate-900 dark:text-white">
            {quiz.title}
          </h4>
        </div>

        <div className="flex items-center gap-2">
          {answeredCount > 0 && (
            <span className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {correctTotal}/{questions.length} to&apos;g&apos;ri
            </span>
          )}
          <button
            type="button"
            onClick={onLaunchKahoot}
            className="px-3 py-1.5 rounded-xl bg-[#4f5bff] hover:bg-[#3f4ae8] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>KITEST QUIZda Boshlash</span>
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4 max-h-[380px] overflow-y-auto">
        {questions.map((q, qIdx) => {
          const picked = selectedAnswers[qIdx];
          const hasPicked = typeof picked === 'number';
          const rightIdx =
            typeof q.correctIndex === 'number'
              ? q.correctIndex
              : typeof q.correctOptionIndex === 'number'
              ? q.correctOptionIndex
              : 0;
          return (
            <div
              key={q.id || qIdx}
              className={`p-3 rounded-xl border space-y-2.5 ${
                isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50/80 border-slate-200/80'
              }`}
            >
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                {qIdx + 1}. {q.text}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(q.options || []).map((opt, oIdx) => {
                  const isSelected = picked === oIdx;
                  const isRight = oIdx === rightIdx;
                  let cls = isDark
                    ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-indigo-500'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-indigo-400';
                  if (hasPicked) {
                    if (isRight) {
                      cls =
                        'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-700 dark:text-emerald-300 font-bold';
                    } else if (isSelected) {
                      cls =
                        'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-700 dark:text-rose-300';
                    } else {
                      cls += ' opacity-60';
                    }
                  }
                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={hasPicked}
                      onClick={() =>
                        setSelectedAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                      }
                      className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${cls}`}
                    >
                      <span className="font-bold mr-1.5">
                        {String.fromCharCode(65 + oIdx)}.
                      </span>
                      {opt}
                    </button>
                  );
                })}
              </div>
              {hasPicked && q.explanation && (
                <div className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                  Izoh: {q.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const InlineChatArtifactCard: React.FC<{
  artifact: ChatArtifactData;
  isDark: boolean;
  onOpenInCanvas: () => void;
  onDownloadZip: () => void;
  onPublish: () => void;
}> = ({ artifact, isDark, onOpenInCanvas, onDownloadZip, onPublish }) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [runNonce, setRunNonce] = useState(0);
  const srcDoc = useMemo(
    () => buildSandboxedDocument(artifact.files, artifact.title),
    [artifact.files, artifact.title]
  );

  return (
    <div
      className={`rounded-2xl border overflow-hidden shadow-sm ${
        isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
      }`}
    >
      <div
        className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
          isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#4f5bff]/15 text-[#4f5bff] dark:text-indigo-300 flex items-center justify-center shrink-0">
            {artifact.projectType === 'game' ? (
              <Gamepad2 className="w-4 h-4" />
            ) : (
              <Code2 className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold truncate text-slate-900 dark:text-white">
              {artifact.title}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {artifact.projectType} · {artifact.files.length} fayl
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className={`flex items-center p-0.5 rounded-lg border text-[11px] font-semibold ${
              isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-2 py-1 rounded-md cursor-pointer ${
                viewMode === 'preview'
                  ? 'bg-[#4f5bff] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Jonli
            </button>
            <button
              type="button"
              onClick={() => setViewMode('code')}
              className={`px-2 py-1 rounded-md cursor-pointer ${
                viewMode === 'code'
                  ? 'bg-[#4f5bff] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Kod
            </button>
          </div>

          <button
            type="button"
            onClick={() => setRunNonce((n) => n + 1)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Qayta ishga tushirish"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onDownloadZip}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>ZIP</span>
          </button>

          <button
            type="button"
            onClick={onPublish}
            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Rocket className="w-3 h-3" />
            <span>Nashr</span>
          </button>

          <button
            type="button"
            onClick={onOpenInCanvas}
            className="px-2.5 py-1 rounded-lg bg-[#4f5bff] hover:bg-[#3f4ae8] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            <span>Canvas</span>
          </button>
        </div>
      </div>

      {viewMode === 'preview' ? (
        <iframe
          key={runNonce}
          title={artifact.title}
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-forms allow-modals"
          className="w-full h-[360px] bg-white border-0 block"
        />
      ) : (
        <div className="max-h-[360px] overflow-y-auto p-3 space-y-3 bg-slate-950 text-slate-200 text-xs font-mono">
          {artifact.files.map((f) => (
            <div key={f.path} className="rounded-xl border border-slate-800 overflow-hidden">
              <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-[11px] text-sky-300">
                <span>{f.path}</span>
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(f.content)}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  Nusxalash
                </button>
              </div>
              <pre className="p-3 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {f.content}
              </pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const KitestAIGeminiAssistant: React.FC<KitestAIGeminiAssistantProps> = ({
  currentUser,
  theme,
  onToggleTheme,
  onlineUsersCount = 1,
  initialPrompt,
  initialStudioMode = 'chat',
  initialArtifact = null,
  onConsumeInitialPrompt,
  onNavigateToTestMaker,
  onNavigateToMemoryCenter,
  onOpenPublishedApp,
  onOpenCertificatesStore,
  onOpenPremium,
  onOpenProfile,
  onNavigateTab,
}) => {
  const [localTheme, setLocalTheme] = useState<'dark' | 'light'>(() =>
    theme ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light')
  );
  const effectiveTheme = theme || localTheme;
  const isDark = effectiveTheme === 'dark';

  const handleThemeSwitch = () => {
    if (onToggleTheme) {
      onToggleTheme();
    } else {
      setLocalTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
    }
  };

  const [sidebarSection, setSidebarSection] = useState<StudioSidebarSection>(() =>
    initialStudioMode === 'showcase' ? 'projects' : 'chat'
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);

  // Slide-in Canvas Inspector state (opens ONLY when inspecting/editing an artifact or project)
  const [canvasOpen, setCanvasOpen] = useState<boolean>(Boolean(initialArtifact));
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('preview');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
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
      : []
  );
  const [selectedFilePath, setSelectedFilePath] = useState<string>('index.html');
  const [undoStack, setUndoStack] = useState<ProjectFileItem[][]>([]);
  const [redoStack, setRedoStack] = useState<ProjectFileItem[][]>([]);
  const [newFileName, setNewFileName] = useState('');
  const [isAddingFile, setIsAddingFile] = useState(false);

  // Canvas & Publish status
  const [savedProjects, setSavedProjects] = useState<StudioProjectSummary[]>([]);
  const [trashProjects, setTrashProjects] = useState<StudioProjectSummary[]>([]);
  const [projectVersions, setProjectVersions] = useState<StudioVersionItem[]>([]);
  const [uploadedFiles, setUploadedFiles] = useState<UploadedMediaFile[]>([]);
  const [showcaseApps, setShowcaseApps] = useState<PublishedAiApp[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<Array<{ type: string; text: string; time: string }>>([]);
  const [runtimeErrors, setRuntimeErrors] = useState<Array<{ text: string; time: string }>>([]);
  const [customSlugInput, setCustomSlugInput] = useState<string>(initialArtifact?.slug || '');
  const [publishResult, setPublishResult] = useState<{
    slug: string;
    brandUrl: string;
    livePath: string;
    prettyPath: string;
  } | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [copiedSlugUrl, setCopiedSlugUrl] = useState(false);
  const [canvasStatusMsg, setCanvasStatusMsg] = useState('');
  const [canvasError, setCanvasError] = useState('');
  const [canvasRefinePrompt, setCanvasRefinePrompt] = useState('');
  const [isRefiningCanvas, setIsRefiningCanvas] = useState(false);

  // GitHub Modal
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [githubPat, setGithubPat] = useState('');
  const [githubRepoName, setGithubRepoName] = useState('kitest-ai-project');
  const [githubPrivate, setGithubPrivate] = useState(false);
  const [githubBusy, setGithubBusy] = useState(false);
  const [githubResult, setGithubResult] = useState<{ url?: string; error?: string }>({});

  // Chat & Memory state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [enabledMemoryCount, setEnabledMemoryCount] = useState<number>(0);
  const [userMemories, setUserMemories] = useState<UserMemoryItem[]>([]);
  const [memoriesLoading, setMemoriesLoading] = useState<boolean>(false);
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
      const saved = localStorage.getItem(CHAT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [chatInput, setChatInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingStatus, setStreamingStatus] = useState('');
  const [chatAttachment, setChatAttachment] = useState<PendingAttachment | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatMessagesBoxRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const lightCopy = messages.slice(-30).map((m) => ({
        ...m,
        attachmentPreviewUrl:
          m.attachmentPreviewUrl && m.attachmentPreviewUrl.length > 50000
            ? undefined
            : m.attachmentPreviewUrl,
      }));
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(lightCopy));
    } catch {}
  }, [messages]);

  useEffect(() => {
    if (initialPrompt) {
      setChatInput(initialPrompt);
      setSidebarSection('chat');
      onConsumeInitialPrompt?.();
      setTimeout(() => composerInputRef.current?.focus(), 100);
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
      if (res.ok && Array.isArray(d.messages)) {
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
        setSidebarSection('chat');
        setHistoryDrawerOpen(false);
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
      }
      if (typeof data.enabledMemoryCount === 'number') setEnabledMemoryCount(data.enabledMemoryCount);
    } catch {}
  }, [currentUser]);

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
  }, [messages, streamingText, isStreaming]);

  const activeFile = useMemo(
    () => projectFiles.find((f) => f.path === selectedFilePath) || projectFiles[0],
    [projectFiles, selectedFilePath]
  );

  const previewSrcDoc = useMemo(
    () => buildSandboxedDocument(projectFiles, projectTitle),
    [projectFiles, projectTitle]
  );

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

  const openArtifactInCanvas = (art: {
    projectKey?: string;
    title: string;
    projectType: string;
    summary?: string;
    files: ProjectFileItem[];
  }) => {
    setActiveProjectKey(art.projectKey || '');
    setProjectTitle(art.title || 'KITEST AI Loyiha');
    setProjectDesc(art.summary || '');
    setProjectType(art.projectType || 'website');
    setProjectFiles(art.files);
    if (art.files[0]) setSelectedFilePath(art.files[0].path);
    setConsoleLogs([]);
    setRuntimeErrors([]);
    setPublishResult(null);
    setCanvasError('');
    setCanvasStatusMsg('');
    setInspectorTab('preview');
    setCanvasOpen(true);
    setSidebarSection('chat');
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
        setSidebarSection('chat');
        setInspectorTab('preview');
        setCanvasOpen(true);
        setCanvasStatusMsg(`Ochildi: ${data.project.title}`);
      }
    } catch {}
  };

  const handleSaveProjectToCloud = async () => {
    if (!currentUser) {
      setCanvasError("Loyihani saqlash uchun hisobingizga kiring.");
      return;
    }
    setCanvasError('');
    setCanvasStatusMsg('');
    try {
      const out = await sendMemoryMutationWithQueue({
        userId: currentUser.id,
        kind: 'project',
        endpoint: '/api/ai/studio/projects',
        method: 'POST',
        body: {
          projectKey: activeProjectKey || undefined,
          title: projectTitle.trim() || 'KITEST AI Loyiha',
          slug: customSlugInput.trim() || undefined,
          description: projectDesc,
          projectType,
          themeMode: effectiveTheme,
          activeModel,
          promptUsed: canvasRefinePrompt || projectTitle,
          summary: 'Saqlangan versiya',
          files: projectFiles,
        },
        getHeaders: () => getKitestAuthHeaders(),
      });
      if (out.queued) {
        setCanvasStatusMsg("Oflayn navbatda — tarmoq tiklanganda saqlanadi.");
        return;
      }
      if (!out.ok) {
        setCanvasError(out.error || 'Saqlashda xatolik.');
        return;
      }
      const data = out.data || {};
      if (data.project?.projectKey) {
        setActiveProjectKey(data.project.projectKey);
        setProjectVersions(Array.isArray(data.versions) ? data.versions : projectVersions);
      }
      setCanvasStatusMsg('Cloud bazaga saqlandi');
      void loadStudioProjects();
    } catch {
      setCanvasError("Server bilan bog'lanishda xatolik.");
    }
  };

  const handleRefineCanvasProject = async (mode: 'patch' | 'autofix', overridePrompt?: string) => {
    const promptVal = (overridePrompt || canvasRefinePrompt).trim();
    if (!promptVal && mode === 'patch') return;
    setIsRefiningCanvas(true);
    setCanvasError('');
    setCanvasStatusMsg('');
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/studio/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectKey: activeProjectKey || undefined,
          prompt: promptVal || 'Kodni yaxshila va xatolarni tuzat',
          projectType,
          mode,
          model: activeModel,
          existingFiles: projectFiles,
          errorReport: mode === 'autofix' ? promptVal : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCanvasError(data.error || 'Tahrirlashda xatolik.');
        return;
      }
      if (Array.isArray(data.files) && data.files.length > 0) {
        pushFilesWithUndo(data.files);
      }
      if (data.savedProject?.project?.projectKey) {
        setActiveProjectKey(data.savedProject.project.projectKey);
        if (Array.isArray(data.savedProject.versions)) {
          setProjectVersions(data.savedProject.versions);
        }
        void loadStudioProjects();
      }
      setCanvasRefinePrompt('');
      setCanvasStatusMsg(data.summary || 'Loyiha yangilandi');
      setInspectorTab('preview');
    } catch {
      setCanvasError("Tahrirlashda xatolik yuz berdi.");
    } finally {
      setIsRefiningCanvas(false);
    }
  };

  const handlePublishArtifact = async (filesToPub: ProjectFileItem[], titleToPub: string, descToPub?: string, typeToPub?: string) => {
    setIsPublishing(true);
    setCanvasError('');
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/ai/studio/publish', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectKey: activeProjectKey || undefined,
          title: titleToPub || 'KITEST AI Loyiha',
          customSlug: customSlugInput.trim() || undefined,
          description: descToPub || '',
          mode: typeToPub || 'website',
          prompt: titleToPub,
          files: filesToPub,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCanvasError(data.error || 'Publish qilishda xatolik.');
      } else {
        setPublishResult({
          slug: data.slug,
          brandUrl: data.brandUrl,
          livePath: data.livePath,
          prettyPath: data.prettyPath,
        });
        setCustomSlugInput(data.slug);
        setCanvasStatusMsg(`Sayt nashr qilindi: kitest.ai.studio/${data.slug}/`);
        setCanvasOpen(true);
        setInspectorTab('project_settings');
        void loadShowcaseApps();
      }
    } catch {
      setCanvasError("Server bilan bog'lanishda xatolik.");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDownloadZip = async (filesToZip: ProjectFileItem[], nameBase: string) => {
    const zip = new JSZip();
    for (const f of filesToZip) {
      zip.file(f.path, f.content || '');
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(nameBase || 'kitest-ai-project')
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

  const handleUploadMediaFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/ai/studio/files', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            dataUrl: String(reader.result || ''),
          }),
        });
        if (res.ok) void loadUploadedFiles();
      } catch {}
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Main ChatGPT / Gemini style send handler — runs tasks & generates artifacts right inside chat!
  const handleSendChat = async (customText?: string) => {
    const q = (customText ?? chatInput).trim();
    if ((!q && !chatAttachment) || isStreaming) return;
    setSidebarSection('chat');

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
    if (!customText) setChatInput('');
    const attachCopy = chatAttachment;
    setChatAttachment(null);
    setIsStreaming(true);
    setStreamingText('');
    setStreamingStatus('KITESTAI ulanmoqda...');

    const controller = new AbortController();
    chatAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 45000);

    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const historyPayload = messages
        .slice(-10)
        .map((m) => ({ role: m.role, text: m.text }));
      const clientMutationId = `studio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      let acc = '';
      let nextConvId = activeConversationId;
      let streamOk = false;
      const executedActions: Array<{ type: string; label?: string; raw?: any }> = [];
      let chatArtifact: ChatArtifactData | undefined = undefined;
      let quizArtifact: ChatQuizArtifactData | undefined = undefined;
      let autoSavedMemCount = 0;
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
              title: (q || attachCopy?.name || 'Suhbat').slice(0, 100),
              content: `FOYDALANUVCHI XABARI (Oflayn saqlangan):\n${q}`,
              tags: ['chat', 'offline_prompt'],
              clientMutationId,
            },
            lastError: 'Oflayn rejim',
          });
        }
        setMessages((p) => [
          ...p,
          {
            id: `off_${Date.now()}`,
            role: 'model',
            queuedOffline: Boolean(currentUser && !currentUser.isIncognito),
            isError: true,
            text: "Internet aloqasi uzilgan. Xabaringiz oflayn navbatga saqlandi va tarmoq tiklanishi bilan sinxronlanadi.",
            timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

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
            clientMutationId,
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
                if (evt.type === 'meta' && evt.retrievedContext) {
                  const rc = evt.retrievedContext;
                  retrievedCount =
                    (Number(rc.conversationCount) || 0) +
                    (Number(rc.nodeCount) || 0) +
                    (Number(rc.fileCount) || 0) +
                    (Number(rc.projectCount) || 0);
                }
                if (evt.type === 'status') {
                  setStreamingStatus(String(evt.text || 'KITESTAI ishlamoqda...'));
                } else if (evt.type === 'delta') {
                  acc += evt.text || '';
                  setStreamingText(acc);
                  setStreamingStatus('');
                } else if (evt.type === 'memory_updated') {
                  autoSavedMemCount += 1;
                  void loadMemories();
                  window.dispatchEvent(new Event('kitest:memories_changed'));
                } else if (evt.type === 'ui_action' && evt.action) {
                  const act = evt.action;
                  if (act.type === 'chat_artifact' && Array.isArray(act.files)) {
                    chatArtifact = {
                      projectKey: act.projectKey,
                      title: String(act.title || 'Loyiha'),
                      projectType: String(act.projectType || 'website'),
                      summary: String(act.summary || ''),
                      files: act.files,
                    };
                    void loadStudioProjects();
                  } else if (act.type === 'open_kitest_quiz' && Array.isArray(act.questions)) {
                    quizArtifact = {
                      quizKey: act.quizKey,
                      title: String(act.title || 'KITEST QUIZ'),
                      subject: String(act.subject || 'Umumiy'),
                      topic: act.topic,
                      launchPin: act.launchPin,
                      questions: act.questions,
                      rawAction: act,
                    };
                  } else if (act.type === 'navigate') {
                    executedActions.push({
                      type: 'navigate',
                      label: act.label,
                      raw: act,
                    });
                  } else {
                    executedActions.push({
                      type: String(act.type || 'action'),
                      label: act.label,
                      raw: act,
                    });
                  }
                } else if (evt.type === 'done') {
                  acc = evt.answer || acc;
                  if (evt.confirmedSavedAiMsg) confirmedSaved = true;
                } else if (evt.type === 'error') {
                  throw new Error(evt.error || 'AI xatosi');
                }
              }
            }
          }
          if (acc.trim() || chatArtifact || quizArtifact) streamOk = true;
        }
      } catch (streamErr: any) {
        if (streamErr?.name === 'AbortError' && !timedOut) throw streamErr;
      }

      if (!streamOk) {
        setStreamingStatus('Tezkor zaxira kanal orqali javob olinmoqda...');
        const fallbackRes = await fetch('/api/ai/ask-gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: timedOut ? undefined : controller.signal,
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

      const finalAnswerText = acc.trim() || 'Tayyorlandi!';

      // Auto-extract runnable HTML preview if model returned fenced HTML directly without calling tool
      if (!chatArtifact) {
        const extractedFiles = extractRunnableHtmlFromMarkdown(finalAnswerText);
        if (extractedFiles) {
          chatArtifact = {
            title: q.slice(0, 48) || 'Interaktiv Loyiha',
            projectType: 'website',
            summary: 'Chat javobidan jonli ishga tushirildi',
            files: extractedFiles,
          };
        }
      }

      if (nextConvId) setActiveConversationId(nextConvId);
      setMessages((p) => [
        ...p,
        {
          id: `m_${Date.now()}`,
          role: 'model',
          text: finalAnswerText,
          artifact: chatArtifact,
          quizArtifact,
          executedActions: executedActions.length > 0 ? executedActions : undefined,
          autoSavedMemoryCount: autoSavedMemCount > 0 ? autoSavedMemCount : undefined,
          confirmedSaved,
          retrievedCount: retrievedCount > 0 ? retrievedCount : undefined,
          timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      void loadConversations();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        let queued = false;
        if (currentUser && !currentUser.isIncognito) {
          await enqueueMemoryMutation({
            userId: currentUser.id,
            kind: 'chat_message',
            endpoint: '/api/memory-core/nodes',
            method: 'POST',
            body: {
              nodeType: 'conversation',
              title: (q || 'Suhbat').slice(0, 100),
              content: `FOYDALANUVCHI XABARI (Navbatga olindi):\n${q}`,
              tags: ['chat', 'retry_queue'],
            },
            lastError: err?.message || 'Tarmoq xatosi',
          });
          queued = true;
        }
        setMessages((p) => [
          ...p,
          {
            id: `err_${Date.now()}`,
            role: 'model',
            isError: true,
            queuedOffline: queued,
            text: `${err?.message || 'AI javob berishda xatolik.'}${
              queued ? ' (Xabaringiz oflayn navbatga saqlandi.)' : ''
            }`,
            timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsStreaming(false);
      setStreamingText('');
      setStreamingStatus('');
    }
  };

  const handleCreateMemory = async (
    e?: React.FormEvent,
    customPayload?: { title: string; category: string; content: string; msgId?: string }
  ) => {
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
      const out = await sendMemoryMutationWithQueue({
        userId: currentUser.id,
        kind: 'memory',
        endpoint: '/api/ai/memories',
        method: 'POST',
        body: { title, category, content, isEnabled: true },
        getHeaders: () => getKitestAuthHeaders(),
      });
      if (out.ok || out.queued) {
        if (!customPayload) {
          setNewMemTitle('');
          setNewMemContent('');
        } else if (customPayload.msgId) {
          setSavedMsgIds((p) => ({ ...p, [customPayload.msgId!]: true }));
        }
        setMemoryFeedback(
          out.queued
            ? 'Oflayn navbatga olindi — tarmoq tiklanganda saqlanadi.'
            : 'Xotiraga saqlandi.'
        );
        setTimeout(() => setMemoryFeedback(''), 2500);
        if (out.ok) {
          void loadMemories();
          window.dispatchEvent(new Event('kitest:memories_changed'));
        }
      } else {
        setMemoryFeedback(out.error || 'Xotiraga saqlashda xatolik.');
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

  const handleNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setChatInput('');
    setChatAttachment(null);
    setSidebarSection('chat');
    setHistoryDrawerOpen(false);
    setTimeout(() => composerInputRef.current?.focus(), 80);
  };

  // Clean inline markdown + code block renderer for ChatGPT / Gemini readability
  const renderMessageMarkdown = (raw: string) => {
    const parts = raw.split(/(```[\s\S]*?```)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        const lines = part.slice(3, -3).split('\n');
        const lang = (lines[0] || '').trim() || 'code';
        const codeBody = lines.slice(1).join('\n');
        const canRunHtml = lang.toLowerCase() === 'html' && codeBody.trim().length > 20;
        return (
          <div
            key={idx}
            className="my-2.5 rounded-xl overflow-hidden border border-slate-700/60 bg-slate-950 text-slate-100 text-xs"
          >
            <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="font-mono text-sky-300">{lang}</span>
              <div className="flex items-center gap-2">
                {canRunHtml && (
                  <button
                    type="button"
                    onClick={() =>
                      openArtifactInCanvas({
                        title: 'Chat Kod Preview',
                        projectType: 'website',
                        files: [{ path: 'index.html', language: 'html', content: codeBody, isEntry: true }],
                      })
                    }
                    className="px-2 py-0.5 rounded bg-[#4f5bff] text-white font-semibold cursor-pointer"
                  >
                    Ishga tushirish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(codeBody)}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  Nusxalash
                </button>
              </div>
            </div>
            <pre className="p-3 overflow-x-auto font-mono leading-relaxed whitespace-pre-wrap">
              {codeBody}
            </pre>
          </div>
        );
      }

      // Render formatted lines with bold & bullet items
      const lines = part.split('\n');
      return (
        <div key={idx} className="space-y-1.5 leading-relaxed">
          {lines.map((line, lIdx) => {
            if (!line.trim()) return <div key={lIdx} className="h-1" />;
            const isBullet = /^\s*[-*•]\s+/.test(line);
            const cleanLine = isBullet ? line.replace(/^\s*[-*•]\s+/, '') : line;
            const formattedTokens = cleanLine.split(/(\*\*.*?\*\*|`[^`]+`)/g).map((tok, tIdx) => {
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
                    className={`px-1.5 py-0.5 rounded font-mono text-[12px] ${
                      isDark ? 'bg-slate-700/80 text-sky-300' : 'bg-slate-200/80 text-indigo-700'
                    }`}
                  >
                    {tok.slice(1, -1)}
                  </code>
                );
              }
              return <React.Fragment key={tIdx}>{tok}</React.Fragment>;
            });

            if (line.startsWith('### ')) {
              return (
                <h4 key={lIdx} className="font-extrabold text-sm pt-1">
                  {line.slice(4)}
                </h4>
              );
            }
            if (isBullet) {
              return (
                <div key={lIdx} className="flex items-start gap-2 pl-1">
                  <span className="text-[#4f5bff] dark:text-indigo-400 font-bold mt-0.5">•</span>
                  <span>{formattedTokens}</span>
                </div>
              );
            }
            return <p key={lIdx}>{formattedTokens}</p>;
          })}
        </div>
      );
    });
  };

  const firstName =
    currentUser?.name?.trim().split(/\s+/)[0] || "Do'stim";
  const userInitial =
    currentUser?.name?.trim().charAt(0).toUpperCase() || 'K';

  const sidebarItems: Array<{
    id: StudioSidebarSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'chat', label: 'Chat', icon: MessageSquare },
    { id: 'tasks_tests', label: 'Vazifa va Testlar', icon: ClipboardCheck },
    { id: 'certificates', label: 'Sertifikatlar', icon: Trophy },
    { id: 'projects', label: 'Loyihalar & Canvas', icon: FolderOpen },
    { id: 'memory', label: 'AI Xotira', icon: Brain },
    { id: 'settings', label: 'Sozlamalar', icon: Settings },
    { id: 'help', label: 'Yordam', icon: HelpCircle },
  ];

  const shellBg = isDark
    ? 'bg-[#0b1020] text-slate-100 border-slate-800'
    : 'bg-white text-slate-900 border-slate-200';
  const sidebarBg = isDark
    ? 'bg-[#0f1629] border-slate-800'
    : 'bg-[#fafbff] border-slate-200/80';
  const cardBg = isDark
    ? 'bg-slate-900/90 border-slate-800'
    : 'bg-white border-slate-200/90';
  const inputCls = isDark
    ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-400'
    : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400';

  return (
    <div
      className={`rounded-2xl border overflow-hidden flex flex-col h-[calc(100dvh-7.25rem)] max-h-[calc(100dvh-7.25rem)] min-h-[580px] shadow-sm ${shellBg}`}
    >
      {/* Clean Studio Top Bar (matching attached reference) */}
      <header
        className={`h-14 px-4 sm:px-6 border-b flex items-center justify-between gap-3 shrink-0 ${
          isDark ? 'bg-[#0f1629] border-slate-800' : 'bg-white border-slate-200/80'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Menyu"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="flex items-center gap-2.5 cursor-pointer shrink-0"
          >
            <KitestAiEmblemMark size={26} />
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              kitest.ai.studio
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#eef0ff] dark:bg-indigo-950/60 hover:bg-[#e1e5ff] dark:hover:bg-indigo-900/60 text-[#434ce6] dark:text-indigo-300 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Yangi suhbat</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap ${
              historyDrawerOpen
                ? 'bg-[#4f5bff] text-white border-[#4f5bff]'
                : isDark
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title="Suhbatlar tarixi"
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Tarix ({conversations.length})</span>
          </button>

          <button
            type="button"
            onClick={handleThemeSwitch}
            className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title={isDark ? 'Kunduzgi rejim' : 'Tungi rejim'}
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-600" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onOpenProfile?.()}
            className="inline-flex items-center gap-2 pl-1 pr-2 py-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {currentUser?.avatarUrl ? (
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover border border-indigo-200 dark:border-slate-700"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-[#4f5bff] text-white text-xs font-extrabold flex items-center justify-center">
                {userInitial}
              </span>
            )}
            <span className="hidden sm:inline text-xs font-bold text-slate-800 dark:text-slate-200 max-w-[110px] truncate">
              {firstName}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* LEFT SIDEBAR (matching screenshot navigation + KITEST Pro + Online users) */}
        <aside
          className={`${
            mobileMenuOpen ? 'flex absolute inset-y-0 left-0 z-40 shadow-2xl' : 'hidden lg:flex'
          } w-60 flex-col justify-between border-r p-3.5 gap-4 shrink-0 overflow-y-auto ${sidebarBg}`}
        >
          <nav className="space-y-1">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = sidebarSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSidebarSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-[13px] flex items-center gap-3 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#e9ecff] dark:bg-indigo-950/70 text-[#434ce6] dark:text-indigo-300 font-bold'
                      : isDark
                      ? 'text-slate-300 hover:bg-slate-800/70 font-medium'
                      : 'text-slate-700 hover:bg-slate-100/90 font-medium'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#434ce6] dark:text-indigo-300' : 'opacity-75'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Bottom Cards: KITEST Pro + Online Users */}
          <div className="space-y-3 pt-2">
            <div
              className={`rounded-2xl p-4 text-center space-y-2.5 border ${
                isDark
                  ? 'bg-gradient-to-br from-indigo-950/80 to-slate-900 border-indigo-800/50'
                  : 'bg-gradient-to-br from-[#eff1ff] to-[#e4e8ff] border-indigo-200/70'
              }`}
            >
              <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-500 flex items-center justify-center mx-auto">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                  KITEST Pro
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                  Yana ko&apos;proq imkoniyatlar!
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenPremium?.()}
                className="w-full py-2 rounded-xl bg-[#545bff] hover:bg-[#434ae8] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
              >
                Yangilash
              </button>
            </div>

            <div
              className={`rounded-2xl border p-3.5 flex items-center gap-3 ${cardBg}`}
            >
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  Onlayn foydalanuvchilar
                </div>
                <div className="flex items-center gap-1.5 text-sm font-extrabold tabular-nums text-slate-900 dark:text-white">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  <span>{Math.max(1, onlineUsersCount).toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* SLIDE-IN CONVERSATION HISTORY OVERLAY */}
        {historyDrawerOpen && (
          <div
            className={`w-64 border-r p-3.5 flex flex-col gap-2 shrink-0 overflow-y-auto z-30 ${sidebarBg}`}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="text-xs font-extrabold">Suhbatlar tarixi</span>
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Hali saqlangan suhbatlar yo&apos;q.
              </p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void loadConversationMessages(c.id)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs truncate cursor-pointer ${
                    activeConversationId === c.id
                      ? 'bg-[#4f5bff] text-white font-bold'
                      : 'hover:bg-slate-200/60 dark:hover:bg-slate-800'
                  }`}
                >
                  {c.title}
                </button>
              ))
            )}
          </div>
        )}

        {/* CENTER WORKSPACE */}
        <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden relative">
          {/* 1. PRIMARY CHATGPT / GEMINI STYLE CONVERSATIONAL VIEW */}
          {sidebarSection === 'chat' && (
            <section className="flex-1 flex flex-col min-w-0 min-h-0 relative overflow-hidden">
              {/* Soft curved wave ambient header backdrop (matching screenshot) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-0 top-0 h-72 ${
                  isDark
                    ? 'bg-gradient-to-b from-indigo-950/35 via-transparent to-transparent'
                    : 'bg-gradient-to-b from-[#f1f3ff] via-[#f8f9ff]/60 to-transparent'
                }`}
              />

              {/* Scrollable Feed */}
              <div
                ref={chatMessagesBoxRef}
                className="flex-1 min-h-0 overflow-y-auto relative z-10"
              >
                <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 pb-8 space-y-6">
                  {/* Welcome Hero (compact & prominent at top when chat starts or fresh session) */}
                  <div className="text-center space-y-3 pt-2">
                    <div className="inline-flex items-center justify-center gap-2.5">
                      <KitestAnimatedRibbonEmblem size={44} loop={false} />
                      <span className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
                        KITEST
                      </span>
                    </div>

                    <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                      Salom, {firstName}! <span aria-hidden="true">👋</span>
                    </h1>

                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto leading-relaxed">
                      Men KITEST sun&apos;iy intellekt yordamchiman. Savollaringizni bering,
                      loyiha yoki test yarating — barchasini shu chatda bajaraman!
                    </p>

                    {/* 4 Horizontal Pastel Quick Cards (exact match to screenshot) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setChatInput('Menga ');
                          composerInputRef.current?.focus();
                        }}
                        className={`p-3.5 rounded-2xl border text-center space-y-2 transition-transform hover:-translate-y-0.5 cursor-pointer ${
                          isDark
                            ? 'bg-indigo-950/50 border-indigo-800/50 text-indigo-100'
                            : 'bg-[#eef0ff] border-indigo-200/60 text-slate-800'
                        }`}
                      >
                        <MessageSquare className="w-5 h-5 mx-auto text-[#4f5bff] dark:text-indigo-300" />
                        <div className="text-xs font-bold">Savol berish</div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleSendChat(
                            "Matematika va mantiqdan 5 ta qiziqarli KITEST QUIZ savoli tuzib ber, shu chatning o'zida yechib ko'ray!"
                          )
                        }
                        className={`p-3.5 rounded-2xl border text-center space-y-2 transition-transform hover:-translate-y-0.5 cursor-pointer ${
                          isDark
                            ? 'bg-emerald-950/45 border-emerald-800/50 text-emerald-100'
                            : 'bg-[#e6faf2] border-emerald-200/70 text-slate-800'
                        }`}
                      >
                        <CheckSquare className="w-5 h-5 mx-auto text-emerald-600 dark:text-emerald-400" />
                        <div className="text-xs font-bold">Test yechish</div>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleSendChat(
                            "Menga yangi mavzuni sodda misollar va interaktiv mini veb-sayt orqali tushuntirib ber!"
                          )
                        }
                        className={`p-3.5 rounded-2xl border text-center space-y-2 transition-transform hover:-translate-y-0.5 cursor-pointer ${
                          isDark
                            ? 'bg-amber-950/45 border-amber-800/50 text-amber-100'
                            : 'bg-[#fdf5e0] border-amber-200/70 text-slate-800'
                        }`}
                      >
                        <GraduationCap className="w-5 h-5 mx-auto text-amber-600 dark:text-amber-400" />
                        <div className="text-xs font-bold">O&apos;rganish</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenCertificatesStore) {
                            onOpenCertificatesStore();
                          } else {
                            void handleSendChat(
                              "KITEST platformasida qanday qilib sertifikat olish mumkin?"
                            );
                          }
                        }}
                        className={`p-3.5 rounded-2xl border text-center space-y-2 transition-transform hover:-translate-y-0.5 cursor-pointer ${
                          isDark
                            ? 'bg-sky-950/45 border-sky-800/50 text-sky-100'
                            : 'bg-[#ebf3ff] border-sky-200/70 text-slate-800'
                        }`}
                      >
                        <Award className="w-5 h-5 mx-auto text-blue-600 dark:text-sky-400" />
                        <div className="text-xs font-bold">Sertifikat olish</div>
                      </button>
                    </div>

                    {/* Subtle builder prompt quick triggers right below when chat is empty */}
                    {messages.length === 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handleSendChat(
                              "Menga zamonaviy ilmiy kalkulyator veb-ilovasini yaratib chatning o'zida ko'rsat!"
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            isDark
                              ? 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-indigo-500'
                              : 'border-slate-200 bg-white/80 text-slate-700 hover:border-indigo-400'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                          <span>Kalkulyator yasash</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleSendChat(
                              "Menga HTML5 Canvasda qiziqarli Kosmik Matematika o'yini yaratib chatda ishga tushir!"
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            isDark
                              ? 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-indigo-500'
                              : 'border-slate-200 bg-white/80 text-slate-700 hover:border-indigo-400'
                          }`}
                        >
                          <Gamepad2 className="w-3.5 h-3.5 text-indigo-500" />
                          <span>O&apos;yin yaratish</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Conversation Messages */}
                  <div className="space-y-5">
                    {messages.map((m) =>
                      m.role === 'user' ? (
                        <div key={m.id} className="flex items-end justify-end gap-2.5">
                          <div className="bg-[#4f5bff] text-white rounded-2xl rounded-tr-sm px-4 py-2.5 max-w-[82%] shadow-sm space-y-1.5">
                            {m.attachmentName && (
                              <div className="text-[11px] font-semibold bg-white/15 px-2.5 py-1 rounded-lg inline-flex items-center gap-1.5">
                                <Paperclip className="w-3 h-3" />
                                <span className="truncate max-w-[200px]">{m.attachmentName}</span>
                              </div>
                            )}
                            {m.attachmentPreviewUrl && (
                              <img
                                src={m.attachmentPreviewUrl}
                                alt={m.attachmentName || 'Rasm'}
                                className="max-h-48 rounded-lg object-contain"
                              />
                            )}
                            <div className="text-sm whitespace-pre-wrap leading-relaxed">
                              {m.text}
                            </div>
                            <div className="flex items-center justify-end gap-1 text-[10px] text-indigo-100/90 tabular-nums">
                              <span>{m.timestamp}</span>
                              <span>✓✓</span>
                            </div>
                          </div>
                          {currentUser?.avatarUrl ? (
                            <img
                              src={currentUser.avatarUrl}
                              alt={currentUser.name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover shrink-0 border border-indigo-300"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-full bg-[#4f5bff] text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                              {userInitial}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div key={m.id} className="flex items-start gap-3">
                          <KitestAiAvatar
                            size="md"
                            variant="circle"
                            surface={isDark ? 'dark' : 'light'}
                            className="mt-0.5"
                          />
                          <div className="flex-1 min-w-0 max-w-[90%] space-y-3">
                            <div
                              className={`rounded-2xl rounded-tl-sm px-4 sm:px-5 py-3.5 border text-sm ${
                                m.isError
                                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                                  : isDark
                                  ? 'bg-slate-800/85 border-slate-700/80 text-slate-100'
                                  : 'bg-[#f4f5f8] border-slate-200/80 text-slate-800'
                              }`}
                            >
                              {renderMessageMarkdown(m.text)}

                              <div className="flex items-center justify-between gap-3 mt-2.5 pt-2 border-t border-slate-300/40 dark:border-slate-700/50 text-[11px] text-slate-500 dark:text-slate-400">
                                <div className="flex flex-wrap items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(m.text);
                                      setCopiedMsgId(m.id);
                                      setTimeout(() => setCopiedMsgId(null), 1500);
                                    }}
                                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                  >
                                    {copiedMsgId === m.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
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
                                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                                  >
                                    {speakingMsgId === m.id ? (
                                      <VolumeX className="w-3.5 h-3.5" />
                                    ) : (
                                      <Volume2 className="w-3.5 h-3.5" />
                                    )}
                                    <span>O&apos;qib berish</span>
                                  </button>

                                  {currentUser && !currentUser.isIncognito && !m.isError && (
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
                                      className="inline-flex items-center gap-1 text-[#4f5bff] dark:text-indigo-300 hover:underline cursor-pointer"
                                    >
                                      <Brain className="w-3.5 h-3.5" />
                                      <span>
                                        {savedMsgIds[m.id] ? 'Xotiraga saqlandi' : 'Xotiraga saqlash'}
                                      </span>
                                    </button>
                                  )}
                                </div>

                                <span className="tabular-nums shrink-0">{m.timestamp}</span>
                              </div>
                            </div>

                            {/* IN-CHAT LIVE EXECUTABLE WEBSITE / GAME / APP CARD */}
                            {m.artifact && (
                              <InlineChatArtifactCard
                                artifact={m.artifact}
                                isDark={isDark}
                                onOpenInCanvas={() => openArtifactInCanvas(m.artifact!)}
                                onDownloadZip={() =>
                                  void handleDownloadZip(m.artifact!.files, m.artifact!.title)
                                }
                                onPublish={() =>
                                  void handlePublishArtifact(
                                    m.artifact!.files,
                                    m.artifact!.title,
                                    m.artifact!.summary,
                                    m.artifact!.projectType
                                  )
                                }
                              />
                            )}

                            {/* IN-CHAT INTERACTIVE QUIZ / TEST CARD */}
                            {m.quizArtifact && (
                              <InlineChatQuizCard
                                quiz={m.quizArtifact}
                                isDark={isDark}
                                onLaunchKahoot={() => {
                                  if (m.quizArtifact?.rawAction) {
                                    window.dispatchEvent(
                                      new CustomEvent('kitest:ai_action', {
                                        detail: m.quizArtifact.rawAction,
                                      })
                                    );
                                  } else {
                                    onNavigateTab?.('kitest_lite');
                                  }
                                }}
                              />
                            )}

                            {/* Optional Navigation Action Buttons */}
                            {m.executedActions && m.executedActions.length > 0 && (
                              <div className="flex flex-wrap gap-2">
                                {m.executedActions.map((act, aIdx) => (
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
                                    className="px-3 py-1.5 rounded-xl bg-[#eef0ff] dark:bg-indigo-950/60 text-[#434ce6] dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>{act.label || "Bo'limni ochish"}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    )}

                    {/* Live Streaming AI Response */}
                    {(isStreaming || streamingText) && (
                      <div className="flex items-start gap-3">
                        <KitestAnimatedRibbonEmblem size={34} loop className="mt-1 shrink-0" />
                        <div
                          className={`flex-1 rounded-2xl rounded-tl-sm px-4 sm:px-5 py-3.5 border text-sm max-w-[90%] ${
                            isDark
                              ? 'bg-slate-800/85 border-slate-700 text-slate-100'
                              : 'bg-[#f4f5f8] border-slate-200/80 text-slate-800'
                          }`}
                        >
                          {streamingText
                            ? renderMessageMarkdown(streamingText)
                            : streamingStatus || 'KITESTAI tayyorlamoqda...'}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Bottom Composer (exact match to screenshot) */}
              <div
                className={`shrink-0 px-4 sm:px-6 pb-4 pt-2 relative z-10 ${
                  isDark ? 'bg-[#0b1020]/95' : 'bg-white/95'
                }`}
              >
                <div className="max-w-3xl mx-auto space-y-2">
                  {chatAttachment && (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#eef0ff] dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-[#434ce6] dark:text-indigo-200">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[240px]">{chatAttachment.name}</span>
                      <button
                        type="button"
                        onClick={() => setChatAttachment(null)}
                        className="hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div
                    className={`rounded-2xl border px-3 py-2 flex items-end gap-2 shadow-[0_4px_20px_rgba(15,23,42,0.06)] ${inputCls}`}
                  >
                    <label
                      className="p-2 rounded-xl text-slate-400 hover:text-[#4f5bff] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 transition-colors"
                      title="Rasm yoki hujjat biriktirish"
                    >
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
                              previewUrl: f.type.startsWith('image/')
                                ? String(rd.result || '')
                                : undefined,
                            });
                          rd.readAsDataURL(f);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <textarea
                      ref={composerInputRef}
                      rows={1}
                      value={chatInput}
                      onChange={(e) => {
                        setChatInput(e.target.value);
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(130, e.target.scrollHeight)}px`;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendChat();
                        }
                      }}
                      placeholder="Xabar yozing..."
                      className="flex-1 py-2 bg-transparent text-sm focus:outline-none resize-none max-h-[130px] leading-relaxed"
                    />

                    {isStreaming ? (
                      <button
                        type="button"
                        onClick={() => chatAbortRef.current?.abort()}
                        className="w-10 h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shrink-0 cursor-pointer"
                        title="To'xtatish"
                      >
                        <Square className="w-4 h-4 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleSendChat()}
                        className="w-10 h-10 rounded-xl bg-[#4f5bff] hover:bg-[#3f4ae8] text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors shadow-sm"
                        title="Yuborish"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* SLIDE-IN CANVAS EDITOR & LIVE INSPECTOR (only visible when opened from chat artifact or Projects) */}
          {canvasOpen && sidebarSection === 'chat' && projectFiles.length > 0 && (
            <aside
              className={`w-full lg:w-[52%] border-l flex flex-col min-h-0 overflow-hidden z-20 ${
                isDark ? 'bg-[#0f1629] border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-extrabold truncate">{projectTitle}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={undoStack.length === 0}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                      title="Ortga"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleRedo}
                      disabled={redoStack.length === 0}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                      title="Oldinga"
                    >
                      <Redo2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleSaveProjectToCloud()}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Saqlash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadZip(projectFiles, projectTitle)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>ZIP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGithubModalOpen(true)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Github className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handlePublishArtifact(projectFiles, projectTitle, projectDesc, projectType)
                    }
                    disabled={isPublishing}
                    className="px-2.5 py-1.5 rounded-lg bg-[#4f5bff] hover:bg-[#3f4ae8] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    <span>{isPublishing ? '...' : 'Publish'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCanvasOpen(false)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title="Canvasni yopish"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'preview', label: 'Preview', icon: Eye },
                      { id: 'code', label: `Kod (${projectFiles.length})`, icon: Code2 },
                      { id: 'console', label: `Console (${consoleLogs.length})`, icon: Terminal },
                      { id: 'errors', label: `Xatolar (${runtimeErrors.length})`, icon: AlertTriangle },
                      { id: 'project_settings', label: 'Nashr & Tarix', icon: Settings },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setInspectorTab(t.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                          inspectorTab === t.id
                            ? 'bg-[#4f5bff] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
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
                      className={`p-1 rounded cursor-pointer ${previewViewport === 'desktop' ? 'bg-[#4f5bff] text-white' : 'text-slate-400'}`}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('tablet')}
                      className={`p-1 rounded cursor-pointer ${previewViewport === 'tablet' ? 'bg-[#4f5bff] text-white' : 'text-slate-400'}`}
                    >
                      <Tablet className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewViewport('mobile')}
                      className={`p-1 rounded cursor-pointer ${previewViewport === 'mobile' ? 'bg-[#4f5bff] text-white' : 'text-slate-400'}`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {(canvasError || canvasStatusMsg || publishResult) && (
                <div className="px-3 pt-2 space-y-1.5">
                  {canvasError && (
                    <div className="p-2 rounded-lg bg-rose-500/15 text-rose-500 text-xs font-semibold">
                      {canvasError}
                    </div>
                  )}
                  {canvasStatusMsg && (
                    <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{canvasStatusMsg}</span>
                    </div>
                  )}
                  {publishResult && (
                    <div className="p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono truncate">{publishResult.brandUrl}</span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(`${window.location.origin}${publishResult.prettyPath}`);
                            setCopiedSlugUrl(true);
                            setTimeout(() => setCopiedSlugUrl(false), 1800);
                          }}
                          className="px-2 py-1 rounded bg-slate-800 text-white font-semibold cursor-pointer"
                        >
                          {copiedSlugUrl ? 'Nusxalandi' : 'Havola'}
                        </button>
                        {onOpenPublishedApp && (
                          <button
                            type="button"
                            onClick={() => onOpenPublishedApp(publishResult.slug)}
                            className="px-2 py-1 rounded bg-[#4f5bff] text-white font-semibold cursor-pointer"
                          >
                            Ochish
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex-1 p-3 overflow-auto flex flex-col min-h-0">
                {inspectorTab === 'preview' && (
                  <div className="flex-1 flex justify-center items-stretch min-h-[360px]">
                    <iframe
                      title={projectTitle}
                      srcDoc={previewSrcDoc}
                      sandbox="allow-scripts allow-forms allow-modals"
                      className={`border rounded-xl bg-white transition-all ${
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
                  <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 min-h-[380px]">
                    <div className={`md:col-span-4 rounded-xl border p-2 flex flex-col gap-1 ${cardBg}`}>
                      <div className="flex items-center justify-between pb-1 border-b border-slate-200 dark:border-slate-800">
                        <span className="text-xs font-bold">Fayllar</span>
                        <button
                          type="button"
                          onClick={() => setIsAddingFile(!isAddingFile)}
                          className="p-1 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer"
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
                            placeholder="app.js"
                            className={`flex-1 px-2 py-1 rounded border text-xs font-mono ${inputCls}`}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const clean = newFileName.trim().replace(/^\/+/, '');
                              if (!clean) return;
                              const ext = clean.split('.').pop() || 'text';
                              pushFilesWithUndo([...projectFiles, { path: clean, language: ext, content: '' }]);
                              setSelectedFilePath(clean);
                              setNewFileName('');
                              setIsAddingFile(false);
                            }}
                            className="px-2 py-1 rounded bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      )}
                      {projectFiles.map((f) => (
                        <div
                          key={f.path}
                          onClick={() => setSelectedFilePath(f.path)}
                          className={`px-2 py-1.5 rounded-lg text-xs font-mono flex items-center justify-between cursor-pointer ${
                            activeFile?.path === f.path
                              ? 'bg-[#4f5bff] text-white'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="truncate flex items-center gap-1.5">
                            <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                            {f.path}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="md:col-span-8 flex flex-col gap-2">
                      <textarea
                        value={activeFile?.content || ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          setProjectFiles((prev) =>
                            prev.map((f) => (f.path === activeFile?.path ? { ...f, content: v } : f))
                          );
                        }}
                        spellCheck={false}
                        className={`flex-1 min-h-[340px] p-3 rounded-xl border font-mono text-xs resize-none ${inputCls}`}
                      />
                    </div>
                  </div>
                )}

                {inspectorTab === 'console' && (
                  <div className={`flex-1 rounded-xl border p-3 space-y-2 font-mono text-xs ${cardBg}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Live Console</span>
                      <button
                        type="button"
                        onClick={() => setConsoleLogs([])}
                        className="px-2 py-1 rounded bg-slate-800 text-white cursor-pointer"
                      >
                        Tozalash
                      </button>
                    </div>
                    {consoleLogs.length === 0 ? (
                      <div className="text-slate-400 py-6 text-center">Console yozuvlari yo&apos;q.</div>
                    ) : (
                      consoleLogs.map((l, idx) => (
                        <div key={idx} className="p-2 rounded border border-slate-700/30">
                          <span className="opacity-60 mr-2">[{l.time}]</span>
                          <span>{l.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {inspectorTab === 'errors' && (
                  <div className={`flex-1 rounded-xl border p-4 space-y-3 ${cardBg}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold">Xatolar &amp; Auto-Fix</span>
                      <button
                        type="button"
                        disabled={isRefiningCanvas}
                        onClick={() =>
                          void handleRefineCanvasProject(
                            'autofix',
                            runtimeErrors.map((e) => e.text).join('\n') || 'Kodni tekshir va tuzat'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>{isRefiningCanvas ? 'Tuzatilmoqda...' : 'AI Auto-Fix'}</span>
                      </button>
                    </div>
                    {runtimeErrors.length === 0 ? (
                      <div className="p-4 rounded-xl bg-emerald-500/10 text-emerald-500 text-xs font-semibold text-center">
                        Xato aniqlanmadi.
                      </div>
                    ) : (
                      runtimeErrors.map((er, i) => (
                        <div key={i} className="p-2.5 rounded-lg bg-rose-500/10 text-rose-400 text-xs font-mono">
                          [{er.time}] {er.text}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {inspectorTab === 'project_settings' && (
                  <div className={`flex-1 rounded-xl border p-4 space-y-4 ${cardBg}`}>
                    <div className="space-y-2">
                      <div className="text-xs font-bold">Nashr manzili (kitest.ai.studio/nomi/)</div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={customSlugInput}
                          onChange={(e) => setCustomSlugInput(e.target.value)}
                          placeholder="mening-loyiham"
                          className={`flex-1 px-3 py-1.5 rounded-lg border text-xs font-mono ${inputCls}`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handlePublishArtifact(projectFiles, projectTitle, projectDesc, projectType)
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                        >
                          Publish
                        </button>
                      </div>
                    </div>
                    {projectVersions.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="text-xs font-bold">Versiyalar ({projectVersions.length})</div>
                        {projectVersions.map((v) => (
                          <div
                            key={v.id}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs"
                          >
                            <span>v{v.versionNumber} · {v.summary}</span>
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
                                  setCanvasStatusMsg(`v${v.versionNumber} tiklandi`);
                                }
                              }}
                              className="px-2 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                            >
                              Tiklash
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Quick AI Patch bar inside Canvas */}
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
                <input
                  type="text"
                  value={canvasRefinePrompt}
                  onChange={(e) => setCanvasRefinePrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleRefineCanvasProject('patch');
                    }
                  }}
                  placeholder="Loyihaga o'zgartirish kiriting (masalan: fon rangini ko'k qil)..."
                  className={`flex-1 px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                />
                <button
                  type="button"
                  disabled={isRefiningCanvas}
                  onClick={() => void handleRefineCanvasProject('patch')}
                  className="px-3.5 py-2 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  {isRefiningCanvas ? '...' : "O'zgartirish"}
                </button>
              </div>
            </aside>
          )}

          {/* 2. TASKS & TESTS SECTION */}
          {sidebarSection === 'tasks_tests' && (
            <div className="flex-1 p-6 overflow-y-auto">
              <div className="max-w-3xl mx-auto space-y-5">
                <div>
                  <h2 className="text-xl font-extrabold">Vazifalar va Testlar</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    AI bilan chat ichida tezkor mashq qiling yoki rasmiy test bo&apos;limiga o&apos;ting.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className={`p-5 rounded-2xl border space-y-3 ${cardBg}`}>
                    <h3 className="text-sm font-extrabold">AI Chatda Interaktiv Test</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Istalgan fandan hoziroq AI yordamida savollar tuzdirib chatning o&apos;zida yeching.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleSendChat(
                          "Informatika va Matematika fanidan 5 ta interaktiv test savoli yaratib ber!"
                        )
                      }
                      className="px-4 py-2 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                    >
                      Chatda Test Yaratish
                    </button>
                  </div>
                  <div className={`p-5 rounded-2xl border space-y-3 ${cardBg}`}>
                    <h3 className="text-sm font-extrabold">Platforma Testlari &amp; KITEST QUIZ</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Olimpiada testlarini yeching yoki do&apos;stlaringiz bilan Kahoot uslubida o&apos;ynang.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigateTab?.('tests_list')}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Testlar Markazi
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateTab?.('kitest_lite')}
                        className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                      >
                        KITEST QUIZ
                      </button>
                      {onNavigateToTestMaker && (
                        <button
                          type="button"
                          onClick={onNavigateToTestMaker}
                          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Test Tuzish
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. CERTIFICATES SECTION */}
          {sidebarSection === 'certificates' && (
            <div className="flex-1 p-6 overflow-y-auto">
              <div className="max-w-2xl mx-auto space-y-5">
                <div className={`p-6 rounded-2xl border text-center space-y-4 ${cardBg}`}>
                  <div className="w-14 h-14 rounded-2xl bg-[#ebf3ff] dark:bg-sky-950/60 text-blue-600 dark:text-sky-400 flex items-center justify-center mx-auto">
                    <Award className="w-7 h-7" />
                  </div>
                  <h2 className="text-xl font-extrabold">KITEST Sertifikatlari</h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Testlar va kurslarni muvaffaqiyatli yakunlab rasmiy raqamli sertifikatlarga ega bo&apos;ling.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    {onOpenCertificatesStore && (
                      <button
                        type="button"
                        onClick={onOpenCertificatesStore}
                        className="px-5 py-2.5 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                      >
                        Sertifikatlar Do&apos;konini Ochish
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleSendChat(
                          "KITEST platformasida tezroq sertifikat olish uchun menga o'quv reja tuzib ber."
                        )
                      }
                      className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer"
                    >
                      AI dan Reja So&apos;rash
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. PROJECTS & CANVAS ARCHIVE */}
          {sidebarSection === 'projects' && (
            <div className="flex-1 p-5 sm:p-6 space-y-6 overflow-y-auto">
              <div className="max-w-5xl mx-auto space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold">Loyihalar &amp; Canvas</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Chatda yaratilgan saytlar, o&apos;yinlar, fayllar va nashr qilingan ilovalar.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Fayl yuklash</span>
                      <input type="file" className="hidden" onChange={(e) => void handleUploadMediaFile(e)} />
                    </label>
                    <button
                      type="button"
                      onClick={() => void loadStudioProjects()}
                      className="px-3.5 py-2 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                    >
                      {loadingProjects ? 'Yuklanmoqda...' : 'Yangilash'}
                    </button>
                  </div>
                </div>

                {savedProjects.length === 0 ? (
                  <div className={`p-8 rounded-2xl border text-center space-y-3 ${cardBg}`}>
                    <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                      Hali saqlangan loyiha yo&apos;q. Chatda AI dan sayt, o&apos;yin yoki ilova yaratishni so&apos;rang!
                    </p>
                    <button
                      type="button"
                      onClick={() => setSidebarSection('chat')}
                      className="px-4 py-2 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                    >
                      Chatga Qaytish
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {savedProjects.map((p) => (
                      <div key={p.projectKey} className={`p-4 rounded-2xl border space-y-3 ${cardBg}`}>
                        <div>
                          <div className="text-[11px] font-mono text-[#4f5bff] uppercase">
                            {p.projectType}
                          </div>
                          <h3 className="text-sm font-extrabold truncate">{p.title}</h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                            {p.description || 'KITEST AI Loyiha'}
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => void handleOpenProject(p.projectKey)}
                            className="px-3 py-1.5 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                          >
                            Canvasda Ochish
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
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Savatga yuborish"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {trashProjects.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="text-sm font-bold text-amber-500">
                      Savat (30 kun ichida tiklash mumkin)
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {trashProjects.map((tp) => (
                        <div key={tp.projectKey} className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${cardBg}`}>
                          <span className="text-xs font-bold truncate">{tp.title}</span>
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
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Tiklash</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {showcaseApps.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="text-sm font-bold">Nashr qilingan ilovalar ({showcaseApps.length})</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {showcaseApps.map((app) => (
                        <div key={app.slug} className={`p-4 rounded-2xl border space-y-2 ${cardBg}`}>
                          <div className="text-[11px] font-mono text-[#4f5bff]">
                            kitest.ai.studio/{app.slug}/
                          </div>
                          <h4 className="text-sm font-extrabold truncate">{app.title}</h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {app.description}
                          </p>
                          <div className="flex gap-2 pt-2">
                            {onOpenPublishedApp && (
                              <button
                                type="button"
                                onClick={() => onOpenPublishedApp(app.slug)}
                                className="px-3 py-1.5 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                              >
                                Ochish
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                openArtifactInCanvas({
                                  title: app.title,
                                  projectType: app.mode || 'website',
                                  summary: app.description,
                                  files: [
                                    { path: 'index.html', language: 'html', content: app.htmlCode, isEntry: true },
                                  ],
                                })
                              }
                              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer"
                            >
                              Remix
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {uploadedFiles.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="text-sm font-bold">Yuklangan fayllar ({uploadedFiles.length})</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {uploadedFiles.map((uf) => (
                        <div key={uf.fileKey} className={`p-3 rounded-xl border space-y-2 ${cardBg}`}>
                          <div className="text-xs font-bold truncate">{uf.fileName}</div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>{(uf.sizeBytes / 1024).toFixed(1)} KB</span>
                            <button
                              type="button"
                              onClick={() => navigator.clipboard?.writeText(uf.url)}
                              className="text-[#4f5bff] font-semibold cursor-pointer"
                            >
                              URL Nusxa
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 5. AI MEMORY SECTION */}
          {sidebarSection === 'memory' && (
            <div className="flex-1 p-5 sm:p-6 overflow-y-auto">
              <div className="max-w-3xl mx-auto space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold">Shaxsiy AI Xotira</h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Faol xotira yozuvlari: {enabledMemoryCount} ta · Shaxsiy ma&apos;lumotlar faqat sizga bog&apos;lanadi
                    </p>
                  </div>
                  {onNavigateToMemoryCenter && (
                    <button
                      type="button"
                      onClick={onNavigateToMemoryCenter}
                      className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>Memory Core Markazi</span>
                    </button>
                  )}
                </div>

                {currentUser && !currentUser.isIncognito ? (
                  <div className={`p-5 rounded-2xl border space-y-4 ${cardBg}`}>
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowAutoMemory}
                        onChange={(e) => setAllowAutoMemory(e.target.checked)}
                        className="accent-[#4f5bff]"
                      />
                      <span>Suhbatdan muhim ma&apos;lumotlarni rozilik bilan avtomatik eslab qolish</span>
                    </label>

                    <form onSubmit={(e) => void handleCreateMemory(e)} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <input
                        type="text"
                        value={newMemTitle}
                        onChange={(e) => setNewMemTitle(e.target.value)}
                        placeholder="Sarlavha..."
                        className={`sm:col-span-3 px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                      />
                      <select
                        value={newMemCategory}
                        onChange={(e) => setNewMemCategory(e.target.value)}
                        className={`sm:col-span-3 px-3 py-2 rounded-xl border text-xs ${inputCls}`}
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
                        placeholder="AI eslab qolishi kerak bo'lgan ma'lumot..."
                        className={`sm:col-span-4 px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 px-3 py-2 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                      >
                        Saqlash
                      </button>
                    </form>

                    {memoryFeedback && (
                      <div className="text-xs text-emerald-500 font-semibold">{memoryFeedback}</div>
                    )}

                    <div className="space-y-2.5">
                      {memoriesLoading ? (
                        <div className="text-xs text-slate-400">Yuklanmoqda...</div>
                      ) : userMemories.length === 0 ? (
                        <div className="text-xs text-slate-400 py-4 text-center">
                          Hali xotira yozuvi yo&apos;q.
                        </div>
                      ) : (
                        userMemories.map((mem) => (
                          <div
                            key={mem.id}
                            className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold">
                                {mem.title} · <span className="text-slate-400 font-normal">{mem.category}</span>
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleMemory(mem)}
                                  className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                                    mem.isEnabled
                                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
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
                                  className="text-[#4f5bff] font-semibold cursor-pointer"
                                >
                                  Tahrir
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMemory(mem.id)}
                                  className="text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {editingMemId === mem.id ? (
                              <div className="flex gap-2 pt-1">
                                <input
                                  type="text"
                                  value={editingMemContent}
                                  onChange={(e) => setEditingMemContent(e.target.value)}
                                  className={`flex-1 px-2.5 py-1 rounded-lg border text-xs ${inputCls}`}
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEditedMemory(mem.id)}
                                  className="px-3 py-1 rounded-lg bg-[#4f5bff] text-white font-bold cursor-pointer"
                                >
                                  Saqlash
                                </button>
                              </div>
                            ) : (
                              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                                {mem.content}
                              </p>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ) : (
                  <div className={`p-6 rounded-2xl border text-center text-xs text-slate-500 ${cardBg}`}>
                    Shaxsiy xotiradan foydalanish uchun tizimga kiring.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. SETTINGS SECTION */}
          {sidebarSection === 'settings' && (
            <div className="flex-1 p-6 overflow-y-auto">
              <div className="max-w-xl mx-auto space-y-4">
                <h2 className="text-xl font-extrabold">AI Sozlamalari</h2>
                <div className={`p-5 rounded-2xl border space-y-4 text-xs ${cardBg}`}>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-bold">AI Model</span>
                    <select
                      value={activeModel}
                      onChange={(e) => setActiveModel(e.target.value as any)}
                      className={`px-3 py-1.5 rounded-xl border font-mono ${inputCls}`}
                    >
                      <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                      <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-bold">Ko&apos;rinish rejimi</span>
                    <button
                      type="button"
                      onClick={handleThemeSwitch}
                      className="px-4 py-1.5 rounded-xl bg-[#4f5bff] text-white font-bold cursor-pointer"
                    >
                      {isDark ? 'Tungi rejim' : 'Kunduzgi rejim'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-bold">Suhbat tarixini tozalash</span>
                    <button
                      type="button"
                      onClick={handleNewChat}
                      className="px-4 py-1.5 rounded-xl border border-rose-300 text-rose-600 font-bold cursor-pointer"
                    >
                      Tozalash
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 7. HELP SECTION */}
          {sidebarSection === 'help' && (
            <div className="flex-1 p-6 overflow-y-auto">
              <div className="max-w-2xl mx-auto space-y-4">
                <h2 className="text-xl font-extrabold">Yordam va Imkoniyatlar</h2>
                <div className={`p-5 rounded-2xl border space-y-3 text-xs sm:text-sm leading-relaxed ${cardBg}`}>
                  <p>
                    <strong>ChatGPT / Gemini uslubida ishlaydi:</strong> xohlagan savolingizni yozing,
                    rasm yoki PDF/TXT fayl biriktiring — KITEST AI javobni shu chatda tayyorlab beradi.
                  </p>
                  <p>
                    <strong>Sayt, o&apos;yin va testlarni chatda yasash:</strong> &ldquo;Menga kalkulyator
                    yasab ber&rdquo;, &ldquo;Fizikadan 5 ta test tuz&rdquo; yoki &ldquo;Matematika o&apos;yini
                    yarat&rdquo; deb yozsangiz, tayyor dastur va testlar to&apos;g&apos;ridan-to&apos;g&apos;ri
                    chat oynasining o&apos;zida ishga tushadi.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSidebarSection('chat')}
                    className="px-4 py-2 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                  >
                    Chatni Boshlash
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* GITHUB PUSH MODAL */}
      {githubModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handlePushToGithub}
            className={`w-full max-w-md rounded-2xl border p-5 space-y-4 ${cardBg}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold flex items-center gap-2">
                <Github className="w-5 h-5" />
                <span>GitHub Repozitoriyga Yuklash</span>
              </h3>
              <button
                type="button"
                onClick={() => setGithubModalOpen(false)}
                className="cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              required
              value={githubRepoName}
              onChange={(e) => setGithubRepoName(e.target.value)}
              placeholder="Repozitoriy nomi (masalan: kitest-app)"
              className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${inputCls}`}
            />
            <input
              type="password"
              required
              value={githubPat}
              onChange={(e) => setGithubPat(e.target.value)}
              placeholder="GitHub Personal Access Token (ghp_...)"
              className={`w-full px-3 py-2 rounded-xl border text-xs font-mono ${inputCls}`}
            />
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={githubPrivate}
                onChange={(e) => setGithubPrivate(e.target.checked)}
                className="accent-[#4f5bff]"
              />
              <span>Yopiq (Private) repozitoriy</span>
            </label>
            {githubResult.error && (
              <div className="text-xs text-rose-500 font-semibold">{githubResult.error}</div>
            )}
            {githubResult.url && (
              <div className="text-xs text-emerald-500 font-semibold break-all">
                Yuklandi: {githubResult.url}
              </div>
            )}
            <button
              type="submit"
              disabled={githubBusy}
              className="w-full py-2.5 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
            >
              {githubBusy ? 'Yuklanmoqda...' : 'GitHubga Yuklash'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
