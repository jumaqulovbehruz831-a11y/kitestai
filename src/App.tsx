import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Navbar, NavTab } from './components/Navbar';
import { HomeView } from './components/HomeView';
import { KitestSkyLandingView } from './components/KitestSkyLandingView';
import { FaceIdScannerModal } from './components/FaceIdScannerModal';
import { ProblemList } from './components/ProblemList';
import { ProblemDetail } from './components/ProblemDetail';
import { TelegramQuizBuilder } from './components/TelegramQuizBuilder';
import { ContestView } from './components/ContestView';
import { CoursesView } from './components/CoursesView';
import { SubmissionsView } from './components/SubmissionsView';
import { LeaderboardView } from './components/LeaderboardView';
import { OnlineChatView } from './components/OnlineChatView';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import type { VerifiedGooglePrefill } from './components/GoogleContinueModal';
import { AdminAuthModal } from './components/AdminAuthModal';
import { KitestLiteView } from './components/KitestLiteView';
import { KitestLiteFloatingAgent } from './components/KitestLiteFloatingAgent';
import { PublishedAiAppView } from './components/PublishedAiAppView';
import { PublishedBookReaderView } from './components/PublishedBookReaderView';
import {
  TwoFactorChallengeData,
  TwoFactorChallengeModal,
} from './components/SecurityVerificationWidgets';
import { MemoryGamesView } from './components/MemoryGamesView';
import { MemoryCoreView } from './components/MemoryCoreView';
import {
  KitestAiAvatar,
  KitestAnimatedRibbonEmblem,
  KitestEmblemLoader,
} from './components/KitestAiEmblem';
import {
  flushMemoryOfflineQueue,
  getPendingMemoryQueue,
} from './utils/memoryOfflineQueue';
import {
  clearInMemoryUserContext,
  clearInMemoryUserSessionToken,
  getInMemoryUserSessionToken,
  getKitestAuthHeaders,
  setInMemoryAdminSessionToken,
  setInMemoryUserContext,
  setInMemoryUserSessionToken,
} from './utils/authHeaders';
import {
  ProfileModal,
  readAndOptimizeAvatarFile,
} from './components/ProfileModal';
import { CertificateModal } from './components/CertificateModal';
import { CertificatesStoreModal } from './components/CertificatesStoreModal';
import { LuckyWheelModal } from './components/LuckyWheelModal';
import { Books3DView } from './components/Books3DView';
import { FlyingKitesAndEmotionsOverlay } from './components/FlyingKitesAndEmotionsOverlay';
import { MajlisView } from './components/MajlisView';
import { InteractiveTutorialModal } from './components/InteractiveTutorialModal';
import { PremiumModal } from './components/PremiumModal';
import { CodeStudioView } from './components/CodeStudioView';
import { FloatingScoreRewardOverlay } from './components/FloatingScoreRewardOverlay';
import {
  GiantImageShowcaseModal,
  ShowcaseImageItem,
} from './components/GiantImageShowcaseModal';
import { KitestAIGeminiAssistant } from './components/KitestAIGeminiAssistant';
import { StoreShopView } from './components/StoreShopView';
import { KitestGramView } from './components/KitestGramView';
import { RaqamliUstozView } from './components/RaqamliUstozView';
import { GoogleWorkspaceHubView } from './components/GoogleWorkspaceHubView';
import { CurrencyExchangeModal } from './components/CurrencyExchangeModal';
import {
  StudyPlansView,
  AlgorithmsView,
  RoadmapView,
  MyClassesView,
  BlogsView,
  HowItWorksView,
  OurTeamView,
} from './components/PlatformHubViews';
import { KITESTHubViews } from './components/KITESTHubViews';
import {
  BackgroundCustomizerModal,
  CustomBackgroundConfig,
  DEFAULT_BG_CONFIG,
  BACKGROUND_PRESETS,
} from './components/BackgroundCustomizerModal';
import {
  signInWithRealGooglePopup,
  signOutGoogleAccount,
  getGoogleAuthErrorMessage,
} from './firebase';
import { getClientState } from './services/clientApiInterceptor';
import {
  KitestKiteLogo,
  KitestSplashScreen,
} from './components/KitestKiteLogo';
import { KitestFloatingRobotMascot } from './components/KitestFloatingRobotMascot';
import { NewYearOverlay, triggerSantaFlightNow, triggerScreenEmotionBurst } from './components/NewYearOverlay';
import { KitestAiSideDrawer } from './components/KitestAiSideDrawer';
import { UzbekistanRegionsModal } from './components/UzbekistanRegionsModal';
import {
  KitestEmblem,
  KIDTEST_LOGO_DATA_URL,
  playKitestSound,
} from './components/KitestEmblem';
import {
  InviteOnlineUsersModal,
  InviteModalOptions,
} from './components/InviteOnlineUsersModal';
import {
  LiveCallOverlay,
  ActiveCallSession,
  IncomingCallSignalPayload,
} from './components/LiveCallOverlay';
import {
  User,
  TestItem,
  Submission,
  Contest,
  CourseItem,
  StudyPlan,
  AlgorithmTopic,
  Classroom,
  BlogPost,
  TeamMember,
  ChatMessage,
  ChatGroup,
  OnlinePresenceUser,
  CertificateData,
  StoreCertificate,
  UserPurchasedCertificate,
  PlatformWheelConfig,
  Book3DItem,
  PublishedAiApp,
  STAR_COLOR_META,
  StarColor,
  computeRankClass,
  ADMIN_EMAIL,
  OFFICIAL_YOUTUBE_URL,
} from './types';
import {
  MessageSquare,
  Sparkles,
  Youtube,
  ExternalLink,
  LayoutDashboard,
  FileText,
  Send,
  Trophy,
  ClipboardCheck,
  Target,
  Cpu,
  Compass,
  GraduationCap,
  Users,
  BookOpen,
  HelpCircle,
  HeartHandshake,
  Bell,
  PlusCircle,
  ShieldCheck,
  Award,
  Zap,
  Upload,
  PanelLeftClose,
  LogIn,
  UserPlus,
  LogOut,
  Swords,
  Terminal,
  Calendar,
  Video,
  Settings,
  ScanFace,
  Home as HomeIcon,
  X,
  ArrowLeft,
  PlaySquare,
  Star,
  Gamepad2,
  Image as ImageIcon,
  ShoppingBag,
  Code2,
  Cloud,
  Brain,
  Database,
} from 'lucide-react';

const AUTH_STORAGE_KEY = 'kitest_clean_user_v3';
const THEME_STORAGE_KEY = 'kitest_theme_mode';
const SOUND_STORAGE_KEY = 'kitest_sound_enabled';
const BG_CONFIG_STORAGE_KEY = 'kitest_custom_bg_v1';

// KITEST Standard Hash-Based URL Routing ("har bitta bo'lim uchun alohida havola/oyna")
export const TAB_TO_HASH: Record<NavTab, string> = {
  home: '#/home',
  problems: '#/tasks',
  tests_list: '#/tests',
  tests: '#/tests',
  code_arena: '#/arena',
  duels: '#/duels',
  contests: '#/contests',
  courses: '#/courses',
  books_3d: '#/books',
  study_plans: '#/study',
  algorithms: '#/algorithms',
  roadmap: '#/roadmap',
  my_classes: '#/classes',
  leaderboard: '#/users',
  all_users: '#/users',
  subscriptions: '#/subscriptions',
  blogs: '#/blogs',
  how_it_works: '#/about',
  our_team: '#/team',
  create_test: '#/create-test',
  submissions: '#/submissions',
  gemini_ai: '#/ai',
  kitestgram: '#/kitestgram',
  chat: '#/chat',
  majlis: '#/majlis',
  activity_map: '#/faces',
  admin: '#/admin',
  gameball: '#/kiteshot',
  shop: '#/shop',
  raqamli_ustoz: '#/mentor',
  workspace: '#/workspace',
  auth_portal: '#/portal',
  kitest_lite: '#/kitest-quiz',
  memory_games: '#/memory-games',
  memory_core: '#/memory-core',
  ai_apps: '#/ai-apps',
};

export const HASH_TO_TAB: Record<string, NavTab> = {
  '#/home': 'home',
  '#/tasks': 'problems',
  '#/problems': 'problems',
  '#/tests': 'tests_list',
  '#/tests_list': 'tests_list',
  '#/arena': 'code_arena',
  '#/code_arena': 'code_arena',
  '#/duels': 'duels',
  '#/contests': 'contests',
  '#/courses': 'courses',
  '#/books': 'books_3d',
  '#/study': 'study_plans',
  '#/algorithms': 'algorithms',
  '#/roadmap': 'roadmap',
  '#/classes': 'my_classes',
  '#/users': 'leaderboard',
  '#/leaderboard': 'leaderboard',
  '#/all_users': 'all_users',
  '#/subscriptions': 'subscriptions',
  '#/blogs': 'blogs',
  '#/about': 'how_it_works',
  '#/team': 'our_team',
  '#/create-test': 'create_test',
  '#/submissions': 'submissions',
  '#/ai': 'gemini_ai',
  '#/gemini_ai': 'gemini_ai',
  '#/kitestgram': 'kitestgram',
  '#/chat': 'kitestgram',
  '#/majlis': 'majlis',
  '#/faces': 'activity_map',
  '#/admin': 'admin',
  '#/kiteshot': 'gameball',
  '#/gameball': 'gameball',
  '#/shop': 'shop',
  '#/mentor': 'raqamli_ustoz',
  '#/workspace': 'workspace',
  '#/portal': 'auth_portal',
  '#/kitest-quiz': 'kitest_lite',
  '#/kitest-lite': 'kitest_lite',
  '#/memory-games': 'memory_games',
  '#/memory': 'memory_games',
  '#/memory-core': 'memory_core',
  '#/memory-center': 'memory_core',
  '#/ai-apps': 'ai_apps',
};

let ringtoneAudioCtx: AudioContext | null = null;
let ringtoneIntervalTimer: any = null;

function playIncomingCallRingtone() {
  try {
    stopIncomingCallRingtone();
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    ringtoneAudioCtx = new AudioCtx();

    const ringTone = () => {
      if (!ringtoneAudioCtx || ringtoneAudioCtx.state === 'closed') return;
      const now = ringtoneAudioCtx.currentTime;
      const osc1 = ringtoneAudioCtx.createOscillator();
      const osc2 = ringtoneAudioCtx.createOscillator();
      const gain = ringtoneAudioCtx.createGain();

      osc1.frequency.setValueAtTime(440, now);
      osc2.frequency.setValueAtTime(480, now);
      osc1.type = 'sine';
      osc2.type = 'sine';

      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.05);
      gain.gain.setValueAtTime(0.2, now + 0.8);
      gain.gain.linearRampToValueAtTime(0, now + 0.9);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ringtoneAudioCtx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.95);
      osc2.stop(now + 0.95);
    };

    ringTone();
    setTimeout(ringTone, 1100);
    ringtoneIntervalTimer = setInterval(() => {
      ringTone();
      setTimeout(ringTone, 1100);
    }, 3000);
  } catch {}
}

function stopIncomingCallRingtone() {
  if (ringtoneIntervalTimer) {
    clearInterval(ringtoneIntervalTimer);
    ringtoneIntervalTimer = null;
  }
  if (ringtoneAudioCtx) {
    try {
      ringtoneAudioCtx.close();
    } catch {}
    ringtoneAudioCtx = null;
  }
}

function dedupeList<T>(items: unknown, getKey: (item: T) => string | undefined | null): T[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items as T[]) {
    const k = getKey(item);
    if (k) {
      if (seen.has(k)) continue;
      seen.add(k);
    }
    result.push(item);
  }
  return result;
}

export default function App() {
  const [currentTab, setCurrentTab] = useState<NavTab>('home');
  const [selectedTest, setSelectedTest] = useState<TestItem | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [authPortalMode, setAuthPortalMode] = useState<
    'login' | 'register' | 'admin'
  >('login');
  const [authGooglePrefill, setAuthGooglePrefill] =
    useState<VerifiedGooglePrefill | null>(null);
  const [isFaceScannerOpen, setIsFaceScannerOpen] = useState(false);
  const quickPhotoInputRef = useRef<HTMLInputElement>(null);

  const extractPublishedBookSlugFromLocation = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const queryBook = params.get('book')?.trim();
      if (queryBook) return queryBook;
      const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
      if (path.startsWith('book/')) {
        return decodeURIComponent(path.slice(5).split('/')[0] || '');
      }
      return '';
    } catch {
      return '';
    }
  };

  // URL Deep-Links for Published AI Apps (?app=slug or /app/<slug> or /<slug>), Books (/book/<slug>), and KITEST QUIZ (?pin=XXXXXX)
  const extractPublishedSlugFromLocation = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const querySlug = params.get('app')?.trim();
      if (querySlug) return querySlug;
      const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
      if (!path) return '';
      if (path.startsWith('book/') || path === 'book') return '';
      if (path.startsWith('app/')) {
        return decodeURIComponent(path.slice(4).split('/')[0] || '');
      }
      if (
        !path.startsWith('@') &&
        !path.startsWith('api/') &&
        !path.startsWith('assets/') &&
        !path.startsWith('ws/') &&
        !['index.html', 'favicon.ico', 'robots.txt', 'sitemap.xml'].includes(path)
      ) {
        return decodeURIComponent(path.split('/')[0] || '');
      }
      return '';
    } catch {
      return '';
    }
  };
  const [publishedBookSlug, setPublishedBookSlug] = useState<string>(
    extractPublishedBookSlugFromLocation
  );
  const [publishedAppSlug, setPublishedAppSlug] = useState<string>(
    extractPublishedSlugFromLocation
  );
  const [isGuestSignupPromptOpen, setIsGuestSignupPromptOpen] = useState<boolean>(false);
  const [liteJoinPin, setLiteJoinPin] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('pin')?.trim() || '';
    } catch {
      return '';
    }
  });
  const [isKitestLiteOpen, setIsKitestLiteOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return Boolean(params.get('pin')?.trim() || params.get('tab') === 'kitest_lite');
    } catch {
      return false;
    }
  });
  const [liteInitialRole, setLiteInitialRole] = useState<'portal' | 'teacher' | 'student'>(() => {
    try {
      return new URLSearchParams(window.location.search).get('pin')?.trim() ? 'student' : 'portal';
    } catch {
      return 'portal';
    }
  });
  const [liteAiDraft, setLiteAiDraft] = useState<{
    quizKey?: string;
    title?: string;
    subject?: string;
    topic?: string;
    questions?: any[];
    launchPin?: string;
  } | null>(null);
  const [liteSourceTest, setLiteSourceTest] = useState<{
    test: TestItem;
    mode: 'solo' | 'bots' | 'live' | 'minigame';
  } | null>(null);
  const [aiLiveTestDraft, setAiLiveTestDraft] = useState<{
    test: TestItem;
    nonce: number;
  } | null>(null);
  const [editingTest, setEditingTest] = useState<TestItem | null>(null);
  const [aiSelectedCourseId, setAiSelectedCourseId] = useState<string | null>(null);
  const [isQuizCurtainActive, setIsQuizCurtainActive] = useState<boolean>(false);
  const [quizCurtainPhase, setQuizCurtainPhase] = useState<'expanding' | 'fading'>('expanding');
  const [sectionPulseSeq, setSectionPulseSeq] = useState<number>(0);
  const sectionPulseTimerRef = useRef<number | null>(null);
  const pendingKitestLiteTeacherRef = useRef<boolean>(false);
  const [remixAiApp, setRemixAiApp] = useState<PublishedAiApp | null>(null);
  const [landingTwoFaChallenge, setLandingTwoFaChallenge] =
    useState<TwoFactorChallengeData | null>(null);

  // Single active session concurrency security alert ("bitta accountga bir paytning ozida ikkikishi kirib bolmasoin")
  const [isSecurityAlertOpen, setIsSecurityAlertOpen] = useState(false);
  const [securityAlertMessage, setSecurityAlertMessage] = useState(
    "⚠️ Xavfsizlik ogohlantiruvi: Uşbu hisobga boşqa qurilmadan kirildi. Bir vaqtning özida ikkita kişi bitta hisobdan foydalana olmaydi!"
  );

  // Theme state: read saved theme or default to clean Mohirdev light mode
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {}
    return 'light';
  });

  // Sync Tailwind v4 `.dark` class on <html> root with active theme state
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // User-customizable Dashboard & Platform Background State
  const [bgConfig, setBgConfig] = useState<CustomBackgroundConfig>(() => {
    try {
      const saved = localStorage.getItem(BG_CONFIG_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_BG_CONFIG, ...JSON.parse(saved) };
      }
    } catch {}
    return { ...DEFAULT_BG_CONFIG, presetId: 'clean-light' };
  });

  const [isBgCustomizerOpen, setIsBgCustomizerOpen] = useState(false);

  const handleChangeBgConfig = (nextConfig: CustomBackgroundConfig) => {
    setBgConfig(nextConfig);
    try {
      localStorage.setItem(BG_CONFIG_STORAGE_KEY, JSON.stringify(nextConfig));
    } catch {}
    if (nextConfig.mode === 'preset') {
      const preset = BACKGROUND_PRESETS.find((p) => p.id === nextConfig.presetId);
      if (preset?.isLight) {
        setTheme('light');
      } else {
        setTheme('dark');
      }
    }
  };

  const handleResetBgConfig = () => {
    setBgConfig({ ...DEFAULT_BG_CONFIG, presetId: 'clean-light' });
    setTheme('light');
    try {
      localStorage.removeItem(BG_CONFIG_STORAGE_KEY);
      localStorage.setItem(THEME_STORAGE_KEY, 'light');
    } catch {}
  };

  // Sound state
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      if (saved !== null) return saved === 'true';
    } catch {}
    return true;
  });

  const applyPlatformTheme = (next: 'dark' | 'light') => {
    const nextPreset = next === 'light' ? 'clean-light' : 'default-dark';
    setTheme(next);
    setBgConfig((prevBg) => {
      const updatedBg: CustomBackgroundConfig = {
        ...prevBg,
        mode: 'preset',
        presetId: nextPreset,
      };
      try {
        localStorage.setItem(BG_CONFIG_STORAGE_KEY, JSON.stringify(updatedBg));
      } catch {}
      return updatedBg;
    });
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {}
  };

  const handleToggleTheme = () => {
    playKitestSound('click', soundEnabled);
    const next = theme === 'dark' ? 'light' : 'dark';
    applyPlatformTheme(next);
  };

  const [newYearMode, setNewYearMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kitest_new_year_mode') !== 'false';
    } catch {
      return true;
    }
  });

  const handleToggleNewYearMode = () => {
    setNewYearMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('kitest_new_year_mode', String(next));
        window.dispatchEvent(new Event('kitest:newyear-change'));
      } catch {}
      playKitestSound('click', soundEnabled);
      return next;
    });
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SOUND_STORAGE_KEY, String(next));
      } catch {}
      if (next) playKitestSound('click', true);
      return next;
    });
  };

  // Synchronously initialize state from client cache / seed data
  const initialClientState = useMemo(() => {
    try {
      return getClientState();
    } catch {
      return {};
    }
  }, []);

  const [users, setUsers] = useState<User[]>(() =>
    dedupeList<User>(initialClientState.users, (u) => u?.id)
  );
  const [tests, setTests] = useState<TestItem[]>(() =>
    dedupeList<TestItem>(initialClientState.tests, (t) => t?.id)
  );
  const [submissions, setSubmissions] = useState<Submission[]>(() =>
    dedupeList<Submission>(initialClientState.submissions, (s) => s?.id)
  );
  const [contests, setContests] = useState<Contest[]>(() =>
    dedupeList<Contest>(initialClientState.contests, (c) => c?.id)
  );
  const [courses, setCourses] = useState<CourseItem[]>(() =>
    dedupeList<CourseItem>(initialClientState.courses, (c) => c?.id)
  );
  const [studyPlans, setStudyPlans] = useState<StudyPlan[]>(() =>
    dedupeList<StudyPlan>(initialClientState.studyPlans, (p) => p?.id)
  );
  const [algorithms, setAlgorithms] = useState<AlgorithmTopic[]>(() =>
    dedupeList<AlgorithmTopic>(initialClientState.algorithms, (a) => a?.id)
  );
  const [classrooms, setClassrooms] = useState<Classroom[]>(() =>
    dedupeList<Classroom>(initialClientState.classrooms, (c) => c?.id)
  );
  const [blogs, setBlogs] = useState<BlogPost[]>(() =>
    dedupeList<BlogPost>(initialClientState.blogs, (b) => b?.id)
  );
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() =>
    dedupeList<TeamMember>(initialClientState.teamMembers, (m) => m?.id)
  );
  const [books, setBooks] = useState<Book3DItem[]>(() =>
    dedupeList<Book3DItem>(initialClientState.books, (b) => b?.id)
  );
  const [globalSearchQuery, setGlobalSearchQuery] = useState<string>('');
  const [storeCertificates, setStoreCertificates] = useState<StoreCertificate[]>(() =>
    dedupeList<StoreCertificate>(initialClientState.storeCertificates, (c) => c?.id)
  );
  const [purchasedCertificates, setPurchasedCertificates] = useState<
    UserPurchasedCertificate[]
  >(() =>
    dedupeList<UserPurchasedCertificate>(initialClientState.purchasedCertificates, (p) => p?.id)
  );
  const [wheelConfig, setWheelConfig] = useState<PlatformWheelConfig>(() =>
    initialClientState.wheelConfig || {
      globalEnabled: false,
      globalWheelEnabled: false,
      defaultSpinsPerGrant: 1,
      recentSpins: [],
      updatedAt: '',
    }
  );
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    dedupeList<ChatMessage>(initialClientState.messages, (m) => m?.id)
  );
  const [chatGroups, setChatGroups] = useState<ChatGroup[]>(() =>
    dedupeList<ChatGroup>(initialClientState.chatGroups, (g) => g?.id)
  );
  const [onlineUsers, setOnlineUsers] = useState<OnlinePresenceUser[]>(() =>
    dedupeList<OnlinePresenceUser>(
      initialClientState.onlineUsers,
      (u) => u?.userId || (u as any)?.id
    )
  );
  const [screenshotProtectionEnabled, setScreenshotProtectionEnabled] =
    useState<boolean>(true);
  const [screenshotBlockedAlert, setScreenshotBlockedAlert] =
    useState<boolean>(false);

  // Step-by-step Interactive Onboarding Tour ("foydalanuvchi saytga kirganda unga maxsus saytdan foydalanish uchun yo'riqnoma ko'rinishi kerak bittalab ko'rsatib berishi kerak")
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(false);
  const [onboardingStep, setOnboardingStep] = useState<number>(0);
  const [isPremiumModalOpen, setIsPremiumModalOpen] = useState<boolean>(false);
  const [isAiSideDrawerOpen, setIsAiSideDrawerOpen] = useState<boolean>(false);
  const [aiStudioInitialPrompt, setAiStudioInitialPrompt] = useState<string>('');
  const [pendingMemorySyncCount, setPendingMemorySyncCount] = useState<number>(0);

  // Entry gate & Splash Loading state matching k3BbK.jpg
  const [hasEnteredPortal, setHasEnteredPortal] = useState<boolean>(true);
  const [splashLoading, setSplashLoading] = useState<boolean>(true);
  const [splashProgress, setSplashProgress] = useState<number>(25);

  // External Links state ("admin ga telegram va raqaml u hammasini linkini joylashham qosh")
  const [externalLinks, setExternalLinks] = useState<{
    kitestGramUrl: string;
    kitestBotUrl: string;
    raqamliUstozUrl: string;
    kodYozishUrl: string;
    aiAssistantUrl: string;
    youtubeUrl: string;
    githubUrl: string;
  }>(() => {
    try {
      const saved = localStorage.getItem('kitest_external_links');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      kitestGramUrl: 'https://t.me/kitestai',
      kitestBotUrl: 'https://t.me/kitest',
      raqamliUstozUrl: 'https://raqamliustoz.uz',
      kodYozishUrl: '',
      aiAssistantUrl: '',
      youtubeUrl: 'https://youtube.com/@kitest_uz',
      githubUrl: 'https://github.com/kitest-platform',
    };
  });

  // Dedicated Viewing User state (KITEST profile view for any participant)
  const [viewingUser, setViewingUser] = useState<User | null>(null);

  useEffect(() => {
    fetch('/api/external-links')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.externalLinks) {
          setExternalLinks(data.externalLinks);
          try {
            localStorage.setItem('kitest_external_links', JSON.stringify(data.externalLinks));
          } catch {}
        }
      })
      .catch(() => {});

    const handleExternalLinksUpdated = (e: any) => {
      if (e.detail) {
        setExternalLinks(e.detail);
      }
    };
    window.addEventListener('kitest:external_links_updated', handleExternalLinksUpdated);
    return () => window.removeEventListener('kitest:external_links_updated', handleExternalLinksUpdated);
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setSplashProgress((prev) => {
        if (prev >= 100) {
          clearInterval(timer);
          setTimeout(() => setSplashLoading(false), 250);
          return 100;
        }
        return Math.min(100, prev + Math.floor(Math.random() * 22) + 15);
      });
    }, 110);
    return () => clearInterval(timer);
  }, []);

  // Authenticated regular user (Participant / Creator)
  // SECURITY RULE: Admin accounts NEVER persist across browser reload or close!
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      localStorage.removeItem('kitest_user');
      sessionStorage.removeItem('kitest_admin_passcode_v1');
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.id) {
          const isSavedAdmin =
            parsed.role === 'admin' ||
            String(parsed.email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
            String(parsed.username || '').trim().toLowerCase() === 'behruz_admin';
          if (isSavedAdmin) {
            localStorage.removeItem(AUTH_STORAGE_KEY);
            return null;
          }
          return parsed;
        }
      }
    } catch {}
    return null;
  });

  // Strict RAM-only Admin Session Token (clears automatically when tab/browser closes)
  const [adminSessionToken, setAdminSessionToken] = useState<string>('');
  const isAdminUnlocked = Boolean(adminSessionToken);

  // Separate Modals
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [landingGoogleLoading, setLandingGoogleLoading] = useState(false);
  const [landingGoogleError, setLandingGoogleError] = useState('');
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isRegionsModalOpen, setIsRegionsModalOpen] = useState(false);
  const [isCertificatesStoreOpen, setIsCertificatesStoreOpen] = useState(false);
  const [isLuckyWheelOpen, setIsLuckyWheelOpen] = useState(false);
  const [isExchangeModalOpen, setIsExchangeModalOpen] = useState(false);
  const [activeCertificate, setActiveCertificate] =
    useState<CertificateData | null>(null);
  const [isImageShowcaseOpen, setIsImageShowcaseOpen] = useState(false);
  const [showcaseTargetImage, setShowcaseTargetImage] =
    useState<ShowcaseImageItem | null>(null);
  const [showcaseTargetUrl, setShowcaseTargetUrl] = useState<string | undefined>(
    undefined
  );

  // Real-time Incoming Live Invite State (Roblox-style Invite & Ringtone)
  const [incomingInvite, setIncomingInvite] = useState<any | null>(null);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState<boolean>(false);
  const [inviteModalOptions, setInviteModalOptions] = useState<InviteModalOptions | null>(null);
  const seenInviteIdsRef = useRef<Set<string>>(new Set());

  // Real-time WebRTC Voice & Video Call State
  const wsRef = useRef<WebSocket | null>(null);
  const [activeCallSession, setActiveCallSession] = useState<ActiveCallSession | null>(null);
  const activeCallSessionRef = useRef<ActiveCallSession | null>(null);
  const [latestCallSignal, setLatestCallSignal] = useState<IncomingCallSignalPayload | null>(null);
  const [callSignalQueue, setCallSignalQueue] = useState<IncomingCallSignalPayload[]>([]);
  const seenCallRingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeCallSessionRef.current = activeCallSession;
    if (!activeCallSession) {
      setCallSignalQueue([]);
      setLatestCallSignal(null);
    }
  }, [activeCallSession]);

  const sendWsCallPayload = useCallback((payload: Record<string, any>): boolean => {
    const sock = wsRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      try {
        sock.send(JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }, []);

  const startLiveCall = useCallback(
    (
      targetUser: {
        id: string;
        name: string;
        username?: string;
        avatarUrl?: string;
        role?: string;
      },
      callType: 'voice' | 'video' = 'voice'
    ) => {
      if (!currentUser || currentUser.isIncognito) {
        openDedicatedAuthPage('login');
        return;
      }
      if (!targetUser?.id || targetUser.id === currentUser.id) return;
      const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      stopIncomingCallRingtone();
      setIsInviteModalOpen(false);
      setActiveCallSession({
        callId,
        direction: 'outgoing',
        callType,
        peerUser: {
          id: targetUser.id,
          name: targetUser.name || targetUser.username || 'Foydalanuvchi',
          username: targetUser.username || targetUser.name || 'user',
          avatarUrl: targetUser.avatarUrl,
          role: targetUser.role,
        },
        status: 'ringing_out',
        startedAt: Date.now(),
      });
    },
    [currentUser]
  );

  const handleIncomingCallSignal = useCallback(
    (sig: IncomingCallSignalPayload) => {
      if (!sig || !sig.type || !sig.callId || !currentUser?.id) return;
      if (sig.fromUserId === currentUser.id) return;
      if (sig.targetUserId && sig.targetUserId !== currentUser.id) return;

      if (sig.type === 'call:ring') {
        if (seenCallRingIdsRef.current.has(sig.callId)) return;
        seenCallRingIdsRef.current.add(sig.callId);

        const currentActive = activeCallSessionRef.current;
        if (currentActive && currentActive.callId !== sig.callId && currentActive.status !== 'ended') {
          const busyPayload = {
            type: 'call:busy',
            callId: sig.callId,
            callType: sig.callType || 'voice',
            fromUserId: currentUser.id,
            fromName: currentUser.name,
            fromUsername: currentUser.username,
            targetUserId: sig.fromUserId,
          };
          sendWsCallPayload(busyPayload);
          fetch('/api/call/signal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(busyPayload),
          }).catch(() => {});
          return;
        }

        setActiveCallSession({
          callId: sig.callId,
          direction: 'incoming',
          callType: sig.callType === 'video' ? 'video' : 'voice',
          peerUser: {
            id: sig.fromUserId,
            name: sig.fromName || sig.fromUsername || 'Foydalanuvchi',
            username: sig.fromUsername || 'user',
            avatarUrl: sig.fromAvatar,
          },
          status: 'ringing_in',
          startedAt: Date.now(),
        });
        playIncomingCallRingtone();
        return;
      }

      if (sig.type === 'call:decline' || sig.type === 'call:end' || sig.type === 'call:busy') {
        stopIncomingCallRingtone();
      }
      const queuedSig: IncomingCallSignalPayload = {
        ...sig,
        _sigId: sig._sigId || `csig_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      };
      setCallSignalQueue((prev) => [...prev.slice(-80), queuedSig]);
      setLatestCallSignal(queuedSig);
    },
    [currentUser?.id, currentUser?.name, currentUser?.username, sendWsCallPayload]
  );

  const consumeCallSignals = useCallback((sigIds: string[]) => {
    if (!sigIds || sigIds.length === 0) return;
    const dropSet = new Set(sigIds);
    setCallSignalQueue((prev) => prev.filter((item) => !item._sigId || !dropSet.has(item._sigId)));
  }, []);

  const openInviteModal = useCallback((opts?: InviteModalOptions) => {
    setInviteModalOptions(opts || { defaultType: 'quiz' });
    setIsInviteModalOpen(true);
  }, []);

  // Inactivity Presence Prompt State ("har ikkiminutda korilmagan bolsa korish spraydi")
  const [isIdlePromptOpen, setIsIdlePromptOpen] = useState<boolean>(false);
  const lastActiveTimeRef = useRef<number>(Date.now());

  const acceptInviteDestination = (inv: {
    inviteType?: string;
    pin?: string;
    testId?: string;
    targetTab?: string;
    senderId?: string;
    senderName?: string;
    senderUsername?: string;
  }) => {
    const itype = String(inv.inviteType || '');
    if (itype === 'voice_call' || itype === 'video_call') {
      if (inv.senderId) {
        const matchedSender = users.find((u) => u.id === inv.senderId);
        startLiveCall(
          matchedSender || {
            id: inv.senderId,
            name: inv.senderName || inv.senderUsername || 'Foydalanuvchi',
            username: inv.senderUsername || 'user',
          },
          itype === 'video_call' ? 'video' : 'voice'
        );
      } else {
        navigateTab('kitestgram');
      }
      return;
    }
    if (itype === 'quiz') {
      if (inv.pin) {
        setLiteJoinPin(String(inv.pin));
        openKitestQuizWithCurtain('student');
      } else {
        openKitestQuizWithCurtain('portal');
      }
      return;
    }
    if (itype === 'duel') {
      navigateTab('duels');
      return;
    }
    if (itype === 'majlis') {
      navigateTab('majlis');
      return;
    }
    if (itype === 'kitestgram') {
      navigateTab('kitestgram');
      return;
    }
    if (itype === 'test') {
      if (inv.testId) {
        const foundTest = tests.find((t) => t.id === inv.testId);
        if (foundTest) {
          handleSelectTest(foundTest);
          return;
        }
      }
      navigateTab('problems');
      return;
    }
    if (itype === 'trade') {
      setIsExchangeModalOpen(true);
      return;
    }
    if (inv.targetTab) {
      navigateTab(inv.targetTab as NavTab);
    }
  };

  const handleRespondToInvite = async (accepted: boolean) => {
    stopIncomingCallRingtone();
    if (!incomingInvite) return;
    const inv = incomingInvite;
    setIncomingInvite(null);

    try {
      await fetch('/api/wallet/invite-respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteId: inv.id,
          senderId: inv.senderId,
          targetUserId: currentUser?.id,
          accepted,
          inviteType: inv.inviteType,
          pin: inv.pin,
          targetTab: inv.targetTab,
          activityLabel: inv.activityLabel,
        }),
      });
    } catch {}

    if (accepted) {
      playKitestSound('victory', soundEnabled);
      acceptInviteDestination(inv);
    } else {
      playKitestSound('click', soundEnabled);
    }
  };

  const handleOpenImageShowcase = useCallback(
    (target?: ShowcaseImageItem | string) => {
      if (typeof target === 'string') {
        setShowcaseTargetUrl(target);
        setShowcaseTargetImage(null);
      } else if (target && typeof target === 'object') {
        setShowcaseTargetImage(target);
        setShowcaseTargetUrl(undefined);
      } else {
        setShowcaseTargetImage(null);
        setShowcaseTargetUrl(undefined);
      }
      setIsImageShowcaseOpen(true);
    },
    []
  );

  const dedupeByKey = useCallback(<T,>(items: T[], getKey: (item: T) => string | undefined | null): T[] => {
    const seen = new Set<string>();
    const result: T[] = [];
    for (const item of items) {
      const k = getKey(item);
      if (k) {
        if (seen.has(k)) continue;
        seen.add(k);
      }
      result.push(item);
    }
    return result;
  }, []);

  const fetchPlatformState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) return;
      const data = await res.json();

      const serverUsers: User[] = dedupeByKey(
        Array.isArray(data.users) ? data.users : [],
        (u) => u?.id
      );
      const serverTests: TestItem[] = dedupeByKey(
        Array.isArray(data.tests) ? data.tests : [],
        (t) => t?.id
      );
      const serverSubmissions: Submission[] = dedupeByKey(
        Array.isArray(data.submissions) ? data.submissions : [],
        (s) => s?.id
      );
      const serverContests: Contest[] = dedupeByKey(
        Array.isArray(data.contests) ? data.contests : [],
        (c) => c?.id
      );
      const serverCourses: CourseItem[] = dedupeByKey(
        Array.isArray(data.courses) ? data.courses : [],
        (c) => c?.id
      );
      const serverStudyPlans: StudyPlan[] = dedupeByKey(
        Array.isArray(data.studyPlans) ? data.studyPlans : [],
        (p) => p?.id
      );
      const serverAlgorithms: AlgorithmTopic[] = dedupeByKey(
        Array.isArray(data.algorithms) ? data.algorithms : [],
        (a) => a?.id
      );
      const serverClassrooms: Classroom[] = dedupeByKey(
        Array.isArray(data.classrooms) ? data.classrooms : [],
        (c) => c?.id
      );
      const serverBlogs: BlogPost[] = dedupeByKey(
        Array.isArray(data.blogs) ? data.blogs : [],
        (b) => b?.id
      );
      const serverTeamMembers: TeamMember[] = dedupeByKey(
        Array.isArray(data.teamMembers) ? data.teamMembers : [],
        (m) => m?.id
      );
      const serverBooks: Book3DItem[] = dedupeByKey(
        Array.isArray(data.books) ? data.books : [],
        (b) => b?.id
      );
      const serverStoreCertificates: StoreCertificate[] = dedupeByKey(
        Array.isArray(data.storeCertificates) ? data.storeCertificates : [],
        (c) => c?.id
      );
      const serverPurchasedCertificates: UserPurchasedCertificate[] = dedupeByKey(
        Array.isArray(data.purchasedCertificates) ? data.purchasedCertificates : [],
        (p) => p?.id
      );
      const serverMessages: ChatMessage[] = dedupeByKey(
        Array.isArray(data.messages) ? data.messages : [],
        (m) => m?.id
      );
      const serverChatGroups: ChatGroup[] = dedupeByKey(
        Array.isArray(data.chatGroups) ? data.chatGroups : [],
        (g) => g?.id
      );
      const serverOnlineUsers: OnlinePresenceUser[] = dedupeByKey(
        Array.isArray(data.onlineUsers) ? data.onlineUsers : [],
        (u) => u?.userId || (u as any)?.id
      );

      setUsers(serverUsers);
      setTests(serverTests);
      setSubmissions(serverSubmissions);
      setContests(serverContests);
      setCourses(serverCourses);
      setStudyPlans(serverStudyPlans);
      setAlgorithms(serverAlgorithms);
      setClassrooms(serverClassrooms);
      setBlogs(serverBlogs);
      setTeamMembers(serverTeamMembers);
      setBooks(serverBooks);
      setStoreCertificates(serverStoreCertificates);
      setPurchasedCertificates(serverPurchasedCertificates);
      if (data.wheelConfig) {
        setWheelConfig(data.wheelConfig);
      }
      if (typeof data.screenshotProtectionEnabled === 'boolean') {
        setScreenshotProtectionEnabled(data.screenshotProtectionEnabled);
      }
      setMessages(serverMessages);
      setChatGroups(serverChatGroups);
      setOnlineUsers(serverOnlineUsers);

      setCurrentUser((prev) => {
        if (!prev) return null;
        const found = serverUsers.find(
          (u) =>
            u.id === prev.id ||
            (prev.email &&
              (u.email || '').toLowerCase() === prev.email.toLowerCase()) ||
            (prev.username &&
              (u.username || '').toLowerCase() === prev.username.toLowerCase())
        );
        if (found) {
          // CRITICAL: GET /api/state returns sanitizePublicUser (strips email, phone, faceIdEnabled, faceIdDataUrl, savedNotes, 2FA).
          // Merge over prev so private self fields are NEVER wiped on state refresh!
          const mergedFound: User = {
            ...prev,
            ...found,
            email: found.email || prev.email || '',
            phone: (found as any).phone ?? prev.phone,
            faceIdEnabled: (found as any).faceIdEnabled ?? prev.faceIdEnabled,
            faceIdDataUrl: (found as any).faceIdDataUrl ?? prev.faceIdDataUrl,
            emailVerified: (found as any).emailVerified ?? prev.emailVerified,
            twoFactorEnabled: (found as any).twoFactorEnabled ?? prev.twoFactorEnabled,
            twoFactorMethods: (found as any).twoFactorMethods ?? prev.twoFactorMethods,
            twoFactorHasPin8: (found as any).twoFactorHasPin8 ?? prev.twoFactorHasPin8,
            twoFactorBackupCodesRemaining:
              (found as any).twoFactorBackupCodesRemaining ?? prev.twoFactorBackupCodesRemaining,
            savedNotes: (found as any).savedNotes ?? prev.savedNotes,
            claimedMissions: (found as any).claimedMissions ?? prev.claimedMissions,
          };
          const isFoundAdmin =
            mergedFound.role === 'admin' ||
            (mergedFound.email || '').trim().toLowerCase() ===
              ADMIN_EMAIL.toLowerCase();
          if (isFoundAdmin) {
            localStorage.removeItem(AUTH_STORAGE_KEY);
          } else if (!prev.isIncognito) {
            localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(mergedFound));
            const existingToken = getInMemoryUserSessionToken();
            fetch('/api/auth/sync', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                user: mergedFound,
                sessionToken: existingToken,
                restoreOnly: true,
              }),
            })
              .then((r) => r.json())
              .then((syncData) => {
                if (syncData?.sessionToken) {
                  setInMemoryUserSessionToken(syncData.sessionToken, {
                    ephemeralOnly: isFoundAdmin,
                  });
                }
                if (syncData?.user && syncData.user.id === mergedFound.id) {
                  const fullSynced: User = {
                    ...mergedFound,
                    ...syncData.user,
                    email: syncData.user.email || mergedFound.email || '',
                  };
                  const syncTime = new Date((fullSynced as any).updatedAt || 0).getTime();
                  setCurrentUser((cur) => {
                    if (!cur || cur.id !== fullSynced.id) return cur;
                    const curTime = new Date((cur as any).updatedAt || 0).getTime();
                    if (curTime > syncTime && syncTime > 0) return cur;
                    try {
                      if (fullSynced.role !== 'admin' && !fullSynced.isIncognito) {
                        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(fullSynced));
                      }
                    } catch {}
                    setInMemoryUserContext(fullSynced);
                    return fullSynced;
                  });
                }
                window.dispatchEvent(new Event('kitest:auth_ready'));
              })
              .catch(() => {});
          }
          setInMemoryUserContext(mergedFound);
          return mergedFound;
        } else {
          // Automatically sync existing client session into server db.users so they are added to Foydalanuvçilar
          const existingToken = getInMemoryUserSessionToken();
          fetch('/api/auth/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user: prev, sessionToken: existingToken, restoreOnly: true }),
          })
            .then((r) => r.json())
            .then((syncData) => {
              if (syncData?.sessionToken && !prev.isIncognito) {
                const isPrevAdmin =
                  prev.role === 'admin' ||
                  (prev.email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
                setInMemoryUserSessionToken(syncData.sessionToken, {
                  ephemeralOnly: isPrevAdmin,
                });
              }
              if (syncData?.user) {
                localStorage.setItem(
                  AUTH_STORAGE_KEY,
                  JSON.stringify(syncData.user)
                );
                setInMemoryUserContext(syncData.user);
                setCurrentUser(syncData.user);
              }
              if (Array.isArray(syncData?.users)) {
                setUsers(dedupeList<User>(syncData.users, (u) => u?.id));
              }
              window.dispatchEvent(new Event('kitest:auth_ready'));
            })
            .catch(() => {});
          return prev;
        }
      });
    } catch {}
  }, []);

  useEffect(() => {
    if (currentUser && !currentUser.isIncognito) {
      setInMemoryUserContext(currentUser);
    } else {
      clearInMemoryUserContext();
    }
  }, [currentUser]);

  useEffect(() => {
    fetchPlatformState();
  }, [fetchPlatformState]);

  // Global auto-flush of IndexedDB/localStorage offline Memory Core retry queue on reconnect/auth
  useEffect(() => {
    if (!currentUser || currentUser.isIncognito) {
      setPendingMemorySyncCount(0);
      return;
    }
    const uid = currentUser.id;
    const syncNow = async () => {
      try {
        const pendingBefore = await getPendingMemoryQueue(uid);
        setPendingMemorySyncCount(pendingBefore.length);
        if (pendingBefore.length > 0 && navigator.onLine !== false) {
          const res = await flushMemoryOfflineQueue(uid, () => getKitestAuthHeaders());
          setPendingMemorySyncCount(res.remainingCount);
        }
      } catch {}
    };
    const onQueueEvt = (e: any) => {
      if (typeof e?.detail?.pendingCount === 'number') {
        setPendingMemorySyncCount(e.detail.pendingCount);
      } else {
        void getPendingMemoryQueue(uid).then((list) => setPendingMemorySyncCount(list.length));
      }
    };
    void syncNow();
    window.addEventListener('online', syncNow);
    window.addEventListener('focus', syncNow);
    window.addEventListener('kitest:auth_ready', syncNow);
    window.addEventListener('kitest:memory_sync_updated', onQueueEvt);
    const interval = setInterval(syncNow, 30000);
    return () => {
      window.removeEventListener('online', syncNow);
      window.removeEventListener('focus', syncNow);
      window.removeEventListener('kitest:auth_ready', syncNow);
      window.removeEventListener('kitest:memory_sync_updated', onQueueEvt);
      clearInterval(interval);
    };
  }, [currentUser]);

  const handleAuthSuccess = (
    user: User,
    allUsers?: User[],
    sessionToken?: string,
    adminTokenFromServer?: string
  ) => {
    playKitestSound('success', soundEnabled);
    setIsSecurityAlertOpen(false);
    setCurrentUser(user);
    setHasEnteredPortal(true);
    const isAdminAccount =
      user.role === 'admin' ||
      (user.email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
      Boolean(adminTokenFromServer);

    if (sessionToken) {
      setInMemoryUserSessionToken(sessionToken, { ephemeralOnly: isAdminAccount });
    }
    if (!user.isIncognito) {
      setInMemoryUserContext(user);
    } else {
      clearInMemoryUserContext();
    }

    try {
      if (user.isIncognito || isAdminAccount) {
        // Incognito and Admin sessions NEVER persist in localStorage
        localStorage.removeItem(AUTH_STORAGE_KEY);
      } else {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
      }
      if (isAdminAccount) {
        sessionStorage.removeItem('kitest_session_token');
      }
      sessionStorage.setItem('kitest_entered_session_v1', 'true');
    } catch {}

    if (adminTokenFromServer) {
      setAdminSessionToken(adminTokenFromServer);
      setInMemoryAdminSessionToken(adminTokenFromServer);
    } else if (!isAdminAccount) {
      setAdminSessionToken('');
      setInMemoryAdminSessionToken('');
    }

    if (!user.isIncognito) {
      const userEmailLower = (user.email || '').toLowerCase();
      setUsers((prev) => {
        if (Array.isArray(allUsers) && allUsers.length > 0) {
          return dedupeList<User>(allUsers, (u) => u?.id);
        }
        const exists = prev.some(
          (u) =>
            u.id === user.id ||
            (Boolean(userEmailLower) &&
              (u.email || '').toLowerCase() === userEmailLower)
        );
        if (exists) {
          return prev.map((u) =>
            u.id === user.id ||
            (Boolean(userEmailLower) &&
              (u.email || '').toLowerCase() === userEmailLower)
              ? user
              : u
          );
        }
        return [...prev, user];
      });
    }

    if (pendingKitestLiteTeacherRef.current) {
      pendingKitestLiteTeacherRef.current = false;
      setLiteInitialRole('teacher');
      setIsKitestLiteOpen(true);
    }
    setCurrentTab(adminTokenFromServer ? 'admin' : 'home');
    fetchPlatformState();
    window.dispatchEvent(new Event('kitest:auth_ready'));
    try {
      const seenTour = localStorage.getItem('kitest_onboarding_seen_v2');
      if (!seenTour) {
        setOnboardingStep(0);
        setIsOnboardingOpen(true);
        localStorage.setItem('kitest_onboarding_seen_v2', 'true');
      }
    } catch {}
  };

  const handleUnlockAdmin = (
    token: string,
    adminUser?: User,
    allUsers?: User[]
  ) => {
    playKitestSound('victory', soundEnabled);
    setAdminSessionToken(token);
    setInMemoryAdminSessionToken(token);
    setHasEnteredPortal(true);
    if (adminUser) {
      setCurrentUser(adminUser);
      setInMemoryUserContext(adminUser);
    }
    if (Array.isArray(allUsers) && allUsers.length > 0) {
      setUsers(dedupeList<User>(allUsers, (u) => u?.id));
    }
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.setItem('kitest_entered_session_v1', 'true');
    } catch {}
    setSelectedTest(null);
    setIsAdminModalOpen(false);
    setIsAuthOpen(false);
    if (pendingKitestLiteTeacherRef.current) {
      pendingKitestLiteTeacherRef.current = false;
      setLiteInitialRole('teacher');
      setIsKitestLiteOpen(true);
    }
    setCurrentTab('admin');
    window.dispatchEvent(new Event('kitest:auth_ready'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLockAdmin = () => {
    playKitestSound('click', soundEnabled);
    if (adminSessionToken) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'x-admin-session': adminSessionToken },
      }).catch(() => {});
    }
    setAdminSessionToken('');
    setInMemoryAdminSessionToken('');
    if (currentTab === 'admin') {
      setCurrentTab('home');
    }
  };

  const handleLogout = () => {
    playKitestSound('click', soundEnabled);
    if (adminSessionToken) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { 'x-admin-session': adminSessionToken },
      }).catch(() => {});
    }
    setCurrentUser(null);
    setAdminSessionToken('');
    setInMemoryAdminSessionToken('');
    clearInMemoryUserSessionToken();
    clearInMemoryUserContext();
    setHasEnteredPortal(false);
    void signOutGoogleAccount();
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      sessionStorage.removeItem('kitest_entered_session_v1');
    } catch {}
    setSelectedTest(null);
    setAuthPortalMode('login');
    setCurrentTab('home');
    window.dispatchEvent(new Event('kitest:auth_ready'));
  };

  const handleDirectGoogleSignIn = async () => {
    if (landingGoogleLoading) return;
    playKitestSound('click', soundEnabled);
    setLandingGoogleError('');
    setLandingGoogleLoading(true);
    try {
      const verifiedGoogle = await signInWithRealGooglePopup();
      const res = await fetch('/api/auth/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: verifiedGoogle.email,
          name: verifiedGoogle.name,
          avatarUrl: verifiedGoogle.photoURL,
          idToken: verifiedGoogle.idToken,
          googleUid: verifiedGoogle.uid,
          requireExistingOnly: true,
          institution: 'Google Account Foydalanuvchisi',
        }),
      });
      const data = await res.json();
      if (res.status === 404 && data.needsRegistration) {
        setLandingGoogleError('');
        setAuthGooglePrefill({
          email: data.verifiedEmail || verifiedGoogle.email,
          name: data.verifiedName || verifiedGoogle.name,
          avatarUrl: data.verifiedAvatarUrl || verifiedGoogle.photoURL,
          idToken: verifiedGoogle.idToken,
          uid: data.verifiedUid || verifiedGoogle.uid,
          notice: 'Siz hali röyxatdan ötmagansiz! Istasangiz qolgan maydonlarni töldirib röyxatdan öting — email tasdiqlandi.',
        });
        setAuthMode('register');
        setIsAuthOpen(true);
        return;
      }
      if ((data.requires2FA || data.requiresTwoFactor) && data.challengeToken) {
        setLandingTwoFaChallenge({
          challengeToken: data.challengeToken,
          methods: data.methods || data.availableMethods || ['email'],
          maskedEmail: data.maskedEmail || verifiedGoogle.email,
          maskedPhone: data.maskedPhone,
          email: data.email || verifiedGoogle.email,
        });
      } else if (res.ok && data.user) {
        handleAuthSuccess(
          data.user,
          Array.isArray(data.users) ? data.users : undefined,
          data.sessionToken,
          data.adminSessionToken
        );
      } else {
        setLandingGoogleError(data.error || 'Google orqali kirishda xatolik yuz berdi.');
      }
    } catch (err: unknown) {
      const parsed = getGoogleAuthErrorMessage(err);
      if (!parsed.cancelled) {
        setLandingGoogleError(parsed.message);
      }
    } finally {
      setLandingGoogleLoading(false);
    }
  };

  const handleSelectTest = (test: TestItem) => {
    playKitestSound('click', soundEnabled);
    setSelectedTest(test);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveUserToLocalStorage = (userObj: User | null) => {
    try {
      if (
        !userObj ||
        userObj.isIncognito ||
        userObj.role === 'admin' ||
        userObj.email?.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase()
      ) {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      } else {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(userObj));
      }
    } catch {}
  };

  // Direct Photo Upload handler from Sidebar
  const handleDirectUnmodifiedPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;
    if (!file.type.startsWith('image/')) return;
    try {
      const optimizedDataUrl = await readAndOptimizeAvatarFile(file);
      if (!optimizedDataUrl) return;
      const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/users/${currentUser.id}/profile`, {
        method: 'PUT',
        headers: hdrs,
        body: JSON.stringify({
          avatarUrl: optimizedDataUrl,
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        playKitestSound('success', soundEnabled);
        setCurrentUser(data.user);
        saveUserToLocalStorage(data.user);
        if (Array.isArray(data.users)) {
          setUsers(data.users);
        }
        await fetchPlatformState();
      }
    } catch {}
    e.target.value = '';
  };

  const isMainAdmin = Boolean(isAdminUnlocked);

  // Global Screenshot Protection Enforcement ("saytdagi ma'lumotlarni skrinshot qilib bo'lmasin faqat admin ruxsat bergan odamgina qila olsin")
  const canTakeScreenshot =
    !screenshotProtectionEnabled ||
    isMainAdmin ||
    Boolean(currentUser?.screenshotAllowed);

  useEffect(() => {
    if (canTakeScreenshot) return;

    const triggerBlockAlert = () => {
      setScreenshotBlockedAlert(true);
      try {
        navigator.clipboard?.writeText(
          "KITEST: Skrinshot qilish taqiqlangan! Faqat Bosh Admin ruxsat bergan foydalanuvchilar skrinshot qila oladi."
        );
      } catch {}
      setTimeout(() => setScreenshotBlockedAlert(false), 3500);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'PrintScreen' ||
        (e.metaKey && e.shiftKey && (e.key === '3' || e.key === '4' || e.key === '5' || e.key.toLowerCase() === 's')) ||
        (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 's') ||
        (e.ctrlKey && e.key.toLowerCase() === 'p')
      ) {
        e.preventDefault();
        triggerBlockAlert();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen') {
        triggerBlockAlert();
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('contextmenu', handleContextMenu);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [canTakeScreenshot]);

  const handleToggleGlobalScreenshotProtection = async (enabled: boolean) => {
    try {
      const hdrs = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
        'x-user-email': currentUser?.email || ADMIN_EMAIL,
      });
      const res = await fetch('/api/admin/security/toggle-screenshot', {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({ enabled }),
      });
      if (res.ok) {
        setScreenshotProtectionEnabled(enabled);
        await fetchPlatformState();
      }
    } catch {}
  };

  const isCreatorOrAdmin = true;

  // Send real-time presence & current activity heartbeat so Online Users, Tutorial, and Admin Monitor see live activity
  useEffect(() => {
    const sendHeartbeat = async () => {
      try {
        const activityLabel = selectedTest
          ? `Test yechmoqda: #${selectedTest.id} ${selectedTest.title}`
          : currentTab === 'majlis'
          ? '🎥 Video Majlisda'
          : currentTab === 'chat'
          ? '💬 Onlayn Chatda'
          : currentTab === 'create_test'
          ? '📝 Yangi test yaratmoqda'
          : currentTab === 'courses'
          ? '🎬 Video Kurs ko‘rmoqda'
          : currentTab === 'problems' || currentTab === 'tests'
          ? '📚 Testlar arxivida'
          : currentTab === 'admin'
          ? '🛡️ Admin Panelda'
          : 'Asosiy sahifada';

        const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch('/api/presence/heartbeat', {
          method: 'POST',
          headers: hdrs,
          credentials: 'include',
          body: JSON.stringify({
            userId: currentUser?.id || 'guest_active',
            name: currentUser?.name || 'Mehmon Foydalanuvchi',
            username: currentUser?.username || 'mehmon',
            role: currentUser?.role || 'user',
            region: currentUser?.region || 'Toshkent',
            rating: currentUser?.rating || 1200,
            totalScore: currentUser?.totalScore || 0,
            avatarUrl: currentUser?.avatarUrl,
            avatarEmoji: currentUser?.avatarEmoji || '🚀',
            currentTab,
            currentActivity: activityLabel,
            deviceLabel: window.innerWidth < 768 ? 'Mobil Qurilma' : 'Kompyuter (Web)',
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.onlineUsers)) {
            setOnlineUsers(
              dedupeByKey(data.onlineUsers, (u: any) => u?.userId || u?.id)
            );
          }
          if (Array.isArray(data.pendingInvites) && data.pendingInvites.length > 0 && currentUser?.id) {
            for (const inv of data.pendingInvites) {
              const matchesMe =
                inv?.targetUserId === currentUser.id ||
                inv?.targetUsername?.toLowerCase() === currentUser.username?.toLowerCase();
              if (inv?.id && matchesMe && !seenInviteIdsRef.current.has(inv.id)) {
                seenInviteIdsRef.current.add(inv.id);
                setIncomingInvite(inv);
                playIncomingCallRingtone();
                break;
              }
            }
          }
          if (Array.isArray(data.pendingCallSignals) && data.pendingCallSignals.length > 0 && currentUser?.id) {
            for (const sig of data.pendingCallSignals) {
              handleIncomingCallSignal(sig);
            }
          }
        }
      } catch {}
    };

    sendHeartbeat();
    const intervalMs = currentUser && !currentUser.isIncognito ? 2500 : 4000;
    const timer = setInterval(sendHeartbeat, intervalMs);
    return () => clearInterval(timer);
  }, [currentUser, currentTab, selectedTest]);

  const customContainerStyle = useMemo<React.CSSProperties>(() => {
    const baseStyle: React.CSSProperties = {};
    if (bgConfig.fontFamily === 'mono') {
      baseStyle.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    } else if (bgConfig.fontFamily === 'serif') {
      baseStyle.fontFamily = 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif';
    } else if (bgConfig.fontFamily === 'rounded') {
      baseStyle.fontFamily = '"Nunito", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    }
    if (bgConfig.fontScale && bgConfig.fontScale !== 100) {
      baseStyle.zoom = `${bgConfig.fontScale}%`;
    }

    if (bgConfig.mode === 'solid') {
      return { ...baseStyle, backgroundColor: bgConfig.solidColor, backgroundImage: 'none' };
    }
    if (bgConfig.mode === 'gradient') {
      return {
        ...baseStyle,
        background: `linear-gradient(${bgConfig.gradientAngle || 135}deg, ${bgConfig.gradientStart} 0%, ${bgConfig.gradientEnd} 100%)`,
      };
    }
    if (bgConfig.mode === 'preset') {
      const found = BACKGROUND_PRESETS.find((p) => p.id === bgConfig.presetId);
      if (found && found.id !== 'default-dark' && found.id !== 'clean-light') {
        return { ...baseStyle, background: found.cssBackground };
      }
    }
    return baseStyle;
  }, [bgConfig]);

  const openKitestQuizWithCurtain = (role: 'portal' | 'teacher' | 'student' = 'portal') => {
    setLiteInitialRole(role);
    setQuizCurtainPhase('expanding');
    setIsQuizCurtainActive(true);
    setTimeout(() => {
      setIsKitestLiteOpen(true);
      setQuizCurtainPhase('fading');
    }, 260);
    setTimeout(() => {
      setIsQuizCurtainActive(false);
    }, 540);
  };

  const handlePlayTestAsQuiz = useCallback(
    (test: TestItem, mode: 'solo' | 'bots' | 'live' | 'minigame' = 'bots') => {
      setSelectedTest(null);
      setLiteAiDraft(null);
      setLiteSourceTest({ test, mode });
      openKitestQuizWithCurtain('portal');
    },
    []
  );

  const navigateTab = (tab: NavTab) => {
    playKitestSound('click', soundEnabled);
    if (tab === 'kitest_lite') {
      openKitestQuizWithCurtain('portal');
      if (window.innerWidth < 640) {
        setSidebarOpen(false);
      }
      return;
    }
    if (tab !== currentTab) {
      if (sectionPulseTimerRef.current) {
        window.clearTimeout(sectionPulseTimerRef.current);
      }
      setSectionPulseSeq((s) => s + 1);
      sectionPulseTimerRef.current = window.setTimeout(() => {
        setSectionPulseSeq(0);
      }, 420);
    }
    setSelectedTest(null);
    if (tab !== 'create_test') {
      setAiLiveTestDraft(null);
    }
    setCurrentTab(tab);
    if (TAB_TO_HASH[tab]) {
      window.location.hash = TAB_TO_HASH[tab];
    }
    if (window.innerWidth < 640) {
      setSidebarOpen(false);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const closeSideDrawerOnSmallScreen = () => {
      setIsAiSideDrawerOpen(false);
    };

    const handleAiAction = (ev: Event) => {
      const detail = (ev as CustomEvent<any>)?.detail;
      if (!detail || typeof detail !== 'object') return;

      if (detail.type === 'chat_artifact' && Array.isArray(detail.files)) {
        const htmlFile =
          detail.files.find((f: any) => f.path === 'index.html') || detail.files[0];
        if (htmlFile?.content) {
          setRemixAiApp({
            id: detail.projectKey || `art_${Date.now()}`,
            slug: detail.projectKey || `art-${Date.now()}`,
            title: String(detail.title || 'KITEST AI Loyiha'),
            description: String(detail.summary || ''),
            mode: (detail.projectType || 'website') as any,
            prompt: String(detail.title || ''),
            htmlCode: String(htmlFile.content),
            files: detail.files,
            authorId: currentUser?.id || '',
            authorName: currentUser?.name || 'KITESTAI',
            viewsCount: 0,
            likesUserIds: [],
            createdAt: new Date().toISOString(),
          });
          closeSideDrawerOnSmallScreen();
          navigateTab('gemini_ai');
        }
        return;
      }

      if (detail.type === 'open_platform_test' && detail.test) {
        const createdTest = detail.test as TestItem;
        setTests((prev) =>
          prev.some((t) => t.id === createdTest.id)
            ? prev.map((t) => (t.id === createdTest.id ? createdTest : t))
            : [createdTest, ...prev]
        );
        closeSideDrawerOnSmallScreen();
        if (!detail.isDraftOnly) {
          void fetchPlatformState();
        }
        if (detail.liveBuild) {
          setSelectedTest(null);
          setEditingTest(detail.editMode ? createdTest : null);
          setAiLiveTestDraft({ test: createdTest, nonce: Date.now() });
          navigateTab('create_test');
        } else {
          setAiLiveTestDraft(null);
          setEditingTest(null);
          navigateTab('tests_list');
          if (detail.autoOpen !== false) {
            setSelectedTest(createdTest);
          }
        }
        return;
      }

      if (detail.type === 'open_video_course' && detail.course) {
        const newCourse = detail.course as CourseItem;
        setCourses((prev) => [
          newCourse,
          ...prev.filter((c) => c.id !== newCourse.id),
        ]);
        setAiSelectedCourseId(newCourse.id);
        closeSideDrawerOnSmallScreen();
        if (!detail.isDraftOnly) {
          void fetchPlatformState();
        }
        navigateTab('courses');
        return;
      }

      if (detail.type === 'open_kitest_quiz') {
        closeSideDrawerOnSmallScreen();
        void fetchPlatformState();
        if (detail.role === 'student' && detail.launchPin) {
          setLiteJoinPin(String(detail.launchPin));
          setLiteAiDraft(null);
          openKitestQuizWithCurtain('student');
        } else {
          setLiteAiDraft({
            quizKey: detail.quizKey,
            title: detail.title,
            subject: detail.subject,
            topic: detail.topic,
            questions: Array.isArray(detail.questions) ? detail.questions : undefined,
            launchPin: detail.launchPin,
          });
          openKitestQuizWithCurtain('teacher');
        }
        return;
      }

      if (detail.type === 'open_blog_post') {
        closeSideDrawerOnSmallScreen();
        void fetchPlatformState();
        navigateTab('blogs');
        return;
      }

      if (detail.type === 'open_3d_book') {
        closeSideDrawerOnSmallScreen();
        void fetchPlatformState();
        navigateTab('books_3d');
        return;
      }

      if (detail.type === 'open_chat_room') {
        closeSideDrawerOnSmallScreen();
        void fetchPlatformState();
        navigateTab(detail.tab === 'chat' ? 'chat' : 'kitestgram');
        return;
      }

      if (detail.type === 'control_ui') {
        if (detail.theme === 'dark' || detail.theme === 'light') {
          applyPlatformTheme(detail.theme);
        }
        if (detail.snowMode === 'on' || detail.snowMode === 'off' || detail.snowMode === 'toggle') {
          setNewYearMode((prev) => {
            const next = detail.snowMode === 'on' ? true : detail.snowMode === 'off' ? false : !prev;
            try {
              localStorage.setItem('kitest_new_year_mode', String(next));
              window.dispatchEvent(new Event('kitest:newyear-change'));
            } catch {}
            return next;
          });
        }
        if (detail.triggerSanta) {
          triggerSantaFlightNow();
        }
        if (detail.emotionBurst) {
          triggerScreenEmotionBurst(String(detail.emotionBurst), 14);
        }
        const modal = String(detail.openModal || '').trim();
        if (modal === 'profile') {
          if (currentUser && !currentUser.isIncognito) {
            setViewingUser(null);
            setIsProfileOpen(true);
          }
        } else if (modal === 'certificates') {
          setIsCertificatesStoreOpen(true);
        } else if (modal === 'lucky_wheel') {
          setIsLuckyWheelOpen(true);
        } else if (modal === 'invite') {
          openInviteModal();
        } else if (modal === 'bg_customizer') {
          setIsBgCustomizerOpen(true);
        } else if (modal === 'tutorial') {
          setIsOnboardingOpen(true);
        }
        return;
      }

      if (detail.type === 'navigate') {
        const sec = String(detail.section || '').trim();
        closeSideDrawerOnSmallScreen();
        if (sec === 'kitest_lite') {
          openKitestQuizWithCurtain('portal');
        } else if (sec === 'kitest_lite_create') {
          openKitestQuizWithCurtain('teacher');
        } else if (sec === 'kitest_lite_join') {
          openKitestQuizWithCurtain('student');
        } else if (sec === 'profile') {
          if (currentUser && !currentUser.isIncognito) {
            setViewingUser(null);
            setIsProfileOpen(true);
          }
        } else if (sec === 'admin') {
          if (isAdminUnlocked) {
            navigateTab('admin');
          }
        } else if (sec === 'memory_games') {
          navigateTab('memory_games');
          if (detail.gameType) {
            setTimeout(() => {
              window.dispatchEvent(
                new CustomEvent('kitest:memory_game_select', { detail: detail.gameType })
              );
            }, 120);
          }
        } else {
          const validTabs: NavTab[] = [
            'home',
            'problems',
            'tests',
            'tests_list',
            'duels',
            'code_arena',
            'activity_map',
            'courses',
            'books_3d',
            'study_plans',
            'algorithms',
            'roadmap',
            'my_classes',
            'create_test',
            'gemini_ai',
            'kitestgram',
            'contests',
            'submissions',
            'leaderboard',
            'all_users',
            'subscriptions',
            'blogs',
            'chat',
            'majlis',
            'gameball',
            'how_it_works',
            'our_team',
            'shop',
            'raqamli_ustoz',
            'workspace',
            'memory_games',
            'memory_core',
            'ai_apps',
          ];
          if (validTabs.includes(sec as NavTab)) {
            navigateTab(sec as NavTab);
          }
        }
      }
    };

    window.addEventListener('kitest:ai_action', handleAiAction);
    return () => window.removeEventListener('kitest:ai_action', handleAiAction);
  }, [currentUser, isAdminUnlocked, openInviteModal]);

  // KITEST Standard Hash-Based URL Routing Listener
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash || '';
      if (!hash || hash === '#/' || hash === '#/home') {
        if (currentTab !== 'home') setCurrentTab('home');
        return;
      }
      if (
        hash.startsWith('#/user/') ||
        hash.startsWith('#/profile/') ||
        hash.startsWith('#/student/')
      ) {
        const uName = decodeURIComponent(hash.split('/')[2] || '')
          .trim()
          .replace(/^@+/, '')
          .toLowerCase();
        if (uName) {
          const found = users.find(
            (u) =>
              (u.username || '').toLowerCase() === uName ||
              (u.id || '').toLowerCase() === uName ||
              (u.username || '').toLowerCase().includes(uName) ||
              (u.name || '').toLowerCase().includes(uName)
          );
          if (found) {
            setViewingUser(found);
            setIsProfileOpen(true);
            return;
          }
        }
      }
      const matched = HASH_TO_TAB[hash];
      if (matched && matched !== currentTab) {
        if (sectionPulseTimerRef.current) {
          window.clearTimeout(sectionPulseTimerRef.current);
        }
        setSectionPulseSeq((s) => s + 1);
        sectionPulseTimerRef.current = window.setTimeout(() => {
          setSectionPulseSeq(0);
        }, 420);
        setSelectedTest(null);
        setCurrentTab(matched);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    const handlePopState = () => {
      const slug = extractPublishedSlugFromLocation();
      setPublishedAppSlug(slug);
    };
    window.addEventListener('popstate', handlePopState);
    if (window.location.hash) {
      handleHashChange();
    }
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [users, currentTab]);

  // Concurrency Guard: Single active session per account ("bitta accountga bir paytning ozida ikkikishi kirib bolmasoin")
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    let reconnectTimer: any = null;

    const connectWs = () => {
      try {
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/chat`);
        wsRef.current = ws;
        ws.onopen = () => {
          if (currentUser?.id && ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'presence:identify',
                user: currentUser,
                currentTab,
              })
            );
          }
        };
        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (typeof data?.type === 'string' && data.type.startsWith('call:')) {
              handleIncomingCallSignal(data);
              return;
            }
            if (data.type === 'auth:force_logout') {
              if (currentUser && data.userId === currentUser.id && data.forceRevoke === true) {
                const currentStoredToken = getInMemoryUserSessionToken();
                if (data.newSessionToken && data.newSessionToken !== currentStoredToken) {
                  playKitestSound('warning', soundEnabled);
                  setCurrentUser(null);
                  setHasEnteredPortal(false);
                  clearInMemoryUserSessionToken();
                  try {
                    localStorage.removeItem(AUTH_STORAGE_KEY);
                  } catch {}
                  setSecurityAlertMessage(
                    data.reason ||
                      "⚠️ Xavfsizlik ogohlantiruvi: Sessiyangiz xavfsizlik sozlamalari orqali yakunlandi. Qaytadan kiring!"
                  );
                  setIsSecurityAlertOpen(true);
                }
              }
            } else if (data.type === 'tests:updated' && Array.isArray(data.tests)) {
              setTests(dedupeList<TestItem>(data.tests, (t) => t?.id));
            } else if (data.type === 'courses:updated' && Array.isArray(data.courses)) {
              setCourses(dedupeList<CourseItem>(data.courses, (c) => c?.id));
            } else if (data.type === 'users:updated' && Array.isArray(data.users)) {
              const nextUsers = dedupeList<User>(data.users, (u) => u?.id);
              setUsers(nextUsers);
              if (currentUser) {
                const refreshedMe = nextUsers.find((u) => u.id === currentUser.id);
                if (refreshedMe) {
                  const mergedMe = { ...currentUser, ...refreshedMe };
                  setCurrentUser(mergedMe);
                  saveUserToLocalStorage(mergedMe);
                }
              }
            } else if (data.type === 'invite:incoming' && data.invite) {
              const inv = data.invite;
              if (
                currentUser &&
                (inv.targetUserId === currentUser.id ||
                  inv.targetUsername?.toLowerCase() === currentUser.username?.toLowerCase())
              ) {
                if (inv.id && seenInviteIdsRef.current.has(inv.id)) return;
                if (inv.id) seenInviteIdsRef.current.add(inv.id);
                setIncomingInvite(inv);
                playIncomingCallRingtone();
              }
            } else if (data.type === 'invite:response') {
              if (currentUser && data.senderId === currentUser.id) {
                if (data.accepted) {
                  playKitestSound('victory', soundEnabled);
                  if (data.inviteType === 'duel') {
                    navigateTab('duels');
                  } else if (data.inviteType === 'majlis') {
                    navigateTab('majlis');
                  } else if (data.inviteType === 'kitestgram') {
                    navigateTab('kitestgram');
                  } else if (data.inviteType === 'quiz') {
                    openKitestQuizWithCurtain(data.pin ? 'student' : 'portal');
                    if (data.pin) setLiteJoinPin(String(data.pin));
                  } else if (data.inviteType === 'trade') {
                    setIsExchangeModalOpen(true);
                  }
                } else {
                  playKitestSound('warning', soundEnabled);
                }
              }
            }
          } catch {}
        };
        ws.onclose = () => {
          if (wsRef.current === ws) wsRef.current = null;
          reconnectTimer = setTimeout(connectWs, 3500);
        };
      } catch {}
    };

    connectWs();
    return () => {
      if (wsRef.current === ws) wsRef.current = null;
      if (ws) ws.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [currentUser, soundEnabled, currentTab, handleIncomingCallSignal]);

  // User Presence & 2-Minute Inactivity Prompt ("har ikkiminutda korilmagan bolsa korish spraydi")
  useEffect(() => {
    const markActive = () => {
      lastActiveTimeRef.current = Date.now();
    };

    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const checkInterval = setInterval(() => {
      // 2 minutes = 120,000 milliseconds
      const idleMs = Date.now() - lastActiveTimeRef.current;
      if (idleMs >= 120000 && !isIdlePromptOpen && hasEnteredPortal) {
        setIsIdlePromptOpen(true);
      }
    }, 5000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      clearInterval(checkInterval);
    };
  }, [isIdlePromptOpen, hasEnteredPortal]);

  // Every 2-minute registration reminder for guests / incognito users
  useEffect(() => {
    if (publishedBookSlug || publishedAppSlug) return;
    if (currentUser && !currentUser.isIncognito) {
      setIsGuestSignupPromptOpen(false);
      return;
    }
    const timer = setInterval(() => {
      if (!isAuthOpen && !isAdminModalOpen && !isSecurityAlertOpen) {
        setIsGuestSignupPromptOpen(true);
      }
    }, 120000);
    return () => clearInterval(timer);
  }, [currentUser, publishedBookSlug, publishedAppSlug, isAuthOpen, isAdminModalOpen, isSecurityAlertOpen]);

  // Periodic active session validation (only logs out on explicit security revocation)
  useEffect(() => {
    if (!currentUser || currentUser.isIncognito) return;

    const interval = setInterval(async () => {
      const liveToken = getInMemoryUserSessionToken();
      if (!liveToken) return;
      try {
        const res = await fetch(
          `/api/auth/session-check?userId=${encodeURIComponent(
            currentUser.id
          )}&sessionToken=${encodeURIComponent(liveToken)}`
        );
        if (res.status === 409) {
          const body = await res.json().catch(() => ({}));
          if (body?.explicitRevoked !== true) return;
          playKitestSound('warning', soundEnabled);
          setCurrentUser(null);
          setHasEnteredPortal(false);
          clearInMemoryUserSessionToken();
          try {
            localStorage.removeItem(AUTH_STORAGE_KEY);
          } catch {}
          setSecurityAlertMessage(
            body.reason ||
              "⚠️ Xavfsizlik ogohlantiruvi: Sessiyangiz xavfsizlik sozlamalari orqali yakunlandi. Qaytadan kiring!"
          );
          setIsSecurityAlertOpen(true);
        }
      } catch {}
    }, 10000);

    return () => clearInterval(interval);
  }, [currentUser, soundEnabled]);

  const openDedicatedAuthPage = (
    mode: 'login' | 'register' | 'admin' = 'login'
  ) => {
    playKitestSound('click', soundEnabled);
    setSelectedTest(null);
    if (mode === 'admin') {
      setIsAdminModalOpen(true);
      return;
    }
    setAuthMode(mode);
    setIsAuthOpen(true);
  };

  const goToFullAuthPortal = (
    mode: 'login' | 'register' | 'admin' = 'login'
  ) => {
    playKitestSound('click', soundEnabled);
    setSelectedTest(null);
    setAuthPortalMode(mode);
    setCurrentTab('auth_portal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div
      style={customContainerStyle}
      className={`min-h-screen flex flex-col font-sans relative ${
        theme === 'light'
          ? 'kitest-bg-light text-slate-900'
          : 'kitest-bg-dark text-slate-100'
      }`}
    >
      {/* Hidden input for 100% unmodified user photo upload */}
      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleDirectUnmodifiedPhotoUpload}
        className="hidden"
      />

      {/* Fixed User-Uploaded Custom Wallpaper Layer (if mode === 'image') */}
      {bgConfig.mode === 'image' && bgConfig.imageUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <div
            className="w-full h-full bg-cover bg-center bg-no-repeat transition-all duration-300"
            style={{
              backgroundImage: `url(${bgConfig.imageUrl})`,
              filter: bgConfig.blurPx > 0 ? `blur(${bgConfig.blurPx}px)` : undefined,
              transform: bgConfig.blurPx > 0 ? 'scale(1.04)' : undefined,
            }}
          />
          <div
            className="absolute inset-0 bg-slate-950 transition-opacity duration-300"
            style={{ opacity: bgConfig.overlayOpacity }}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* STRICT 2-SCREEN SEPARATION:                                           */}
      {/* OYNA 1 (!hasEnteredPortal || (!currentUser && !isAdminUnlocked)):     */}
      {/*         BIRINCHI KIRGANDAGI KIRISH (LOGIN / REGISTER) OYNASI          */}
      {/* OYNA 2 (hasEnteredPortal && (currentUser || isAdminUnlocked)):        */}
      {/*         KIRISHDAN KEYINGI ASOSIY DASHBOARD OYNA                       */}
      {/* 0. SPLASH / LOADING SCREEN (100% Matching k3BbK.jpg) */}
      {splashLoading && (
        <KitestSplashScreen
          progress={splashProgress}
          onFinish={() => setSplashLoading(false)}
        />
      )}

      {publishedBookSlug ? (
        <PublishedBookReaderView
          slug={publishedBookSlug}
          onBackToPlatform={() => {
            setPublishedBookSlug('');
            window.history.replaceState({}, '', '/');
          }}
        />
      ) : publishedAppSlug ? (
        <PublishedAiAppView
          slug={publishedAppSlug}
          onBackToPlatform={() => {
            setPublishedAppSlug('');
            window.history.replaceState({}, '', '/');
          }}
          onRemixInStudio={(app) => {
            setPublishedAppSlug('');
            setRemixAiApp(app);
            window.history.replaceState({}, '', '/');
            setCurrentTab('gemini_ai');
          }}
        />
      ) : (!currentUser && !isAdminUnlocked) || currentTab === 'auth_portal' ? (
        <div className="relative z-10 min-h-screen flex flex-col">
          <KitestSkyLandingView
            currentUser={currentUser}
            isAdminUnlocked={isAdminUnlocked}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            tests={tests}
            users={users}
            onOpenAuth={(mode) => {
              setAuthMode(mode);
              setIsAuthOpen(true);
            }}
            onGoogleSignIn={handleDirectGoogleSignIn}
            googleLoading={landingGoogleLoading}
            googleError={landingGoogleError}
            onOpenFaceId={() => setIsFaceScannerOpen(true)}
            onOpenIncognito={() => {
              const incognitoUser: User = {
                id: `incognito_${Date.now()}`,
                name: 'Inkognito Foydalanuvchi',
                username: 'inkognito_rejim',
                email: 'incognito@kitest.uz',
                role: 'user',
                rating: 1200,
                ratingTitle: '🕵️ Inkognito',
                solvedCount: 0,
                totalScore: 0,
                coins: 25,
                stars: 1,
                starColor: 'blue',
                starRankTitle: 'Inkognito',
                scoreMultiplier: 1,
                rank: 0,
                region: 'Toshkent shahri',
                district: 'Yunusobod tumani',
                institution: 'Inkognito Sessiya',
                bio: "Accountsiz inkognito rejim orqali kirilgan.",
                avatarEmoji: '🕵️',
                customBadge: '🕵️ INKOGNITO',
                isIncognito: true,
              };
              handleAuthSuccess(incognitoUser);
            }}
            onSelectTest={handleSelectTest}
            onNavigateTab={(tab) => {
              navigateTab(tab);
            }}
            onOpenAiDrawer={() => setIsAiSideDrawerOpen(true)}
          />
        </div>
      ) : (
        <div className="relative z-10 h-screen overflow-hidden flex flex-row">
          {/* Mobile backdrop when sidebar is open on small screens */}
          {sidebarOpen && (
            <div
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 z-30 sm:hidden"
            />
          )}

          {/* LEFT SIDEBAR: Clean Mohirdev Dual-Theme Navigation */}
          {sidebarOpen && (
            <aside className="fixed sm:static inset-y-0 left-0 w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col h-screen overflow-y-auto z-40 select-none">
              {/* Brand Header */}
              <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => navigateTab('home')}
                  className="flex items-center gap-2.5 cursor-pointer text-left"
                  title="Boş sahifa"
                >
                  <KitestKiteLogo size={34} showWordmark={true} showSlogan={true} />
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
                  title="Menyuni yopiş"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3.5 space-y-4 flex-1 overflow-y-auto">
                {/* User Profile Card */}
                {currentUser ? (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={currentUser.avatarUrl || KIDTEST_LOGO_DATA_URL}
                        alt={currentUser.name}
                        referrerPolicy="no-referrer"
                        onClick={() => setIsProfileOpen(true)}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).src = KIDTEST_LOGO_DATA_URL;
                        }}
                        className="w-11 h-11 rounded-full object-cover border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {currentUser.name}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums font-semibold mt-0.5 text-slate-600 dark:text-slate-300">
                          <span>{(currentUser.totalScore ?? 0).toLocaleString()} ball</span>
                          <span>·</span>
                          <span>{(currentUser.coins ?? 0).toLocaleString()} coin</span>
                        </div>
                        <div className="text-[11px] text-blue-600 dark:text-sky-400 font-medium mt-0.5">
                          {currentUser.rankClass || 'A'} daraja · {currentUser.stars ?? 0} yulduz
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsProfileOpen(true)}
                      className="w-full py-1.5 px-3 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
                    >
                      Profilni tahrirlaş
                    </button>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      Mehmon rejimi
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Test natijalari va yutuqlarni saqlaş uçun hisobingizga kiring.
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => openDedicatedAuthPage('login')}
                        className="py-1.5 px-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <LogIn className="w-3 h-3" />
                        <span>Kiriş</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openDedicatedAuthPage('register')}
                        className="py-1.5 px-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-1 border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>Röyxatdan</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Face ID Quick Login */}
                <button
                  type="button"
                  onClick={() => setIsFaceScannerOpen(true)}
                  className="w-full py-2 px-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-700 dark:text-sky-300 border border-blue-200 dark:border-blue-800/60 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ScanFace className="w-4 h-4" />
                  <span>Face ID bilan kiriş</span>
                </button>

                {/* #0 TOP FEATURE: KITEST QUIZ (KAHOOT-STYLE) */}
                <button
                  type="button"
                  onClick={() => navigateTab('kitest_lite')}
                  className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#46178f] to-indigo-600 hover:from-[#5a22b5] hover:to-indigo-500 text-white text-xs font-extrabold flex items-center justify-between gap-2 shadow-md shadow-violet-600/25 cursor-pointer transition-all"
                >
                  <span className="flex items-center gap-2">
                    <Gamepad2 className="w-4 h-4 shrink-0" />
                    <span>KITEST QUIZ</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-white text-[#46178f] text-[10px] font-black tracking-wider">
                    NEW
                  </span>
                </button>

                {/* ASOSIY */}
                <div className="space-y-1">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Asosiy
                  </div>

                  <button
                    type="button"
                    onClick={() => navigateTab('home')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'home' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <HomeIcon className="w-4 h-4 shrink-0" />
                    <span>Boş sahifa</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('problems')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer whitespace-nowrap ${
                      currentTab === 'problems' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>Masalalar</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums opacity-75">
                      {tests.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('tests_list')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer whitespace-nowrap ${
                      (currentTab === 'tests_list' || currentTab === 'tests') && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <ClipboardCheck className="w-4 h-4 shrink-0" />
                      <span>Testlar</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums opacity-75">
                      {tests.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('code_arena')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'code_arena' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Terminal className="w-4 h-4 shrink-0" />
                    <span>Kod Poligoni</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('duels')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'duels' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Swords className="w-4 h-4 shrink-0" />
                    <span>1v1 Duellar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('memory_games')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'memory_games' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Brain className="w-4 h-4 shrink-0" />
                    <span>Xotira Öyinlari</span>
                  </button>
                </div>

                {/* AI & BULUT */}
                <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    AI va Bulut
                  </div>

                  <button
                    type="button"
                    onClick={() => navigateTab('gemini_ai')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'gemini_ai' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <KitestAiAvatar size="xs" variant="squircle" surface="auto" />
                    <span>AI Ustoz (KitestAI)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('memory_core')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer whitespace-nowrap ${
                      currentTab === 'memory_core' && !selectedTest
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Database className="w-4 h-4 shrink-0 text-amber-500" />
                      <span>Memory Core</span>
                    </span>
                    {pendingMemorySyncCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 text-[10px] font-mono font-bold tabular-nums">
                        {pendingMemorySyncCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('create_test')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'create_test' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <PlusCircle className="w-4 h-4 shrink-0" />
                    <span>Test Yaratiş</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('workspace')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'workspace' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Cloud className="w-4 h-4 shrink-0" />
                    <span>Bulut &amp; Eslatmalar</span>
                  </button>
                </div>

                {/* TA'LIM */}
                <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Ta&apos;lim va Resurslar
                  </div>

                  <button
                    type="button"
                    onClick={() => navigateTab('courses')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer whitespace-nowrap ${
                      currentTab === 'courses' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Youtube className="w-4 h-4 shrink-0" />
                      <span>Video Kurslar</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums opacity-75">
                      {courses.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('contests')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer whitespace-nowrap ${
                      currentTab === 'contests' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Trophy className="w-4 h-4 shrink-0" />
                      <span>Olimpiadalar</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums opacity-75">
                      {Math.max(1, contests.length)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('books_3d')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer whitespace-nowrap ${
                      currentTab === 'books_3d' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <BookOpen className="w-4 h-4 shrink-0" />
                      <span>3D Kitoblar</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums opacity-75">
                      {books.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('study_plans')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'study_plans' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Target className="w-4 h-4 shrink-0" />
                    <span>Öquv rejalari</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('algorithms')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'algorithms' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Cpu className="w-4 h-4 shrink-0" />
                    <span>Algoritmlar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('roadmap')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'roadmap' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Compass className="w-4 h-4 shrink-0" />
                    <span>Yöl xaritasi</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('my_classes')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'my_classes' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <GraduationCap className="w-4 h-4 shrink-0" />
                    <span>Mening sinflarim</span>
                  </button>
                </div>

                {/* HAMJAMIYAT */}
                <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Hamjamiyat
                  </div>

                  <button
                    type="button"
                    onClick={() => navigateTab('all_users')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between cursor-pointer whitespace-nowrap ${
                      (currentTab === 'all_users' || currentTab === 'leaderboard') && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Users className="w-4 h-4 shrink-0" />
                      <span>Reyting va A&apos;zolar</span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums opacity-75">
                      {users.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('kitestgram')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      (currentTab === 'kitestgram' || currentTab === 'chat') && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>KitestGram Chat</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('majlis')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'majlis' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Video className="w-4 h-4 shrink-0" />
                    <span>Video Majlis</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('blogs')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'blogs' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>Maqolalar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('shop')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'shop' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4 shrink-0" />
                    <span>Dökon</span>
                  </button>
                </div>

                {/* Pro Upgrade Card */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      KITEST Pro
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Çeksiz AI tahlil, olimpiada testlari va maxsus sertifikatlar.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsPremiumModalOpen(true)}
                    className="w-full py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs cursor-pointer transition-colors"
                  >
                    Faollaştiriş
                  </button>
                </div>

                {/* TIZIM */}
                <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                    Sozlamalar va Boşqaruv
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsCertificatesStoreOpen(true)}
                    className="sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    <Award className="w-4 h-4 shrink-0" />
                    <span>Sertifikatlar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsLuckyWheelOpen(true)}
                    className="sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>Omad barabani</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsBgCustomizerOpen(true)}
                    className="sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                    <span>Sozlamalar va Xavfsizlik</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsOnboardingOpen(true)}
                    className="sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    <HelpCircle className="w-4 h-4 shrink-0" />
                    <span>Qöllanma</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateTab('our_team')}
                    className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                      currentTab === 'our_team' && !selectedTest
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <HeartHandshake className="w-4 h-4 shrink-0" />
                    <span>Bizning jamoa</span>
                  </button>

                  {isMainAdmin && (
                    <button
                      type="button"
                      onClick={() => navigateTab('admin')}
                      className={`sidebar-neon-hover w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 cursor-pointer whitespace-nowrap ${
                        currentTab === 'admin' && !selectedTest
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>Boşqaruv paneli</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => openDedicatedAuthPage('login')}
                    className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-blue-600 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-4 h-4 shrink-0" />
                    <span>Hisob almaştiriş</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Çiqiş</span>
                  </button>
                </div>
              </div>
            </aside>
          )}

          {/* RIGHT WORKSPACE: Scrollable side-by-side results panel */}
          <div className="flex-1 min-w-0 flex flex-col h-screen overflow-y-auto">
            <Navbar
              currentTab={currentTab}
              setCurrentTab={navigateTab}
              currentUser={currentUser}
              isAdminUnlocked={isAdminUnlocked}
              theme={theme}
              onToggleTheme={handleToggleTheme}
              newYearMode={newYearMode}
              onToggleNewYearMode={handleToggleNewYearMode}
              onOpenBgCustomizer={() => setIsBgCustomizerOpen(true)}
              soundEnabled={soundEnabled}
              onToggleSound={handleToggleSound}
              chatMessagesCount={messages.length}
              coursesCount={courses.length}
              contestsCount={Math.max(1, contests.length)}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
              onOpenLogin={() => openDedicatedAuthPage('login')}
              onOpenRegister={() => openDedicatedAuthPage('register')}
              onOpenAdminModal={() => openDedicatedAuthPage('admin')}
              onOpenProfile={() => setIsProfileOpen(true)}
              onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
              onOpenLuckyWheel={() => setIsLuckyWheelOpen(true)}
              onOpenOnboardingGuide={() => {
                setOnboardingStep(0);
                setIsOnboardingOpen(true);
              }}
              globalSearchQuery={globalSearchQuery}
              onGlobalSearchChange={setGlobalSearchQuery}
              tests={tests}
              onSelectTest={handleSelectTest}
              onOpenPremium={() => setIsPremiumModalOpen(true)}
              onOpenCurrencyExchange={() => setIsExchangeModalOpen(true)}
              onRefreshState={fetchPlatformState}
              onLogout={handleLogout}
              onOpenRegions={() => setIsRegionsModalOpen(true)}
              kitestGramUrl={externalLinks.kitestGramUrl}
              raqamliUstozUrl={externalLinks.raqamliUstozUrl}
              onOpenInviteModal={openInviteModal}
              onOpenCallModal={() => openInviteModal({ defaultType: 'voice_call' })}
              onOpenQuizWithPin={(pin) => {
                setLiteJoinPin(pin);
                openKitestQuizWithCurtain('student');
              }}
            />

            {/* Main Right Results Area */}
            <main className="flex-1 p-4 sm:p-6 max-w-[1360px] w-full mx-auto">
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentTab}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                    {currentTab === 'home' ? (
                      <HomeView
                        tests={tests}
                        users={users}
                        submissions={submissions}
                        contests={contests}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        soundEnabled={soundEnabled}
                        bgConfig={bgConfig}
                        onChangeBgConfig={handleChangeBgConfig}
                        onOpenBgCustomizer={() => setIsBgCustomizerOpen(true)}
                        onSelectTest={handleSelectTest}
                        onNavigate={(tab) => navigateTab(tab)}
                        onOpenAuth={(mode) => openDedicatedAuthPage(mode)}
                        onOpenAdminModal={() => openDedicatedAuthPage('admin')}
                        onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
                        onOpenLuckyWheel={() => setIsLuckyWheelOpen(true)}
                        onOpenProfile={() => {
                          setViewingUser(currentUser);
                          setIsProfileOpen(true);
                        }}
                        onOpenImageShowcase={handleOpenImageShowcase}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          localStorage.setItem(
                            AUTH_STORAGE_KEY,
                            JSON.stringify(updated)
                          );
                        }}
                        onRefreshState={fetchPlatformState}
                        onOpenAiDrawer={() => setIsAiSideDrawerOpen(true)}
                        kitestBotUrl={externalLinks.kitestBotUrl}
                        theme={theme}
                        onToggleTheme={handleToggleTheme}
                        onOpenInviteModal={openInviteModal}
                      />
                    ) : currentTab === 'problems' ||
                      currentTab === 'tests_list' ||
                      currentTab === 'tests' ? (
                      <ProblemList
                        mode={
                          currentTab === 'tests_list' || currentTab === 'tests'
                            ? 'tests_list'
                            : 'problems'
                        }
                        tests={tests}
                        submissions={submissions}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        externalSearchQuery={globalSearchQuery}
                        onSelectTest={handleSelectTest}
                        onEditTest={(testToEdit) => {
                          setSelectedTest(null);
                          setAiLiveTestDraft(null);
                          setEditingTest(testToEdit);
                          navigateTab('create_test');
                        }}
                        onPlayTestAsQuiz={(test, mode) => handlePlayTestAsQuiz(test, mode)}
                        onOpenCreateTest={() => {
                          setEditingTest(null);
                          setAiLiveTestDraft(null);
                          navigateTab('create_test');
                        }}
                      />
                    ) : currentTab === 'courses' ? (
                      <CoursesView
                        courses={courses}
                        tests={tests}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        focusedCourseId={aiSelectedCourseId}
                        onClearFocusedCourse={() => setAiSelectedCourseId(null)}
                        onOpenAiCourseCreator={(promptText) => {
                          setAiStudioInitialPrompt(promptText);
                          navigateTab('gemini_ai');
                        }}
                        onRefreshState={fetchPlatformState}
                        onSelectTest={handleSelectTest}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          saveUserToLocalStorage(updated);
                        }}
                      />
                    ) : currentTab === 'books_3d' ? (
                      <Books3DView
                        books={books}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        screenshotProtectionEnabled={screenshotProtectionEnabled}
                        onRefreshState={fetchPlatformState}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onOpenStandaloneBook={(bookSlug) => {
                          setPublishedBookSlug(bookSlug);
                          window.history.pushState(
                            {},
                            '',
                            `/book/${encodeURIComponent(bookSlug)}`
                          );
                        }}
                      />
                    ) : currentTab === 'study_plans' ? (
                      <StudyPlansView
                        studyPlans={studyPlans}
                        tests={tests}
                        courses={courses}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        onRefreshState={fetchPlatformState}
                        onSelectTest={handleSelectTest}
                        onNavigateTab={(tab) => navigateTab(tab)}
                        onNavigate={(tab) => navigateTab(tab)}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          saveUserToLocalStorage(updated);
                        }}
                      />
                    ) : currentTab === 'algorithms' ? (
                      <AlgorithmsView
                        algorithms={algorithms}
                        tests={tests}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        onRefreshState={fetchPlatformState}
                        onSelectTest={handleSelectTest}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                      />
                    ) : currentTab === 'roadmap' ? (
                      <RoadmapView
                        currentUser={currentUser}
                        tests={tests}
                        courses={courses}
                        studyPlans={studyPlans}
                        onNavigateTab={(tab) => navigateTab(tab)}
                        onNavigate={(tab) => navigateTab(tab)}
                        onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
                      />
                    ) : currentTab === 'my_classes' ? (
                      <MyClassesView
                        classrooms={classrooms}
                        users={users}
                        tests={tests}
                        courses={courses}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        onRefreshState={fetchPlatformState}
                        onSelectTest={handleSelectTest}
                        onNavigateTab={(tab) => navigateTab(tab)}
                        onNavigate={(tab) => navigateTab(tab)}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                      />
                    ) : currentTab === 'blogs' ? (
                      <BlogsView
                        blogs={blogs}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        onRefreshState={fetchPlatformState}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                      />
                    ) : currentTab === 'how_it_works' ? (
                      <HowItWorksView
                        onNavigateTab={(tab) => navigateTab(tab)}
                        onNavigate={(tab) => navigateTab(tab)}
                        onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
                        onOpenLuckyWheel={() => setIsLuckyWheelOpen(true)}
                      />
                    ) : currentTab === 'our_team' ? (
                      <OurTeamView
                        teamMembers={teamMembers}
                        users={users}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        onRefreshState={fetchPlatformState}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          saveUserToLocalStorage(updated);
                        }}
                      />
                    ) : currentTab === 'create_test' ? (
                      <TelegramQuizBuilder
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        soundEnabled={soundEnabled}
                        editingTest={editingTest}
                        aiLiveDraft={aiLiveTestDraft}
                        onAiLiveDraftComplete={(completedTest) => {
                          setAiLiveTestDraft(null);
                          setEditingTest(null);
                          setCurrentTab('tests_list');
                          setSelectedTest(completedTest);
                        }}
                        onTestCreated={(newTest) => {
                          setAiLiveTestDraft(null);
                          setEditingTest(null);
                          setTests((prev) => [
                            newTest,
                            ...prev.filter((t) => t.id !== newTest.id),
                          ]);
                          void fetchPlatformState();
                          setCurrentTab('problems');
                          setSelectedTest(newTest);
                        }}
                        onTestUpdated={(updatedTest) => {
                          setAiLiveTestDraft(null);
                          setEditingTest(null);
                          setTests((prev) =>
                            prev.map((t) => (t.id === updatedTest.id ? updatedTest : t))
                          );
                          void fetchPlatformState();
                          setCurrentTab('tests_list');
                          setSelectedTest(updatedTest);
                        }}
                        onCancel={() => {
                          setAiLiveTestDraft(null);
                          setEditingTest(null);
                          navigateTab('problems');
                        }}
                      />
                    ) : currentTab === 'contests' ? (
                      <ContestView
                        contests={contests}
                        tests={tests}
                        submissions={submissions}
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        onSelectTest={handleSelectTest}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onRefreshState={fetchPlatformState}
                      />
                    ) : currentTab === 'submissions' ? (
                      <SubmissionsView
                        submissions={submissions}
                        currentUser={currentUser}
                        onSelectTestId={(testId) => {
                          const found = tests.find((t) => t.id === testId);
                          if (found) handleSelectTest(found);
                        }}
                        onOpenCertificate={(cert) => setActiveCertificate(cert)}
                      />
                    ) : currentTab === 'leaderboard' ||
                      currentTab === 'all_users' ||
                      currentTab === 'subscriptions' ? (
                      <LeaderboardView
                        key={currentTab === 'subscriptions' ? 'sub-view' : 'users-view'}
                        users={users}
                        submissions={submissions}
                        purchasedCertificates={purchasedCertificates}
                        currentUser={currentUser}
                        soundEnabled={soundEnabled}
                        initialViewMode={
                          currentTab === 'subscriptions' ? 'subscriptions' : 'users'
                        }
                        onOpenCertificate={(cert) => setActiveCertificate(cert)}
                        onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
                        onOpenMyProfile={() => {
                          setViewingUser(currentUser);
                          setIsProfileOpen(true);
                        }}
                        onOpenUserProfile={(u) => {
                          setViewingUser(u);
                          setIsProfileOpen(true);
                        }}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          localStorage.setItem(
                            AUTH_STORAGE_KEY,
                            JSON.stringify(updated)
                          );
                        }}
                        onRefreshState={fetchPlatformState}
                      />
                    ) : currentTab === 'gemini_ai' || currentTab === 'ai_apps' ? (
                      <KitestAIGeminiAssistant
                        currentUser={currentUser}
                        soundEnabled={soundEnabled}
                        theme={theme}
                        onToggleTheme={handleToggleTheme}
                        onlineUsersCount={onlineUsers.length}
                        initialStudioMode={currentTab === 'ai_apps' ? 'showcase' : 'chat'}
                        initialPrompt={aiStudioInitialPrompt}
                        onConsumeInitialPrompt={() => setAiStudioInitialPrompt('')}
                        initialArtifact={remixAiApp}
                        onNavigateToTestMaker={() => navigateTab('create_test')}
                        onNavigateToGram={() => navigateTab('kitestgram')}
                        onNavigateToMemoryCenter={() => navigateTab('memory_core')}
                        onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
                        onOpenPremium={() => setIsPremiumModalOpen(true)}
                        onOpenProfile={() => {
                          setViewingUser(currentUser);
                          setIsProfileOpen(true);
                        }}
                        onNavigateTab={(tab) => navigateTab(tab as NavTab)}
                        onOpenPublishedApp={(slug) => {
                          setPublishedAppSlug(slug);
                          window.history.replaceState({}, '', `/?app=${encodeURIComponent(slug)}`);
                        }}
                      />
                    ) : currentTab === 'memory_core' ? (
                      <MemoryCoreView
                        currentUser={currentUser}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onNavigateTab={(tab) => navigateTab(tab)}
                      />
                    ) : currentTab === 'kitestgram' || currentTab === 'chat' ? (
                      <KitestGramView
                        currentUser={currentUser}
                        users={users}
                        soundEnabled={soundEnabled}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onOpenMajlis={() => navigateTab('majlis')}
                        onOpenInviteModal={openInviteModal}
                        onStartCall={startLiveCall}
                      />
                    ) : currentTab === 'majlis' ? (
                      <MajlisView
                        user={
                          currentUser || {
                            id: 'guest_user',
                            name: 'Mehmon Ishtirokchi',
                            username: 'mehmon',
                            email: 'guest@kitest.uz',
                            role: isAdminUnlocked ? 'admin' : 'user',
                            rating: 1200,
                            ratingTitle: 'Boshlovchi',
                            totalScore: 0,
                            solvedCount: 0,
                            rank: 1,
                            joinedAt: new Date().toISOString(),
                          }
                        }
                        onlineUsers={onlineUsers}
                        onNavigate={(tab) => {
                          if (tab === 'quiz-builder') navigateTab('create_test');
                          else if (tab === 'online-chat') navigateTab('chat');
                          else navigateTab(tab as NavTab);
                        }}
                      />
                    ) : currentTab === 'duels' ||
                      currentTab === 'code_arena' ||
                      currentTab === 'activity_map' ? (
                      <KITESTHubViews
                        currentUser={currentUser}
                        users={users}
                        submissions={submissions}
                        tests={tests}
                        initialSection={
                          currentTab === 'code_arena'
                            ? 'code_arena'
                            : currentTab === 'activity_map'
                            ? 'activity'
                            : 'duels'
                        }
                        soundEnabled={soundEnabled}
                        onUpdateUser={(updated: User) => {
                          setCurrentUser(updated);
                          localStorage.setItem(
                            AUTH_STORAGE_KEY,
                            JSON.stringify(updated)
                          );
                        }}
                        onRefreshState={fetchPlatformState}
                        onSelectTest={handleSelectTest}
                      />
                    ) : currentTab === 'admin' ? (
                      <AdminPanel
                        currentUser={currentUser}
                        isAdminUnlocked={isAdminUnlocked}
                        adminPasscode={adminSessionToken}
                        users={users}
                        tests={tests}
                        contests={contests}
                        submissions={submissions}
                        storeCertificates={storeCertificates}
                        screenshotProtectionEnabled={screenshotProtectionEnabled}
                        onToggleScreenshotProtection={async () => {
                          await handleToggleGlobalScreenshotProtection(!screenshotProtectionEnabled);
                        }}
                        onRefreshData={fetchPlatformState}
                        onNavigateCreateTest={() => navigateTab('create_test')}
                        onUnlockAdmin={handleUnlockAdmin}
                        onLockAdmin={handleLockAdmin}
                        onOpenCertificate={(cert) => setActiveCertificate(cert)}
                        onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
                        onOpenLuckyWheel={() => setIsLuckyWheelOpen(true)}
                        onOpenMajlis={() => navigateTab('majlis')}
                        onViewUserProfile={(targetUser) => {
                          setViewingUser(targetUser);
                          setIsProfileOpen(true);
                        }}
                      />
                    ) : currentTab === 'gameball' ? (
                      <CodeStudioView
                        currentUser={currentUser}
                        soundEnabled={soundEnabled}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onUpdateScore={(points, coins) => {
                          if (currentUser) {
                            const updated = {
                              ...currentUser,
                              totalScore: (currentUser.totalScore || 0) + points,
                              rating: (currentUser.rating || 0) + points,
                              coins: (currentUser.coins || 0) + coins,
                            };
                            setCurrentUser(updated);
                            try {
                              localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
                            } catch {}
                          }
                        }}
                      />
                    ) : currentTab === 'shop' ? (
                      <StoreShopView
                        currentUser={currentUser}
                        soundEnabled={soundEnabled}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
                        }}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onOpenLuckyWheel={() => setIsLuckyWheelOpen(true)}
                        onNavigateTab={(tab) => navigateTab(tab)}
                      />
                    ) : currentTab === 'raqamli_ustoz' ? (
                      <RaqamliUstozView
                        currentUser={currentUser}
                        soundEnabled={soundEnabled}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
                        }}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onNavigateTab={(tab) => navigateTab(tab as NavTab)}
                      />
                    ) : currentTab === 'workspace' ? (
                      <GoogleWorkspaceHubView
                        currentUser={currentUser}
                        soundEnabled={soundEnabled}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                      />
                    ) : currentTab === 'memory_games' ? (
                      <MemoryGamesView
                        currentUser={currentUser}
                        soundEnabled={soundEnabled}
                        onRequireLogin={() => openDedicatedAuthPage('login')}
                        onUpdateUser={(updated) => {
                          setCurrentUser(updated);
                          saveUserToLocalStorage(updated);
                        }}
                        onRefreshState={fetchPlatformState}
                      />
                    ) : null}
                </motion.div>
              </AnimatePresence>
            </main>

            <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-6 bg-white dark:bg-slate-900">
              <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-2.5">
                  <KitestKiteLogo size={24} showWordmark={true} showSlogan={false} />
                  <span>· © {new Date().getFullYear()} Dunyo yoshlar qo&apos;lida</span>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-4">
                  <a
                    href={OFFICIAL_YOUTUBE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400 font-medium flex items-center gap-1.5 transition-colors"
                  >
                    <Youtube className="w-3.5 h-3.5 text-rose-600" />
                    <span>YouTube: @FC_UZB-67b</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <span>
                    Bosh Admin:{' '}
                    <strong className="text-slate-800 dark:text-slate-200 font-mono">{ADMIN_EMAIL}</strong>
                  </span>
                </div>
              </div>
            </footer>
          </div>
        </div>
      )}


      {/* TEST YECHISH OYNASI - MODAL OVERLAY */}
      <AnimatePresence>
        {selectedTest && (
          <motion.div
            key={`test-modal-overlay-${selectedTest.id}`}
            initial={{ opacity: 0, scale: 0.98, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 16 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-slate-50 dark:bg-slate-950 overflow-y-auto flex flex-col"
          >
            {/* Window Top Bar */}
            <div className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <button type="button" onClick={() => setSelectedTest(null)} className="cursor-pointer shrink-0">
                  <KitestKiteLogo size={30} showWordmark={true} showSlogan={false} />
                </button>
                <div className="hidden sm:flex items-center gap-2 min-w-0 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-blue-600 dark:text-sky-400 shrink-0">
                    {selectedTest.subject}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                    #{selectedTest.id} · {selectedTest.title}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTest(null)}
                  className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  <X className="w-4 h-4" />
                  <span>Yopish</span>
                </button>
              </div>
            </div>

            {/* Test Content */}
            <div className="flex-1 p-3 sm:p-6 max-w-5xl w-full mx-auto">
              <ProblemDetail
                test={selectedTest}
                currentUser={currentUser}
                isAdminUnlocked={isAdminUnlocked}
                submissions={submissions}
                soundEnabled={soundEnabled}
                onBack={() => setSelectedTest(null)}
                onEditTest={(testToEdit) => {
                  setSelectedTest(null);
                  setAiLiveTestDraft(null);
                  setEditingTest(testToEdit);
                  navigateTab('create_test');
                }}
                onRequireLogin={() => openDedicatedAuthPage('login')}
                onOpenCertificate={(cert) => setActiveCertificate(cert)}
                onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
                onPlayTestAsQuiz={(testObj, mode) => handlePlayTestAsQuiz(testObj, mode)}
                onSubmissionComplete={(newSubmission, updatedUser, updatedTest) => {
                  setSubmissions((prev) => [
                    newSubmission,
                    ...prev.filter((s) => s.id !== newSubmission.id),
                  ]);
                  setTests((prev) =>
                    prev.map((t) => (t.id === updatedTest.id ? updatedTest : t))
                  );
                  setUsers((prev) =>
                    prev.map((u) => (u.id === updatedUser.id ? { ...u, ...updatedUser } : u))
                  );
                  setCurrentUser(updatedUser);
                  saveUserToLocalStorage(updatedUser);
                  setSelectedTest(updatedTest);
                  void fetchPlatformState();
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals */}
      <AuthModal
        isOpen={isAuthOpen}
        initialMode={authMode}
        initialGooglePrefill={authGooglePrefill}
        onClearGooglePrefill={() => setAuthGooglePrefill(null)}
        onClose={() => {
          pendingKitestLiteTeacherRef.current = false;
          setAuthGooglePrefill(null);
          setIsAuthOpen(false);
        }}
        onSuccess={handleAuthSuccess}
        onOpenAdminModal={() => {
          setIsAuthOpen(false);
          setIsAdminModalOpen(true);
        }}
        onDirectAdminUnlock={handleUnlockAdmin}
      />

      <AdminAuthModal
        isOpen={isAdminModalOpen}
        soundEnabled={soundEnabled}
        onClose={() => setIsAdminModalOpen(false)}
        onUnlocked={handleUnlockAdmin}
      />

      <FaceIdScannerModal
        isOpen={isFaceScannerOpen}
        mode="login"
        soundEnabled={soundEnabled}
        onClose={() => setIsFaceScannerOpen(false)}
        onLoginSuccess={(user, allUsers, sessTok) => {
          setIsFaceScannerOpen(false);
          handleAuthSuccess(user, allUsers, sessTok);
        }}
        onAdminUnlocked={(adminToken, adminUser, allUsers) => {
          setIsFaceScannerOpen(false);
          handleUnlockAdmin(adminToken, adminUser, allUsers);
        }}
      />

      <BackgroundCustomizerModal
        isOpen={isBgCustomizerOpen}
        config={bgConfig}
        soundEnabled={soundEnabled}
        currentUser={currentUser}
        isAdminUnlocked={isAdminUnlocked}
        onToggleSound={handleToggleSound}
        onChangeConfig={handleChangeBgConfig}
        onReset={handleResetBgConfig}
        onClose={() => setIsBgCustomizerOpen(false)}
        onOpenFullProfile={() => {
          setIsBgCustomizerOpen(false);
          setIsProfileOpen(true);
        }}
        onRequireLogin={() => openDedicatedAuthPage('login')}
        onForceLogout={handleLogout}
        onDeleteAccount={(remainingUsers) => {
          setIsBgCustomizerOpen(false);
          if (Array.isArray(remainingUsers)) {
            setUsers(dedupeList<User>(remainingUsers, (u) => u?.id));
          }
          handleLogout();
        }}
        onUpdateUser={(updated, allUsers) => {
          setCurrentUser(updated);
          saveUserToLocalStorage(updated);
          if (Array.isArray(allUsers)) {
            setUsers(allUsers);
          }
          fetchPlatformState();
        }}
      />

      <UzbekistanRegionsModal
        isOpen={isRegionsModalOpen}
        onClose={() => setIsRegionsModalOpen(false)}
      />

      <ProfileModal
        isOpen={isProfileOpen}
        user={viewingUser || currentUser}
        currentUser={currentUser}
        isAdmin={isMainAdmin}
        submissions={submissions}
        soundEnabled={soundEnabled}
        onClose={() => {
          setIsProfileOpen(false);
          setViewingUser(null);
        }}
        onOpenCertificate={(cert) => setActiveCertificate(cert)}
        onOpenCertificatesStore={() => setIsCertificatesStoreOpen(true)}
        onUpdateUser={(updated, allUsers) => {
          const targetId = viewingUser?.id || currentUser?.id;
          const isEditingSelf = Boolean(currentUser && targetId === currentUser.id);
          if (isEditingSelf) {
            setCurrentUser(updated);
            saveUserToLocalStorage(updated);
          } else if (viewingUser && updated.id === viewingUser.id) {
            setViewingUser(updated);
          }
          if (Array.isArray(allUsers)) {
            setUsers(dedupeList<User>(allUsers, (u) => u?.id));
          } else {
            setUsers((prev) =>
              prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u))
            );
          }
          fetchPlatformState();
        }}
        onDeleteAccount={(remainingUsers) => {
          const deletedId = viewingUser?.id || currentUser?.id;
          const isDeletingSelf = Boolean(currentUser && deletedId === currentUser.id);
          setIsProfileOpen(false);
          setViewingUser(null);
          if (Array.isArray(remainingUsers)) {
            setUsers(dedupeList<User>(remainingUsers, (u) => u?.id));
          }
          if (isDeletingSelf) {
            setCurrentUser(null);
            setAdminSessionToken('');
            setInMemoryAdminSessionToken('');
            setHasEnteredPortal(false);
            saveUserToLocalStorage(null);
            try {
              sessionStorage.removeItem('kitest_entered_session_v1');
            } catch {}
            setSelectedTest(null);
            setAuthPortalMode('login');
            setCurrentTab('home');
          }
          fetchPlatformState();
        }}
      />

      <CertificatesStoreModal
        isOpen={isCertificatesStoreOpen}
        currentUser={currentUser}
        isAdminUnlocked={isAdminUnlocked}
        adminPasscode={adminSessionToken}
        storeCertificates={storeCertificates}
        submissions={submissions}
        soundEnabled={soundEnabled}
        onClose={() => setIsCertificatesStoreOpen(false)}
        onRefreshState={fetchPlatformState}
        onUpdateUser={(updated) => {
          setCurrentUser(updated);
          saveUserToLocalStorage(updated);
        }}
        onOpenCertificateModal={(cert) => setActiveCertificate(cert)}
        onRequireLogin={() => {
          setIsCertificatesStoreOpen(false);
          openDedicatedAuthPage('login');
        }}
      />

      <LuckyWheelModal
        isOpen={isLuckyWheelOpen}
        currentUser={currentUser}
        isAdminUnlocked={isAdminUnlocked}
        adminPasscode={adminSessionToken}
        users={users}
        wheelConfig={wheelConfig}
        soundEnabled={soundEnabled}
        onClose={() => setIsLuckyWheelOpen(false)}
        onRefreshState={fetchPlatformState}
        onUpdateUser={(updated) => {
          setCurrentUser(updated);
          saveUserToLocalStorage(updated);
        }}
        onRequireLogin={() => {
          setIsLuckyWheelOpen(false);
          openDedicatedAuthPage('login');
        }}
      />

      <CertificateModal
        isOpen={Boolean(activeCertificate)}
        certificate={activeCertificate}
        soundEnabled={soundEnabled}
        onClose={() => setActiveCertificate(null)}
      />

      <PremiumModal
        isOpen={isPremiumModalOpen}
        currentUser={currentUser}
        soundEnabled={soundEnabled}
        onClose={() => setIsPremiumModalOpen(false)}
        onUpdateUser={(updated) => {
          setCurrentUser(updated);
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
        }}
        onRequireLogin={() => {
          setIsPremiumModalOpen(false);
          openDedicatedAuthPage('login');
        }}
        onOpenLuckyWheel={() => {
          setIsPremiumModalOpen(false);
          setIsLuckyWheelOpen(true);
        }}
      />

      <KitestLiteFloatingAgent
        currentUser={currentUser}
        onOpenPremium={() => setIsPremiumModalOpen(true)}
      />

      <GiantImageShowcaseModal
        isOpen={isImageShowcaseOpen}
        initialImage={showcaseTargetImage}
        initialImageUrl={showcaseTargetUrl}
        onClose={() => {
          setIsImageShowcaseOpen(false);
          setShowcaseTargetImage(null);
          setShowcaseTargetUrl(undefined);
        }}
      />

      <CurrencyExchangeModal
        isOpen={isExchangeModalOpen}
        onClose={() => setIsExchangeModalOpen(false)}
        currentUser={currentUser}
        soundEnabled={soundEnabled}
        onlineUsers={onlineUsers}
        allUsers={users}
        onUpdateUser={(updated) => {
          setCurrentUser(updated);
          localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(updated));
        }}
        onRequireLogin={() => {
          setIsExchangeModalOpen(false);
          openDedicatedAuthPage('login');
        }}
      />

      {/* Screenshot Protection Blocked Warning Overlay */}
      <AnimatePresence>
        {screenshotBlockedAlert && (
          <motion.div
            key="screenshot-blocked-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-2xl flex items-center justify-center p-6 text-center select-none"
          >
            <div className="max-w-md p-6 rounded-3xl bg-slate-900 border-2 border-rose-500/60 space-y-3 shadow-2xl">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center mx-auto text-2xl">
                🛡️
              </div>
              <h3 className="text-lg font-extrabold text-white">
                Skrinshot Qilish Taqiqlangan!
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Platformadagi test savollari va ma'lumotlarni skrinshot qilish himoyalangan. Faqat <strong className="text-amber-300">Bosh Admin</strong> ruxsat bergan foydalanuvchilargina skrinshot qila oladi.
              </p>
              <button
                type="button"
                onClick={() => setScreenshotBlockedAlert(false)}
                className="py-2 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white"
              >
                Tushunarli
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive Step-by-Step Platform Tutorial with Live Online Users */}
      <InteractiveTutorialModal
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        onlineUsers={onlineUsers}
        onOpenSettings={() => setIsBgCustomizerOpen(true)}
        onNavigate={(tab) => {
          if (tab === 'quiz-builder') navigateTab('create_test');
          else if (tab === 'online-chat') navigateTab('chat');
          else if (tab === 'majlis') navigateTab('majlis');
          else navigateTab('home');
        }}
      />

      {/* Floating Animated Score / Coins / Stars Reward Celebration Badge */}
      <FloatingScoreRewardOverlay soundEnabled={soundEnabled} />

      {/* Yangi Yil Şukuhi: Qor yoğişi va uşuvçi Qorbobo çanasi */}
      <NewYearOverlay enabled={newYearMode} />

      {/* Emotsiyalar va Varraklar (Faqat harakat yoki söz ustiga kelganda paydo böladi) */}
      <FlyingKitesAndEmotionsOverlay
        soundEnabled={soundEnabled}
        enableAmbientKites={false}
      />

      {/* 3D Floating Animated Draggable Robot Mascot with Speech Bubble */}
      <KitestFloatingRobotMascot
        onOpenAi={() => setIsAiSideDrawerOpen(true)}
        soundEnabled={soundEnabled}
        newYearMode={newYearMode}
      />

      {/* AI Assistant Slide-Over Side Drawer ("chetda oynacha chiqadi") */}
      <KitestAiSideDrawer
        isOpen={isAiSideDrawerOpen}
        onClose={() => setIsAiSideDrawerOpen(false)}
        currentUser={currentUser}
        soundEnabled={soundEnabled}
        onNavigateToFullTab={() => navigateTab('gemini_ai')}
        onNavigateTab={(tab) => {
          const map: Record<string, NavTab> = {
            kitest_lite: 'kitest_lite',
            books: 'books_3d',
            courses: 'courses',
            gram: 'kitestgram',
            tests: 'tests_list',
            ai: 'gemini_ai',
            memory_core: 'memory_core',
          };
          navigateTab(map[tab] || (tab as NavTab));
        }}
      />

      {/* Every 2-Minute Guest/Incognito Registration Prompt */}
      {isGuestSignupPromptOpen && (!currentUser || currentUser.isIncognito) && (
        <div className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-6 sm:p-7 text-center shadow-2xl space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-lg">
              <UserPlus className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                Hisob oçiş va natijalarni saqlaş
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Ballaringiz, sertifikatlaringiz, test natijalaringiz va AI suhbatlaringiz doimiy saqlanişi uçun bepul röyxatdan öting!
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setIsGuestSignupPromptOpen(false)}
                className="flex-1 py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
              >
                Keyinroq
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsGuestSignupPromptOpen(false);
                  openDedicatedAuthPage('register');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black shadow-md cursor-pointer"
              >
                Röyxatdan ötiş
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Active Session Concurrency Security Modal */}
      {isSecurityAlertOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl bg-[#0c1224] border-2 border-red-500/40 p-6 sm:p-8 text-center shadow-[0_0_50px_rgba(239,68,68,0.4)] text-white space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-red-500/20 text-red-400 flex items-center justify-center text-3xl shadow-inner border border-red-500/30">
              ⚠️
            </div>
            <h3 className="text-xl font-black text-white tracking-tight">
              Xavfsizlik Ogohlantiruvi
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed font-medium">
              {securityAlertMessage}
            </p>
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-500/20 text-[11px] text-red-300 font-mono">
              Xavfsizlik qoidasi: Bir vaqtning özida bitta hisobdan faqat bitta qurilma/foydalanuvçi foydalanişi mumkin.
            </div>
            <button
              type="button"
              onClick={() => {
                setIsSecurityAlertOpen(false);
                openDedicatedAuthPage('login');
              }}
              className="w-full py-3 px-6 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-red-700 hover:from-red-500 hover:to-rose-500 text-white font-black text-sm shadow-lg shadow-red-600/40 cursor-pointer transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              Tuşundim (Qaytadan Kiriş)
            </button>
          </div>
        </div>
      )}

      {/* Real-time Incoming Live Invite Alert Modal */}
      {incomingInvite && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-md rounded-3xl bg-gradient-to-b from-[#0e162d] to-[#070b18] border-2 border-emerald-500/50 p-6 text-center shadow-[0_0_60px_rgba(16,185,129,0.35)] text-white space-y-4">
            <div className="relative w-20 h-20 mx-auto rounded-3xl bg-emerald-500/20 border-2 border-emerald-400/60 flex items-center justify-center text-4xl shadow-lg animate-bounce">
              <span>
                {incomingInvite.inviteType === 'quiz'
                  ? '🎮'
                  : incomingInvite.inviteType === 'duel'
                  ? '⚔️'
                  : incomingInvite.inviteType === 'majlis'
                  ? '🎥'
                  : incomingInvite.inviteType === 'kitestgram'
                  ? '✈️'
                  : incomingInvite.inviteType === 'test'
                  ? '📝'
                  : '📞'}
              </span>
            </div>

            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black uppercase tracking-wider mb-2">
                Sizni Çaqiryapti! (Jonli Taklif)
              </div>
              <h3 className="text-xl font-black text-white">
                {incomingInvite.senderName || 'Foydalanuvçi'}
              </h3>
              <p className="text-xs text-emerald-400 font-mono mt-0.5">
                @{incomingInvite.senderUsername}
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-white/5 border border-white/10 space-y-1">
              <div className="text-xs font-bold text-amber-300">
                {incomingInvite.activityLabel ||
                  (incomingInvite.inviteType === 'quiz'
                    ? 'KITEST QUIZ Jonli Öyin'
                    : incomingInvite.inviteType === 'duel'
                    ? '1v1 Jonli Algoritmik Duel'
                    : incomingInvite.inviteType === 'majlis'
                    ? 'Jonli Video Majlis'
                    : incomingInvite.inviteType === 'kitestgram'
                    ? 'KitestGram Suhbat'
                    : incomingInvite.inviteType === 'test'
                    ? 'Test Yeçiş Musobaqasi'
                    : 'P2P Valyuta Savdosi')}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {incomingInvite.senderName} sizni şu faoliyatga çaqirmoqda!
              </p>
              {incomingInvite.pin && (
                <div className="inline-block mt-1 px-3 py-1 rounded-lg bg-violet-600/40 border border-violet-400/40 text-xs font-mono font-black text-white">
                  PIN: {incomingInvite.pin}
                </div>
              )}
            </div>

            {incomingInvite.note && (
              <div className="p-2.5 rounded-xl bg-slate-900/80 border border-white/10 text-xs text-slate-200 italic">
                &ldquo;{incomingInvite.note}&rdquo;
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleRespondToInvite(false)}
                className="py-3 px-4 rounded-2xl bg-slate-800 hover:bg-rose-950/80 hover:border-rose-500/60 border border-slate-700 text-slate-300 hover:text-rose-300 font-black text-xs cursor-pointer transition-all"
              >
                ❌ Rad etiş
              </button>
              <button
                type="button"
                onClick={() => handleRespondToInvite(true)}
                className="py-3 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 text-white font-black text-xs shadow-lg shadow-emerald-600/40 cursor-pointer transition-all"
              >
                ✅ Qöşiliş
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Online Users Invite & Call Modal */}
      <InviteOnlineUsersModal
        isOpen={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        currentUser={currentUser}
        onlineUsers={onlineUsers}
        allUsers={users}
        soundEnabled={soundEnabled}
        initialOptions={inviteModalOptions}
        onStartCall={startLiveCall}
        onRequireLogin={() => {
          setIsInviteModalOpen(false);
          openDedicatedAuthPage('login');
        }}
      />

      {/* Global Real-time WebRTC Voice & Video Call Overlay */}
      <LiveCallOverlay
        currentUser={currentUser}
        session={activeCallSession}
        latestSignal={latestCallSignal}
        signalQueue={callSignalQueue}
        onConsumeSignals={consumeCallSignals}
        onForwardSignal={handleIncomingCallSignal}
        soundEnabled={soundEnabled}
        onUpdateSession={setActiveCallSession}
        onStopRingtone={stopIncomingCallRingtone}
        onWsSend={sendWsCallPayload}
      />

      {/* 2-Minute Inactivity Presence Prompt */}
      {isIdlePromptOpen && (
        <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
          <div className="w-full max-w-sm rounded-3xl bg-[#0a0f1d] border-2 border-indigo-500/40 p-6 text-center shadow-[0_0_50px_rgba(99,102,241,0.3)] text-white space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-3xl">
              👋
            </div>
            <div>
              <h3 className="text-lg font-black text-white">
                Hali ham şu yerdamisiz?
              </h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Platformada 2 daqiqadan beri faollik kuzatilmadi. Tizimda davom etişni tasdiqlaysizmi?
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                lastActiveTimeRef.current = Date.now();
                setIsIdlePromptOpen(false);
                playKitestSound('click', soundEnabled);
              }}
              className="w-full py-3 px-5 rounded-2xl bg-gradient-to-r from-indigo-600 via-blue-600 to-indigo-700 hover:from-indigo-500 hover:to-blue-500 text-white font-black text-xs shadow-lg shadow-indigo-600/40 cursor-pointer transition-all"
            >
              ✅ Ha, davom etiş
            </button>
          </div>
        </div>
      )}

      {/* KITEST QUIZ (Kahoot-style Full-Screen Arena + White Curtain Animation) */}
      <AnimatePresence>
        {isKitestLiteOpen && (
          <KitestLiteView
            currentUser={currentUser}
            tests={tests}
            initialPin={liteJoinPin}
            initialRole={liteInitialRole}
            aiDraft={liteAiDraft}
            launchTestPreset={liteSourceTest}
            onConsumeAiDraft={() => setLiteAiDraft(null)}
            onConsumeLaunchTestPreset={() => setLiteSourceTest(null)}
            onExit={() => {
              setIsKitestLiteOpen(false);
              setLiteJoinPin('');
              setLiteInitialRole('portal');
              setLiteAiDraft(null);
              setLiteSourceTest(null);
              if (window.location.search.includes('pin=')) {
                window.history.replaceState({}, '', '/');
              }
            }}
            onRequireLogin={() => {
              pendingKitestLiteTeacherRef.current = true;
              setIsKitestLiteOpen(false);
              openDedicatedAuthPage('login');
            }}
            onOpenPremium={() => {
              setIsKitestLiteOpen(false);
              setIsPremiumModalOpen(true);
            }}
            onRefreshState={fetchPlatformState}
            onUserUpdated={(updatedUser) => {
              setCurrentUser(updatedUser);
              saveUserToLocalStorage(updatedUser);
              setUsers((prev) =>
                prev.map((u) => (u.id === updatedUser.id ? { ...u, ...updatedUser } : u))
              );
            }}
            onOpenInviteModal={openInviteModal}
          />
        )}
      </AnimatePresence>

      {/* Section Switch Gold Emblem Animation */}
      <AnimatePresence>
        {sectionPulseSeq > 0 && !splashLoading && (
          <motion.div
            key={`section_emblem_anim_${sectionPulseSeq}`}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.04 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="fixed inset-0 z-[95] pointer-events-none flex items-center justify-center bg-white/75 dark:bg-slate-950/75 backdrop-blur-xs"
          >
            <KitestEmblemLoader
              label=""
              size={84}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-Screen White Curtain Transition Overlay for KITEST QUIZ */}
      <AnimatePresence>
        {isQuizCurtainActive && (
          <motion.div
            key="kitest_quiz_white_curtain"
            initial={{ clipPath: 'circle(0% at 50% 50%)', opacity: 1 }}
            animate={
              quizCurtainPhase === 'expanding'
                ? { clipPath: 'circle(150% at 50% 50%)', opacity: 1 }
                : { clipPath: 'circle(150% at 50% 50%)', opacity: 0 }
            }
            exit={{ opacity: 0 }}
            transition={{ duration: 0.26, ease: 'easeInOut' }}
            className="fixed inset-0 z-[120] bg-white pointer-events-none flex items-center justify-center"
          >
            <div className="text-center space-y-3">
              <div className="w-24 h-24 rounded-3xl bg-white border-2 border-amber-300/90 flex items-center justify-center mx-auto shadow-xl">
                <KitestAnimatedRibbonEmblem size={68} loop={false} />
              </div>
              <div className="text-2xl font-black tracking-tight text-[#46178f]">KITEST QUIZ!</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Landing Google 2-Step Verification Challenge Modal */}
      {landingTwoFaChallenge && (
        <TwoFactorChallengeModal
          challenge={landingTwoFaChallenge}
          onCancel={() => setLandingTwoFaChallenge(null)}
          onVerified={(data) => {
            setLandingTwoFaChallenge(null);
            if (data.user) {
              handleAuthSuccess(
                data.user,
                data.users,
                data.sessionToken,
                data.adminSessionToken
              );
            }
          }}
        />
      )}
    </div>
  );
}
