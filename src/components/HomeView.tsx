import React, { useState, useMemo, useEffect } from 'react';
import {
  TestItem,
  User,
  Submission,
  Contest,
  ADMIN_EMAIL,
} from '../types';
import { NavTab } from './Navbar';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import {
  ArrowRight,
  Brain,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Gamepad2,
  Loader2,
  Megaphone,
  Moon,
  Phone,
  Pin,
  Play,
  Plus,
  Send,
  Sun,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { KitestAiEmblemMark } from './KitestAiEmblem';

import heroAcademyImg from '../assets/images/mohirdev_hero_learning_1795275931110.jpg';
import aiWorkspaceImg from '../assets/images/mohirdev_ai_workspace_1795275930710.jpg';
import courseStudyImg from '../assets/images/kitest_feature_course_1791123745671.jpg';
import teacherMentorImg from '../assets/images/kitest_feature_teacher_1791123783954.jpg';

interface HomeViewProps {
  tests: TestItem[];
  users: User[];
  submissions: Submission[];
  contests: Contest[];
  currentUser: User | null;
  isAdminUnlocked?: boolean;
  soundEnabled?: boolean;
  bgConfig?: any;
  onChangeBgConfig?: any;
  onOpenBgCustomizer?: () => void;
  onSelectTest: (test: TestItem) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenAdminModal: () => void;
  onOpenCertificatesStore?: () => void;
  onOpenLuckyWheel?: () => void;
  onOpenProfile?: () => void;
  onOpenImageShowcase?: (imgOrUrl?: any) => void;
  onUpdateUser?: (user: User) => void;
  onRefreshState?: () => void;
  onOpenAiDrawer?: () => void;
  kitestBotUrl?: string;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onOpenInviteModal?: (opts?: {
    defaultType?: 'quiz' | 'duel' | 'majlis' | 'kitestgram' | 'test' | 'trade' | 'voice_call' | 'video_call' | 'custom';
    pin?: string;
    testId?: string;
    testTitle?: string;
  }) => void;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  category: 'olimpiada' | 'coding' | 'yangilik' | 'tanlov';
  categoryLabel: string;
  categoryColor: string;
  emoji: string;
  date: string;
  isPinned?: boolean;
  linkUrl?: string;
  videoUrl?: string;
  targetTab?: NavTab;
  isGalleryTrigger?: boolean;
}

export const HomeView: React.FC<HomeViewProps> = ({
  tests,
  submissions,
  contests,
  currentUser,
  isAdminUnlocked,
  onSelectTest,
  onNavigate,
  onOpenCertificatesStore,
  onOpenAiDrawer,
  kitestBotUrl,
  theme = 'light',
  onToggleTheme,
  onOpenInviteModal,
}) => {
  const [announcementCategory, setAnnouncementCategory] = useState<
    'all' | 'olimpiada' | 'coding' | 'yangilik'
  >('all');

  const [quickAiInput, setQuickAiInput] = useState('');
  const [quickAiReply, setQuickAiReply] = useState('');
  const [quickAiLoading, setQuickAiLoading] = useState(false);

  const isUserAdmin = Boolean(
    isAdminUnlocked ||
      currentUser?.role === 'admin' ||
      currentUser?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
      currentUser?.username === 'behruz_admin'
  );

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(() => {
    try {
      const saved = localStorage.getItem('kitest_announcements_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [
      {
        id: 'ann_1',
        title: 'Respublika CHSB va Matematika Fan Olimpiadasi',
        category: 'olimpiada',
        categoryLabel: 'Fan Olimpiadasi',
        categoryColor: '',
        emoji: '',
        date: '24-Oktyabr, 2026',
        isPinned: true,
        content:
          "5–11 sinf o'quvchilari va abituriyentlar uchun yangi bosqich masalalari ochildi. Eng yuqori ball to'plagan 3 nafar ishtirokchiga rasmiy Oltin sertifikat taqdim etiladi.",
        targetTab: 'contests',
      },
      {
        id: 'ann_2',
        title: 'Kiteshot 3D Real-Time Duel va Yangi Mexanika',
        category: 'coding',
        categoryLabel: 'Kiteshot 3D',
        categoryColor: '',
        emoji: '',
        date: '23-Oktyabr, 2026',
        isPinned: true,
        content:
          "Jonli duel va tezkor harakat mexanikasi ishga tushirildi. 1-o'rin egalariga qo'shimcha ball va reyting ochkolari taqdim etiladi.",
        targetTab: 'gameball',
      },
      {
        id: 'ann_3',
        title: 'KitestAI Pro: Tezkor Intellektual Ustoz Ishga Tushdi',
        category: 'yangilik',
        categoryLabel: 'KitestAI Pro',
        categoryColor: '',
        emoji: '',
        date: 'Bugun',
        isPinned: true,
        content:
          "Matematika, Fizika, Python/C++ dasturlash va barcha fan savollariga bosqichma-bosqich javob beruvchi shaxsiy AI assistent tayyor.",
        targetTab: 'gemini_ai',
      },
      {
        id: 'ann_4',
        title: 'Bulutli Eslatmalar, Google Drive va Gmail Integratsiyasi',
        category: 'yangilik',
        categoryLabel: 'Workspace',
        categoryColor: '',
        emoji: '',
        date: 'Bugun',
        isPinned: false,
        content:
          "Dars konspektlarini Cloud SQL bazasida saqlang, Google Drive fayllaringizni boshqaring va Gmail xabarlarini bevosita platformada o'qing.",
        targetTab: 'workspace',
      },
    ];
  });

  useEffect(() => {
    fetch('/api/announcements')
      .then((res) => res.json())
      .then((data) => {
        if (
          data &&
          Array.isArray(data.announcements) &&
          data.announcements.length > 0
        ) {
          setAnnouncements(data.announcements);
          try {
            localStorage.setItem(
              'kitest_announcements_v2',
              JSON.stringify(data.announcements)
            );
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const [isAnnModalOpen, setIsAnnModalOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [annFormData, setAnnFormData] = useState<{
    title: string;
    content: string;
    category: 'olimpiada' | 'coding' | 'yangilik' | 'tanlov';
    categoryLabel: string;
    emoji: string;
    linkUrl: string;
    videoUrl: string;
    targetTab: NavTab;
    isPinned: boolean;
  }>({
    title: '',
    content: '',
    category: 'yangilik',
    categoryLabel: 'Yangilik',
    emoji: '',
    linkUrl: '',
    videoUrl: '',
    targetTab: 'problems',
    isPinned: false,
  });

  const handleOpenCreateAnnouncement = () => {
    setEditingAnnId(null);
    setAnnFormData({
      title: '',
      content: '',
      category: 'yangilik',
      categoryLabel: 'Yangilik',
      emoji: '',
      linkUrl: '',
      videoUrl: '',
      targetTab: 'problems',
      isPinned: false,
    });
    setIsAnnModalOpen(true);
  };

  const handleOpenEditAnnouncement = (ann: AnnouncementItem) => {
    setEditingAnnId(ann.id);
    setAnnFormData({
      title: ann.title,
      content: ann.content,
      category: ann.category,
      categoryLabel: ann.categoryLabel,
      emoji: ann.emoji || '',
      linkUrl: ann.linkUrl || '',
      videoUrl: ann.videoUrl || '',
      targetTab: ann.targetTab || 'problems',
      isPinned: Boolean(ann.isPinned),
    });
    setIsAnnModalOpen(true);
  };

  const handleSaveAnnouncement = async () => {
    if (!annFormData.title.trim()) return;
    let cleanVideo = annFormData.videoUrl.trim();
    if (cleanVideo.includes('watch?v=')) {
      cleanVideo = cleanVideo.replace('watch?v=', 'embed/');
    }

    const payload = {
      title: annFormData.title.trim(),
      content: annFormData.content.trim(),
      category: annFormData.category,
      categoryLabel: annFormData.categoryLabel,
      emoji: annFormData.emoji,
      linkUrl: annFormData.linkUrl.trim() || undefined,
      videoUrl: cleanVideo || undefined,
      targetTab: annFormData.targetTab,
      isPinned: annFormData.isPinned,
    };

    if (editingAnnId) {
      setAnnouncements((prev) =>
        prev.map((item) =>
          item.id === editingAnnId ? { ...item, ...payload } : item
        )
      );
      try {
        const authHeaders = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch(`/api/admin/announcements/${editingAnnId}`, {
          method: 'PUT',
          headers: authHeaders,
          body: JSON.stringify(payload),
        });
      } catch {}
    } else {
      const newAnn: AnnouncementItem = {
        id: `ann_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        date: 'Bugun',
        categoryColor: '',
        ...payload,
      };
      setAnnouncements((prev) => [newAnn, ...prev]);
      try {
        const authHeaders = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/admin/announcements', {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify(payload),
        });
      } catch {}
    }
    setIsAnnModalOpen(false);
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    try {
      const authHeaders = await getKitestAuthHeaders();
      await fetch(`/api/admin/announcements/${id}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
    } catch {}
  };

  const handleQuickAiSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = quickAiInput.trim();
    if (!q || quickAiLoading) return;
    setQuickAiLoading(true);
    try {
      const res = await fetch('/api/ai/ask-gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: q,
          userName: currentUser?.name || "O'quvchi",
        }),
      });
      const data = await res.json();
      setQuickAiReply(data?.answer || "Javob olib bo'lmadi.");
    } catch {
      setQuickAiReply("Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setQuickAiLoading(false);
    }
  };

  const completedTestsCount = useMemo(() => {
    if (!currentUser) return 0;
    return submissions.filter((s) => s.userId === currentUser.id).length;
  }, [currentUser, submissions]);

  const certificateCount = useMemo(() => {
    if (!currentUser) return 0;
    return currentUser.purchasedCertificates?.length || 0;
  }, [currentUser]);

  const overallMasteryPct = useMemo(() => {
    if (!currentUser) return 0;
    const userSubs = submissions.filter((s) => s.userId === currentUser.id);
    if (userSubs.length === 0) return 0;
    const passedSubs = userSubs.filter(
      (s) => s.verdict === 'Accepted' || (s.score && s.score >= 60)
    ).length;
    return Math.min(100, Math.round((passedSubs / userSubs.length) * 100));
  }, [currentUser, submissions]);

  const showcaseCourses = [
    {
      id: 'c_web',
      category: 'Dasturlash · Frontend',
      title: "Full-Stack Web Development to'liq kurs",
      author: 'Sardor Abduqodirov',
      image: heroAcademyImg,
      targetTab: 'courses' as NavTab,
    },
    {
      id: 'c_ds',
      category: 'Python & AI · Amaliyot',
      title: 'Algoritmlar va Data Science asoslari',
      author: 'Nigora Karimova',
      image: aiWorkspaceImg,
      targetTab: 'code_arena' as NavTab,
    },
    {
      id: 'c_math',
      category: 'Matematika · CHSB',
      title: "Olimpiada va CHSB tayyorlov to'plami",
      author: 'Azizbek Rakhimov',
      image: courseStudyImg,
      targetTab: 'problems' as NavTab,
    },
    {
      id: 'c_mentor',
      category: 'Mentorlik · Jonli dars',
      title: "Raqamli Ustoz va guruh mashg'ulotlari",
      author: 'Diyor Khaydarov',
      image: teacherMentorImg,
      targetTab: 'raqamli_ustoz' as NavTab,
    },
  ];

  const displayName = currentUser ? currentUser.name.split(' ')[0] : 'Mehmon';

  return (
    <div className="space-y-8 pb-16">
      {/* 1. MOHIRDEV-STYLE WELCOME PROGRESS HERO */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-xs font-semibold text-blue-600 dark:text-sky-400">
                Shaxsiy ta&apos;lim kabineti
              </p>
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                  title={theme === 'light' ? 'Tungi rejimga o‘tish' : 'Kunduzgi rejimga o‘tish'}
                >
                  {theme === 'light' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      <span>Kunduzgi rejim</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-sky-400" />
                      <span>Tungi rejim</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Assalomu alaykum, {displayName}!
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Bugungi darslaringizni davom ettiring, yangi testlarni yeching yoki
              AI Ustozdan istalgan mavzuda yordam so&apos;rang.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('problems')}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <span>Testlarni boshlash</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenAiDrawer ? onOpenAiDrawer() : onNavigate('gemini_ai')
              }
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-2 transition-colors cursor-pointer"
            >
              <KitestAiEmblemMark size={18} />
              <span>AI Ustoz</span>
            </button>

            {onOpenInviteModal && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenInviteModal({ defaultType: 'voice_call' })}
                  className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-xs"
                >
                  <Phone className="w-4 h-4" />
                  <span>Qo&apos;ng&apos;iroq</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInviteModal({ defaultType: 'quiz' })}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-xs"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Chaqirish</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4-Column Real Progress KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6 pt-6 border-t border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Jami ball
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {(currentUser?.totalScore ?? 0).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Topshirilgan testlar
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
              {completedTestsCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              O&apos;zlashtirish darajasi
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
              {overallMasteryPct}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Sertifikatlar
            </div>
            <button
              type="button"
              onClick={() => onOpenCertificatesStore?.()}
              className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-blue-600 dark:text-sky-400 hover:underline mt-0.5 cursor-pointer"
            >
              {certificateCount}
            </button>
          </div>
        </div>
      </section>

      {/* 2. QUICK AI USTOZ ASSISTANT BAR */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              Tezkor AI Ustoz Yordamchisi
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Masala shartini yoki dasturlash savolingizni yozing — AI darhol
              tushuntirib beradi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('gemini_ai')}
            className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <span>To&apos;liq chatga o&apos;tish</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <form
          onSubmit={handleQuickAiSubmit}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={quickAiInput}
            onChange={(e) => setQuickAiInput(e.target.value)}
            placeholder="Masalan: Kvadrat tenglama formulasi yoki Python loop misoli..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={quickAiLoading || !quickAiInput.trim()}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {quickAiLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{quickAiLoading ? 'Tayyorlanmoqda...' : 'Yuborish'}</span>
          </button>
        </form>

        {quickAiReply && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap max-h-64 overflow-y-auto">
            {quickAiReply}
          </div>
        )}
      </section>

      {/* 3. OMMABOP KURSLAR VA YO'NALISHLAR */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
              Ommabop kurslar va amaliy yo&apos;nalishlar
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Mohirdev uslubidagi tizimli kurslar va interaktiv mashg&apos;ulotlar
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('courses')}
            className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Barchasi</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {showcaseCourses.map((course, idx) => (
            <button
              key={`home_course_${course.id}_${idx}`}
              type="button"
              onClick={() => onNavigate(course.targetTab)}
              className="group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-sky-500 overflow-hidden transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div>
                <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <img
                    src={course.image}
                    alt={course.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-4 space-y-1.5">
                  <div className="text-xs font-medium text-blue-600 dark:text-sky-400">
                    {course.category}
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                    {course.title}
                  </h3>
                </div>
              </div>
              <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{course.author}</span>
                <span className="font-semibold text-blue-600 dark:text-sky-400 shrink-0">
                  Ochish
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 4. FEATURED ACTIVITIES: OLYMPIAD & CODE/3D ARENA */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Mashhur Tanlovlar va Olimpiadalar
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    CHSB &amp; Matematika Fan Olimpiadasi ·{' '}
                    {Math.max(1, contests.length)} ta faol tanlov
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('contests')}
                className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Barchasi
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Respublika miqyosidagi fan olimpiadalarida qatnashing. Eng yuqori
              natija ko&apos;rsatgan ishtirokchilar rasmiy sertifikat va
              sovrinli ballar bilan taqdirlanadi.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onNavigate('contests')}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Olimpiadaga o&apos;tish</span>
            </button>
            <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-mono tabular-nums">
              <Users className="w-4 h-4" />
              <span>2,500+ ishtirokchi</span>
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-sky-400 flex items-center justify-center">
                  <Gamepad2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Kiteshot 3D, QUIZ va 1v1 Duellar
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Real vaqtdagi bellashuv va Kahoot uslubida jonli viktorina
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('gameball')}
                className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Ochish
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Do&apos;stlaringiz bilan 1v1 tezkor duellarda bellashing, KITEST QUIZ jonli xonasida qatnashing yoki Kiteshot 3D maydonida ball to&apos;plang.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('kitest_lite')}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>KITEST QUIZ</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('gameball')}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <span>Kiteshot 3D</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('duels')}
                className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
              >
                1v1 Duel
              </button>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              1,800+ o&apos;yinchi
            </span>
          </div>
        </div>
      </div>

      {/* 4B. MEMORY GAMES & AI COACH QUICK BANNER */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-start gap-4 max-w-2xl">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Brain className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Xotira O&apos;yinlari va AI Xotira Murabbiysi
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              6 xil ilmiy xotira mashqi (Juftlik, So&apos;z, Raqam, Rasm, Tezlik, Maydon), AI baholash va kunlik shaxsiy rivojlanish rejasi.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('memory_games')}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Brain className="w-4 h-4" />
            <span>Xotirani mashq qilish</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* 5. E'LONLAR VA YANGILIKLAR DOSKASI */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Platforma Yangiliklari va E&apos;lonlar
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                So&apos;nggi yangilanishlar, olimpiadalar va qo&apos;llanmalar
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isUserAdmin && (
              <button
                type="button"
                onClick={handleOpenCreateAnnouncement}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>E&apos;lon qo&apos;shish</span>
              </button>
            )}

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg text-xs font-medium">
              {[
                { id: 'all', label: 'Barchasi' },
                { id: 'olimpiada', label: 'Olimpiada' },
                { id: 'coding', label: 'Kiteshot' },
                { id: 'yangilik', label: 'Yangiliklar' },
              ].map((tab, idx) => (
                <button
                  key={`home_ann_tab_${tab.id}_${idx}`}
                  type="button"
                  onClick={() => setAnnouncementCategory(tab.id as any)}
                  className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    announcementCategory === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {announcements
            .filter((item) =>
              announcementCategory === 'all'
                ? true
                : item.category === announcementCategory
            )
            .map((item, idx) => (
              <div
                key={`ann_card_${item.id || 'c'}_${idx}`}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-blue-600 dark:text-sky-400">
                      {item.categoryLabel}
                      {item.isPinned ? ' · Muhim' : ''}
                    </span>
                    <span className="font-mono tabular-nums">{item.date}</span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {item.title}
                  </h3>

                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                    {item.content}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {item.targetTab && (
                      <button
                        type="button"
                        onClick={() => onNavigate(item.targetTab!)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <span>Bo&apos;limga o&apos;tish</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {item.linkUrl && (
                      <a
                        href={item.linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Havola</span>
                      </a>
                    )}
                  </div>

                  {isUserAdmin && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEditAnnouncement(item)}
                        className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 cursor-pointer"
                        title="Tahrirlash"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(item.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 cursor-pointer"
                        title="O'chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
        </div>

        {/* Recent Tests Strip */}
        {tests.length > 0 && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Tezkor testlar ({tests.length})
              </h3>
              <div className="flex items-center gap-3">
                {kitestBotUrl && (
                  <a
                    href={kitestBotUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-blue-600"
                  >
                    Telegram Bot
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onNavigate('problems')}
                  className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Barchasi
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {tests.slice(0, 3).map((t, idx) => (
                <button
                  key={`home_test_${t.id || 't'}_${idx}`}
                  type="button"
                  onClick={() => onSelectTest(t)}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-sky-400 bg-slate-50 dark:bg-slate-950 text-left transition-colors cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {t.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.subject} · {t.questions?.length || 0} savol
                    </div>
                  </div>
                  <FileText className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Admin Announcement Modal */}
      {isAnnModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {editingAnnId ? "E'lonni tahrirlash" : "Yangi e'lon qo'shish"}
              </h3>
              <button
                type="button"
                onClick={() => setIsAnnModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Sarlavha *
                </label>
                <input
                  type="text"
                  value={annFormData.title}
                  onChange={(e) =>
                    setAnnFormData({ ...annFormData, title: e.target.value })
                  }
                  placeholder="E'lon sarlavhasi..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Matn
                </label>
                <textarea
                  rows={3}
                  value={annFormData.content}
                  onChange={(e) =>
                    setAnnFormData({ ...annFormData, content: e.target.value })
                  }
                  placeholder="Batafsil ma'lumot..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kategoriya
                  </label>
                  <select
                    value={annFormData.category}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      const labelMap: Record<string, string> = {
                        yangilik: 'Yangilik',
                        olimpiada: 'Fan Olimpiadasi',
                        coding: 'Kiteshot 3D',
                        tanlov: 'Maxsus Tanlov',
                      };
                      setAnnFormData({
                        ...annFormData,
                        category: val,
                        categoryLabel: labelMap[val] || 'Yangilik',
                      });
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
                  >
                    <option value="yangilik">Yangilik</option>
                    <option value="olimpiada">Fan Olimpiadasi</option>
                    <option value="coding">Kiteshot 3D</option>
                    <option value="tanlov">Maxsus Tanlov</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Bo&apos;limga o&apos;tish
                  </label>
                  <select
                    value={annFormData.targetTab}
                    onChange={(e) =>
                      setAnnFormData({
                        ...annFormData,
                        targetTab: e.target.value as NavTab,
                      })
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
                  >
                    <option value="problems">Testlar &amp; Masalalar</option>
                    <option value="contests">Olimpiadalar</option>
                    <option value="gameball">Kiteshot 3D</option>
                    <option value="gemini_ai">KitestAI Pro</option>
                    <option value="workspace">Cloud Workspace</option>
                    <option value="courses">Kurslar</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setIsAnnModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={handleSaveAnnouncement}
                className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                {editingAnnId ? 'Saqlash' : "E'lonni chiqarish"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
