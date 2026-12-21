import React, { useState, useEffect, useMemo } from 'react';
import {
  User,
  TestItem,
  ADMIN_EMAIL,
} from '../types';
import { KitestKiteLogo } from './KitestKiteLogo';
import { playKitestSound } from './KitestEmblem';
import { KitestAiEmblemMark } from './KitestAiEmblem';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import {
  LogOut,
  Sun,
  Moon,
  PanelLeft,
  Bell,
  ShieldCheck,
  ShoppingBag,
  ArrowRightLeft,
  ChevronDown,
  Coins,
  Zap,
  Cloud,
  Database,
  UserPlus,
  Phone,
  Snowflake,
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
  | 'memory_core'
  | 'ai_apps'
  | 'admin';

interface NavbarProps {
  currentTab: NavTab;
  setCurrentTab: (tab: NavTab) => void;
  currentUser: User | null;
  isAdminUnlocked?: boolean;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  newYearMode?: boolean;
  onToggleNewYearMode?: () => void;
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
  onOpenInviteModal?: (opts?: {
    defaultType?:
      | 'quiz'
      | 'duel'
      | 'majlis'
      | 'kitestgram'
      | 'test'
      | 'trade'
      | 'voice_call'
      | 'video_call'
      | 'custom';
  }) => void;
  onOpenCallModal?: () => void;
  onOpenQuizWithPin?: (pin: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  currentUser,
  isAdminUnlocked = false,
  theme,
  onToggleTheme,
  newYearMode = true,
  onToggleNewYearMode,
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
  soundEnabled = true,
  onLogout,
  onOpenInviteModal,
  onOpenCallModal,
  onOpenQuizWithPin,
}) => {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readNotifs, setReadNotifs] = useState<string[]>([]);

  const isMainAdmin = Boolean(isAdminUnlocked);
  const canPromptAdminUnlock =
    !isMainAdmin &&
    Boolean(currentUser) &&
    ((currentUser!.email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
      currentUser!.role === 'admin' ||
      (currentUser!.username || '').toLowerCase() === 'behruz_admin');

  const [realNotifications, setRealNotifications] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    const loadNotifications = async () => {
      try {
        const hdrs = await getKitestAuthHeaders();
        const url = currentUser?.id
          ? `/api/notifications?userId=${encodeURIComponent(currentUser.id)}`
          : '/api/notifications';
        const res = await fetch(url, { headers: hdrs });
        const data = await res.json();
        if (active && data && Array.isArray(data.notifications)) {
          setRealNotifications(
            data.notifications.filter(
              (n: any) =>
                !n.userId ||
                n.userId === 'all' ||
                (currentUser?.id && n.userId === currentUser.id)
            )
          );
        }
      } catch {}
    };
    void loadNotifications();
    const timer = setInterval(() => {
      void loadNotifications();
    }, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [currentTab, currentUser?.id, notificationsOpen]);

  // Live WebSocket subscription for instant notifications
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket | null = null;
    let reconnectTimer: any = null;
    let closedByCleanup = false;

    const connectWs = () => {
      try {
        ws = new WebSocket(`${protocol}//${window.location.host}/ws/chat`);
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
            if (data.type === 'notification:new' && data.notification) {
              const notif = data.notification;
              const targetId = data.targetUserId || notif.userId;
              const isForMe =
                !targetId ||
                targetId === 'all' ||
                (currentUser?.id && targetId === currentUser.id);
              if (!isForMe) return;

              setRealNotifications((prev) => {
                if (prev.some((p) => p.id === notif.id)) return prev;
                return [notif, ...prev].slice(0, 60);
              });
              playKitestSound('coin', soundEnabled);
            }
          } catch {}
        };
        ws.onclose = () => {
          if (!closedByCleanup) {
            reconnectTimer = setTimeout(connectWs, 4000);
          }
        };
      } catch {}
    };

    connectWs();
    return () => {
      closedByCleanup = true;
      if (ws) ws.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, [currentUser?.id, soundEnabled]);

  const activeNotifications = useMemo(() => {
    return realNotifications.filter(
      (n) =>
        !n.userId ||
        n.userId === 'all' ||
        (currentUser?.id && n.userId === currentUser.id)
    );
  }, [realNotifications, currentUser?.id]);

  const unreadCount = activeNotifications.filter(
    (n) => !n.readBy?.includes(currentUser?.id || '') && !readNotifs.includes(n.id)
  ).length;

  return (
    <header className="sticky top-0 z-30 h-16 px-4 lg:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
      {/* Left: Sidebar Toggle & Brand */}
      <div className="flex items-center gap-3 shrink-0">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
            title={sidebarOpen ? 'Menyuni yopiş' : 'Menyuni oçiş'}
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        )}

        {(!currentUser || !sidebarOpen) && (
          <button
            type="button"
            onClick={() => setCurrentTab('home')}
            className="cursor-pointer shrink-0"
          >
            <KitestKiteLogo
              size={30}
              showWordmark={true}
              showSlogan={false}
              showSantaHat={newYearMode}
            />
          </button>
        )}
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
          <KitestAiEmblemMark size={16} />
          <span>AI Ustoz</span>
        </button>

        {/* Infinite AI Memory Core Quick Access */}
        <button
          type="button"
          onClick={() => setCurrentTab('memory_core')}
          className={`hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            currentTab === 'memory_core'
              ? 'bg-amber-600 text-white'
              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
          }`}
          title="Infinite AI Memory Core"
        >
          <Database className="w-3.5 h-3.5" />
          <span>Memory Core</span>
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
                  title="Valyuta almaşiş"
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
            <span>Dökon</span>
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
            title="Admin sessiyasini oçiş"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Admin Kiriş</span>
          </button>
        ) : null}

        {/* Quick Call & Invite / Qo'ng'iroq va Chaqirish Buttons */}
        {currentUser && (onOpenCallModal || onOpenInviteModal) && (
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (onOpenCallModal) onOpenCallModal();
                else onOpenInviteModal?.({ defaultType: 'voice_call' });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Onlayn foydalanuvçiga ovozli yoki video qönğiroq qiliş"
            >
              <Phone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Qönğiroq</span>
            </button>
            {onOpenInviteModal && (
              <button
                type="button"
                onClick={() => onOpenInviteModal({ defaultType: 'quiz' })}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Onlayn foydalanuvçini çaqiriş"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Çaqiriş</span>
              </button>
            )}
          </div>
        )}

        {/* New Year Decorations Toggle */}
        {onToggleNewYearMode && (
          <button
            type="button"
            onClick={onToggleNewYearMode}
            className={`inline-flex items-center gap-1 px-2.5 h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              newYearMode
                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-400/40'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
            title={newYearMode ? "Yangi yil bezaklarini öçiriş" : 'Yangi yil bezaklarini yoqiş'}
          >
            <Snowflake className={`w-3.5 h-3.5 ${newYearMode ? 'text-sky-500' : ''}`} />
            <span className="hidden xl:inline">Yangi yil</span>
          </button>
        )}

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
            title="Bildirişnomalar"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-blue-600 text-white font-bold text-[10px] flex items-center justify-center">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-4 z-50 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Bildirişnomalar ({unreadCount})
                </span>
                {activeNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      setReadNotifs(activeNotifications.map((n) => n.id));
                      if (currentUser) {
                        const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
                        fetch('/api/notifications/read-all', {
                          method: 'POST',
                          headers: hdrs,
                          body: JSON.stringify({ userId: currentUser.id }),
                        }).catch(() => {});
                      }
                    }}
                    className="text-xs text-blue-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Öqildi qiliş
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {activeNotifications.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Hozirça yangi bildirişnoma yöq.
                  </div>
                ) : (
                  activeNotifications.map((notif, idx) => {
                    const isRead =
                      notif.readBy?.includes(currentUser?.id || '') ||
                      readNotifs.includes(notif.id);
                    return (
                      <button
                        key={`notif_${notif.id || 'item'}_${idx}`}
                        type="button"
                        onClick={async () => {
                          setReadNotifs((prev) => [...prev, notif.id]);
                          if (currentUser) {
                            const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
                            fetch(`/api/notifications/${notif.id}/read`, {
                              method: 'POST',
                              headers: hdrs,
                              body: JSON.stringify({ userId: currentUser.id }),
                            }).catch(() => {});
                          }
                          if (notif.linkUrl && String(notif.linkUrl).includes('pin=')) {
                            const match = String(notif.linkUrl).match(/pin=([^&]+)/);
                            if (match?.[1] && onOpenQuizWithPin) {
                              onOpenQuizWithPin(decodeURIComponent(match[1]));
                              setNotificationsOpen(false);
                              return;
                            }
                          }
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
                            {notif.time ||
                              (notif.createdAt
                                ? new Date(notif.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'Hozir')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                          {notif.text}
                        </p>
                      </button>
                    );
                  })
                )}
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
              title="Çiqiş"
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
            Kiriş
          </button>
        )}
      </div>
    </header>
  );
};
