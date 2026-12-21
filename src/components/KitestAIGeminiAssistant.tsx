import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'motion/react';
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
  Folder,
  FolderOpen,
  Settings,
  Smartphone,
  Monitor,
  Tablet,
  Terminal,
  AlertTriangle,
  Undo2,
  Redo2,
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
  GraduationCap,
  Award,
  CheckSquare,
  PanelLeft,
  ChevronDown,
  ChevronRight,
  Play,
  Loader2,
  Home,
  Image as ImageIcon,
  Video,
  Music,
  FlaskConical,
  Mic,
  AudioLines,
} from 'lucide-react';
import { User, PublishedAiApp } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import { VoiceAiModal } from './VoiceAiModal';
import {
  KitestAiAvatar,
  KitestAiEmblemMark,
  KitestAnimatedRibbonEmblem,
} from './KitestAiEmblem';
import { triggerScreenEmotionBurst, triggerSantaFlightNow } from './NewYearOverlay';
import { WinterFrostComposer } from './WinterFrostComposer';
import { AiQuillWritingIndicator, PencilRevealBlock } from './AiQuillWritingIndicator';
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
} from '../utils/projectBundler';
import { KitestVideoScenePlayer } from './KitestVideoScenePlayer';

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

export interface WorkflowStepItem {
  id: string;
  label: string;
  status: 'in_progress' | 'done' | 'error';
  detail?: string;
}

export interface MediaArtifactItem {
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
  mediaArtifacts?: MediaArtifactItem[];
  workflowSteps?: WorkflowStepItem[];
  executedActions?: Array<{ type: string; label?: string; raw?: any }>;
  autoSavedMemoryCount?: number;
  confirmedSaved?: boolean;
  queuedOffline?: boolean;
  retrievedCount?: number;
  isError?: boolean;
  retryPrompt?: string;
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
  | 'projects'
  | 'memory'
  | 'settings';

type InspectorTab = 'preview' | 'code' | 'tests' | 'console' | 'errors' | 'project_settings';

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

function buildSandboxedDocument(files: ProjectFileItem[], title: string, projectType?: string): string {
  return bundleProjectFilesToHtml(files, title, { includeBridge: true, projectType });
}

interface TreeFolderNode {
  name: string;
  fullPath: string;
  folders: Map<string, TreeFolderNode>;
  files: ProjectFileItem[];
}

function buildProjectTree(files: ProjectFileItem[]): TreeFolderNode {
  const root: TreeFolderNode = {
    name: '',
    fullPath: '',
    folders: new Map(),
    files: [],
  };
  for (const f of files) {
    const cleanPath = String(f.path || '').replace(/^\/+/, '');
    const parts = cleanPath.split('/').filter(Boolean);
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

const ProjectFolderTree: React.FC<{
  files: ProjectFileItem[];
  plannedPaths?: string[];
  selectedPath: string;
  onSelect: (path: string) => void;
  darkSurface?: boolean;
  buildingPath?: string | null;
  completedPaths?: string[];
}> = ({
  files,
  plannedPaths = [],
  selectedPath,
  onSelect,
  darkSurface = false,
  buildingPath,
  completedPaths = [],
}) => {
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
  const tree = useMemo(() => buildProjectTree(combinedFiles), [combinedFiles]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const completedSet = useMemo(() => new Set(completedPaths), [completedPaths]);

  const toggleFolder = (folderPath: string) => {
    setCollapsed((prev) => ({ ...prev, [folderPath]: !prev[folderPath] }));
  };

  const renderNode = (node: TreeFolderNode, depth: number): React.ReactNode => {
    const sortedFolders = Array.from(node.folders.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    const sortedFiles = [...node.files].sort((a, b) => a.path.localeCompare(b.path));

    return (
      <>
        {sortedFolders.map((folder) => {
          const isClosed = Boolean(collapsed[folder.fullPath]);
          return (
            <div key={folder.fullPath}>
              <button
                type="button"
                onClick={() => toggleFolder(folder.fullPath)}
                style={{ paddingLeft: `${depth * 12 + 6}px` }}
                className={`w-full py-1 pr-2 rounded-lg text-[11px] font-mono font-semibold flex items-center gap-1.5 cursor-pointer text-left transition-colors ${
                  darkSurface
                    ? 'text-slate-300 hover:bg-slate-800/80'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {isClosed ? (
                  <ChevronRight className="w-3 h-3 shrink-0 opacity-70" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                )}
                {isClosed ? (
                  <Folder className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                ) : (
                  <FolderOpen className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                )}
                <span className="truncate">{folder.name}</span>
              </button>
              {!isClosed && renderNode(folder, depth + 1)}
            </div>
          );
        })}
        {sortedFiles.map((f) => {
          const fileName = f.path.split('/').pop() || f.path;
          const isActive = selectedPath === f.path;
          const isPending = !existingSet.has(f.path);
          const isWriting = buildingPath === f.path;
          return (
            <button
              key={f.path}
              type="button"
              disabled={isPending && !isWriting}
              onClick={() => {
                if (!isPending) onSelect(f.path);
              }}
              style={{ paddingLeft: `${depth * 12 + (depth > 0 ? 18 : 8)}px` }}
              className={`w-full py-1.5 pr-2 rounded-lg text-[11px] font-mono flex items-center justify-between gap-1.5 text-left transition-colors ${
                isActive
                  ? 'bg-[#4f5bff] text-white font-bold cursor-pointer'
                  : isWriting
                  ? 'bg-[#4f5bff]/15 text-[#4f5bff] dark:text-sky-300 font-semibold'
                  : isPending
                  ? 'text-slate-400 dark:text-slate-500 opacity-65 cursor-default'
                  : darkSurface
                  ? 'text-slate-300 hover:bg-slate-800/80 cursor-pointer'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
              }`}
              title={f.path}
            >
              <span className="truncate flex items-center gap-1.5 min-w-0">
                {isWriting ? (
                  <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[#4f5bff] dark:text-sky-400" />
                ) : completedSet.has(f.path) ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                ) : (
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-85" />
                )}
                <span className="truncate">{fileName}</span>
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

function getLangFileExtension(lang: string): string {
  const l = lang.toLowerCase().trim();
  const map: Record<string, string> = {
    python: 'py',
    py: 'py',
    'c++': 'cpp',
    cpp: 'cpp',
    c: 'c',
    java: 'java',
    kotlin: 'kt',
    kt: 'kt',
    csharp: 'cs',
    'c#': 'cs',
    cs: 'cs',
    typescript: 'ts',
    ts: 'ts',
    tsx: 'tsx',
    javascript: 'js',
    js: 'js',
    jsx: 'jsx',
    go: 'go',
    golang: 'go',
    rust: 'rs',
    rs: 'rs',
    php: 'php',
    sql: 'sql',
    html: 'html',
    css: 'css',
    json: 'json',
    bash: 'sh',
    sh: 'sh',
    shell: 'sh',
    yaml: 'yml',
    yml: 'yml',
    dart: 'dart',
    swift: 'swift',
  };
  return map[l] || 'txt';
}

function extractRunnableHtmlFromMarkdown(text: string): ProjectFileItem[] | null {
  const htmlMatch = text.match(/```html\s*([\s\S]*?)```/i);
  if (!htmlMatch || !htmlMatch[1]) return null;
  const code = htmlMatch[1].trim();
  const looksFullApp =
    code.length > 260 &&
    (/<!doctype\s+html/i.test(code) ||
      (/<html[\s>]/i.test(code) && (/<script[\s>]/i.test(code) || /<style[\s>]/i.test(code))));
  if (looksFullApp) {
    return [
      {
        path: 'index.html',
        language: 'html',
        content: code,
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
  const hasWebEntry = useMemo(() => isWebRunnableProject(artifact.files), [artifact.files]);
  const testCount = useMemo(() => extractTestFiles(artifact.files).length, [artifact.files]);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [selectedArtifactFile, setSelectedArtifactFile] = useState<string>(
    artifact.files[0]?.path || ''
  );
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [runNonce, setRunNonce] = useState(0);
  const srcDoc = useMemo(
    () => buildSandboxedDocument(artifact.files, artifact.title, artifact.projectType),
    [artifact.files, artifact.title, artifact.projectType]
  );
  const currentCodeFile =
    artifact.files.find((f) => f.path === selectedArtifactFile) || artifact.files[0];

  const handleDownloadSingleFile = (f: ProjectFileItem) => {
    const blob = new Blob([f.content || ''], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.path.split('/').pop() || 'code.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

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
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {artifact.projectType} · {artifact.files.length} fayl
              {countDistinctFolders(artifact.files) > 0
                ? ` · ${countDistinctFolders(artifact.files)} papka`
                : ''}
              {testCount > 0 ? ` · ${testCount} test` : ''}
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
              className={`px-2 py-1 rounded-md cursor-pointer whitespace-nowrap ${
                viewMode === 'preview'
                  ? 'bg-[#4f5bff] text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {hasWebEntry ? 'Jonli' : 'Workbench'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('code')}
              className={`px-2 py-1 rounded-md cursor-pointer whitespace-nowrap ${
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
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            title="Qayta ishga tushirish"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onDownloadZip}
            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3 h-3" />
            <span>ZIP</span>
          </button>

          {hasWebEntry && (
            <button
              type="button"
              onClick={onPublish}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Rocket className="w-3 h-3" />
              <span>Nashr</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenInCanvas}
            className="px-2.5 py-1 rounded-lg bg-[#4f5bff] hover:bg-[#3f4ae8] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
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
          className="w-full h-[380px] bg-white border-0 block"
        />
      ) : (
        <div className="bg-slate-950 text-slate-200 text-xs font-mono grid grid-cols-1 md:grid-cols-12">
          {artifact.files.length > 1 && (
            <div className="md:col-span-4 p-2.5 bg-slate-900/90 border-b md:border-b-0 md:border-r border-slate-800 max-h-[420px] overflow-y-auto">
              <div className="text-[10px] font-bold text-slate-400 px-1.5 pb-1.5 mb-1.5 border-b border-slate-800 tabular-nums">
                Loyiha tuzilmasi ({artifact.files.length} fayl)
              </div>
              <ProjectFolderTree
                files={artifact.files}
                selectedPath={currentCodeFile?.path || ''}
                onSelect={(p) => setSelectedArtifactFile(p)}
                darkSurface
              />
            </div>
          )}

          {currentCodeFile && (
            <div className={artifact.files.length > 1 ? 'md:col-span-8 min-w-0' : 'md:col-span-12 min-w-0'}>
              <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                <span className="text-sky-300 truncate">
                  {currentCodeFile.path} · {currentCodeFile.content.split('\n').length} qator
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadSingleFile(currentCodeFile)}
                    className="text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Yuklash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(currentCodeFile.content);
                      setCopiedPath(currentCodeFile.path);
                      setTimeout(() => setCopiedPath(null), 1600);
                    }}
                    className="text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedPath === currentCodeFile.path ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400">Nusxalandi</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Nusxalash</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <pre className="p-3.5 max-h-[380px] overflow-auto whitespace-pre leading-relaxed text-[12px]">
                {currentCodeFile.content}
              </pre>
            </div>
          )}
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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSplitTab, setMobileSplitTab] = useState<'chat' | 'canvas'>('chat');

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
  const [activeModel, setActiveModel] = useState<'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'>(
    'gemini-4-hydrogen'
  );
  const [projectFiles, setProjectFiles] = useState<ProjectFileItem[]>(() =>
    Array.isArray(initialArtifact?.files) && initialArtifact.files.length > 0
      ? initialArtifact.files
      : initialArtifact?.htmlCode
      ? [{ path: 'index.html', language: 'html', content: initialArtifact.htmlCode, isEntry: true }]
      : []
  );
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    () =>
      (Array.isArray(initialArtifact?.files) && initialArtifact.files[0]?.path) || 'index.html'
  );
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
    liveUrl?: string;
    livePath: string;
    prettyPath: string;
  } | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [copiedSlugUrl, setCopiedSlugUrl] = useState(false);
  const [canvasStatusMsg, setCanvasStatusMsg] = useState('');
  const [canvasError, setCanvasError] = useState('');
  const [canvasRefinePrompt, setCanvasRefinePrompt] = useState('');
  const [isRefiningCanvas, setIsRefiningCanvas] = useState(false);
  const [isBuildingProject, setIsBuildingProject] = useState(false);
  const [buildingFilePath, setBuildingFilePath] = useState<string | null>(null);
  const [completedFilePaths, setCompletedFilePaths] = useState<string[]>([]);
  const [plannedTotalFiles, setPlannedTotalFiles] = useState<number>(0);
  const [plannedPaths, setPlannedPaths] = useState<string[]>([]);
  const [currentBatchLabel, setCurrentBatchLabel] = useState<string>('');
  const [codeSearch, setCodeSearch] = useState<string>('');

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
  const chatStorageKey = useMemo(
    () => `${CHAT_STORAGE_KEY}_${currentUser?.id || 'guest'}`,
    [currentUser?.id]
  );

  const [messages, setMessages] = useState<ChatMessageItem[]>(() => {
    try {
      const saved = localStorage.getItem(
        `${CHAT_STORAGE_KEY}_${currentUser?.id || 'guest'}`
      );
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
  const [streamingWorkflowSteps, setStreamingWorkflowSteps] = useState<WorkflowStepItem[]>([]);
  const [typingMsgId, setTypingMsgId] = useState<string | null>(null);
  const [reasoningMode, setReasoningMode] = useState<'pro' | 'fast'>('fast');
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [expandedWorkflowMsgIds, setExpandedWorkflowMsgIds] = useState<Record<string, boolean>>({});
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);
  const [deletingConvId, setDeletingConvId] = useState<number | null>(null);
  const [chatAttachment, setChatAttachment] = useState<PendingAttachment | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatMessagesBoxRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(chatStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setMessages(parsed);
          return;
        }
      }
    } catch {}
    setMessages([]);
    setActiveConversationId(null);
  }, [chatStorageKey]);

  useEffect(() => {
    try {
      const lightCopy = messages.slice(-30).map((m) => ({
        ...m,
        attachmentPreviewUrl:
          m.attachmentPreviewUrl && m.attachmentPreviewUrl.length > 50000
            ? undefined
            : m.attachmentPreviewUrl,
      }));
      localStorage.setItem(chatStorageKey, JSON.stringify(lightCopy));
    } catch {}
  }, [messages, chatStorageKey]);

  useEffect(() => {
    if (initialPrompt) {
      setChatInput(initialPrompt);
      setSidebarSection('chat');
      onConsumeInitialPrompt?.();
      setTimeout(() => composerInputRef.current?.focus(), 100);
    }
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    if (!initialArtifact) return;
    const nextFiles: ProjectFileItem[] =
      Array.isArray(initialArtifact.files) && initialArtifact.files.length > 0
        ? initialArtifact.files
        : initialArtifact.htmlCode
        ? [{ path: 'index.html', language: 'html', content: initialArtifact.htmlCode, isEntry: true }]
        : [];
    if (nextFiles.length === 0) return;
    setActiveProjectKey(initialArtifact.id?.startsWith('art_') ? '' : initialArtifact.slug || '');
    setProjectTitle(initialArtifact.title || 'KITEST AI Loyiha');
    setProjectDesc(initialArtifact.description || '');
    setProjectType(initialArtifact.mode || 'website');
    setProjectFiles(nextFiles);
    setSelectedFilePath(nextFiles[0]?.path || 'index.html');
    const hasWeb = nextFiles.some(
      (f) => f.path.toLowerCase().endsWith('.html') || f.language.toLowerCase() === 'html'
    );
    setInspectorTab(hasWeb ? 'preview' : 'code');
    setCanvasOpen(true);
    setSidebarSection('chat');
  }, [initialArtifact]);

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
    if (!currentUser || currentUser.isIncognito) return;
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
    if (!currentUser || currentUser.isIncognito) return;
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
          d.messages.map((m: any) => {
            let parsedMeta: any = {};
            try {
              parsedMeta = typeof m.sourcesJson === 'string' ? JSON.parse(m.sourcesJson || '{}') : m.sourcesJson || {};
            } catch {}
            return {
              id: `m_${m.id}`,
              serverId: Number(m.id),
              role: m.role === 'user' ? 'user' : 'model',
              text: m.content,
              attachmentName: m.attachmentName || undefined,
              attachmentMime: m.attachmentMime || undefined,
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
        setSidebarSection('chat');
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

  const canvasHasWebEntry = useMemo(
    () => isWebRunnableProject(projectFiles),
    [projectFiles]
  );

  const canvasTestFiles = useMemo(
    () => extractTestFiles(projectFiles),
    [projectFiles]
  );

  const canvasLangMeta = useMemo(
    () => detectPrimaryLanguageAndCommands(projectFiles, projectType),
    [projectFiles, projectType]
  );

  const filteredCanvasFiles = useMemo(() => {
    const q = codeSearch.trim().toLowerCase();
    if (!q) return projectFiles;
    return projectFiles.filter((f) => f.path.toLowerCase().includes(q));
  }, [projectFiles, codeSearch]);

  const previewSrcDoc = useMemo(
    () => buildSandboxedDocument(projectFiles, projectTitle, projectType),
    [projectFiles, projectTitle, projectType]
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
    setProjectFiles(art.files.slice(0, 100));
    if (art.files[0]) setSelectedFilePath(art.files[0].path);
    setPlannedPaths([]);
    setPlannedTotalFiles(art.files.length);
    setCurrentBatchLabel('');
    setConsoleLogs([]);
    setRuntimeErrors([]);
    setPublishResult(null);
    setCanvasError('');
    setCanvasStatusMsg('');
    setInspectorTab('preview');
    setCanvasOpen(true);
    setSidebarCollapsed(true);
    setMobileSplitTab('canvas');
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
        const loadedFiles: ProjectFileItem[] = Array.isArray(data.files) ? data.files : [];
        if (loadedFiles.length > 0) {
          setProjectFiles(loadedFiles.slice(0, 100));
          setSelectedFilePath(loadedFiles[0].path);
        }
        setPlannedPaths([]);
        setPlannedTotalFiles(loadedFiles.length);
        setCurrentBatchLabel('');
        setProjectVersions(Array.isArray(data.versions) ? data.versions : []);
        setSidebarSection('chat');
        setInspectorTab('preview');
        setCanvasOpen(true);
        setSidebarCollapsed(true);
        setMobileSplitTab('canvas');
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
        const realUrl =
          data.brandUrl && /^https?:\/\//i.test(data.brandUrl)
            ? data.brandUrl
            : `${window.location.origin}/app/${encodeURIComponent(data.slug)}/`;
        const liveUrl =
          data.liveUrl && /^https?:\/\//i.test(data.liveUrl)
            ? data.liveUrl
            : `${window.location.origin}/live/${encodeURIComponent(data.slug)}`;
        setPublishResult({
          slug: data.slug,
          brandUrl: realUrl,
          liveUrl,
          livePath: data.livePath || `/live/${encodeURIComponent(data.slug)}`,
          prettyPath: data.prettyPath || `/app/${encodeURIComponent(data.slug)}/`,
        });
        setCustomSlugInput(data.slug);
        setCanvasStatusMsg(`Sayt internetga çiqarildi: ${realUrl}`);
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
            category: 'studio',
            dataBase64: String(reader.result || ''),
          }),
        });
        if (res.ok) void loadUploadedFiles();
      } catch {}
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Main ChatGPT / Gemini style send handler — runs tasks & generates artifacts right inside chat!
  const handleSendChat = async (customText?: string, options?: { isVoice?: boolean }): Promise<string> => {
    const q = (customText ?? chatInput).trim();
    if ((!q && !chatAttachment) || isStreaming) return '';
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
    setTypingMsgId(null);
    setStreamingStatus('KITESTAI ulanmoqda...');
    setStreamingWorkflowSteps([
      { id: 'connect', label: "So'rov yuborilmoqda", status: 'in_progress' },
    ]);

    const qLower = q.toLowerCase();
    const hasBuildVerb =
      /\b(yarat|yasa|yasab|qur|tuzib|yozib|ishlab|build|create|make|generate)\b/i.test(qLower);
    const hasProjectNoun =
      /\b(platforma|sayt|veb|web|o'yin|oyin|game|ilova|app|simulyator|simulyatsiya|dastur|kalkulyator|dashboard|portal|olam|dunyo|3d|python|react|typescript|c\+\+|java|kotlin|rust|golang|sql|html|tizim)\b/i.test(
        qLower
      );
    const isQuizOrMediaOnly =
      /\b(viktorina|quiz|kahoot|rasm|surat|musiqa|qo'shiq|video\s*kurs|darslik|kitob)\b/i.test(
        qLower
      ) && !/\b(platforma|sayt|veb|o'yin|oyin|game|ilova|simulyator|olam|dunyo|3d)\b/i.test(qLower);
    const optimisticBuildOpened = hasBuildVerb && hasProjectNoun && !isQuizOrMediaOnly;
    let receivedBuildEvents = false;
    if (optimisticBuildOpened) {
      setIsBuildingProject(true);
      setBuildingFilePath(null);
      setCompletedFilePaths([]);
      setPlannedTotalFiles(0);
      setPlannedPaths([]);
      setCurrentBatchLabel('');
      if (!canvasOpen || projectFiles.length === 0) {
        setProjectTitle(q.slice(0, 52));
        setProjectFiles([]);
      }
      setInspectorTab('code');
      setCanvasOpen(true);
      setSidebarCollapsed(true);
      setMobileSplitTab('canvas');
    }

    const controller = new AbortController();
    chatAbortRef.current = controller;
    let timedOut = false;
    let idleTimeoutId = 0;
    const armIdleWatchdog = () => {
      window.clearTimeout(idleTimeoutId);
      idleTimeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 180000);
    };
    const maxTotalTimeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 600000);
    armIdleWatchdog();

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
      const mediaArtifactsAcc: MediaArtifactItem[] = [];
      const workflowStepsAcc: WorkflowStepItem[] = [];
      const upsertWorkflowStep = (step: WorkflowStepItem) => {
        const idx = workflowStepsAcc.findIndex((s) => s.id === step.id);
        if (idx >= 0) workflowStepsAcc[idx] = step;
        else workflowStepsAcc.push(step);
        setStreamingWorkflowSteps([...workflowStepsAcc]);
      };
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
        return 'Internet aloqasi uzilgan. Xabaringiz oflayn navbatga saqlandi.';
      }

      const runStreamAttempt = async (attemptHeaders: Record<string, string>) => {
        const res = await fetch('/api/ai/chat-stream', {
          method: 'POST',
          headers: attemptHeaders,
          signal: controller.signal,
          body: JSON.stringify({
            conversationId: activeConversationId,
            message: q,
            useRag: true,
            allowAutoMemory,
            deepReasoning: options?.isVoice ? false : reasoningMode === 'pro',
            isVoice: Boolean(options?.isVoice),
            preferredModel:
              options?.isVoice || reasoningMode === 'fast'
                ? 'gemini-3.5-flash-lite'
                : activeModel && activeModel !== 'gemini-4-hydrogen'
                ? activeModel
                : 'gemini-helium',
            history: historyPayload,
            userName: currentUser?.name || "Foydalanuvchi",
            clientMutationId,
            activeWorkspace:
              canvasOpen && projectFiles.length > 0
                ? {
                    projectKey: activeProjectKey || undefined,
                    title: projectTitle,
                    projectType,
                    files: projectFiles,
                  }
                : undefined,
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
            if (done) {
              buf += decoder.decode();
              if (buf.trim()) buf += '\n\n';
            } else {
              armIdleWatchdog();
              buf += decoder.decode(value, { stream: true });
            }
            const blocks = buf.split('\n\n');
            buf = done ? '' : blocks.pop() || '';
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
                if (evt.type === 'workflow_step' && evt.step) {
                  upsertWorkflowStep({
                    id: String(evt.step.id || 'step'),
                    label: String(evt.step.label || 'Ishlanmoqda...'),
                    status: evt.step.status || 'in_progress',
                    detail: evt.step.detail ? String(evt.step.detail) : undefined,
                  });
                } else if (evt.type === 'status') {
                  setStreamingStatus(String(evt.text || 'KITESTAI ishlamoqda...'));
                } else if (evt.type === 'delta') {
                  acc += evt.text || '';
                  setStreamingText(acc);
                  setStreamingStatus('');
                } else if (evt.type === 'memory_updated') {
                  autoSavedMemCount += 1;
                  void loadMemories();
                  window.dispatchEvent(new Event('kitest:memories_changed'));
                } else if (evt.type === 'project_build_start') {
                  receivedBuildEvents = true;
                  setIsBuildingProject(true);
                  setBuildingFilePath(null);
                  setCompletedFilePaths([]);
                  setPlannedTotalFiles(0);
                  setPlannedPaths([]);
                  setCurrentBatchLabel('');
                  setProjectTitle(String(evt.title || 'Yangi Loyiha'));
                  setProjectType(String(evt.projectType || 'website'));
                  setProjectFiles([]);
                  setSelectedFilePath('');
                  setInspectorTab('code');
                  setCanvasOpen(true);
                  setSidebarCollapsed(true);
                  setMobileSplitTab('canvas');
                } else if (evt.type === 'project_blueprint') {
                  receivedBuildEvents = true;
                  const batchPaths: string[] = Array.isArray(evt.batches)
                    ? evt.batches.flatMap((b: any) =>
                        Array.isArray(b.files) ? b.files.map((f: any) => String(f.path || '')) : []
                      )
                    : [];
                  setPlannedTotalFiles(Number(evt.totalPlannedFiles || batchPaths.length || 0));
                  setPlannedPaths(batchPaths.filter(Boolean).slice(0, 100));
                  if (evt.title) setProjectTitle(String(evt.title));
                  if (evt.language) setProjectType(String(evt.language));
                  setInspectorTab('code');
                  setCanvasOpen(true);
                  setSidebarCollapsed(true);
                  setMobileSplitTab('canvas');
                } else if (evt.type === 'project_batch_start') {
                  receivedBuildEvents = true;
                  setCurrentBatchLabel(
                    `${Number(evt.batchIndex || 1)}/${Number(evt.totalBatches || 1)}: ${String(
                      evt.stageLabel || ''
                    )}`
                  );
                } else if (evt.type === 'project_file_writing' && evt.path) {
                  receivedBuildEvents = true;
                  setIsBuildingProject(true);
                  setBuildingFilePath(String(evt.path));
                  setInspectorTab('code');
                  setCanvasOpen(true);
                } else if (evt.type === 'project_file_progress' && evt.path) {
                  receivedBuildEvents = true;
                  const nextFile: ProjectFileItem = {
                    path: String(evt.path),
                    language: String(evt.language || 'text'),
                    content: String(evt.content || ''),
                    isEntry: Boolean(evt.isEntry),
                  };
                  if (Number(evt.totalPlanned) > 0) {
                    setPlannedTotalFiles(Number(evt.totalPlanned));
                  }
                  setIsBuildingProject(true);
                  setBuildingFilePath(null);
                  setCompletedFilePaths((prev) =>
                    prev.includes(nextFile.path) ? prev : [...prev, nextFile.path]
                  );
                  setProjectFiles((prev) => {
                    const idx = prev.findIndex((f) => f.path === nextFile.path);
                    if (idx >= 0) {
                      return prev.map((f, i) => (i === idx ? nextFile : f));
                    }
                    return [...prev, nextFile].slice(0, 100);
                  });
                  setSelectedFilePath(nextFile.path);
                  setInspectorTab('code');
                  setCanvasOpen(true);
                  setMobileSplitTab('canvas');
                } else if (evt.type === 'ui_action' && evt.action) {
                  const act = evt.action;
                  if (act.type === 'chat_artifact' && Array.isArray(act.files)) {
                    receivedBuildEvents = true;
                    setIsBuildingProject(false);
                    setBuildingFilePath(null);
                    setCurrentBatchLabel('');
                    chatArtifact = {
                      projectKey: act.projectKey,
                      title: String(act.title || 'Loyiha'),
                      projectType: String(act.projectType || 'website'),
                      summary: String(act.summary || ''),
                      files: act.files.slice(0, 100),
                    };
                    openArtifactInCanvas(chatArtifact);
                    void loadStudioProjects();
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
                  } else if (act.type === 'open_platform_test' && act.test) {
                    executedActions.push({
                      type: 'open_platform_test',
                      label: act.label,
                      raw: act,
                    });
                    window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: act }));
                  } else if (act.type === 'open_kitest_quiz') {
                    if (Array.isArray(act.questions)) {
                      quizArtifact = {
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
                      type: 'open_kitest_quiz',
                      label: act.label || 'KITEST QUIZ ochildi',
                      raw: act,
                    });
                    window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: act }));
                  } else if (
                    act.type === 'navigate' ||
                    act.type === 'open_blog_post' ||
                    act.type === 'open_3d_book' ||
                    act.type === 'open_video_course' ||
                    act.type === 'open_chat_room' ||
                    act.type === 'control_ui'
                  ) {
                    executedActions.push({
                      type: String(act.type),
                      label: act.label,
                      raw: act,
                    });
                    window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: act }));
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
                  if (executedActions.length === 0 && !chatArtifact && !quizArtifact && mediaArtifactsAcc.length === 0) {
                    throw new Error(evt.error || 'AI xatosi');
                  }
                }
              }
            }
          }
          if (acc.trim() || chatArtifact || quizArtifact || mediaArtifactsAcc.length > 0 || executedActions.length > 0) {
            if (!acc.trim() && executedActions.length > 0) {
              acc = executedActions.map((a) => a.label).filter(Boolean).join('\n') || "So'rovingiz bo'yicha amallar bajarildi!";
            }
            streamOk = true;
          }
        }
      };

      try {
        await runStreamAttempt(headers);
      } catch (streamErr: any) {
        if (streamErr?.name === 'AbortError' && !timedOut) throw streamErr;
      }

      if (!streamOk && !timedOut) {
        try {
          setStreamingStatus("Asosiy AI kanali qayta ulanmoqda...");
          const refreshedHeaders = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
          await runStreamAttempt(refreshedHeaders);
        } catch (retryErr: any) {
          if (retryErr?.name === 'AbortError' && !timedOut) throw retryErr;
        }
      }

      if (!streamOk) {
        setStreamingStatus('Zaxira kanal orqali javob tayyorlanmoqda...');
        const fallbackHeaders = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        const fallbackRes = await fetch('/api/ai/ask-gemini', {
          method: 'POST',
          headers: fallbackHeaders,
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

      // Auto-extract runnable HTML preview only when the response contains a full standalone HTML document
      if (!chatArtifact) {
        const extractedFiles = extractRunnableHtmlFromMarkdown(finalAnswerText);
        if (extractedFiles) {
          chatArtifact = {
            title: q.slice(0, 48) || 'Interaktiv Loyiha',
            projectType: 'website',
            summary: 'Chat javobidan jonli ishga tushirildi',
            files: extractedFiles,
          };
          openArtifactInCanvas(chatArtifact);
        }
      }

      if (nextConvId) setActiveConversationId(nextConvId);
      const newAiMsgId = `m_${Date.now()}`;
      setTypingMsgId(newAiMsgId);
      setMessages((p) => [
        ...p,
        {
          id: newAiMsgId,
          role: 'model',
          text: finalAnswerText,
          artifact: chatArtifact,
          quizArtifact,
          mediaArtifacts: mediaArtifactsAcc.length > 0 ? mediaArtifactsAcc : undefined,
          workflowSteps: workflowStepsAcc.length > 0 ? workflowStepsAcc : undefined,
          executedActions: executedActions.length > 0 ? executedActions : undefined,
          autoSavedMemoryCount: autoSavedMemCount > 0 ? autoSavedMemCount : undefined,
          confirmedSaved,
          retrievedCount: retrievedCount > 0 ? retrievedCount : undefined,
          timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      void loadConversations();
      return finalAnswerText;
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
            retryPrompt: q,
            text: `${err?.message || 'AI javob berishda xatolik.'}${
              queued ? ' (Xabaringiz oflayn navbatga saqlandi.)' : ''
            }`,
            timestamp: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return `Xatolik yuz berdi: ${err?.message || 'AI javob berishda xatolik.'}`;
      }
      return '';
    } finally {
      window.clearTimeout(idleTimeoutId);
      window.clearTimeout(maxTotalTimeoutId);
      setIsStreaming(false);
      setStreamingText('');
      setStreamingStatus('');
      setStreamingWorkflowSteps([]);
      setIsBuildingProject(false);
      setBuildingFilePath(null);
      if (optimisticBuildOpened && !receivedBuildEvents) {
        setProjectFiles((prev) => {
          if (prev.length === 0) setCanvasOpen(false);
          return prev;
        });
      }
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
    setMobileMenuOpen(false);
    setMobileSplitTab('chat');
    setTimeout(() => composerInputRef.current?.focus(), 80);
  };

  const handleDeleteConversation = async (convId: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!currentUser || currentUser.isIncognito) return;
    setDeletingConvId(convId);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/ai/conversations/${convId}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (activeConversationId === convId) {
          setActiveConversationId(null);
          setMessages([]);
        }
      }
    } catch {}
    setDeletingConvId(null);
  };

  // Clean inline markdown + multi-language code block renderer
  const renderMessageMarkdown = (raw: string, msgKey = 'msg') => {
    const parts = raw.split(/(```[\s\S]*?```)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        const lines = part.slice(3, -3).split('\n');
        const lang = (lines[0] || '').trim() || 'code';
        const codeBody = lines.slice(1).join('\n');
        const lineCount = codeBody ? codeBody.split('\n').length : 0;
        const codeKey = `${msgKey}_code_${idx}`;
        const canRunHtml =
          lang.toLowerCase() === 'html' &&
          codeBody.trim().length > 180 &&
          (/<!doctype\s+html/i.test(codeBody) || /<html[\s>]/i.test(codeBody));
        return (
          <div
            key={idx}
            className="my-2.5 rounded-xl overflow-hidden border border-slate-700/70 bg-slate-950 text-slate-100 text-xs"
          >
            <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
              <span className="font-mono text-sky-300 text-[11px] tabular-nums">
                {lang} · {lineCount} qator
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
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
                  onClick={() => {
                    const ext = getLangFileExtension(lang);
                    const blob = new Blob([codeBody], { type: 'text/plain;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `kitest_code.${ext}`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                  title="Fayl sifatida yuklab olish"
                >
                  <Download className="w-3 h-3" />
                  <span className="hidden sm:inline">Yuklash</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(codeBody);
                    setCopiedCodeKey(codeKey);
                    setTimeout(() => setCopiedCodeKey(null), 1600);
                  }}
                  className="text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedCodeKey === codeKey ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Nusxalandi</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Nusxalash</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <pre className="p-3.5 overflow-x-auto font-mono text-[12px] leading-relaxed whitespace-pre">
              {codeBody}
            </pre>
          </div>
        );
      }

      // Render formatted lines with headings, numbered lists, bold & inline code
      const lines = part.split('\n');
      return (
        <div key={idx} className="space-y-1.5 leading-relaxed">
          {lines.map((line, lIdx) => {
            if (!line.trim()) return <div key={lIdx} className="h-1" />;
            const isBullet = /^\s*[-*•]\s+/.test(line);
            const numMatch = /^\s*(\d+)\.\s+(.*)$/.exec(line);
            const cleanLine = isBullet
              ? line.replace(/^\s*[-*•]\s+/, '')
              : numMatch
              ? numMatch[2]
              : line;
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

            if (line.startsWith('#### ') || line.startsWith('### ') || line.startsWith('## ')) {
              const titleText = line.replace(/^#{2,4}\s+/, '');
              return (
                <h4 key={lIdx} className="font-extrabold text-sm pt-1.5">
                  {titleText}
                </h4>
              );
            }
            if (numMatch) {
              return (
                <div key={lIdx} className="flex items-start gap-2 pl-1">
                  <span className="text-[#4f5bff] dark:text-indigo-400 font-bold tabular-nums shrink-0">
                    {numMatch[1]}.
                  </span>
                  <span>{formattedTokens}</span>
                </div>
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
    { id: 'chat', label: 'Suhbat', icon: MessageSquare },
    { id: 'projects', label: 'Loyihalar & Canvas', icon: FolderOpen },
    { id: 'tasks_tests', label: 'Testlar & Quiz', icon: ClipboardCheck },
    { id: 'memory', label: 'AI Xotira', icon: Brain },
    { id: 'settings', label: 'Sozlamalar', icon: Settings },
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

  const hasCanvasProject = projectFiles.length > 0;

  return (
    <div
      className={`rounded-2xl border overflow-hidden flex flex-col h-[calc(100dvh-7.5rem)] min-h-[540px] shadow-sm ${shellBg}`}
    >
      {/* Clean Single Studio Top Bar (no duplicate Profile/History clutter) */}
      <header
        className={`h-12 px-3 sm:px-5 border-b flex items-center justify-between gap-3 shrink-0 ${
          isDark ? 'bg-[#0f1629] border-slate-800' : 'bg-white border-slate-200/80'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="Suhbatlar va bo'limlar"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="hidden lg:inline-flex p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-slate-600 dark:text-slate-300"
            title={sidebarCollapsed ? "Yon panelni ochish" : "Yon panelni yig'ish"}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            className="flex items-center gap-2 cursor-pointer shrink-0"
          >
            <KitestAiEmblemMark size={22} />
            <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              KITEST AI Studio
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasCanvasProject && sidebarSection === 'chat' && (
            <button
              type="button"
              onClick={() => {
                const next = !canvasOpen;
                setCanvasOpen(next);
                if (next) {
                  setSidebarCollapsed(true);
                  setMobileSplitTab('canvas');
                }
              }}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                canvasOpen
                  ? 'bg-[#4f5bff] text-white'
                  : isDark
                  ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{canvasOpen ? 'Canvas ochiq' : 'Canvas'}</span>
            </button>
          )}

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
        </div>
      </header>

      {/* Main Body */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px]"
          />
        )}

        {/* LEFT SIDEBAR: Yangi suhbat + 5 Navigation Items + Persistent History */}
        <aside
          className={`${
            mobileMenuOpen
              ? 'flex absolute inset-y-0 left-0 z-40 shadow-2xl w-64'
              : sidebarCollapsed
              ? 'hidden'
              : 'hidden lg:flex w-60'
          } flex-col border-r p-3 gap-3 shrink-0 min-h-0 ${sidebarBg}`}
        >
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full px-3.5 py-2 rounded-xl bg-[#4f5bff] hover:bg-[#3f4ae8] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Yangi suhbat</span>
          </button>

          <nav className="space-y-0.5 shrink-0">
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
                  className={`w-full px-3 py-2 rounded-xl text-[12.5px] flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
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
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Persistent Scrollable Conversation History */}
          <div className="flex-1 min-h-0 flex flex-col border-t border-slate-200/80 dark:border-slate-800 pt-2.5">
            <div className="px-2 pb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-400 dark:text-slate-500 shrink-0">
              <span>Suhbatlar tarixi</span>
              <span className="tabular-nums">{conversations.length}</span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-0.5 pr-0.5">
              {!currentUser || currentUser.isIncognito ? (
                <p className="px-2 py-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Suhbatlar tarixini bulutda saqlash uchun tizimga kiring.
                </p>
              ) : conversations.length === 0 ? (
                <p className="px-2 py-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Hali saqlangan suhbatlar yo&apos;q.
                </p>
              ) : (
                conversations.map((c) => {
                  const isActiveConv = activeConversationId === c.id && sidebarSection === 'chat';
                  return (
                    <div
                      key={c.id}
                      className={`group flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs transition-colors ${
                        isActiveConv
                          ? 'bg-[#e9ecff] dark:bg-indigo-950/80 text-[#434ce6] dark:text-indigo-200 font-bold'
                          : isDark
                          ? 'text-slate-300 hover:bg-slate-800/70'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void loadConversationMessages(c.id);
                          setMobileMenuOpen(false);
                        }}
                        className="flex-1 min-w-0 text-left truncate cursor-pointer py-0.5"
                        title={c.title}
                      >
                        {c.title}
                      </button>
                      <button
                        type="button"
                        disabled={deletingConvId === c.id}
                        onClick={(e) => void handleDeleteConversation(c.id, e)}
                        title="Suhbatni o'chirish"
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* CENTER WORKSPACE */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative">
          {/* Mobile / Tablet Split Switcher when Canvas is Open */}
          {canvasOpen && sidebarSection === 'chat' && hasCanvasProject && (
            <div
              className={`lg:hidden px-3 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${
                isDark ? 'bg-[#0f1629] border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div
                className={`inline-flex p-0.5 rounded-xl border text-xs font-bold ${
                  isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setMobileSplitTab('chat')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    mobileSplitTab === 'chat'
                      ? 'bg-[#4f5bff] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Suhbat
                </button>
                <button
                  type="button"
                  onClick={() => setMobileSplitTab('canvas')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    mobileSplitTab === 'canvas'
                      ? 'bg-[#4f5bff] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Canvas · {projectFiles.length} fayl
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCanvasOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                title="Canvasni yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden relative">
            {/* 1. PRIMARY CHATGPT / GEMINI STYLE CONVERSATIONAL VIEW */}
            {sidebarSection === 'chat' && (
              <section
                className={`flex-1 flex-col min-w-0 min-h-0 relative overflow-hidden ${
                  canvasOpen && hasCanvasProject && mobileSplitTab === 'canvas'
                    ? 'hidden lg:flex'
                    : 'flex'
                }`}
              >
                {/* Soft ambient backdrop */}
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 top-0 h-48 ${
                    isDark
                      ? 'bg-gradient-to-b from-indigo-950/25 via-transparent to-transparent'
                      : 'bg-gradient-to-b from-[#f1f3ff] via-[#f8f9ff]/40 to-transparent'
                  }`}
                />

                {/* Compact active chat subbar when messages exist */}
                {(messages.length > 0 || isStreaming) && (
                  <div
                    className={`px-4 sm:px-6 py-2 border-b flex items-center justify-between gap-3 shrink-0 relative z-10 ${
                      isDark ? 'border-slate-800/80 bg-[#0b1020]/80' : 'border-slate-200/70 bg-white/80'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2 text-xs">
                      <MessageSquare className="w-3.5 h-3.5 text-[#4f5bff] shrink-0" />
                      <span className="font-bold truncate text-slate-800 dark:text-slate-100">
                        {conversations.find((c) => c.id === activeConversationId)?.title ||
                          messages.find((m) => m.role === 'user')?.text.slice(0, 48) ||
                          'Yangi suhbat'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {typeof window !== 'undefined' &&
                        localStorage.getItem('kitest_new_year_mode') !== 'false' && (
                          <span className="hidden sm:inline text-emerald-600 dark:text-emerald-300 font-semibold">
                            {isStreaming ? '✨ Ilhomlanib yozmoqda...' : '🎄 Yangi yil kayfiyati'}
                          </span>
                        )}
                      <span>{reasoningMode === 'pro' ? 'Çuqur Pro' : 'Tezkor rejim'}</span>
                    </div>
                  </div>
                )}

                {/* Scrollable Feed */}
                <div
                  ref={chatMessagesBoxRef}
                  className="flex-1 min-h-0 overflow-y-auto relative z-10"
                >
                  <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-8 space-y-6">
                    {/* Clean Focused Welcome Hero — shown when starting a fresh conversation */}
                    {messages.length === 0 && !isStreaming && (
                      <div className="text-center space-y-4 pt-6 sm:pt-10">
                        <div className="inline-flex items-center justify-center gap-2.5">
                          <KitestAnimatedRibbonEmblem size={42} loop={false} />
                          <span className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
                            KITEST AI
                          </span>
                        </div>

                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                          Salom, {firstName}! Bugun nimani yaratamiz? ✨
                        </h1>

                        {typeof window !== 'undefined' &&
                          localStorage.getItem('kitest_new_year_mode') !== 'false' && (
                            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/12 via-sky-500/12 to-rose-500/12 border border-emerald-400/30 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              <span>🎄</span>
                              <span>Yangi yilingiz muborak bölsin! Bayram şukuhi bilan ijod qilaylik! ❄️✨</span>
                            </div>
                          )}

                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
                          Veb-ilova, 3D öyin, köp faylli dastur yoki platformada test va viktorina
                          tuziş uşun sörovingizni yozing.
                        </p>

                        {/* 4 Balanced, High-Reliability Action Cards */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 text-left max-w-2xl mx-auto">
                          <button
                            type="button"
                            onClick={() =>
                              void handleSendChat(
                                "Three.js bilan kunduzi-kechasi almashadigan, daraxtlari, suvi, qushlari va boshqariladigan qahramoni bor 3D Jonli Olam o'yinini yarat!"
                              )
                            }
                            className={`p-4 rounded-2xl border transition-all hover:-translate-y-0.5 cursor-pointer flex items-start gap-3 ${cardBg} hover:border-sky-500`}
                          >
                            <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                              <Gamepad2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                                3D Jonli Olam Studio
                              </div>
                              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                Three.js PBR materiallar, yorug&apos;lik, ekotizim va WebAudio ovozli 3D dunyo
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void handleSendChat(
                                "Menga zamonaviy ta'lim platformasi va statistik panelini ko'p faylli arxitekturada testlari bilan yaratib yon oynada ko'rsat!"
                              )
                            }
                            className={`p-4 rounded-2xl border transition-all hover:-translate-y-0.5 cursor-pointer flex items-start gap-3 ${cardBg} hover:border-[#4f5bff]`}
                          >
                            <div className="w-9 h-9 rounded-xl bg-[#eef0ff] dark:bg-indigo-950/70 text-[#4f5bff] dark:text-indigo-300 flex items-center justify-center shrink-0">
                              <Code2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                                100 Faylgacha Platforma
                              </div>
                              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                Bosqichma-bosqich arxitektura, ko&apos;p papkali kod va jonli Preview
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void handleSendChat(
                                "Python tilida FastAPI asosidagi talabalar reytingi loyihasini Clean Architecture va pytest testlari bilan ko'p faylli qilib yozib ber."
                              )
                            }
                            className={`p-4 rounded-2xl border transition-all hover:-translate-y-0.5 cursor-pointer flex items-start gap-3 ${cardBg} hover:border-amber-500`}
                          >
                            <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                              <FileCode2 className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                                Python / C++ / Rust + Testlar
                              </div>
                              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                Barcha tillarda modulli arxitektura, avtomatik testlar va ZIP yuklash
                              </p>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void handleSendChat(
                                "Testlar bo'limiga kirib Matematika fanidan 5 ta savolli test yaratib ber!"
                              )
                            }
                            className={`p-4 rounded-2xl border transition-all hover:-translate-y-0.5 cursor-pointer flex items-start gap-3 ${cardBg} hover:border-emerald-500`}
                          >
                            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                              <CheckSquare className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                                Test &amp; KITEST QUIZ
                              </div>
                              <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                Test Yaratish bo&apos;limiga kirib ko&apos;z oldingizda test va viktorina tuzish
                              </p>
                            </div>
                          </button>
                        </div>
                      </div>
                    )}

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
                            size="lg"
                            variant="plain"
                            surface={isDark ? 'dark' : 'light'}
                            className="mt-0.5"
                          />
                          <div className="flex-1 min-w-0 max-w-[92%] space-y-3">
                            {/* Collapsible Workflow Process Summary */}
                            {m.workflowSteps && m.workflowSteps.length > 0 && (
                              <div
                                className={`rounded-xl border text-xs overflow-hidden ${
                                  isDark
                                    ? 'bg-slate-900/70 border-slate-800 text-slate-300'
                                    : 'bg-slate-50 border-slate-200/80 text-slate-700'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedWorkflowMsgIds((prev) => ({
                                      ...prev,
                                      [m.id]: !prev[m.id],
                                    }))
                                  }
                                  className="w-full px-3 py-2 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-100/60 dark:hover:bg-slate-800/40"
                                >
                                  <span className="inline-flex items-center gap-1.5 font-semibold">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                    <span>Ishlash jarayoni · {m.workflowSteps.length} bosqich</span>
                                  </span>
                                  {expandedWorkflowMsgIds[m.id] ? (
                                    <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                                  )}
                                </button>
                                {expandedWorkflowMsgIds[m.id] && (
                                  <div className="px-3 pb-2.5 pt-1 border-t border-slate-200/60 dark:border-slate-800 space-y-1.5">
                                    {m.workflowSteps.map((st) => (
                                      <div key={st.id} className="flex items-start gap-2 text-[11px]">
                                        <CheckCircle2
                                          className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                                            st.status === 'error'
                                              ? 'text-rose-500'
                                              : 'text-emerald-500'
                                          }`}
                                        />
                                        <div className="min-w-0">
                                          <div className="font-medium">{st.label}</div>
                                          {st.detail && (
                                            <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                              {st.detail}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

                            <div
                              className={`rounded-2xl rounded-tl-sm px-4 sm:px-5 py-3.5 border text-sm ${
                                m.isError
                                  ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                                  : isDark
                                  ? 'bg-slate-800/85 border-slate-700/80 text-slate-100'
                                  : 'bg-[#f4f5f8] border-slate-200/80 text-slate-800'
                              }`}
                            >
                              {m.id === typingMsgId && !m.isError ? (
                                <PencilRevealBlock
                                  text={m.text}
                                  active={true}
                                  renderContent={(vis) => renderMessageMarkdown(vis, m.id)}
                                  onComplete={() => setTypingMsgId((cur) => (cur === m.id ? null : cur))}
                                />
                              ) : (
                                renderMessageMarkdown(m.text, m.id)
                              )}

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

                                  {m.isError && m.retryPrompt && (
                                    <button
                                      type="button"
                                      disabled={isStreaming}
                                      onClick={() => void handleSendChat(m.retryPrompt)}
                                      className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-300 font-bold hover:underline cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Qayta urinish</span>
                                    </button>
                                  )}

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

                            {/* IN-CHAT GENERATED MEDIA ARTIFACTS (IMAGE / VIDEO SCENE / VIDEO / MUSIC) */}
                            {m.mediaArtifacts && m.mediaArtifacts.length > 0 && (
                              <div className="space-y-3">
                                {m.mediaArtifacts.map((med, medIdx) =>
                                  med.mediaType === 'video_scene' ? (
                                    <KitestVideoScenePlayer
                                      key={`${m.id}_med_${medIdx}`}
                                      title={med.title}
                                      url={med.url}
                                      htmlCode={med.htmlCode}
                                      aspectRatio={med.aspectRatio}
                                      durationSec={med.durationSec}
                                    />
                                  ) : (
                                    <div
                                      key={`${m.id}_med_${medIdx}`}
                                      className={`rounded-2xl border overflow-hidden ${cardBg}`}
                                    >
                                      <div className="px-3.5 py-2 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                                        <span className="font-bold inline-flex items-center gap-1.5 truncate">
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
                                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                                        >
                                          <Download className="w-3 h-3" />
                                          <span>Yuklab olish</span>
                                        </a>
                                      </div>
                                      <div className="p-3 bg-black/5 dark:bg-black/25 flex flex-col items-center justify-center gap-2">
                                        {med.mediaType === 'image' && (
                                          <img
                                            src={med.url}
                                            alt={med.title}
                                            className="max-h-96 w-auto rounded-xl object-contain shadow-sm"
                                          />
                                        )}
                                        {med.mediaType === 'video' && (
                                          <video
                                            src={med.url}
                                            controls
                                            playsInline
                                            className="w-full max-h-96 rounded-xl bg-black"
                                          />
                                        )}
                                        {med.mediaType === 'music' && (
                                          <div className="w-full space-y-2">
                                            <audio src={med.url} controls className="w-full" />
                                            {med.lyrics && (
                                              <div className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-wrap p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                                                {med.lyrics}
                                              </div>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  )
                                )}
                              </div>
                            )}

                            {/* IN-CHAT MULTI-FILE CODE / LIVE PREVIEW ARTIFACT CARD */}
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

                    {/* Live Workflow Steps + Instant AI Response */}
                    {(isStreaming || streamingText) && (
                      <div className="flex items-start gap-2.5">
                        <AiQuillWritingIndicator
                          statusText={streamingStatus || 'KITESTAI tayyorlamoqda...'}
                          showSantaHat={typeof window === 'undefined' || localStorage.getItem('kitest_new_year_mode') !== 'false'}
                          isWritingText={Boolean(streamingText)}
                        />
                        <div className="flex-1 min-w-0 max-w-[92%] space-y-2.5">
                          {streamingWorkflowSteps.length > 0 && !streamingText && (
                            <div
                              className={`rounded-xl border px-3.5 py-2.5 space-y-1.5 text-xs ${
                                isDark
                                  ? 'bg-slate-900/80 border-slate-700/80 text-slate-200'
                                  : 'bg-[#f6f7ff] border-indigo-200/80 text-slate-800'
                              }`}
                            >
                              <div className="space-y-1 pt-0.5">
                                {streamingWorkflowSteps.slice(-3).map((st) => (
                                  <div key={st.id} className="flex items-start gap-2 text-[11.5px]">
                                    {st.status === 'done' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                                    ) : st.status === 'error' ? (
                                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500 mt-0.5 shrink-0" />
                                    ) : (
                                      <Loader2 className="w-3.5 h-3.5 text-[#4f5bff] animate-spin mt-0.5 shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <span>{st.label}</span>
                                      {st.detail && (
                                        <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                          {st.detail}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {streamingText && (
                            <motion.div
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.14 }}
                              className={`rounded-2xl rounded-tl-sm px-4 sm:px-5 py-3.5 border text-sm ${
                                isDark
                                  ? 'bg-slate-800/85 border-slate-700 text-slate-100'
                                  : 'bg-[#f4f5f8] border-slate-200/80 text-slate-800'
                              }`}
                            >
                              <PencilRevealBlock
                                text={streamingText}
                                active={true}
                                renderContent={(vis) => renderMessageMarkdown(vis, 'streaming')}
                              />
                            </motion.div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Bottom Composer */}
              <div
                className={`shrink-0 px-4 sm:px-6 pb-4 pt-2 relative z-10 ${
                  isDark ? 'bg-[#0b1020]/95' : 'bg-white/95'
                }`}
              >
                <div className="max-w-3xl mx-auto space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {chatAttachment ? (
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-[#eef0ff] dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-[#434ce6] dark:text-indigo-200">
                        <Paperclip className="w-3.5 h-3.5" />
                        <span className="truncate max-w-[220px]">{chatAttachment.name}</span>
                        <button
                          type="button"
                          onClick={() => setChatAttachment(null)}
                          className="hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 flex-wrap">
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
                    )}

                    {/* Reasoning & Coding Depth Switcher */}
                    <div
                      className={`inline-flex items-center p-0.5 rounded-xl border text-[11px] font-semibold ${
                        isDark ? 'bg-slate-900 border-slate-700' : 'bg-slate-100/80 border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setReasoningMode('pro')}
                        className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
                          reasoningMode === 'pro'
                            ? 'bg-[#4f5bff] text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Çuqur Pro
                      </button>
                      <button
                        type="button"
                        onClick={() => setReasoningMode('fast')}
                        className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
                          reasoningMode === 'fast'
                            ? 'bg-[#4f5bff] text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Tezkor
                      </button>
                    </div>
                  </div>

                  <WinterFrostComposer
                    isFrozen={!chatInput.trim() && !isStreaming}
                    enabled={typeof window === 'undefined' || localStorage.getItem('kitest_new_year_mode') !== 'false'}
                  >
                  <div
                    className={`kitest-rainbow-composer ${
                      messages.some((m) => m.role === 'user') || isStreaming ? 'is-quiet' : ''
                    }`}
                  >
                    <div
                      className={`rounded-[0.98rem] px-3 py-2 flex items-end gap-2 ${
                        isDark ? 'bg-slate-950 text-white' : 'bg-white text-slate-900'
                      }`}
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
                        e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendChat();
                        }
                      }}
                      placeholder="Istalgan til (Python, C++, TS, Web) yoki savol yozing..."
                      className="flex-1 py-2 bg-transparent text-sm focus:outline-none resize-none max-h-[140px] leading-relaxed"
                    />

                    <button
                      type="button"
                      onClick={() => setVoiceModalOpen(true)}
                      className="w-10 h-10 rounded-full bg-slate-950 dark:bg-white text-white dark:text-slate-950 hover:opacity-90 flex items-center justify-center shrink-0 cursor-pointer transition-opacity"
                      title="Jonli ovozli suhbat oynasini oçiş"
                    >
                      <AudioLines className="w-4 h-4" />
                    </button>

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
                  </WinterFrostComposer>
                </div>
              </div>
            </section>
          )}

          {/* SLIDE-IN CANVAS EDITOR & LIVE INSPECTOR (responsive: full tab on <lg, 56% split on lg+) */}
          {canvasOpen && sidebarSection === 'chat' && (projectFiles.length > 0 || isBuildingProject) && (
            <motion.aside
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className={`${
                mobileSplitTab === 'canvas' ? 'flex w-full' : 'hidden lg:flex'
              } lg:w-[56%] border-l flex-col min-h-0 overflow-hidden z-20 ${
                isDark ? 'bg-[#0f1629] border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.('home')}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    title="Bosh sahifa (Home)"
                  >
                    <Home className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="text"
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    aria-label="Loyiha nomi"
                    placeholder="Loyiha nomi..."
                    className={`min-w-0 flex-1 max-w-[200px] px-2.5 py-1 rounded-lg border text-xs font-extrabold ${inputCls}`}
                  />
                  <div className="flex items-center gap-1 shrink-0">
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

                <div className="flex flex-wrap items-center gap-1.5">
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
                    title="GitHubga yuklash"
                  >
                    <Github className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">GitHub</span>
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
                      { id: 'preview', label: canvasHasWebEntry ? 'Preview' : 'Workbench', icon: Eye },
                      { id: 'code', label: `Kod (${projectFiles.length})`, icon: Code2 },
                      { id: 'tests', label: `Testlar (${canvasTestFiles.length})`, icon: FlaskConical },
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
                            ? t.id === 'tests'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#4f5bff] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {inspectorTab === 'preview' && canvasHasWebEntry && (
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
                      <a
                        href={publishResult.liveUrl || publishResult.brandUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono underline truncate text-[#4f5bff] dark:text-sky-300"
                      >
                        {publishResult.brandUrl}
                      </a>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              publishResult.brandUrl || `${window.location.origin}${publishResult.prettyPath}`
                            );
                            setCopiedSlugUrl(true);
                            setTimeout(() => setCopiedSlugUrl(false), 1800);
                          }}
                          className="px-2 py-1 rounded bg-slate-800 text-white font-semibold cursor-pointer"
                        >
                          {copiedSlugUrl ? 'Nusxalandi' : 'Havola'}
                        </button>
                        <a
                          href={publishResult.liveUrl || `/live/${encodeURIComponent(publishResult.slug)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded bg-emerald-600 text-white font-semibold"
                        >
                          Live Sayt
                        </a>
                        {onOpenPublishedApp && (
                          <button
                            type="button"
                            onClick={() => onOpenPublishedApp(publishResult.slug)}
                            className="px-2 py-1 rounded bg-[#4f5bff] text-white font-semibold cursor-pointer"
                          >
                            Oçiş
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
                        previewViewport === 'mobile' && canvasHasWebEntry
                          ? 'w-[375px]'
                          : previewViewport === 'tablet' && canvasHasWebEntry
                          ? 'w-[768px]'
                          : 'w-full'
                      }`}
                    />
                  </div>
                )}

                {inspectorTab === 'code' && (
                  <div className="flex-1 flex flex-col gap-2.5 min-h-[380px]">
                    {isBuildingProject && (
                      <div className="px-3 py-2 rounded-xl bg-[#4f5bff]/10 border border-[#4f5bff]/25 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-bold text-[#4f5bff] dark:text-sky-300 min-w-0">
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span className="truncate">
                              {buildingFilePath
                                ? `Yozilmoqda: ${buildingFilePath}`
                                : currentBatchLabel
                                ? currentBatchLabel
                                : projectFiles.length === 0
                                ? 'Arxitektura va modullar rejalashtirilmoqda...'
                                : 'Keyingi modul yozilmoqda...'}
                            </span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-300 shrink-0">
                            {projectFiles.length}
                            {plannedTotalFiles > 0 ? ` / ${plannedTotalFiles}` : ''} fayl
                          </span>
                        </div>
                        {plannedTotalFiles > 0 && (
                          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-[#4f5bff] transition-all duration-300"
                              style={{
                                width: `${Math.min(
                                  100,
                                  Math.round((projectFiles.length / plannedTotalFiles) * 100)
                                )}%`,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    )}
                    {projectFiles.length === 0 && plannedPaths.length === 0 && isBuildingProject ? (
                      <div className={`flex-1 rounded-xl border p-6 flex flex-col items-center justify-center text-center space-y-3 ${cardBg}`}>
                        <Loader2 className="w-8 h-8 animate-spin text-[#4f5bff]" />
                        <div className="text-sm font-bold">
                          Bosqichma-bosqich arxitektura tuzilmoqda
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                          Birinchi modul yozilishi bilan papkalar daraxti va kod shu oynada ko&apos;z oldingizda yig&apos;iladi.
                        </p>
                      </div>
                    ) : (
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 min-h-[380px]">
                        <div className={`md:col-span-4 rounded-xl border p-2 flex flex-col gap-1.5 overflow-y-auto max-h-[520px] ${cardBg}`}>
                          <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-800">
                            <span className="text-xs font-bold tabular-nums">
                              Papkalar ({projectFiles.length}
                              {plannedPaths.length > projectFiles.length ? `/${plannedPaths.length}` : ''}
                              )
                            </span>
                            <button
                              type="button"
                              onClick={() => setIsAddingFile(!isAddingFile)}
                              className="p-1 rounded hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer"
                              title="Yangi fayl yoki papka/fayl qo'shish"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={codeSearch}
                            onChange={(e) => setCodeSearch(e.target.value)}
                            placeholder="Fayl qidirish..."
                            className={`w-full px-2 py-1 rounded border text-[11px] font-mono ${inputCls}`}
                          />
                          {isAddingFile && (
                            <div className="flex gap-1 my-1">
                              <input
                                type="text"
                                value={newFileName}
                                onChange={(e) => setNewFileName(e.target.value)}
                                placeholder="src/components/Card.js"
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
                          <ProjectFolderTree
                            files={filteredCanvasFiles}
                            plannedPaths={codeSearch ? [] : plannedPaths}
                            selectedPath={activeFile?.path || ''}
                            onSelect={(p) => setSelectedFilePath(p)}
                            buildingPath={buildingFilePath}
                            completedPaths={completedFilePaths}
                          />
                        </div>
                        <div className="md:col-span-8 flex flex-col gap-2">
                          <div className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-900 text-[11px] font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between">
                            <span className="truncate">{activeFile?.path || ''}</span>
                            <span className="tabular-nums opacity-75">
                              {String(activeFile?.content || '').split('\n').length} qator
                            </span>
                          </div>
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
                  </div>
                )}

                {inspectorTab === 'tests' && (
                  <div className={`flex-1 rounded-xl border p-4 space-y-3 overflow-y-auto ${cardBg}`}>
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          {canvasLangMeta.languageLabel} · {canvasTestFiles.length} ta avtomatik test fayli
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-300 mt-0.5">
                          $ {canvasLangMeta.testCmd}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(canvasLangMeta.testCmd)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        Buyruqni nusxalash
                      </button>
                    </div>

                    {canvasTestFiles.length === 0 ? (
                      <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
                        Hozircha test fayli topilmadi. Pastdagi o&apos;zgartirish maydoniga &ldquo;Avtomatik testlar qo&apos;sh&rdquo; deb yozing.
                      </div>
                    ) : (
                      canvasTestFiles.map((tf) => (
                        <div
                          key={tf.path}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                        >
                          <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-mono">
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold truncate">
                              {tf.path}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedFilePath(tf.path);
                                setInspectorTab('code');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#4f5bff] text-white font-sans text-[11px] font-bold cursor-pointer"
                            >
                              Kodni tahrirlash
                            </button>
                          </div>
                          <pre className="p-3 max-h-52 overflow-auto text-[11.5px] font-mono whitespace-pre bg-slate-950 text-slate-200">
                            {tf.content}
                          </pre>
                        </div>
                      ))
                    )}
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
                      <div className="text-xs font-bold">
                        Naşr manzili ({typeof window !== 'undefined' ? `${window.location.origin}/app/nomi/` : '/app/nomi/'})
                      </div>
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
            </motion.aside>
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
                    <h3 className="text-sm font-extrabold">KITESTAI Orqali Test Yaratish</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      KITESTAI yordamchisi Test Yaratish bo&apos;limiga kirib ko&apos;z oldingizda savollarni tuzib Testlar bo&apos;limiga saqlaydi.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleSendChat(
                          "Testlar bo'limiga kirib Informatika va Matematika fanidan 5 ta savolli test yaratib ber!"
                        )
                      }
                      className="px-4 py-2 rounded-xl bg-[#4f5bff] text-white text-xs font-bold cursor-pointer"
                    >
                      Testlar Bo&apos;limida Test Yaratish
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
                      {onOpenCertificatesStore && (
                        <button
                          type="button"
                          onClick={onOpenCertificatesStore}
                          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5 text-amber-500" />
                          <span>Sertifikatlar</span>
                        </button>
                      )}
                    </div>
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
                    <h3 className="text-sm font-bold">Naşr qilingan ilovalar ({showcaseApps.length})</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {showcaseApps.map((app) => {
                        const liveHref = `${typeof window !== 'undefined' ? window.location.origin : ''}/app/${encodeURIComponent(app.slug)}/`;
                        return (
                        <div key={app.slug} className={`p-4 rounded-2xl border space-y-2 ${cardBg}`}>
                          <a
                            href={`/live/${encodeURIComponent(app.slug)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block text-[11px] font-mono text-[#4f5bff] hover:underline truncate"
                          >
                            {liveHref}
                          </a>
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
                                Oçiş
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
                        );
                      })}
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

          {/* 5. SETTINGS & GUIDE SECTION */}
          {sidebarSection === 'settings' && (
            <div className="flex-1 p-6 overflow-y-auto">
              <div className="max-w-xl mx-auto space-y-5">
                <h2 className="text-xl font-extrabold">AI Sozlamalari va Qo&apos;llanma</h2>
                <div className={`p-5 rounded-2xl border space-y-4 text-xs ${cardBg}`}>
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-bold">Standart rejim</span>
                    <select
                      value={activeModel}
                      onChange={(e) => {
                        const nextModel = e.target.value as 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
                        setActiveModel(nextModel);
                        setReasoningMode(nextModel === 'gemini-3.5-flash-lite' ? 'fast' : 'pro');
                      }}
                      className={`px-3 py-1.5 rounded-xl border font-mono ${inputCls}`}
                    >
                      <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Tezkor)</option>
                      <option value="gemini-4-hydrogen">gemini-4-hydrogen (Chuqur)</option>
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
                    <span className="font-bold">Joriy suhbatni tozalash</span>
                    <button
                      type="button"
                      onClick={handleNewChat}
                      className="px-4 py-1.5 rounded-xl border border-rose-300 text-rose-600 font-bold cursor-pointer"
                    >
                      Tozalash
                    </button>
                  </div>
                </div>

                <div className={`p-5 rounded-2xl border space-y-2.5 text-xs sm:text-sm leading-relaxed ${cardBg}`}>
                  <h3 className="text-sm font-extrabold">Qanday foydalaniladi?</h3>
                  <p className="text-slate-600 dark:text-slate-300">
                    <strong>Sayt va o&apos;yinlar:</strong> &ldquo;Kalkulyator yasab ber&rdquo; yoki
                    &ldquo;3D o&apos;yin yarat&rdquo; deb yozsangiz, ko&apos;p faylli loyiha yon Canvas oynasida jonli ishga tushadi.
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    <strong>Testlar va bo&apos;limlar:</strong> &ldquo;Testlar bo&apos;limiga kirib Fizikadan test yarat&rdquo;
                    desangiz, KITEST AI test tuzish bo&apos;limini ochib savollarni birma-bir yaratadi.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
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
      <VoiceAiModal
        isOpen={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        onVoiceCommand={(spokenText) => handleSendChat(spokenText, { isVoice: true })}
      />
    </div>
  );
};
