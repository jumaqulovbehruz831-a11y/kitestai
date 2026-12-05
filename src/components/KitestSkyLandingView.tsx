import React, { useState, useMemo } from 'react';
import { User, TestItem, ADMIN_EMAIL } from '../types';
import { NavTab } from './Navbar';
import { KitestKiteLogo } from './KitestKiteLogo';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Compass,
  FileText,
  Gamepad2,
  GraduationCap,
  Loader2,
  ScanFace,
  Send,
  Shield,
  Sparkles,
  Terminal,
  Trophy,
} from 'lucide-react';

import heroAcademyImg from '../assets/images/mohirdev_hero_learning_1795275931110.jpg';
import aiWorkspaceImg from '../assets/images/mohirdev_ai_workspace_1795275930710.jpg';
import courseStudyImg from '../assets/images/kitest_feature_course_1791123745671.jpg';
import teacherMentorImg from '../assets/images/kitest_feature_teacher_1791123783954.jpg';
import certificateImg from '../assets/images/kitest_feature_certificate_1791123766331.jpg';
import arenaTechImg from '../assets/images/studio_showcase_arena_1790855511159.jpg';

interface KitestSkyLandingViewProps {
  currentUser: User | null;
  isAdminUnlocked?: boolean;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  tests: TestItem[];
  users: User[];
  onOpenAuth: (mode: 'login' | 'register') => void;
  onGoogleSignIn?: () => Promise<void> | void;
  googleLoading?: boolean;
  googleError?: string;
  onOpenFaceId: () => void;
  onOpenIncognito: () => void;
  onSelectTest: (test: TestItem) => void;
  onNavigateTab: (tab: NavTab) => void;
  onOpenAiDrawer?: () => void;
}

interface CatalogTrack {
  id: string;
  category: 'programming' | 'science' | 'olympiad' | 'books';
  kicker: string;
  title: string;
  description: string;
  meta: string;
  image: string;
  targetTab: NavTab;
}

const CATALOG_TRACKS: CatalogTrack[] = [
  {
    id: 'track_fullstack',
    category: 'programming',
    kicker: 'Dasturlash · Amaliy kurs',
    title: 'Full-Stack Web Dasturlash va React',
    description:
      "HTML, CSS, TypeScript va zamonaviy React ilovalarini noldan real loyihalargacha yaratishni o'rganing.",
    meta: '24 modul · Kod poligoni · Sertifikat',
    image: heroAcademyImg,
    targetTab: 'courses',
  },
  {
    id: 'track_python_ai',
    category: 'programming',
    kicker: 'Sun’iy Intellekt · Python',
    title: 'Python, Algoritmlar va AI Asoslari',
    description:
      "Olimpiada algoritmlari, ma'lumotlar tuzilmasi va Python dasturlash tilini amaliy masalalar bilan o'zlashtiring.",
    meta: '18 modul · Python/C++ IDE · AI tahlil',
    image: aiWorkspaceImg,
    targetTab: 'code_arena',
  },
  {
    id: 'track_math_chsb',
    category: 'science',
    kicker: 'Aniq fanlar · CHSB & DTM',
    title: 'Matematika va Fizika Olimpiada Kursi',
    description:
      "5–11 sinflar va abituriyentlar uchun mavzulashtirilgan testlar, bosqichma-bosqich yechimlar va AI tushuntirishlar.",
    meta: 'Testlar bazasi · Tezkor tekshiruv · Tahlil',
    image: courseStudyImg,
    targetTab: 'problems',
  },
  {
    id: 'track_mentor_live',
    category: 'science',
    kicker: 'Ustozlar · Jonli darslar',
    title: 'Raqamli Ustoz va Mentorlik Dasturi',
    description:
      "Tajribali ustozlar bilan jonli video majlislar, guruh topshiriqlari va shaxsiy o'quv rejasi bo'yicha tayyorgarlik.",
    meta: 'Video majlis · O’quv rejasi · Reyting',
    image: teacherMentorImg,
    targetTab: 'raqamli_ustoz',
  },
  {
    id: 'track_olympiad_3d',
    category: 'olympiad',
    kicker: 'Musobaqa · Milliy Reyting',
    title: 'Respublika Olimpiadalari va 1v1 Duellar',
    description:
      "Real vaqtdagi bilim bellashuvlarida qatnashing, yuqori ball to'plang va rasmiy sertifikatlarga ega bo'ling.",
    meta: 'Haftalik tanlovlar · 1v1 Duel · Sovrinlar',
    image: arenaTechImg,
    targetTab: 'contests',
  },
  {
    id: 'track_books',
    category: 'books',
    kicker: 'Kutubxona · 3D Mutolaa',
    title: 'Kitobxonlar Uchun Interaktiv Kutubxona',
    description:
      "Dasturlash, matematika va mantiqiy fikrlash bo'yicha saralangan qo'llanmalar hamda elektron darsliklar.",
    meta: 'Bepul mutolaa · Konspektlar · Bulutda saqlash',
    image: certificateImg,
    targetTab: 'books_3d',
  },
];

const QUICK_AI_PROMPTS = [
  {
    label: 'Python algoritm',
    prompt: "Python'da ikkilik qidiruv (Binary Search) algoritmini sodda misol bilan tushuntirib ber.",
  },
  {
    label: 'Matematika formulasi',
    prompt: 'Kvadrat tenglamaning diskriminanti va ildizlarini topish formulasini misol bilan izohla.',
  },
  {
    label: 'Fizika qonuni',
    prompt: "Nyutonning ikkinchi qonuni va kuch formulasini hayotiy misollar bilan tushuntir.",
  },
  {
    label: 'Olimpiada tayyorgarligi',
    prompt: "Olimpiada masalalarini tez va xatosiz yechish uchun qanday reja bilan shug'ullanish kerak?",
  },
];

export const KitestSkyLandingView: React.FC<KitestSkyLandingViewProps> = ({
  currentUser,
  theme = 'light',
  onToggleTheme,
  tests,
  users,
  onOpenAuth,
  onGoogleSignIn,
  googleLoading = false,
  googleError = '',
  onOpenFaceId,
  onOpenIncognito,
  onSelectTest,
  onNavigateTab,
  onOpenAiDrawer,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<
    'all' | 'programming' | 'science' | 'olympiad' | 'books'
  >('all');

  const [aiQuestion, setAiQuestion] = useState(
    "Python'da funksiyalar va rekursiya qanday ishlaydi?"
  );
  const [aiAnswer, setAiAnswer] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string>('');

  const filteredTracks = useMemo(() => {
    if (selectedCategory === 'all') return CATALOG_TRACKS;
    return CATALOG_TRACKS.filter((t) => t.category === selectedCategory);
  }, [selectedCategory]);

  const featuredTests = useMemo(() => tests.slice(0, 4), [tests]);

  const handleAskAi = async (customPrompt?: string) => {
    const query = (customPrompt ?? aiQuestion).trim();
    if (!query || aiLoading) return;
    if (customPrompt) setAiQuestion(customPrompt);

    setAiLoading(true);
    setAiError('');
    try {
      const res = await fetch('/api/ai/ask-gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: query,
          userName: currentUser?.name || "Bo'lajak o'quvchi",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'AI javobini olishda xatolik yuz berdi');
      }
      setAiAnswer(data.answer || "Javob tayyorlanmadi, qayta urinib ko'ring.");
    } catch (err: any) {
      setAiError(err?.message || "Server bilan bog'lanishda xatolik");
    } finally {
      setAiLoading(false);
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* 1. CLEAN 3-ZONE TOP BAR */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600 rounded-lg"
          >
            <KitestKiteLogo size={32} showWordmark={true} showSlogan={false} />
          </button>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <button
              type="button"
              onClick={() => onNavigateTab('kitest_lite')}
              className="text-violet-600 dark:text-violet-400 font-bold hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              KITEST QUIZ
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('tracks-section')}
              className="hover:text-blue-600 dark:hover:text-sky-400 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Kurslar
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('tests-section')}
              className="hover:text-blue-600 dark:hover:text-sky-400 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Testlar
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('ai-ustoz-section')}
              className="hover:text-blue-600 dark:hover:text-sky-400 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              AI Ustoz
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('contests')}
              className="hover:text-blue-600 dark:hover:text-sky-400 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Olimpiadalar
            </button>
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                currentUser ? onNavigateTab('home') : onOpenAuth('login')
              }
              className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              {currentUser ? "Kabinetga o'tish" : 'Kirish'}
            </button>
          </div>
        </div>
      </header>

      {/* 2. MOHIRDEV-STYLE HERO SPLIT SECTION */}
      <section className="bg-white dark:bg-[#0F172A] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Column: Core Proposition */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-sm font-semibold text-blue-600 dark:text-sky-400">
                O&apos;zbekistondagi zamonaviy ta&apos;lim va dasturlash platformasi
              </p>

              <h1
                className="font-display font-extrabold text-slate-900 dark:text-white tracking-tight leading-[1.12] max-w-xl"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.35rem)',
                  textWrap: 'balance',
                }}
              >
                Zamonaviy kasblar va fanlarni{' '}
                <span className="text-blue-600 dark:text-sky-400">KITEST</span>{' '}
                bilan o‘rganing
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Video kurslar, avtomatik tekshiriladigan testlar, real vaqtda
                dasturlash poligoni va 24/7 AI Ustoz — barchasi yagona tizimda.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigateTab('kitest_lite')}
                  className="px-5 py-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-sm flex items-center gap-2 transition-all hover:scale-[1.02] active:scale-95 whitespace-nowrap shrink-0 cursor-pointer shadow-md"
                >
                  <Gamepad2 className="w-4 h-4 shrink-0" />
                  <span>KITEST QUIZ</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-300 text-slate-950 text-[10px] font-black tracking-wide leading-none">
                    NEW
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="px-5 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
                >
                  <span>Bepul boshlash</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="px-5 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-semibold text-sm border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Hisobga kirish
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {onGoogleSignIn && (
                  <>
                    <button
                      type="button"
                      disabled={googleLoading}
                      onClick={onGoogleSignIn}
                      className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-sky-400 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                      </svg>
                      <span>{googleLoading ? 'Google ulanmoqda...' : 'Google bilan kirish'}</span>
                    </button>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                  </>
                )}
                <button
                  type="button"
                  onClick={onOpenFaceId}
                  className="inline-flex items-center gap-1.5 font-medium hover:text-blue-600 dark:hover:text-sky-400 transition-colors cursor-pointer"
                >
                  <ScanFace className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                  <span>Face ID bilan kirish</span>
                </button>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <button
                  type="button"
                  onClick={onOpenIncognito}
                  className="inline-flex items-center gap-1.5 font-medium hover:text-blue-600 dark:hover:text-sky-400 transition-colors cursor-pointer"
                >
                  <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Accountsiz sinab ko&apos;rish</span>
                </button>
              </div>
              {googleError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400 max-w-xl">
                  {googleError}
                </p>
              )}
            </div>

            {/* Right Column: Clean Editorial Photography Frame */}
            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[320px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800">
                <img
                  src={heroAcademyImg}
                  alt="KITEST zamonaviy ta'lim va dasturlash akademiyasi o'quvchilari"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. 4-COLUMN PROOF & METRICS STRIP */}
      <section className="bg-slate-50 dark:bg-[#0B1120] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                {Math.max(users.length, 1200).toLocaleString()}+
              </div>
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Faol o&apos;quvchilar va ishtirokchilar
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums">
                {Math.max(tests.length, 45)}+
              </div>
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Interaktiv testlar va masalalar
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold text-blue-600 dark:text-sky-400 font-mono tabular-nums">
                24/7
              </div>
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                KitestAI Pro shaxsiy yordamchi
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-2xl sm:text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                100%
              </div>
              <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                Cloud SQL &amp; Firebase bulut saqlash
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. LIVE AI USTOZ INTERACTIVE SANDBOX */}
      <section
        id="ai-ustoz-section"
        className="py-14 lg:py-20 bg-slate-50 dark:bg-[#0B1120]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-blue-600 dark:text-sky-400">
                  Sun&apos;iy Intellekt · Real vaqtdagi javob
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  AI Ustozga hoziroq savol bering
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
                  Matematika formulalari, Python/C++ kodlari yoki olimpiada
                  masalalari bo&apos;yicha bir zumda tushuntirish oling.
                </p>
              </div>

              {/* Functional Topic Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {QUICK_AI_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => handleAskAi(item.prompt)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-700 dark:hover:text-sky-300 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Input Row */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAskAi();
                  }}
                  placeholder="Savolingizni yozing (masalan: Python funksiyalar nima?)..."
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-600 dark:focus:border-sky-400"
                />
                <button
                  type="button"
                  onClick={() => handleAskAi()}
                  disabled={aiLoading || !aiQuestion.trim()}
                  className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {aiLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>{aiLoading ? 'Yozmoqda...' : "So'rash"}</span>
                </button>
              </div>

              {/* Response Box */}
              {(aiAnswer || aiError) && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-h-60 overflow-y-auto whitespace-pre-wrap">
                  {aiError ? (
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      Xatolik: {aiError}
                    </span>
                  ) : (
                    aiAnswer
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Gemini asosidagi tezkor ta&apos;lim modeli
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onOpenAiDrawer
                      ? onOpenAiDrawer()
                      : onNavigateTab('gemini_ai')
                  }
                  className="text-xs sm:text-sm font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>To&apos;liq AI oynasini ochish</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Right Image Card */}
            <div className="lg:col-span-5">
              <div className="h-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
                <div className="flex-1 min-h-[240px] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <img
                    src={aiWorkspaceImg}
                    alt="Zamonaviy dasturlash va AI ta'lim muhiti"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 space-y-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Amaliy Code Studio · Python &amp; C++
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Kod yozish, test yechish va AI tahlil bir joyda
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('code_arena')}
                    className="pt-1 text-sm font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Kod poligoniga o&apos;tish</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. MOHIRDEV-STYLE COURSES & LEARNING TRACKS */}
      <section
        id="tracks-section"
        className="py-14 lg:py-20 bg-white dark:bg-[#0F172A] border-y border-slate-200 dark:border-slate-800"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Ommabop yo&apos;nalishlar va kurslar
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
                Kasbga yo&apos;naltirilgan o&apos;quv dasturlari hamda fanlar
                bo&apos;yicha chuqurlashtirilgan testlar.
              </p>
            </div>

            {/* Interactive Category Filter Controls */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto">
              {[
                { id: 'all', label: 'Barchasi' },
                { id: 'programming', label: 'Dasturlash' },
                { id: 'science', label: 'Fanlar & Test' },
                { id: 'olympiad', label: 'Olimpiada' },
                { id: 'books', label: 'Kutubxona' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedCategory(tab.id as any)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTracks.map((track) => (
              <div
                key={track.id}
                onClick={() => onNavigateTab(track.targetTab)}
                className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 overflow-hidden hover:border-blue-400 dark:hover:border-sky-500 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/10] bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <img
                      src={track.image}
                      alt={track.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="p-5 space-y-2">
                    <div className="text-xs font-medium text-blue-600 dark:text-sky-400">
                      {track.kicker}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
                      {track.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {track.description}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate">{track.meta}</span>
                  <span className="font-semibold text-blue-600 dark:text-sky-400 inline-flex items-center gap-1 shrink-0">
                    <span>Ochish</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. LIVE TESTS PREVIEW & 4-STEP WORKFLOW */}
      <section
        id="tests-section"
        className="py-14 lg:py-20 bg-slate-50 dark:bg-[#0B1120]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          {/* Active Tests Grid */}
          {featuredTests.length > 0 && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                    So&apos;nggi testlar va masalalar
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Bilimingizni hoziroq tekshirib ko&apos;ring — natijalar avtomatik
                    hisoblanadi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('problems')}
                  className="text-sm font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto"
                >
                  <span>Barcha testlarni ko&apos;rish</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {featuredTests.map((test, idx) => (
                  <button
                    key={`landing_test_${test.id || 't'}_${idx}`}
                    type="button"
                    onClick={() => onSelectTest(test)}
                    className="text-left p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-sky-400 transition-colors cursor-pointer flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {test.subject} · {test.difficulty}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white line-clamp-2">
                        {test.title}
                      </h3>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span>{test.questions?.length || 0} savol</span>
                      <span className="text-blue-600 dark:text-sky-400 font-sans font-semibold inline-flex items-center gap-1">
                        Yechish <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 4-Step Editorial Process + Certificate Outcome */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-10">
            <div className="lg:col-span-7 space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  Platformada ta&apos;lim qanday tashkil etilgan?
                </h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
                  Har bir o&apos;quvchi tizimli reja asosida o&apos;rganadi va
                  natijalarini bulutli profilda saqlaydi.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                {[
                  {
                    num: '01.',
                    title: "Yo'nalish va kurs tanlang",
                    desc: "Matematika, dasturlash yoki CHSB fanlaridan o'zingizga mos dasturni oching.",
                  },
                  {
                    num: '02.',
                    title: 'Amaliyot va kod yozing',
                    desc: 'Video darslardan keyin avtomatik testlar va Code Studio topshiriqlarini bajaring.',
                  },
                  {
                    num: '03.',
                    title: 'AI Ustoz bilan tahlil qiling',
                    desc: "Tushunmagan savollaringizni KitestAI Pro orqali bosqichma-bosqich o'rganing.",
                  },
                  {
                    num: '04.',
                    title: 'Sertifikat va reyting oling',
                    desc: "Ballar to'plang, olimpiadalarda qatnashing va rasmiy sertifikatga ega bo'ling.",
                  },
                ].map((step) => (
                  <div key={step.num} className="space-y-1.5">
                    <div className="text-sm font-mono font-bold text-blue-600 dark:text-sky-400">
                      {step.num}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {step.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800 aspect-[4/3]">
                <img
                  src={certificateImg}
                  alt="Rasmiy KITEST bitiruv sertifikati va o'quvchi yutuqlari"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. QUIET FOOTER */}
      <footer className="bg-white dark:bg-[#0F172A] border-t border-slate-200 dark:border-slate-800 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <KitestKiteLogo size={26} showWordmark={true} showSlogan={false} />
            <span>·</span>
            <span>© {new Date().getFullYear()} KITEST Ta&apos;lim Platformasi</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
              >
                {theme === 'light' ? 'Tungi rejim' : 'Kunduzgi rejim'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('how_it_works')}
              className="hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
            >
              Platforma haqida
            </button>
            <span className="font-mono text-xs">Admin: {ADMIN_EMAIL}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
