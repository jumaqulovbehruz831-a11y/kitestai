import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  TestItem,
  ADMIN_EMAIL,
} from '../types';
import { KitestKiteLogo } from './KitestKiteLogo';
import {
  LogOut,
  Sun,
  Moon,
  PanelLeft,
  Search,
  Bell,
  ShieldCheck,
  Sparkles,
  ShoppingBag,
  ArrowRightLeft,
  ChevronDown,
  Coins,
  Zap,
  Cloud,
} from 'lucide-react';

export type NavTab =
  | 'home'
  | 'auth_portal'
  | 'problems'
  | 'tests'
  | 'tests_list'
  | 'duels'
  | 'code_arena'
  | 'activity_map'
  | 'courses'
  | 'books_3d'
  | 'study_plans'
  | 'algorithms'
  | 'roadmap'
  | 'my_classes'
  | 'create_test'
  | 'gemini_ai'
  | 'kitestgram'
  | 'contests'
  | 'submissions'
  | 'leaderboard'
  | 'all_users'
  | 'subscriptions'
  | 'blogs'
  | 'chat'
  | 'majlis'
  | 'gameball'
  | 'how_it_works'
  | 'our_team'
  | 'shop'
  | 'raqamli_ustoz'
  | 'workspace'
  | 'kitest_lite'
  | 'memory_games'
  | 'ai_apps'
  | 'admin';

interface NavbarProps {
  currentTab: NavTab;
  setCurrentTab: (tab: NavTab) => void;
  currentUser: User | null;
  isAdminUnlocked?: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenBgCustomizer?: () => void;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  chatMessagesCount?: number;
  coursesCount?: number;
  contestsCount?: number;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onOpenAdminModal: () => void;
  onOpenProfile: () => void;
  onOpenCertificatesStore: () => void;
  onOpenLuckyWheel: () => void;
  onOpenOnboardingGuide?: () => void;
  globalSearchQuery?: string;
  onGlobalSearchChange?: (q: string) => void;
  tests?: TestItem[];
  onSelectTest?: (test: TestItem) => void;
  onOpenPremium?: () => void;
  onOpenCurrencyExchange?: () => void;
  onRefreshState?: () => void;
  onLogout: () => void;
  onOpenRegions?: () => void;
  kitestGramUrl?: string;
  raqamliUstozUrl?: string;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  currentUser,
  isAdminUnlocked = false,
  theme,
  onToggleTheme,
  sidebarOpen = true,
  onToggleSidebar,
  onOpenLogin,
  onOpenAdminModal,
  onOpenProfile,
  onOpenLuckyWheel,
  globalSearchQuery = '',
  onGlobalSearchChange,
  tests = [],
  onSelectTest,
  onOpenCurrencyExchange,
  onLogout,
}) => {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readNotifs, setReadNotifs] = useState<string[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);

  const isMainAdmin = Boolean(isAdminUnlocked);
  const canPromptAdminUnlock =
    !isMainAdmin &&
    Boolean(currentUser) &&
    (currentUser!.email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
      currentUser!.role === 'admin' ||
      currentUser!.username?.toLowerCase() === 'behruz_admin');

  const [realNotifications, setRealNotifications] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/notifications')
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.notifications)) {
          setRealNotifications(data.notifications);
        }
      })
      .catch(() => {});
  }, [currentTab]);

  const activeNotifications =
    realNotifications.length > 0
      ? realNotifications
      : [
          {
            id: 'notif_1',
            title: 'Yangi Olimpiada Bosqichi',
            text: "Respublika fan olimpiadasi va tezkor testlar topshirish uchun ochildi.",
            time: 'Hozir',
            tab: 'contests' as NavTab,
          },
          {
            id: 'notif_2',
            title: 'KitestAI Pro Faol',
            text: "Matematika, Python va barcha fanlar bo'yicha 24/7 AI ustoz xizmatida.",
            time: 'Bugun',
            tab: 'gemini_ai' as NavTab,
          },
        ];

  const unreadCount = activeNotifications.filter(
    (n) => !n.readBy?.includes(currentUser?.id || '') && !readNotifs.includes(n.id)
  ).length;

  const searchResults = useMemo(() => {
    const q = globalSearchQuery.trim().toLowerCase();
    if (!q) return [];
    return tests
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [globalSearchQuery, tests]);

  return (
    <header className="sticky top-0 z-30 h-16 px-4 lg:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
      {/* Left: Sidebar Toggle & Working Search */}
      <div className="flex items-center gap-3 min-w-0">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
            title={sidebarOpen ? 'Menyuni yopish' : 'Menyuni ochish'}
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        )}

        {!currentUser && (
          <button
            type="button"
            onClick={() => setCurrentTab('home')}
            className="cursor-pointer shrink-0"
          >
            <KitestKiteLogo size={30} showWordmark={true} showSlogan={false} />
          </button>
        )}

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={globalSearchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => onGlobalSearchChange?.(e.target.value)}
            placeholder="Kurs yoki test qidirish..."
            className="py-2 pl-9 pr-4 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:bg-white dark:focus:bg-slate-900 focus:border-blue-600 dark:focus:border-sky-400 w-44 sm:w-64 lg:w-80 transition-colors"
          />

          {searchFocused && searchResults.length > 0 && (
            <div className="absolute left-0 top-full mt-1.5 w-80 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-1.5 z-50">
              {searchResults.map((item, idx) => (
                <button
                  key={`nav_search_${item.id || 't'}_${idx}`}
                  type="button"
                  onMouseDown={() => {
                    onSelectTest?.(item);
                    setSearchFocused(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.subject} · {item.questions?.length || 0} savol
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Clean Actions, Metrics, Theme, Notifications & Account */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* AI Ustoz Quick Access */}
        <button
          type="button"
          onClick={() => setCurrentTab('gemini_ai')}
          className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            currentTab === 'gemini_ai'
              ? 'bg-blue-600 text-white'
              : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-sky-300 hover:bg-blue-100 dark:hover:bg-blue-900/50'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>AI Ustoz</span>
        </button>

        {/* Cloud Workspace Quick Access */}
        <button
          type="button"
          onClick={() => setCurrentTab('workspace')}
          className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            currentTab === 'workspace'
              ? 'bg-blue-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
          title="Cloud Notes, Drive & Gmail"
        >
          <Cloud className="w-3.5 h-3.5" />
          <span>Bulut &amp; Eslatmalar</span>
        </button>

        {/* User Balance Summary (Clean Tabular Numerals) */}
        {currentUser && (
          <div className="hidden lg:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-mono tabular-nums">
            <button
              type="button"
              onClick={onOpenLuckyWheel}
              className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold hover:underline cursor-pointer"
              title="Tangalar va Omad barabani"
            >
              <Coins className="w-3.5 h-3.5" />
              <span>{(currentUser.coins ?? 0).toLocaleString()}</span>
            </button>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <button
              type="button"
              onClick={() => setCurrentTab('leaderboard')}
              className="flex items-center gap-1 text-blue-600 dark:text-sky-400 font-semibold hover:underline cursor-pointer"
              title="Jami ball va reyting"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{(currentUser.totalScore ?? 0).toLocaleString()}</span>
            </button>
            {onOpenCurrencyExchange && (
              <>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <button
                  type="button"
                  onClick={onOpenCurrencyExchange}
                  className="text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400 cursor-pointer"
                  title="Valyuta almashish"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}

        {/* Store Link */}
        {currentUser && (
          <button
            type="button"
            onClick={() => setCurrentTab('shop')}
            className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentTab === 'shop'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Do&apos;kon</span>
          </button>
        )}

        {/* Admin Panel Link */}
        {isMainAdmin ? (
          <button
            type="button"
            onClick={() => setCurrentTab('admin')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              currentTab === 'admin'
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Admin</span>
          </button>
        ) : canPromptAdminUnlock ? (
          <button
            type="button"
            onClick={onOpenAdminModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-slate-100 dark:bg-slate-800 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60"
            title="Admin sessiyasini ochish"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Admin Kirish</span>
          </button>
        ) : null}

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          title={theme === 'light' ? 'Tungi rejim' : 'Kunduzgi rejim'}
        >
          {theme === 'light' ? (
            <Moon className="w-4 h-4" />
          ) : (
            <Sun className="w-4 h-4 text-amber-400" />
          )}
        </button>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            className="relative w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
            title="Bildirishnomalar"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-blue-600 text-white font-bold text-[10px] flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-4 z-50 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Bildirishnomalar ({unreadCount})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setReadNotifs(activeNotifications.map((n) => n.id));
                    if (currentUser) {
                      activeNotifications.forEach((n) => {
                        fetch(`/api/notifications/${n.id}/read`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ userId: currentUser.id }),
                        }).catch(() => {});
                      });
                    }
                  }}
                  className="text-xs text-blue-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                >
                  O&apos;qildi qilish
                </button>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {activeNotifications.map((notif, idx) => {
                  const isRead =
                    notif.readBy?.includes(currentUser?.id || '') ||
                    readNotifs.includes(notif.id);
                  return (
                    <button
                      key={`notif_${notif.id || 'item'}_${idx}`}
                      type="button"
                      onClick={() => {
                        setReadNotifs((prev) => [...prev, notif.id]);
                        if (notif.tab) setCurrentTab(notif.tab as NavTab);
                        setNotificationsOpen(false);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        isRead
                          ? 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 text-slate-500'
                          : 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-slate-900 dark:text-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold truncate">{notif.title}</h4>
                        <span className="text-[11px] text-slate-400 font-mono shrink-0">
                          {notif.time || 'Hozir'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                        {notif.text}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* User Avatar + Logout */}
        {currentUser ? (
          <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onOpenProfile}
              className="flex items-center gap-2 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Profil"
            >
              <img
                src={
                  currentUser.avatarUrl ||
                  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="%232563eb"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-weight="800" font-size="34" fill="%23ffffff">K</text></svg>'
                }
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src =
                    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 80 80"><rect width="80" height="80" rx="40" fill="%232563eb"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif" font-weight="800" font-size="34" fill="%23ffffff">K</text></svg>';
                }}
                className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="p-2 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
              title="Chiqish"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenLogin}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Kirish
          </button>
        )}
      </div>
    </header>
  );
};
