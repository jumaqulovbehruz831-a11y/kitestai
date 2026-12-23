import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  User,
  TestItem,
  Contest,
  Submission,
  CertificateData,
  StoreCertificate,
  RankClass,
  RANK_CLASS_LIST,
  StarColor,
  STAR_COLOR_META,
  computeRankClass,
  ADMIN_EMAIL,
  OnlinePresenceUser,
  UserPermissions,
  CodingConfig,
  MediaItem,
} from '../types';
import {
  getInMemoryAdminSessionToken,
  setInMemoryAdminSessionToken,
  setInMemoryUserSessionToken,
} from '../utils/authHeaders';
import {
  ShieldCheck,
  UserPlus,
  Users,
  FileText,
  Trophy,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  PlusCircle,
  Plus,
  Calendar,
  Clock,
  Lock,
  KeyRound,
  LogOut,
  Eye,
  EyeOff,
  Award,
  Zap,
  Crown,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  Edit3,
  Send,
  X,
  GraduationCap,
  Youtube,
  ExternalLink,
  Upload,
  Save,
  Video,
  Radio,
  Activity,
  ScanFace,
  Sliders,
  ShoppingBag,
  Gamepad2,
  Database,
  HardDrive,
  Cloud,
  Download,
  Play,
  Code2,
  Laptop,
  Terminal,
  Image as ImageIcon,
  Brain,
} from 'lucide-react';
import { OFFICIAL_YOUTUBE_URL } from '../types';
import { KIDTEST_LOGO_DATA_URL } from './KitestEmblem';
import { KitestAiEmblemMark } from './KitestAiEmblem';
import { FaceIdScannerModal } from './FaceIdScannerModal';

interface AdminPanelProps {
  currentUser: User | null;
  isAdminUnlocked: boolean;
  adminPasscode: string;
  onUnlockAdmin: (adminSessionToken: string, adminUser?: User, allUsers?: User[]) => void;
  onLockAdmin: () => void;
  users: User[];
  tests: TestItem[];
  contests: Contest[];
  submissions?: Submission[];
  storeCertificates?: StoreCertificate[];
  screenshotProtectionEnabled?: boolean;
  onToggleScreenshotProtection?: () => Promise<void>;
  onRefreshData: () => Promise<void>;
  onNavigateCreateTest: () => void;
  onOpenCertificate?: (cert: CertificateData) => void;
  onOpenCertificatesStore?: () => void;
  onOpenLuckyWheel?: () => void;
  onOpenMajlis?: () => void;
  onViewUserProfile?: (user: User) => void;
}

type AdminSectionTab =
  | 'cloud_storage'
  | 'governance'
  | 'ratings'
  | 'coding_management'
  | 'wallet_grants'
  | 'announcements'
  | 'digital_game'
  | 'media_management'
  | 'monitor'
  | 'certificates'
  | 'creators'
  | 'users'
  | 'tests'
  | 'contests'
  | 'platform_controls'
  | 'external_links'
  | 'security_audit'
  | 'kitest_lite_admin'
  | 'memory_games_admin'
  | 'ai_apps_admin';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  currentUser,
  isAdminUnlocked,
  adminPasscode,
  onUnlockAdmin,
  onLockAdmin,
  users,
  tests,
  contests,
  submissions = [],
  storeCertificates = [],
  screenshotProtectionEnabled = true,
  onToggleScreenshotProtection,
  onRefreshData,
  onNavigateCreateTest,
  onOpenCertificate,
  onOpenCertificatesStore,
  onOpenLuckyWheel,
  onOpenMajlis,
  onViewUserProfile,
}) => {
  const [activeSection, setActiveSection] = useState<AdminSectionTab>('ratings');
  const [liveOnlineUsers, setLiveOnlineUsers] = useState<OnlinePresenceUser[]>([]);
  const [majlisParticipantCount, setMajlisParticipantCount] = useState<number>(0);

  // Platform Media & Video Management State ("Admin panelga video va rasmlarni almashtirish qo'sh")
  const [adminEntranceVideoUrl, setAdminEntranceVideoUrl] = useState<string>('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  const [adminBannerImageUrl, setAdminBannerImageUrl] = useState<string>('/assets/aistudio/Document_18_1_d651c584.jpg');
  const [adminBrandingLogoUrl, setAdminBrandingLogoUrl] = useState<string>('');
  const [adminYoutubeChannelUrl, setAdminYoutubeChannelUrl] = useState<string>(OFFICIAL_YOUTUBE_URL);
  const [mediaSaveStatus, setMediaSaveStatus] = useState<string | null>(null);
  const [isSavingMedia, setIsSavingMedia] = useState<boolean>(false);

  // Coding Management State ("Kod yozish ball arini hammasini admin boshqaradigan qil")
  const [codingConfig, setCodingConfig] = useState<CodingConfig>({
    pythonReward: 5,
    cppReward: 5,
    jsReward: 5,
    htmlReward: 5,
    olimpiadaReward: 20,
    dailyMaxScore: 100,
    awardCoinsBonus: 10,
    digitalMentorExternalUrl: 'https://sites.google.com/view/kitest-dasturlash',
  });
  const [isSavingCodingConfig, setIsSavingCodingConfig] = useState<boolean>(false);
  const [codingSaveStatus, setCodingSaveStatus] = useState<string | null>(null);
  const [codingStudentSearch, setCodingStudentSearch] = useState<string>('');
  const [adjustCodingUser, setAdjustCodingUser] = useState<User | null>(null);
  const [adjustCodingDelta, setAdjustCodingDelta] = useState<number>(50);
  const [adjustCodingReason, setAdjustCodingReason] = useState<string>("Dasturlash topshirig'i mukofoti");
  const [isAdjustingCoding, setIsAdjustingCoding] = useState<boolean>(false);

  // Dynamic Media Gallery State ("video va rasmlarni almashtirish, qo'shish va o'chirish")
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [isAddMediaModalOpen, setIsAddMediaModalOpen] = useState<boolean>(false);
  const [editingMediaId, setEditingMediaId] = useState<string | null>(null);
  const [mediaFormTitle, setMediaFormTitle] = useState<string>('');
  const [mediaFormType, setMediaFormType] = useState<'video' | 'image'>('video');
  const [mediaFormUrl, setMediaFormUrl] = useState<string>('');
  const [mediaFormCategory, setMediaFormCategory] = useState<any>('entrance_video');
  const [mediaFormDesc, setMediaFormDesc] = useState<string>('');
  const [isSubmittingMediaForm, setIsSubmittingMediaForm] = useState<boolean>(false);

  // Edit Test Modal State
  const [editingTest, setEditingTest] = useState<TestItem | null>(null);
  const [editTestTitle, setEditTestTitle] = useState('');
  const [editTestSubject, setEditTestSubject] = useState('');
  const [editTestDesc, setEditTestDesc] = useState('');
  const [editTestDuration, setEditTestDuration] = useState(20);
  const [editTestDifficulty, setEditTestDifficulty] = useState<'Oson' | "O'rta" | 'Qiyin'>("O'rta");
  const [editUserName, setEditUserName] = useState('');
  const [editUserUsername, setEditUserUsername] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserRegion, setEditUserRegion] = useState('Toshkent shahri');
  const [editUserSchool, setEditUserSchool] = useState('');
  const [editUserBio, setEditUserBio] = useState('');
  const [editUserPermissions, setEditUserPermissions] = useState<UserPermissions>({
    canCreateTests: true,
    canHostMajlis: false,
    canModerateChat: false,
    canUploadCourses: false,
    canTakeScreenshots: false,
    canHostDigitalMentor: false,
    canEditPlatformMedia: false,
  });

  // Create New User in Admin Panel state
  const [newUserName, setNewUserName] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('123456');
  const [newUserRegion, setNewUserRegion] = useState('Toshkent shahri');
  const [newUserScore, setNewUserScore] = useState(50);
  const [adminUsersList, setAdminUsersList] = useState<User[]>([]);
  const [adminUsersLoading, setAdminUsersLoading] = useState(false);

  const mergedAdminUsers = useMemo(() => {
    const byId = new Map<string, User>();
    for (const u of users) {
      if (u && u.id) byId.set(u.id, u);
    }
    for (const au of adminUsersList) {
      if (!au || !au.id) continue;
      const prev = byId.get(au.id);
      byId.set(au.id, prev ? { ...prev, ...au, email: au.email || prev.email } : au);
    }
    return Array.from(byId.values());
  }, [users, adminUsersList]);

  useEffect(() => {
    const fetchMonitor = async () => {
      try {
        const res = await fetch('/api/admin/online-monitor', { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data.onlineUsers)) {
          setLiveOnlineUsers(data.onlineUsers);
        }
        if (data.majlisRoom && Array.isArray(data.majlisRoom.participants)) {
          setMajlisParticipantCount(data.majlisRoom.participants.length);
        }
      } catch {}
    };
    fetchMonitor();
    const timer = setInterval(fetchMonitor, 3000);
    return () => clearInterval(timer);
  }, []);

  // Inline passcode, first-run bootstrap & Face ID state when not unlocked yet
  const [inputPasscode, setInputPasscode] = useState('');
  const [showInputPasscode, setShowInputPasscode] = useState(false);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [isAdminFaceScannerOpen, setIsAdminFaceScannerOpen] = useState(false);
  const [bootstrapRequired, setBootstrapRequired] = useState(false);
  const [bootstrapPasscode, setBootstrapPasscode] = useState('');
  const [bootstrapBusy, setBootstrapBusy] = useState(false);

  // Add Creator form state
  const [creatorName, setCreatorName] = useState('');
  const [creatorUsername, setCreatorUsername] = useState('');
  const [creatorEmail, setCreatorEmail] = useState('');
  const [creatorPassword, setCreatorPassword] = useState('');
  const [creatorBio, setCreatorBio] = useState('');
  const [creatorStatus, setCreatorStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isSubmittingCreator, setIsSubmittingCreator] = useState(false);

  // Add Contest form state
  const [contestTitle, setContestTitle] = useState('');
  const [contestSubtitle, setContestSubtitle] = useState('');
  const [contestStartsAt, setContestStartsAt] = useState('Bugun, 19:00');
  const [contestDuration, setContestDuration] = useState(90);
  const [contestStatus, setContestStatus] = useState<
    'Upcoming' | 'Running' | 'Finished'
  >('Upcoming');
  const [selectedTestIds, setSelectedTestIds] = useState<string[]>([]);
  const [isSubmittingContest, setIsSubmittingContest] = useState(false);

  // Search & Rating Management state
  const [userSearch, setUserSearch] = useState('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editScore, setEditScore] = useState<number>(0);
  const [editRating, setEditRating] = useState<number>(0);
  const [editCoins, setEditCoins] = useState<number>(0);
  const [editStars, setEditStars] = useState<number>(0);
  const [editRankClass, setEditRankClass] = useState<string>('auto');
  const [editPassword, setEditPassword] = useState<string>('');
  const [editWheelSpins, setEditWheelSpins] = useState<number>(0);
  const [editIsPremium, setEditIsPremium] = useState<boolean>(false);
  const [editScreenshotAllowed, setEditScreenshotAllowed] =
    useState<boolean>(false);
  const [editChatMuted, setEditChatMuted] = useState<boolean>(false);
  const [editBadge, setEditBadge] = useState<string>('');
  const [editRole, setEditRole] = useState<'user' | 'creator' | 'admin'>('user');
  const [editStarColor, setEditStarColor] = useState<StarColor>('blue');
  const [editStarRankTitle, setEditStarRankTitle] = useState<string>('Noob');
  const [editScoreMultiplier, setEditScoreMultiplier] = useState<number>(1);
  const [ratingStatusMsg, setRatingStatusMsg] = useState<string | null>(null);
  const [isBusyAction, setIsBusyAction] = useState(false);

  // Cloud & Firebase Persistent Storage state
  const [cloudStatus, setCloudStatus] = useState<any>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [notifBroadcastTitle, setNotifBroadcastTitle] = useState<string>('');
  const [notifBroadcastText, setNotifBroadcastText] = useState<string>('');
  const [notifBroadcastIcon, setNotifBroadcastIcon] = useState<string>('🔔');
  const [notifBroadcastTab, setNotifBroadcastTab] = useState<string>('contests');
  const [isSendingNotif, setIsSendingNotif] = useState<boolean>(false);
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);

  // External Links state ("telegramga t.me/kitestai bot esa kitest admin panelga yani narsalar qosh")
  const [extKitestGramUrl, setExtKitestGramUrl] = useState<string>('https://t.me/kitestai');
  const [extKitestBotUrl, setExtKitestBotUrl] = useState<string>('https://t.me/kitest');
  const [extRaqamliUstozUrl, setExtRaqamliUstozUrl] = useState<string>('https://raqamliustoz.uz');
  const [extKodYozishUrl, setExtKodYozishUrl] = useState<string>('');
  const [extAiAssistantUrl, setExtAiAssistantUrl] = useState<string>('');
  const [extYoutubeUrl, setExtYoutubeUrl] = useState<string>('https://youtube.com/@kitest_uz');
  const [extGithubUrl, setExtGithubUrl] = useState<string>('https://github.com/kitest-platform');
  const [isSavingExtLinks, setIsSavingExtLinks] = useState<boolean>(false);
  const [extLinksMsg, setExtLinksMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/external-links')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.externalLinks) {
          if (data.externalLinks.kitestGramUrl) setExtKitestGramUrl(data.externalLinks.kitestGramUrl);
          if (data.externalLinks.kitestBotUrl) setExtKitestBotUrl(data.externalLinks.kitestBotUrl);
          if (data.externalLinks.raqamliUstozUrl) setExtRaqamliUstozUrl(data.externalLinks.raqamliUstozUrl);
          if (data.externalLinks.kodYozishUrl !== undefined) setExtKodYozishUrl(data.externalLinks.kodYozishUrl);
          if (data.externalLinks.aiAssistantUrl !== undefined) setExtAiAssistantUrl(data.externalLinks.aiAssistantUrl);
          if (data.externalLinks.youtubeUrl) setExtYoutubeUrl(data.externalLinks.youtubeUrl);
          if (data.externalLinks.githubUrl) setExtGithubUrl(data.externalLinks.githubUrl);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveExternalLinks = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingExtLinks(true);
    setExtLinksMsg(null);
    try {
      const payload = {
        kitestGramUrl: extKitestGramUrl.trim(),
        kitestBotUrl: extKitestBotUrl.trim(),
        raqamliUstozUrl: extRaqamliUstozUrl.trim(),
        kodYozishUrl: extKodYozishUrl.trim(),
        aiAssistantUrl: extAiAssistantUrl.trim(),
        youtubeUrl: extYoutubeUrl.trim(),
        githubUrl: extGithubUrl.trim(),
      };
      const res = await fetch('/api/admin/external-links', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data && data.success) {
        localStorage.setItem('kitest_external_links', JSON.stringify(payload));
        setExtLinksMsg("⚡ Barcha tashqi havolalar muvaffaqiyatli saqlandi va platforma bo'ylab yangilandi!");
        window.dispatchEvent(new CustomEvent('kitest:external_links_updated', { detail: payload }));
      } else {
        setExtLinksMsg("Xatolik yuz berdi. Qayta urinib ko'ring.");
      }
    } catch {
      setExtLinksMsg("Server bilan bog'lanishda xatolik.");
    } finally {
      setIsSavingExtLinks(false);
    }
  };

  const fetchCloudStatus = async () => {
    try {
      const res = await fetch('/api/cloud/sync-status');
      if (res.ok) {
        const data = await res.json();
        setCloudStatus(data);
      }
    } catch {}
  };

  const fetchCodingConfig = async () => {
    try {
      const res = await fetch('/api/admin/coding-config');
      if (res.ok) {
        const data = await res.json();
        if (data && data.codingConfig) {
          setCodingConfig(data.codingConfig);
        }
      }
    } catch {}
  };

  const fetchMediaGallery = async () => {
    try {
      const res = await fetch('/api/admin/media');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.mediaItems)) {
          setMediaItems(data.mediaItems);
        }
      }
    } catch {}
  };

  useEffect(() => {
    fetchCloudStatus();
    fetchCodingConfig();
    fetchMediaGallery();
    fetch('/api/admin/media-config')
      .then((res) => res.json())
      .then((data) => {
        if (data && data.success) {
          if (data.entranceVideoUrl) setAdminEntranceVideoUrl(data.entranceVideoUrl);
          if (data.bannerImageUrl) setAdminBannerImageUrl(data.bannerImageUrl);
          if (data.brandingLogoUrl) setAdminBrandingLogoUrl(data.brandingLogoUrl);
          if (data.youtubeChannelUrl) setAdminYoutubeChannelUrl(data.youtubeChannelUrl);
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveCodingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingCodingConfig(true);
    setCodingSaveStatus(null);
    try {
      const res = await fetch('/api/admin/coding-config', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify(codingConfig),
      });
      const data = await res.json();
      if (res.ok) {
        setCodingSaveStatus("✅ Kod yozish ballari va qoidalari muvaffaqiyatli saqlandi!");
        await onRefreshData();
      } else {
        setCodingSaveStatus(`❌ Xatolik: ${data.error || "Saqlab bo'lmadi"}`);
      }
    } catch (err: any) {
      setCodingSaveStatus(`❌ Tarmoq xatosi: ${err.message}`);
    } finally {
      setIsSavingCodingConfig(false);
    }
  };

  const handleAdjustStudentCodingScore = async (userId: string, delta: number, reason?: string) => {
    setIsBusyAction(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/coding-score`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          deltaCodingScore: delta,
          reason: reason || adjustCodingReason,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        await onRefreshData();
        setCodingSaveStatus(data.message || `⚡ ${delta > 0 ? `+${delta}` : delta} dasturlash balli muvaffaqiyatli saqlandi!`);
        setAdjustCodingUser(null);
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleSaveMediaItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaFormTitle.trim() || !mediaFormUrl.trim()) {
      alert("Media nomi va havolasini kiriting!");
      return;
    }
    setIsSubmittingMediaForm(true);
    try {
      const url = editingMediaId ? `/api/admin/media/${editingMediaId}` : '/api/admin/media';
      const method = editingMediaId ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: adminHeaders,
        body: JSON.stringify({
          title: mediaFormTitle.trim(),
          type: mediaFormType,
          url: mediaFormUrl.trim(),
          category: mediaFormCategory,
          description: mediaFormDesc.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.mediaItems)) setMediaItems(data.mediaItems);
        setIsAddMediaModalOpen(false);
        setEditingMediaId(null);
        setMediaFormTitle('');
        setMediaFormUrl('');
        setMediaFormDesc('');
        setMediaSaveStatus("✅ Media elementi muvaffaqiyatli saqlandi!");
      }
    } catch (err: any) {
      alert("Xatolik: " + err.message);
    } finally {
      setIsSubmittingMediaForm(false);
    }
  };

  const handleDeleteMediaItem = async (id: string) => {
    if (!confirm("Ushbu media elementini o'chirmoqchimisiz?")) return;
    try {
      const res = await fetch(`/api/admin/media/${id}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.mediaItems)) {
        setMediaItems(data.mediaItems);
        setMediaSaveStatus("🗑️ Media elementi muvaffaqiyatli o'chirildi!");
      }
    } catch {}
  };

  const handleOpenEditMedia = (item: MediaItem) => {
    setEditingMediaId(item.id);
    setMediaFormTitle(item.title);
    setMediaFormType(item.type);
    setMediaFormUrl(item.url);
    setMediaFormCategory(item.category);
    setMediaFormDesc(item.description || '');
    setIsAddMediaModalOpen(true);
  };

  const handleSaveMediaConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingMedia(true);
    setMediaSaveStatus(null);
    try {
      const res = await fetch('/api/admin/media-config', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          entranceVideoUrl: adminEntranceVideoUrl.trim(),
          bannerImageUrl: adminBannerImageUrl.trim(),
          brandingLogoUrl: adminBrandingLogoUrl.trim(),
          youtubeChannelUrl: adminYoutubeChannelUrl.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMediaSaveStatus('✅ Platforma boshqaruv videosi va rasmlari muvaffaqiyatli saqlandi!');
      } else {
        setMediaSaveStatus(`❌ Xatolik: ${data.error || 'Saqlashda xatolik'}`);
      }
    } catch (err: any) {
      setMediaSaveStatus(`❌ Tarmoq xatosi: ${err.message}`);
    } finally {
      setIsSavingMedia(false);
    }
  };

  const handleSyncToCloud = async () => {
    setIsSyncingCloud(true);
    setCloudMessage(null);
    try {
      const res = await fetch('/api/cloud/sync-firestore', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.ok) {
        setCloudMessage(`✅ ${data.message || "Google & Firebase xotirasiga to'liq saqlandi!"}`);
        await onRefreshData();
        fetchCloudStatus();
      } else {
        setCloudMessage(`❌ Xatolik: ${data.error || "Sinxronlash amalga oshmadi"}`);
      }
    } catch (err: any) {
      setCloudMessage(`❌ Tarmoq xatosi: ${err.message}`);
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleDownloadFullBackup = () => {
    const jsonStr = JSON.stringify({
      exportedAt: new Date().toISOString(),
      firestoreDatabaseId: "ai-studio-kitestdasturlash-2a8299c9-ca37-4a25-a804-24dbb801fb9e",
      projectId: "inspiring-radar-5mbw7",
      users,
      tests,
      contests,
      submissions,
      storeCertificates,
    }, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kitest-google-firebase-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const content = ev.target?.result as string;
        const parsed = JSON.parse(content);
        const res = await fetch('/api/admin/backup-import', {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({ backupData: parsed }),
        });
        const data = await res.json();
        if (res.ok) {
          alert("✅ Zaxira muvaffaqiyatli tiklandi!");
          await onRefreshData();
          fetchCloudStatus();
        } else {
          alert(`❌ Tiklashda xatolik: ${data.error}`);
        }
      } catch (err: any) {
        alert("❌ JSON faylini o'qishda xatolik: " + err.message);
      }
    };
    reader.readAsText(file);
  };

  const handleSendBroadcastNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifBroadcastTitle.trim() || !notifBroadcastText.trim()) {
      alert("Sarlavha va xabar matnini kiriting!");
      return;
    }

    setIsSendingNotif(true);
    setNotifStatusMsg(null);
    try {
      const res = await fetch('/api/admin/broadcast-notification', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          title: notifBroadcastTitle.trim(),
          text: notifBroadcastText.trim(),
          icon: notifBroadcastIcon || '🔔',
          targetTab: notifBroadcastTab,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setNotifStatusMsg("✅ Bildirishnoma barcha foydalanuvchilarga darhol yetkazildi va saqlandi!");
        setNotifBroadcastTitle('');
        setNotifBroadcastText('');
        await onRefreshData();
      } else {
        setNotifStatusMsg(`❌ Xatolik: ${data.error}`);
      }
    } catch (err: any) {
      setNotifStatusMsg(`❌ Tarmoq xatosi: ${err.message}`);
    } finally {
      setIsSendingNotif(false);
    }
  };

  // Dedicated "Ball / Tanga / Yulduz Qo'shish" Modal State
  const [isAddScoreModalOpen, setIsAddScoreModalOpen] = useState(false);
  const [scoreTargetUserId, setScoreTargetUserId] = useState<string>('');
  const [scoreDeltaAmount, setScoreDeltaAmount] = useState<number>(100);
  const [coinsDeltaAmount, setCoinsDeltaAmount] = useState<number>(25);
  const [starsDeltaAmount, setStarsDeltaAmount] = useState<number>(5);
  const [scoreCustomBadge, setScoreCustomBadge] = useState<string>('');

  // Custom Certificate Generator state
  const [certRecipientId, setCertRecipientId] = useState<string>(
    users[0]?.id || ''
  );
  const [certTitle, setCertTitle] = useState<string>(
    'Respublika CHSB va Fan Olimpiadasi — 100% Mukammal Natija'
  );
  const [certSubject, setCertSubject] = useState<string>('Matematika va Informatika');
  const [certPoints, setCertPoints] = useState<number>(100);
  const [certQuestions, setCertQuestions] = useState<number>(20);

  // Admin Store Certificate Upload ("admin da ham boladi sertificat joylash unda ballni jozadi va sertificat yuklaydi")
  const [storeCertTitle, setStoreCertTitle] = useState<string>('');
  const [storeCertSubject, setStoreCertSubject] = useState<string>('Matematika va Informatika');
  const [storeCertRequiredPoints, setStoreCertRequiredPoints] = useState<number>(50);
  const [storeCertBadge, setStoreCertBadge] = useState<string>('RASMIY SERTIFIKAT');
  const [storeCertImageUrl, setStoreCertImageUrl] = useState<string>('');
  const [storeCertDesc, setStoreCertDesc] = useState<string>('');
  const [storeCertStatus, setStoreCertStatus] = useState<string | null>(null);
  const storeCertFileRef = React.useRef<HTMLInputElement>(null);

  // Admin Broadcast Announcement state
  const [broadcastRoom, setBroadcastRoom] = useState<string>('global');
  const [broadcastText, setBroadcastText] = useState<string>('');
  const [broadcastStatus, setBroadcastStatus] = useState<string | null>(null);

  // New Real Admin Tools State:
  // 1. Platform Notification Broadcasting
  const [notifTitle, setNotifTitle] = useState<string>('');
  const [notifText, setNotifText] = useState<string>('');
  const [notifIcon, setNotifIcon] = useState<string>('📢');
  const [notifTab, setNotifTab] = useState<string>('home');
  const [notifLinkUrl, setNotifLinkUrl] = useState<string>('');
  const [notifStatus, setNotifStatus] = useState<string | null>(null);

  // 2. Real-Time Dedicated Wallet Grant Console
  const [grantUserId, setGrantUserId] = useState<string>('all');
  const [grantDeltaScore, setGrantDeltaScore] = useState<number>(50);
  const [grantDeltaCoins, setGrantDeltaCoins] = useState<number>(25);
  const [grantDeltaStars, setGrantDeltaStars] = useState<number>(1);
  const [grantReason, setGrantReason] = useState<string>("Faollik va rag'bat uchun");
  const [grantStatusMsg, setGrantStatusMsg] = useState<string | null>(null);

  // 3. Security & 2FA Audit, KITEST LITE Rooms, Published AI Apps, Owner Governance
  const [securityAuditLogs, setSecurityAuditLogs] = useState<any[]>([]);
  const [securityUsersSummary, setSecurityUsersSummary] = useState<any[]>([]);
  const [adminLiteRooms, setAdminLiteRooms] = useState<any[]>([]);
  const [adminAiApps, setAdminAiApps] = useState<any[]>([]);
  const [adminMemoryOverview, setAdminMemoryOverview] = useState<any | null>(null);
  const [secSectionLoading, setSecSectionLoading] = useState(false);
  const [governanceData, setGovernanceData] = useState<any | null>(null);
  const [quizReports, setQuizReports] = useState<any[]>([]);
  const [govStatusMsg, setGovStatusMsg] = useState('');
  const [govSaving, setGovSaving] = useState(false);

  const activeAdminToken = adminPasscode || getInMemoryAdminSessionToken();
  const hasAdminAccess = Boolean(isAdminUnlocked && activeAdminToken);

  const adminHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-admin-email': currentUser?.email || ADMIN_EMAIL,
    ...(activeAdminToken ? { 'x-admin-session': activeAdminToken } : {}),
  };

  useEffect(() => {
    if (hasAdminAccess) return;
    fetch('/api/admin/bootstrap-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.bootstrapRequired === 'boolean') {
          setBootstrapRequired(d.bootstrapRequired);
        }
      })
      .catch(() => {});
  }, [hasAdminAccess]);

  const fetchGovernanceOverview = async () => {
    if (!activeAdminToken) return;
    setSecSectionLoading(true);
    try {
      const [govRes, repRes] = await Promise.all([
        fetch('/api/admin/governance/overview', { headers: adminHeaders }),
        fetch('/api/kitest-lite/reports', { headers: adminHeaders }),
      ]);
      const govJson = govRes.ok ? await govRes.json() : null;
      const repJson = repRes.ok ? await repRes.json() : null;
      if (govJson?.success) setGovernanceData(govJson);
      if (repJson?.success && Array.isArray(repJson.reports)) setQuizReports(repJson.reports);
    } catch {}
    setSecSectionLoading(false);
  };

  const fetchSecurityOverview = async () => {
    if (!activeAdminToken) return;
    setSecSectionLoading(true);
    try {
      const res = await fetch('/api/admin/security-overview', { headers: adminHeaders });
      const data = await res.json();
      if (res.ok && data.success) {
        setSecurityAuditLogs(Array.isArray(data.auditLogs) ? data.auditLogs : []);
        setSecurityUsersSummary(Array.isArray(data.users) ? data.users : []);
      }
    } catch {}
    setSecSectionLoading(false);
  };

  const fetchLiteRoomsAdmin = async () => {
    if (!activeAdminToken) return;
    setSecSectionLoading(true);
    try {
      const res = await fetch('/api/admin/kitest-lite/rooms', { headers: adminHeaders });
      const data = await res.json();
      if (res.ok && Array.isArray(data.rooms)) {
        setAdminLiteRooms(data.rooms);
      }
    } catch {}
    setSecSectionLoading(false);
  };

  const handleDeleteLiteRoomAdmin = async (pin: string) => {
    try {
      const res = await fetch(`/api/admin/kitest-lite/rooms/${encodeURIComponent(pin)}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      if (res.ok) {
        setAdminLiteRooms((prev) => prev.filter((r) => r.pin !== pin));
      }
    } catch {}
  };

  const fetchAiAppsAdmin = async () => {
    setSecSectionLoading(true);
    try {
      const res = await fetch('/api/ai-apps');
      const data = await res.json();
      if (res.ok && Array.isArray(data.apps)) {
        setAdminAiApps(data.apps);
      }
    } catch {}
    setSecSectionLoading(false);
  };

  const handleDeleteAiAppAdmin = async (idOrSlug: string) => {
    try {
      const res = await fetch(`/api/ai-apps/${encodeURIComponent(idOrSlug)}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      if (res.ok) {
        setAdminAiApps((prev) => prev.filter((a) => a.id !== idOrSlug && a.slug !== idOrSlug));
      }
    } catch {}
  };

  const fetchMemoryGamesAdmin = async () => {
    if (!activeAdminToken) return;
    setSecSectionLoading(true);
    try {
      const res = await fetch('/api/memory-games/admin/overview', { headers: adminHeaders });
      const data = await res.json();
      if (res.ok && data.success) {
        setAdminMemoryOverview(data);
      }
    } catch {}
    setSecSectionLoading(false);
  };

  const fetchAdminUsers = useCallback(async () => {
    if (!activeAdminToken) return;
    setAdminUsersLoading(true);
    try {
      const res = await fetch('/api/admin/users', { headers: adminHeaders });
      const data = await res.json();
      if (res.ok && Array.isArray(data.users)) {
        setAdminUsersList(data.users);
      }
    } catch {}
    setAdminUsersLoading(false);
  }, [activeAdminToken]);

  useEffect(() => {
    if (!hasAdminAccess) return;
    void fetchAdminUsers();
    if (activeSection === 'security_audit') void fetchSecurityOverview();
    if (activeSection === 'kitest_lite_admin') void fetchLiteRoomsAdmin();
    if (activeSection === 'memory_games_admin') void fetchMemoryGamesAdmin();
    if (activeSection === 'ai_apps_admin') void fetchAiAppsAdmin();
    if (activeSection === 'governance') void fetchGovernanceOverview();
  }, [activeSection, hasAdminAccess, users.length, fetchAdminUsers]);

  // All 100% submissions
  const perfectSubmissions = useMemo(
    () =>
      submissions.filter(
        (s) =>
          s.percentage === 100 ||
          (s.totalQuestions > 0 && s.correctCount === s.totalQuestions)
      ),
    [submissions]
  );

  const sortedUsers = useMemo(
    () =>
      [...mergedAdminUsers].sort((a, b) => {
        if ((b.totalScore || 0) !== (a.totalScore || 0)) return (b.totalScore || 0) - (a.totalScore || 0);
        return (b.rating || 0) - (a.rating || 0);
      }),
    [mergedAdminUsers]
  );

  const filteredUsers = useMemo(() => {
    if (!userSearch.trim()) return sortedUsers;
    const q = userSearch.toLowerCase();
    return sortedUsers.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.region || '').toLowerCase().includes(q)
    );
  }, [sortedUsers, userSearch]);

  const handlePasscodeChange = (val: string) => {
    setInputPasscode(val);
    setPasscodeError(null);
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputPasscode.trim();
    if (!trimmed) {
      setPasscodeError('Iltimos, maxsus admin parolini kiriting!');
      return;
    }
    try {
      const res = await fetch('/api/admin/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
      });
      const data = await res.json();
      if (res.ok && data.unlocked && data.adminSessionToken) {
        setInMemoryAdminSessionToken(data.adminSessionToken);
        if (data.sessionToken) setInMemoryUserSessionToken(data.sessionToken);
        onUnlockAdmin(
          data.adminSessionToken,
          data.user,
          Array.isArray(data.users) ? data.users : undefined
        );
      } else {
        setPasscodeError(
          data.error || "Maxsus admin paroli noto'g'ri kiritildi!"
        );
      }
    } catch {
      setPasscodeError("Server bilan bog'lanishda xatolik yuz berdi.");
    }
  };

  // Locked screen if Admin Panel is not unlocked
  if (!hasAdminAccess) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="p-6 sm:p-8 rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl space-y-6">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto text-emerald-400">
              <Lock className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-extrabold text-white">
              Maxsus Admin Panelga Kirish
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Admin panelga <strong className="text-sky-300">@behruz_admin Face ID</strong> yuz biometrik skaneri yoki maxsus admin paroli orqali kirishingiz mumkin.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsAdminFaceScannerOpen(true)}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-sky-600/30 via-indigo-600/30 to-amber-500/30 hover:from-sky-600/45 hover:to-amber-500/45 border border-sky-400/60 text-xs sm:text-sm font-black text-sky-200 flex items-center justify-center gap-2.5 transition-all shadow-lg cursor-pointer"
          >
            <ScanFace className="w-5 h-5 text-sky-400" />
            <span>👁️ @behruz_admin Face ID Orqali Ochish</span>
          </button>

          <form onSubmit={handlePasscodeSubmit} className="space-y-4">
            {passcodeError && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{passcodeError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Maxsus Admin Parol
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-emerald-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showInputPasscode ? 'text' : 'password'}
                  required
                  value={inputPasscode}
                  onChange={(e) => handlePasscodeChange(e.target.value)}
                  placeholder="Admin parolni kiriting..."
                  className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowInputPasscode(!showInputPasscode)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                >
                  {showInputPasscode ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Admin Panelni Ochish</span>
            </button>
          </form>

          {bootstrapRequired && (
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="text-xs font-bold text-amber-300">
                Birinchi marta sozlash: Admin boshqaruv parolini o&apos;rnating (kamida 6 belgi)
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={bootstrapPasscode}
                  onChange={(e) => setBootstrapPasscode(e.target.value)}
                  placeholder="Yangi admin parol..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  disabled={bootstrapBusy || bootstrapPasscode.trim().length < 6}
                  onClick={async () => {
                    setBootstrapBusy(true);
                    setPasscodeError(null);
                    try {
                      const res = await fetch('/api/admin/bootstrap-claim', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ passcode: bootstrapPasscode.trim() }),
                      });
                      const data = await res.json();
                      if (res.ok && data.unlocked && data.adminSessionToken) {
                        setInMemoryAdminSessionToken(data.adminSessionToken);
                        if (data.sessionToken) setInMemoryUserSessionToken(data.sessionToken);
                        onUnlockAdmin(
                          data.adminSessionToken,
                          data.user,
                          Array.isArray(data.users) ? data.users : undefined
                        );
                      } else {
                        setPasscodeError(data.error || 'O‘rnatishda xatolik');
                      }
                    } catch {
                      setPasscodeError("Server bilan bog'lanishda xatolik");
                    } finally {
                      setBootstrapBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black cursor-pointer"
                >
                  {bootstrapBusy ? 'Saqlanmoqda...' : 'O‘rnatish'}
                </button>
              </div>
            </div>
          )}
        </div>

        <FaceIdScannerModal
          isOpen={isAdminFaceScannerOpen}
          mode="admin"
          title="@behruz_admin — Admin Face ID Tekshiruvi"
          subtitle="Bosh Admin (@behruz_admin) yuz biometrik tasdig'i orqali Admin Panelga kirish"
          onClose={() => setIsAdminFaceScannerOpen(false)}
          onAdminUnlocked={(adminToken, adminUser, allUsers) => {
            setIsAdminFaceScannerOpen(false);
            if (adminToken) {
              setInMemoryAdminSessionToken(adminToken);
              onUnlockAdmin(adminToken, adminUser, allUsers);
            }
          }}
        />
      </div>
    );
  }

  // ==========================================
  // ADMIN ACTIONS
  // ==========================================
  const handleQuickAdjustScore = async (userId: string, deltaScore: number) => {
    setIsBusyAction(true);
    setRatingStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}/score`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          deltaScore,
          deltaRating: Math.round(deltaScore / 2),
        }),
      });
      if (res.ok) {
        await onRefreshData();
        setRatingStatusMsg(
          `Ishtirokchi balliga ${deltaScore >= 0 ? `+${deltaScore}` : deltaScore} ball muvaffaqiyatli qo'shildi!`
        );
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleQuickAdjustCoins = async (userId: string, deltaCoins: number) => {
    setIsBusyAction(true);
    setRatingStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}/score`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          deltaCoins,
        }),
      });
      if (res.ok) {
        await onRefreshData();
        setRatingStatusMsg(
          `🪙 Ishtirokchi hisobiga +${deltaCoins} Coins muvaffaqiyatli qo'shildi!`
        );
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleQuickAdjustStars = async (userId: string, deltaStars: number) => {
    setIsBusyAction(true);
    setRatingStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/users/${userId}/score`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          deltaStars,
        }),
      });
      if (res.ok) {
        await onRefreshData();
        setRatingStatusMsg(
          `⭐ Ishtirokchi hisobiga +${deltaStars} Yulduz muvaffaqiyatli qo'shildi!`
        );
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleOpenAddScoreModal = (targetUser?: User) => {
    const chosen = targetUser || users[0];
    if (chosen) {
      setScoreTargetUserId(chosen.id);
      setScoreCustomBadge(chosen.customBadge || '');
    }
    setScoreDeltaAmount(100);
    setCoinsDeltaAmount(25);
    setStarsDeltaAmount(5);
    setIsAddScoreModalOpen(true);
  };

  const handleSubmitAddScoreModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = scoreTargetUserId || users[0]?.id;
    if (!targetId) return;
    setIsBusyAction(true);
    try {
      const res = await fetch(`/api/admin/users/${targetId}/score`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          deltaScore: Number(scoreDeltaAmount) || 0,
          deltaRating: Math.round((Number(scoreDeltaAmount) || 0) / 2),
          deltaCoins: Number(coinsDeltaAmount) || 0,
          deltaStars: Number(starsDeltaAmount) || 0,
          customBadge: scoreCustomBadge.trim() || undefined,
        }),
      });
      if (res.ok) {
        await onRefreshData();
        const targetUser = users.find((u) => u.id === targetId);
        setRatingStatusMsg(
          `⚡ ${targetUser?.name || 'Ishtirokchi'} hisobiga +${scoreDeltaAmount} ball, 🪙 +${coinsDeltaAmount} tanga va ⭐ +${starsDeltaAmount} yulduz qo'shildi!`
        );
        setIsAddScoreModalOpen(false);
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleApprovePremiumCreator = async (userId: string) => {
    setIsBusyAction(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/approve-creator`, {
        method: 'POST',
        headers: adminHeaders,
      });
      const data = await res.json();
      if (res.ok) {
        await onRefreshData();
        setRatingStatusMsg(
          data.message ||
            "👑 Foydalanuvchi tasdiqlandi! Endi u Premium Test va Kurs Yaratuvchi hisoblanadi."
        );
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleRejectPremiumCreator = async (userId: string) => {
    setIsBusyAction(true);
    try {
      const res = await fetch(`/api/admin/users/${userId}/reject-creator`, {
        method: 'POST',
        headers: adminHeaders,
      });
      if (res.ok) {
        await onRefreshData();
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleOpenEditUser = (u: User) => {
    setEditingUser(u);
    setEditUserName(u.name || '');
    setEditUserUsername(u.username || '');
    setEditUserEmail(u.email || '');
    setEditUserRegion(u.region || 'Toshkent shahri');
    setEditUserSchool(u.school || u.institution || '');
    setEditUserBio(u.bio || '');
    setEditScore(u.totalScore || 0);
    setEditRating(u.rating || 0);
    setEditCoins(u.coins ?? 0);
    setEditStars(u.stars ?? 0);
    setEditRankClass(u.rankClass || 'auto');
    setEditPassword('');
    setEditWheelSpins(u.wheelSpinsLeft ?? 0);
    setEditIsPremium(Boolean(u.isPremium));
    setEditScreenshotAllowed(Boolean(u.screenshotAllowed));
    setEditChatMuted(Boolean(u.chatMuted));
    setEditBadge(u.customBadge || '');
    setEditRole(u.role);
    setEditStarColor(u.starColor || 'blue');
    setEditStarRankTitle(
      u.starRankTitle || STAR_COLOR_META[u.starColor || 'blue']?.rankTitle || 'Noob'
    );
    setEditScoreMultiplier(
      u.scoreMultiplier || STAR_COLOR_META[u.starColor || 'blue']?.multiplier || 1
    );
    setEditUserPermissions({
      canCreateTests: u.permissions?.canCreateTests ?? true,
      canHostMajlis: u.permissions?.canHostMajlis ?? (u.role === 'admin' || u.role === 'creator'),
      canModerateChat: u.permissions?.canModerateChat ?? (u.role === 'admin'),
      canUploadCourses: u.permissions?.canUploadCourses ?? (u.role === 'admin' || u.role === 'creator'),
      canTakeScreenshots: u.permissions?.canTakeScreenshots ?? Boolean(u.screenshotAllowed),
      canHostDigitalMentor: u.permissions?.canHostDigitalMentor ?? (u.role === 'admin' || u.role === 'creator' || (u.totalScore || 0) >= 1000),
      canEditPlatformMedia: u.permissions?.canEditPlatformMedia ?? (u.role === 'admin'),
    });
  };

  const handleCreateNewUserByAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim()) return;
    setIsBusyAction(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          name: newUserName.trim(),
          username: newUserUsername.trim(),
          email: newUserEmail.trim(),
          password: newUserPassword.trim() || '123456',
          region: newUserRegion,
          totalScore: Number(newUserScore) || 0,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setNewUserName('');
        setNewUserUsername('');
        setNewUserEmail('');
        setNewUserPassword('123456');
        setRatingStatusMsg(data.message || "Yangi foydalanuvçi yaratildi!");
        await onRefreshData();
      } else {
        setRatingStatusMsg(`❌ ${data.error || "Foydalanuvçi yaratişda xatolik yuz berdi!"}`);
      }
    } catch {
      setRatingStatusMsg("❌ Server bilan boğlanişda xatolik yuz berdi!");
    }
    setIsBusyAction(false);
  };

  const handleSaveEditedUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (editPassword.trim() && editPassword.trim().length < 4) {
      setRatingStatusMsg("❌ Yangi parol kamida 4 ta belgidan iborat bölişi kerak!");
      return;
    }
    setIsBusyAction(true);
    try {
      const res = await fetch(`/api/admin/users/${editingUser.id}/score`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({
          name: editUserName.trim() || editingUser.name,
          username: editUserUsername.trim() || editingUser.username,
          email: editUserEmail.trim() || editingUser.email,
          region: editUserRegion.trim() || editingUser.region,
          school: editUserSchool.trim(),
          institution: editUserSchool.trim(),
          bio: editUserBio,
          setScore: Number(editScore),
          setRating: Number(editRating),
          setCoins: Number(editCoins),
          setStars: Number(editStars),
          rankClass: editRankClass,
          setPassword: editPassword.trim() ? editPassword.trim() : undefined,
          wheelSpinsLeft: Number(editWheelSpins),
          isPremium: editIsPremium,
          screenshotAllowed: editScreenshotAllowed || Boolean(editUserPermissions.canTakeScreenshots),
          chatMuted: editChatMuted,
          customBadge: editBadge.trim(),
          starColor: editStarColor,
          starRankTitle: editStarRankTitle.trim() || 'Noob',
          scoreMultiplier: Number(editScoreMultiplier) || 1,
          permissions: editUserPermissions,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (
        res.ok &&
        editRole !== editingUser.role &&
        (editingUser.email || '').toLowerCase() !== ADMIN_EMAIL.toLowerCase()
      ) {
        const roleRes = await fetch(`/api/admin/users/${editingUser.id}/role`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ role: editRole, isPremium: editIsPremium }),
        });
        if (!roleRes.ok) {
          const roleData = await roleRes.json().catch(() => ({}));
          setRatingStatusMsg(`❌ ${roleData.error || "Rolni yangilaşda xatolik!"}`);
        }
      }

      if (res.ok) {
        await onRefreshData();
        setEditPassword('');
        setRatingStatusMsg(
          data.message ||
            `💾 ${editUserName || editingUser.name} barça ma'lumotlari, paroli va huquqlari muvaffaqiyatli saqlandi!`
        );
        setEditingUser(null);
      } else {
        setRatingStatusMsg(`❌ ${data.error || "Ma'lumotlarni saqlaşda xatolik yuz berdi!"}`);
      }
    } catch {
      setRatingStatusMsg("❌ Server bilan boğlanişda xatolik yuz berdi!");
    }
    setIsBusyAction(false);
  };

  const handleOpenEditTest = (test: TestItem) => {
    setEditingTest(test);
    setEditTestTitle(test.title);
    setEditTestSubject(test.subject);
    setEditTestDesc(test.description || '');
    setEditTestDuration(test.durationMinutes || 20);
    setEditTestDifficulty((test.difficulty as any) || "O'rta");
  };

  const handleSaveEditedTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTest) return;
    setIsBusyAction(true);
    try {
      const res = await fetch(`/api/admin/tests/${editingTest.id}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          title: editTestTitle.trim() || editingTest.title,
          subject: editTestSubject.trim() || editingTest.subject,
          description: editTestDesc.trim(),
          durationMinutes: Number(editTestDuration) || 20,
          difficulty: editTestDifficulty,
        }),
      });
      if (res.ok) {
        await onRefreshData();
        setRatingStatusMsg(`💾 "${editTestTitle}" testi muvaffaqiyatli tahrirlandi va saqlandi!`);
        setEditingTest(null);
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleRecalculateRatings = async () => {
    setIsBusyAction(true);
    try {
      const res = await fetch('/api/admin/ratings/recalculate', {
        method: 'POST',
        headers: adminHeaders,
      });
      if (res.ok) {
        await onRefreshData();
        setRatingStatusMsg(
          "Barcha o'rinlar (Rank) va Elo unvonlar qayta hisoblandi!"
        );
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleResetAllRatings = async () => {
    setIsBusyAction(true);
    try {
      const res = await fetch('/api/admin/ratings/reset', {
        method: 'POST',
        headers: adminHeaders,
      });
      if (res.ok) {
        await onRefreshData();
        setRatingStatusMsg(
          "Barcha ishtirokchilar reytingi boshlang'ich (1200 Elo) holatga qaytarildi!"
        );
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleAddCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatorStatus(null);
    setIsSubmittingCreator(true);
    try {
      const res = await fetch('/api/admin/creators', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          name: creatorName,
          username: creatorUsername,
          email: creatorEmail,
          password: creatorPassword,
          bio: creatorBio,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreatorStatus({
          type: 'error',
          text: data.error || "Xatolik yuz berdi.",
        });
      } else {
        setCreatorStatus({
          type: 'success',
          text: `${data.user.name} (@${data.user.username}) test yaratuvchi sifatida qo'shildi!`,
        });
        setCreatorName('');
        setCreatorUsername('');
        setCreatorEmail('');
        setCreatorPassword('');
        setCreatorBio('');
        await onRefreshData();
      }
    } catch {
      setCreatorStatus({
        type: 'error',
        text: "Server bilan bog'lanishda xatolik.",
      });
    } finally {
      setIsSubmittingCreator(false);
    }
  };

  const handleToggleUserRole = async (user: User) => {
    const nextRole = user.role === 'creator' ? 'user' : 'creator';
    try {
      const res = await fetch(`/api/admin/users/${user.id}/role`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ role: nextRole }),
      });
      if (res.ok) {
        await onRefreshData();
      }
    } catch {}
  };

  const handleDeleteUser = async (userId: string) => {
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      if (res.ok) {
        await onRefreshData();
      }
    } catch {}
  };

  const handleDeleteTest = async (testId: string | number) => {
    try {
      const res = await fetch(`/api/admin/tests/${testId}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      if (res.ok) {
        await onRefreshData();
      }
    } catch {}
  };

  const handleCreateContest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contestTitle.trim()) return;
    setIsSubmittingContest(true);
    try {
      const res = await fetch('/api/admin/contests', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          title: contestTitle,
          subtitle: contestSubtitle,
          startsAt: contestStartsAt,
          durationMinutes: contestDuration,
          status: contestStatus,
          testIds: selectedTestIds,
        }),
      });
      if (res.ok) {
        setContestTitle('');
        setContestSubtitle('');
        setSelectedTestIds([]);
        await onRefreshData();
      }
    } catch {}
    setIsSubmittingContest(false);
  };

  const handleDeleteContest = async (contestId: string) => {
    try {
      const res = await fetch(`/api/admin/contests/${contestId}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      if (res.ok) {
        await onRefreshData();
      }
    } catch {}
  };

  const toggleTestSelection = (id: string) => {
    setSelectedTestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSendAdminBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastText.trim()) return;
    setIsBusyAction(true);
    setBroadcastStatus(null);
    try {
      const res = await fetch('/api/admin/chat/broadcast', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          roomId: broadcastRoom,
          text: broadcastText.trim(),
        }),
      });
      if (res.ok) {
        setBroadcastText('');
        setBroadcastStatus(
          "👑 Rasmiy Admin e'loni Onlayn Chatga oltin banner bilan yuborildi!"
        );
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleSendPlatformNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifText.trim()) return;
    setIsBusyAction(true);
    setNotifStatus(null);
    try {
      const res = await fetch('/api/admin/notifications', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          title: notifTitle.trim(),
          text: notifText.trim(),
          icon: notifIcon,
          tab: notifTab,
          linkUrl: notifLinkUrl.trim() || undefined,
        }),
      });
      if (res.ok) {
        setNotifTitle('');
        setNotifText('');
        setNotifLinkUrl('');
        setNotifStatus("✅ Rasmiy bildirishnoma barcha foydalanuvchilarga real vaqtda yetkazildi!");
        await onRefreshData();
      } else {
        const d = await res.json();
        setNotifStatus(`❌ Xatolik: ${d.error || "Yuborib bo'lmadi"}`);
      }
    } catch {
      setNotifStatus("❌ Server bilan bog'lanishda xatolik yuz berdi.");
    }
    setIsBusyAction(false);
  };

  const handleExecuteWalletGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsBusyAction(true);
    setGrantStatusMsg(null);
    try {
      if (grantUserId === 'all') {
        for (const u of users) {
          await fetch(`/api/admin/users/${u.id}/score`, {
            method: 'PATCH',
            headers: adminHeaders,
            body: JSON.stringify({
              deltaScore: grantDeltaScore,
              deltaRating: Math.round(grantDeltaScore / 2),
              deltaCoins: grantDeltaCoins,
              deltaStars: grantDeltaStars,
            }),
          });
        }
        setGrantStatusMsg(`🎉 Barcha ${users.length} ta foydalanuvchiga: ${grantDeltaScore >= 0 ? `+${grantDeltaScore}` : grantDeltaScore} Ball, ${grantDeltaCoins >= 0 ? `+${grantDeltaCoins}` : grantDeltaCoins} Coins, ${grantDeltaStars >= 0 ? `+${grantDeltaStars}` : grantDeltaStars} Yulduz berildi!`);
      } else {
        const target = users.find((u) => u.id === grantUserId);
        if (!target) return;
        const res = await fetch(`/api/admin/users/${target.id}/score`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({
            deltaScore: grantDeltaScore,
            deltaRating: Math.round(grantDeltaScore / 2),
            deltaCoins: grantDeltaCoins,
            deltaStars: grantDeltaStars,
          }),
        });
        if (res.ok) {
          setGrantStatusMsg(`⚡ ${target.name} ga: ${grantDeltaScore >= 0 ? `+${grantDeltaScore}` : grantDeltaScore} Ball, ${grantDeltaCoins >= 0 ? `+${grantDeltaCoins}` : grantDeltaCoins} Coins, ${grantDeltaStars >= 0 ? `+${grantDeltaStars}` : grantDeltaStars} Yulduz o'tkazildi! Izoh: ${grantReason}`);
        }
      }
      await onRefreshData();
    } catch {
      setGrantStatusMsg("❌ Ball o'tkazishda xatolik yuz berdi.");
    }
    setIsBusyAction(false);
  };

  const handleIssueCustomCertificate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onOpenCertificate) return;
    const recipient =
      users.find((u) => u.id === certRecipientId) || users[0];
    if (!recipient) return;

    onOpenCertificate({
      serialNumber: `KT-ADM-${Math.floor(100000 + Math.random() * 900000)}`,
      recipientName: recipient.name,
      recipientUsername: recipient.username,
      region: recipient.region,
      district: recipient.district,
      institution: recipient.institution,
      testId: '0100',
      testTitle: certTitle.trim() || 'Respublika CHSB Maxsus Sertifikati',
      subject: certSubject.trim() || 'Umumiy Fanlar',
      earnedPoints: Number(certPoints) || 100,
      maxPoints: Number(certPoints) || 100,
      percentage: 100,
      grade: "5 (A'lo)",
      issuedAt: new Date().toISOString(),
      isSpecialAward: true,
    });
  };

  const handleStoreCertImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 1200;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setStoreCertImageUrl(canvas.toDataURL('image/jpeg', 0.88));
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadStoreCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeCertTitle.trim()) return;
    setIsBusyAction(true);
    setStoreCertStatus(null);
    try {
      const res = await fetch('/api/admin/store-certificates', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          title: storeCertTitle.trim(),
          subject: storeCertSubject.trim(),
          description: storeCertDesc.trim(),
          requiredPoints: Number(storeCertRequiredPoints) || 0,
          imageUrl: storeCertImageUrl.trim(),
          badgeText: `${storeCertBadge.trim()} · ${Number(storeCertRequiredPoints) || 0} BALL`,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setStoreCertStatus(
          `✅ «${storeCertTitle}» sertifikati (${storeCertRequiredPoints} ball) muvaffaqiyatli yuklandi!`
        );
        setStoreCertTitle('');
        setStoreCertDesc('');
        setStoreCertImageUrl('');
        await onRefreshData();
      }
    } catch {}
    setIsBusyAction(false);
  };

  const handleDeleteStoreCertificate = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/store-certificates/${id}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      if (res.ok) {
        await onRefreshData();
      }
    } catch {}
  };

  const handleGrantUserWheel = async (userId: string, allow: boolean = true) => {
    setIsBusyAction(true);
    setRatingStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/wheel/grant-user/${userId}`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ allow, spinsCount: 3 }),
      });
      const data = await res.json();
      if (res.ok) {
        setRatingStatusMsg(data.message || 'Baraban ruxsati yangilandi!');
        await onRefreshData();
      }
    } catch {}
    setIsBusyAction(false);
  };

  const creatorsList = users.filter(
    (u) =>
      u.role === 'creator' ||
      u.role === 'admin' ||
      (u.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );

  const pendingCreatorRequests = users.filter(
    (u) => u.creatorRequestStatus === 'pending' && u.role === 'user'
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Executive Admin Header */}
      <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-amber-950/50 via-slate-900 to-emerald-950/50 border-2 border-amber-500/50 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-2xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-extrabold uppercase tracking-wider">
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            <span>👑 BOSH ADMIN MARKAZI • TO'LIQ NAZORAT TIZIMI</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            KITEST Zamonaviy Admin Boshqaruv Paneli
          </h1>
          <p className="text-sm text-slate-300 max-w-2xl">
            Ishtirokchilarga ball qo'shish, Premium va Test Yaratuvchi so'rovlarini tasdiqlash, 100% sertifikatlar taqdim etish hamda YouTube va onlayn chat e'lonlarini boshqarish markazi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Dedicated "Ball va Coins Qo'shish" buttons requested on Page 6 */}
          <button
            type="button"
            onClick={() => handleOpenAddScoreModal()}
            className="py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-extrabold text-slate-950 transition-all flex items-center gap-1.5 shadow-lg shadow-amber-500/30"
          >
            <Zap className="w-4 h-4" />
            <span>⚡ Ball & 🪙 Coins Qo'shish</span>
          </button>

          {onOpenCertificatesStore && (
            <button
              type="button"
              onClick={onOpenCertificatesStore}
              className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-fuchsia-600 hover:from-amber-400 hover:to-fuchsia-500 text-xs font-extrabold text-white transition-all flex items-center gap-1.5 shadow-lg"
            >
              <Sparkles className="w-4 h-4" />
              <span>🛍️ Do'konga Narsa Qo'shish (Yulduz + Coins + Rank)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveSection('certificates')}
            className="py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-extrabold text-white transition-all flex items-center gap-2 shadow-lg"
          >
            <Award className="w-4 h-4" />
            <span>🎓 Sertifikat Joylash</span>
          </button>

          {onOpenLuckyWheel && (
            <button
              type="button"
              onClick={onOpenLuckyWheel}
              className="py-2.5 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-extrabold text-white transition-all flex items-center gap-2 shadow-lg"
            >
              <span>🎡 Baraban va Yutuqlar</span>
            </button>
          )}

          {onToggleScreenshotProtection && (
            <button
              type="button"
              onClick={onToggleScreenshotProtection}
              className={`py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 border ${
                screenshotProtectionEnabled
                  ? 'bg-emerald-600/25 border-emerald-400 text-emerald-200'
                  : 'bg-rose-600/25 border-rose-400 text-rose-200'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {screenshotProtectionEnabled
                  ? '🛡️ Skrinshot Himoyasi: YOQILGAN'
                  : '🔓 Skrinshot Himoyasi: O‘CHIRILGAN'}
              </span>
            </button>
          )}

          <button
            onClick={onNavigateCreateTest}
            className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white transition-colors flex items-center gap-2 shadow-lg shadow-emerald-600/25"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Yangi Test Yaratish</span>
          </button>

          <a
            href={OFFICIAL_YOUTUBE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="py-2.5 px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center gap-1.5"
          >
            <Youtube className="w-4 h-4 text-rose-400" />
            <span>YouTube (@FC_UZB-67b)</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          <button
            onClick={onLockAdmin}
            className="py-2.5 px-4 rounded-xl bg-slate-900/90 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-xs font-semibold text-slate-300 hover:text-rose-200 transition-colors flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Paneldan chiqish</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* PENDING PREMIUM & CREATOR APPROVAL REQUESTS BANNER                     */}
      {/* ===================================================================== */}
      {pendingCreatorRequests.length > 0 && (
        <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-amber-950/60 via-slate-900 to-sky-950/50 border-2 border-amber-400/60 space-y-4 shadow-xl">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 text-amber-300 font-extrabold text-sm">
              <Crown className="w-5 h-5 text-amber-400" />
              <span>
                👑 Tasdiqlash Kutilayotgan Premium & Test Yaratuvchi So'rovlari ({pendingCreatorRequests.length} ta)
              </span>
            </div>
            <span className="text-xs text-slate-300">
              Tasdiqlasangiz foydalanuvchi avtomatik <strong className="text-amber-300">Premium</strong> va <strong className="text-sky-300">Test / Kurs Yaratuvchi</strong> bo'ladi!
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingCreatorRequests.map((reqUser, rIdx) => (
              <div
                key={`pending_req_${reqUser.id}_${rIdx}`}
                className="p-4 rounded-xl bg-slate-950 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-extrabold text-white text-sm flex items-center gap-2">
                    <span>{reqUser.name}</span>
                    <span className="text-xs font-mono text-sky-400">
                      @{reqUser.username}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 font-mono">
                    {reqUser.email} · {reqUser.region}
                  </div>
                  {reqUser.creatorRequestNote && (
                    <div className="text-xs text-amber-200 mt-1">
                      Izoh: "{reqUser.creatorRequestNote}"
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusyAction}
                    onClick={() => handleApprovePremiumCreator(reqUser.id)}
                    className="py-2 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center gap-1.5 shadow-md"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Tasdiqlash (Premium + Yaratuvchi)</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusyAction}
                    onClick={() => handleRejectPremiumCreator(reqUser.id)}
                    className="py-2 px-3 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-500/40 text-xs font-semibold text-rose-200"
                  >
                    Rad etish
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6 Modern Badged Telemetry Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>Ishtirokchilar</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-white font-mono tabular-nums">
            👥 {mergedAdminUsers.length}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/90 border border-amber-500/30">
          <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-amber-400" />
            <span>100% Sertifikat</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-400 font-mono tabular-nums">
            🎓 {perfectSubmissions.length}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/90 border border-emerald-500/30">
          <div className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>Yaratuvchilar</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-emerald-400 font-mono tabular-nums">
            ✨ {creatorsList.length}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-sky-400" />
            <span>Jami Testlar</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-sky-400 font-mono tabular-nums">
            📚 {tests.length}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Yechilganlar</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-white font-mono tabular-nums">
            ✅ {submissions.length}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span>Olimpiadalar</span>
          </div>
          <div className="mt-1.5 text-2xl font-extrabold text-amber-300 font-mono tabular-nums">
            🏅 {contests.length}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-4">
        <button
          onClick={() => setActiveSection('cloud_storage')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'cloud_storage'
              ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-lg shadow-emerald-500/30 ring-1 ring-emerald-300'
              : 'bg-slate-900 text-emerald-400 hover:text-white border border-emerald-500/40'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>☁️ Google & Firebase Xotirasi (Zaxira)</span>
        </button>

        <button
          onClick={() => setActiveSection('ratings')}
          className={`py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 ${
            activeSection === 'ratings'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
              : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <Zap className="w-4 h-4" />
          <span>⚡ Reyting va Ball Boshqaruvi</span>
        </button>

        <button
          onClick={() => setActiveSection('coding_management')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'coding_management'
              ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500 text-slate-950 shadow-lg shadow-emerald-500/30 ring-1 ring-emerald-300'
              : 'bg-slate-900 text-emerald-300 hover:text-white border border-emerald-500/40'
          }`}
        >
          <Code2 className="w-4 h-4 text-emerald-400" />
          <span>💻 Kod Yozish Ballari Boshqaruvi</span>
        </button>

        <button
          onClick={() => setActiveSection('wallet_grants')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'wallet_grants'
              ? 'bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 shadow-lg shadow-amber-500/30 ring-1 ring-amber-300'
              : 'bg-slate-900 text-amber-300 hover:text-white border border-amber-500/30'
          }`}
        >
          <Zap className="w-4 h-4 text-amber-400" />
          <span>⚡ Real-Vaqt Ball, Coins & Yulduz Taqsimoti</span>
        </button>

        <button
          onClick={() => setActiveSection('announcements')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'announcements'
              ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-lg shadow-sky-500/30 ring-1 ring-sky-300'
              : 'bg-slate-900 text-sky-300 hover:text-white border border-sky-500/30'
          }`}
        >
          <Megaphone className="w-4 h-4 text-sky-400" />
          <span>📢 E'lonlar & Bildirishnomalar</span>
        </button>

        <button
          onClick={() => setActiveSection('digital_game')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'digital_game'
              ? 'bg-gradient-to-r from-orange-500 to-rose-600 text-white shadow-lg shadow-orange-500/30 ring-1 ring-orange-300'
              : 'bg-slate-900 text-orange-300 hover:text-white border border-orange-500/30'
          }`}
        >
          <GraduationCap className="w-4 h-4 text-orange-400" />
          <span>🧑‍🏫 Raqamli Ustoz Nazorati</span>
        </button>

        <button
          onClick={() => setActiveSection('media_management')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'media_management'
              ? 'bg-gradient-to-r from-rose-500 via-pink-600 to-indigo-600 text-white shadow-lg shadow-rose-500/30 ring-1 ring-rose-300'
              : 'bg-slate-900 text-rose-300 hover:text-white border border-rose-500/40'
          }`}
        >
          <Video className="w-4 h-4 text-rose-400" />
          <span>🎬 Video & Rasmlarni Almashtirish</span>
        </button>

        <button
          onClick={() => setActiveSection('external_links')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'external_links'
              ? 'bg-gradient-to-r from-sky-500 via-indigo-600 to-purple-600 text-white shadow-lg shadow-sky-500/30 ring-1 ring-sky-300'
              : 'bg-slate-900 text-sky-300 hover:text-white border border-sky-500/40'
          }`}
        >
          <Send className="w-4 h-4 text-sky-400" />
          <span>⚡ Tashqi Havolalar (Telegram, Raqamli Ustoz, IDE)</span>
        </button>

        <button
          onClick={() => setActiveSection('monitor')}
          className={`py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'monitor'
              ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/25'
              : 'bg-slate-900 text-emerald-300 hover:text-white border border-emerald-500/40'
          }`}
        >
          <Radio className="w-4 h-4" />
          <span>👁️ Onlayn Kuzatuv & Huquqlar ({Math.max(1, liveOnlineUsers.length)})</span>
        </button>

        {onOpenMajlis && (
          <button
            onClick={onOpenMajlis}
            className="py-2.5 px-4 rounded-xl text-xs font-extrabold bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white shadow-lg shadow-rose-600/25 transition-all flex items-center gap-2 cursor-pointer"
          >
            <Video className="w-4 h-4" />
            <span>🎥 Video Majlis ({majlisParticipantCount})</span>
          </button>
        )}

        <button
          onClick={() => setActiveSection('certificates')}
          className={`py-2.5 px-4 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'certificates'
              ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20'
              : 'bg-slate-900 text-amber-300 hover:text-white border border-amber-500/30'
          }`}
        >
          <Award className="w-4 h-4" />
          <span>🎓 100% Sertifikatlar ({perfectSubmissions.length})</span>
        </button>

        <button
          onClick={() => setActiveSection('creators')}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'creators'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          <span>✨ Test Yaratuvchilar ({creatorsList.length})</span>
        </button>

        <button
          onClick={() => setActiveSection('users')}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'users'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>👥 Foydalanuvchilar ({mergedAdminUsers.length})</span>
        </button>

        <button
          onClick={() => setActiveSection('tests')}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'tests'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>📚 Testlar ({tests.length})</span>
        </button>

        <button
          onClick={() => setActiveSection('contests')}
          className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'contests'
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-900 text-slate-300 hover:text-white border border-slate-800'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <span>🏅 Olimpiada va Chat E'lon</span>
        </button>

        <button
          onClick={() => setActiveSection('platform_controls')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'platform_controls'
              ? 'bg-gradient-to-r from-purple-600 via-pink-600 to-amber-600 text-white shadow-lg shadow-purple-600/30 ring-1 ring-purple-400'
              : 'bg-slate-900 text-purple-300 hover:text-white border border-purple-500/40'
          }`}
        >
          <Sliders className="w-4 h-4 text-purple-400" />
          <span>🎮 Platforma Boshqaruvi (Do'kon, Baraban, Gameball, Jamoa)</span>
        </button>

        <button
          onClick={() => setActiveSection('security_audit')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'security_audit'
              ? 'bg-cyan-600 text-white shadow-lg shadow-cyan-600/30'
              : 'bg-slate-900 text-cyan-300 hover:text-white border border-cyan-500/40'
          }`}
        >
          <ShieldCheck className="w-4 h-4 text-cyan-400" />
          <span>🔐 Xavfsizlik & 2FA Audit</span>
        </button>

        <button
          onClick={() => setActiveSection('kitest_lite_admin')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeSection === 'kitest_lite_admin'
              ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/30'
              : 'bg-slate-900 text-violet-300 hover:text-white border border-violet-500/40'
          }`}
        >
          <Gamepad2 className="w-4 h-4 text-violet-400" />
          <span>KITEST QUIZ Xonalar</span>
        </button>

        <button
          onClick={() => setActiveSection('memory_games_admin')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeSection === 'memory_games_admin'
              ? 'bg-cyan-600 text-white shadow-lg shadow-cyan-600/30'
              : 'bg-slate-900 text-cyan-300 hover:text-white border border-cyan-500/40'
          }`}
        >
          <Brain className="w-4 h-4 text-cyan-400" />
          <span>Xotira O&apos;yinlari</span>
        </button>

        <button
          onClick={() => setActiveSection('ai_apps_admin')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'ai_apps_admin'
              ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30'
              : 'bg-slate-900 text-indigo-300 hover:text-white border border-indigo-500/40'
          }`}
        >
          <KitestAiEmblemMark size={18} />
          <span>✨ AI Studio Ilovalar</span>
        </button>

        <button
          onClick={() => setActiveSection('governance')}
          className={`py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
            activeSection === 'governance'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30'
              : 'bg-slate-900 text-emerald-300 hover:text-white border border-emerald-500/40'
          }`}
        >
          <Database className="w-4 h-4 text-emerald-400" />
          <span>Owner &amp; Global Xotira</span>
        </button>
      </div>

      {/* ========================================== */}
      {/* SECTION 0: BULUTLI XOTIRA VA ZAXIRA (GOOGLE & FIREBASE) */}
      {/* ========================================== */}
      {activeSection === 'cloud_storage' && (
        <div className="space-y-6">
          {/* Cloud Storage Main Status Card */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900/95 to-emerald-950/40 border border-emerald-500/30 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
              <Cloud className="w-64 h-64 text-emerald-400" />
            </div>

            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black tracking-wide uppercase mb-3">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  Google & Firebase Firestore • 100% Doimiy Xotira
                </div>
                <h2 className="text-2xl font-black text-white flex items-center gap-2.5">
                  <ShieldCheck className="w-7 h-7 text-emerald-400" />
                  <span>Platforma Xotirasi va Ma'lumotlar Xavfsizligi</span>
                </h2>
                <p className="text-xs text-slate-300 max-w-2xl mt-1.5 leading-relaxed">
                  Barcha testlar, foydalanuvchilar, ballar, sertifikatlar, kitestgram xabarlari va natijalar Firebase Firestore hamda mahalliy atomik fayllarda doimiy saqlanadi. Hech qachon o'chib ketmaydi.
                </p>

                <div className="flex flex-wrap items-center gap-3 mt-4 text-[11px] font-mono text-slate-400">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60">
                    DB ID: <strong className="text-emerald-300">{cloudStatus?.firestoreDatabaseId || 'ai-studio-kitestdasturlash-2a8299c9-ca37-4a25-a804-24dbb801fb9e'}</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60">
                    Loyiha: <strong className="text-sky-300">{cloudStatus?.projectId || 'inspiring-radar-5mbw7'}</strong>
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-800/80 border border-slate-700/60 text-emerald-300">
                    Holat: 🟢 Faol va Sinxron
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={handleSyncToCloud}
                  disabled={isSyncingCloud}
                  className="px-5 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition-all cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                  <span>{isSyncingCloud ? "Sinxronlanmoqda..." : "⚡ Hozir Sinxronlash"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadFullBackup}
                  className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4 text-sky-400" />
                  <span>JSON Zaxirasini Yuklab Olish</span>
                </button>

                <label className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer">
                  <Upload className="w-4 h-4 text-amber-400" />
                  <span>Zaxiradan Tiklash</span>
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleImportBackupFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {cloudMessage && (
              <div className="mt-4 p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-xs font-bold text-emerald-200">
                {cloudMessage}
              </div>
            )}
          </div>

          {/* Real-time Storage Metric Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 text-center">
              <span className="text-[11px] font-semibold text-slate-400">👥 Foydalanuvchilar</span>
              <div className="text-xl font-black text-white mt-1 font-mono">{mergedAdminUsers.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 text-center">
              <span className="text-[11px] font-semibold text-slate-400">📚 Testlar Katalogi</span>
              <div className="text-xl font-black text-emerald-400 mt-1 font-mono">{tests.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 text-center">
              <span className="text-[11px] font-semibold text-slate-400">🏅 Olimpiadalar</span>
              <div className="text-xl font-black text-amber-400 mt-1 font-mono">{contests.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 text-center">
              <span className="text-[11px] font-semibold text-slate-400">📝 Yechilgan Natijalar</span>
              <div className="text-xl font-black text-sky-400 mt-1 font-mono">{submissions.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 text-center">
              <span className="text-[11px] font-semibold text-slate-400">🎓 Sertifikatlar</span>
              <div className="text-xl font-black text-purple-400 mt-1 font-mono">{storeCertificates.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 text-center">
              <span className="text-[11px] font-semibold text-slate-400">🔒 Zaxira Nusxalari</span>
              <div className="text-xl font-black text-emerald-400 mt-1 font-mono">100% Himoya</div>
            </div>
          </div>

          {/* In-App Real-time Notification Broadcaster */}
          <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2 mb-2">
              <Megaphone className="w-5 h-5 text-amber-400" />
              <span>Barcha Foydalanuvchilarga Haqiqiy Bildirishnoma Yuborish</span>
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Bu orqali barcha saytdagi faol o'quvchilarga ekranda ovozli bildirishnoma ko'rsatiladi va saqlanadi.
            </p>

            <form onSubmit={handleSendBroadcastNotification} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="text-[11px] font-bold text-slate-400 mb-1 block">Bildirishnoma Sarlavhasi</label>
                  <input
                    type="text"
                    value={notifBroadcastTitle}
                    onChange={(e) => setNotifBroadcastTitle(e.target.value)}
                    placeholder="Masalan: 🏆 Yangi Respublika Olimpiadasi boshlandi!"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 mb-1 block">Bo'limga Yo'naltirish</label>
                  <select
                    value={notifBroadcastTab}
                    onChange={(e) => setNotifBroadcastTab(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:border-amber-500 focus:outline-none"
                  >
                    <option value="contests">🏅 Olimpiadalar</option>
                    <option value="tests">📚 Testlar Bo'limi</option>
                    <option value="kitestgram">✈️ KitestGram Muloqot</option>
                    <option value="gemini_ai">⚡ KitestAI Pro</option>
                    <option value="gameball">🎮 Kiteshot 3D</option>
                    <option value="store_shop">🛍️ Do'kon & Yulduzlar</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 mb-1 block">Xabar Matni</label>
                <textarea
                  rows={2}
                  value={notifBroadcastText}
                  onChange={(e) => setNotifBroadcastText(e.target.value)}
                  placeholder="Xabar matnini kiriting. O'quvchilar buni o'z bildirishnomalar panelida ko'radilar..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white text-xs focus:border-amber-500 focus:outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-between">
                {notifStatusMsg ? (
                  <span className="text-xs font-bold text-emerald-400">{notifStatusMsg}</span>
                ) : <span />}

                <button
                  type="submit"
                  disabled={isSendingNotif}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 transition-all cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSendingNotif ? "Yuborilmoqda..." : "Bildirishnomani Yuborish"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* SECTION 1: REYTING VA BALL BOSHQARUVI      */}
      {/* ========================================== */}
      {activeSection === 'ratings' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" />
                <span>Ishtirokchilar Balli, Reytingi va Maxsus Unvonlarini Boshqarish</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Har qanday ishtirokchiga bonus ball qo'shishingiz, reytingini o'zgartirishingiz yoki maxsus nishon (badge) berishingiz mumkin.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleOpenAddScoreModal()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-extrabold text-slate-950 flex items-center gap-1.5 shadow-lg shadow-amber-500/20 transition-all"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>⚡ Ball Qo'shish</span>
              </button>

              <button
                onClick={handleRecalculateRatings}
                disabled={isBusyAction}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white flex items-center gap-1.5 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>O'rinlarni Qayta Hisoblash</span>
              </button>

              <button
                onClick={handleResetAllRatings}
                disabled={isBusyAction}
                className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-500/40 text-xs font-semibold text-slate-300 hover:text-rose-200 flex items-center gap-1.5 transition-all"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reytingni 1200 ga tiklash</span>
              </button>
            </div>
          </div>

          {ratingStatusMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{ratingStatusMsg}</span>
              </div>
              <button
                onClick={() => setRatingStatusMsg(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Ishtirokchi ismi, @username yoki viloyati bo'yicha qidirish..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Ratings Table */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950/80 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    <th className="py-3.5 px-4">O'rin / Daraja</th>
                    <th className="py-3.5 px-4">Ishtirokchi & Parol</th>
                    <th className="py-3.5 px-4">⚡ Ball · 🪙 Tanga · ⭐ Yulduz</th>
                    <th className="py-3.5 px-4">Tezkor Bonus Qo'shish</th>
                    <th className="py-3.5 px-4 text-right">To'liq Tahrir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredUsers.map((u, uIdx) => {
                    const isMainAdmin =
                      (u.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase() ||
                      u.role === 'admin';
                    const rankCls = computeRankClass(u.totalScore, u.rankClass);
                    return (
                      <tr
                        key={`adm_usr_${u.id}_${uIdx}`}
                        className="hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-400">
                          <div className="flex items-center gap-2">
                            <span>#{u.rank}</span>
                            <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-400/40 text-purple-200 text-xs font-black">
                              {rankCls}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                            <span>{u.name}</span>
                            {isMainAdmin && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black">
                                👑 ADMIN
                              </span>
                            )}
                            {u.isPremium && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-bold">
                                👑 VIP
                              </span>
                            )}
                            {u.customBadge && (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                                {u.customBadge}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 font-mono">
                            @{u.username} ·{' '}
                            <span className="text-emerald-300 font-bold">
                              {u.twoFactorEnabled ? '🔐 2FA Faol' : u.emailVerified ? '✓ Email' : 'Shifrlangan'}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 font-extrabold text-amber-300">
                              ⚡ {u.totalScore}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-yellow-500/15 border border-yellow-500/30 font-extrabold text-yellow-300">
                              🪙 {u.coins ?? 0}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 font-extrabold text-sky-300">
                              ⭐ {u.stars ?? 0}
                            </span>
                            <span className="text-slate-400">
                              🎡 {u.wheelSpinsLeft ?? 0}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              onClick={() => handleQuickAdjustScore(u.id, 50)}
                              disabled={isBusyAction}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-xs font-mono font-bold transition-colors"
                            >
                              +50 ball
                            </button>
                            <button
                              onClick={() => handleQuickAdjustScore(u.id, 100)}
                              disabled={isBusyAction}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold transition-colors"
                            >
                              +100 ball
                            </button>
                            <button
                              onClick={() => handleQuickAdjustCoins(u.id, 50)}
                              disabled={isBusyAction}
                              className="px-2.5 py-1 rounded-lg bg-yellow-500/20 hover:bg-yellow-500/35 border border-yellow-500/40 text-yellow-300 text-xs font-mono font-bold transition-colors"
                            >
                              🪙 +50 coins
                            </button>
                            <button
                              onClick={() => handleQuickAdjustScore(u.id, -50)}
                              disabled={isBusyAction}
                              className="px-2 py-1 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/30 text-rose-300 text-xs font-mono font-bold transition-colors"
                            >
                              -50
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => handleOpenEditUser(u)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-white inline-flex items-center gap-1.5"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                            <span>To'liq Boshqaruv</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* SECTION 1.5: ONLAYN KUZATUV & HUQUQLAR     */}
      {/* ========================================== */}
      {activeSection === 'monitor' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-indigo-950/60 border border-emerald-500/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xl">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-3 py-0.5 text-[11px] font-black text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                  JONLI RADAR
                </span>
                <h2 className="text-lg font-black text-white">
                  Onlayn Foydalanuvchilarni Kuzatish va Admin Huquqlari
                </h2>
              </div>
              <p className="text-xs text-slate-300">
                Hozir saytda kimlar onlayn ekanligini, qaysi bo'limda nima qilayotganini ko'ring, huquqlarini o'zgartirib saqlang yoki Video Majlisga chaqiring.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {onOpenMajlis && (
                <button
                  type="button"
                  onClick={onOpenMajlis}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 px-4 py-2.5 text-xs font-black text-white shadow-lg cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  <span>🎥 Video Majlisni Ochish (Kamera bilan gaplashish)</span>
                </button>
              )}
            </div>
          </div>

          {/* Live Online Users Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {liveOnlineUsers.map((ou, ouIdx) => {
              const matchedUser = users.find((u) => u.id === ou.userId);
              return (
                <div
                  key={`online_usr_${ou.userId || 'anon'}_${ouIdx}`}
                  className="rounded-2xl bg-slate-900/90 border border-emerald-500/30 p-4 space-y-3 shadow-lg"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-sm font-black text-white">
                        {ou.avatarEmoji || ou.name.charAt(0).toUpperCase()}
                        <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-slate-900" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-black text-white flex items-center gap-1.5">
                          <span>{ou.name}</span>
                          {ou.role === 'admin' && (
                            <span className="rounded bg-amber-500 px-1.5 py-0.2 text-[9px] font-black text-slate-950">
                              ADMIN
                            </span>
                          )}
                        </div>
                        <div className="truncate text-xs font-mono text-slate-400">
                          @{ou.username} · ⚡ {ou.totalScore} ball
                        </div>
                      </div>
                    </div>

                    <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                      🟢 ONLAYN
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5 space-y-1 text-xs">
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="text-slate-500">Hozirgi bo'lim:</span>
                      <span className="font-bold text-sky-300">
                        {ou.currentTab || 'Asosiy sahifa'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="text-slate-500">Faoliyati:</span>
                      <span className="font-semibold text-emerald-300 truncate max-w-[180px]">
                        {ou.currentActivity || 'Saytni kuzatmoqda'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-400 text-[11px]">
                      <span>Qurilma: {ou.deviceLabel || 'Web Brauzer'}</span>
                      <span>{ou.inMajlis ? '🎥 Majlisda' : 'Faol'}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {matchedUser && (
                      <button
                        type="button"
                        onClick={() => handleOpenEditUser(matchedUser)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 py-2 px-3 text-xs font-bold text-amber-200 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Tahrirlash & Huquq</span>
                      </button>
                    )}
                    {onOpenMajlis && (
                      <button
                        type="button"
                        onClick={onOpenMajlis}
                        className="inline-flex items-center justify-center gap-1 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/40 py-2 px-3 text-xs font-bold text-rose-200 cursor-pointer"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>Majlis</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: REAL-VAQT BALL, COINS VA YULDUZ TAQSIMOTI                    */}
      {/* ===================================================================== */}
      {activeSection === 'wallet_grants' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-gradient-to-r from-amber-950/40 via-slate-900 to-yellow-950/40 border-2 border-amber-500/50 space-y-4 shadow-xl">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-black uppercase tracking-wider mb-1">
                  <Zap className="w-3.5 h-3.5" />
                  <span>Real-Vaqt Valyuta Markazi</span>
                </div>
                <h2 className="text-xl font-extrabold text-white">
                  ⚡ Ball, 🪙 Oltin Tanga (Coins) va ⭐ Yulduz Taqsimoti
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Istalgan ishtirokchiga yoki barcha a'zolarga bir zumda Ball, Tanga va Yulduzlarni o'tkazish, mukofotlash yoki jazo qo'llash markazi.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setGrantDeltaScore(100);
                    setGrantDeltaCoins(50);
                    setGrantDeltaStars(2);
                    setGrantReason("🎁 Bosh Admin Umumiy Sovg'asi!");
                  }}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 font-black text-xs shadow-md cursor-pointer hover:opacity-95"
                >
                  ⚡ Katta Paket (+100 Ball, +50 Coins, +2 ⭐)
                </button>
              </div>
            </div>

            {grantStatusMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-xs font-bold text-emerald-200 flex items-center justify-between">
                <span>{grantStatusMsg}</span>
                <button
                  type="button"
                  onClick={() => setGrantStatusMsg(null)}
                  className="text-emerald-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <form onSubmit={handleExecuteWalletGrant} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    👤 Qabul qiluvchi ishtirokchi *
                  </label>
                  <select
                    value={grantUserId}
                    onChange={(e) => setGrantUserId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="all">🌟 BARCHA FOYDALANUVCHILARGA ({mergedAdminUsers.length} ta)</option>
                    {mergedAdminUsers.map((u, uIdx) => (
                      <option key={`grant_u_${u.id}_${uIdx}`} value={u.id}>
                        {u.name} (@{u.username}) — ⚡ {u.totalScore}b · 🪙 {u.coins || 0}c · ⭐ {u.stars || 0}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-amber-300 mb-1.5 flex items-center justify-between">
                    <span>⚡ Ball Miqdori</span>
                    <span className="text-[10px] text-slate-400">(Manfiy - jazo)</span>
                  </label>
                  <input
                    type="number"
                    value={grantDeltaScore}
                    onChange={(e) => setGrantDeltaScore(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-amber-500/40 text-sm font-mono font-bold text-amber-300 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-yellow-300 mb-1.5">
                    🪙 Oltin Tanga (+Coins)
                  </label>
                  <input
                    type="number"
                    value={grantDeltaCoins}
                    onChange={(e) => setGrantDeltaCoins(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-yellow-500/40 text-sm font-mono font-bold text-yellow-300 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-sky-300 mb-1.5">
                    ⭐ Yulduz (+Stars)
                  </label>
                  <input
                    type="number"
                    value={grantDeltaStars}
                    onChange={(e) => setGrantDeltaStars(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-sky-500/40 text-sm font-mono font-bold text-sky-300 focus:outline-none"
                  />
                </div>
              </div>

              {/* Instant 1-Click Preset Buttons */}
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-2">
                  ⚡ Tezkor Bir-Tugmali Miqdor Shabloni:
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => { setGrantDeltaScore(50); setGrantDeltaCoins(20); setGrantDeltaStars(0); }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-amber-500/30 text-amber-300 text-xs font-bold cursor-pointer"
                  >
                    +50 Ball ⚡
                  </button>
                  <button
                    type="button"
                    onClick={() => { setGrantDeltaScore(100); setGrantDeltaCoins(50); setGrantDeltaStars(1); }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-amber-500/30 text-amber-300 text-xs font-bold cursor-pointer"
                  >
                    +100 Ball & +1 ⭐
                  </button>
                  <button
                    type="button"
                    onClick={() => { setGrantDeltaScore(500); setGrantDeltaCoins(200); setGrantDeltaStars(5); }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-yellow-500/30 text-yellow-300 text-xs font-bold cursor-pointer"
                  >
                    +500 Ball & +5 ⭐ (Olimpiada G'olibi)
                  </button>
                  <button
                    type="button"
                    onClick={() => { setGrantDeltaScore(0); setGrantDeltaCoins(100); setGrantDeltaStars(0); }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-yellow-500/30 text-yellow-300 text-xs font-bold cursor-pointer"
                  >
                    +100 Coins 🪙
                  </button>
                  <button
                    type="button"
                    onClick={() => { setGrantDeltaScore(0); setGrantDeltaCoins(0); setGrantDeltaStars(3); }}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-sky-500/30 text-sky-300 text-xs font-bold cursor-pointer"
                  >
                    +3 Yulduz ⭐
                  </button>
                  <button
                    type="button"
                    onClick={() => { setGrantDeltaScore(-50); setGrantDeltaCoins(0); setGrantDeltaStars(0); setGrantReason("Qoida buzilishi uchun jarima"); }}
                    className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-rose-300 text-xs font-bold cursor-pointer"
                  >
                    -50 Ball (Jarima) ⚠️
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  📝 Taqdim etish sababi / Izoh
                </label>
                <input
                  type="text"
                  value={grantReason}
                  onChange={(e) => setGrantReason(e.target.value)}
                  placeholder="Masalan: Raqamli Ustoz musobaqasida 1-o'rin olgani uchun"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isBusyAction}
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-amber-500/30 cursor-pointer disabled:opacity-50"
                >
                  <Zap className="w-4 h-4 fill-slate-950" />
                  <span>
                    {isBusyAction ? "Yuborilmoqda..." : "⚡ Real-Vaqt Taqdimotini Amalga Oshirish"}
                  </span>
                </button>
              </div>
            </form>
          </div>

          {/* Quick Balance Inspection Table */}
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <span>👥 Ishtirokchilarning Haqiqiy Balanslari ({mergedAdminUsers.length})</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    <th className="py-2.5 px-3">Ishtirokchi</th>
                    <th className="py-2.5 px-3">Ball ⚡</th>
                    <th className="py-2.5 px-3">Coins 🪙</th>
                    <th className="py-2.5 px-3">Yulduz ⭐</th>
                    <th className="py-2.5 px-3">Ko'paytirgich</th>
                    <th className="py-2.5 px-3 text-right">Tezkor +Ball</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {sortedUsers.map((u, uIdx) => (
                    <tr key={`quick_u_${u.id}_${uIdx}`} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-white flex items-center gap-1.5">
                          <span>{u.name}</span>
                          <span className="text-[10px] font-mono text-slate-400">@{u.username}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300">
                        ⚡ {u.totalScore}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-yellow-300">
                        🪙 {u.coins || 0}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-sky-300">
                        ⭐ {u.stars || 0}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-purple-300">
                        {u.scoreMultiplier || 1}x
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuickAdjustScore(u.id, 50)}
                            className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/30 text-[10px] font-bold text-amber-200 cursor-pointer"
                          >
                            +50 ⚡
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAdjustCoins(u.id, 25)}
                            className="px-2 py-1 rounded bg-yellow-500/20 hover:bg-yellow-500/35 border border-yellow-500/30 text-[10px] font-bold text-yellow-200 cursor-pointer"
                          >
                            +25 🪙
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAdjustStars(u.id, 1)}
                            className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-500/30 text-[10px] font-bold text-sky-200 cursor-pointer"
                          >
                            +1 ⭐
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: KOD YOZISH VA DASTURLASH BALLARI BOSHQARUVI                  */}
      {/* ===================================================================== */}
      {activeSection === 'coding_management' && (
        <div className="space-y-6">
          {/* Coding Configuration Form */}
          <form
            onSubmit={handleSaveCodingConfig}
            className="p-6 sm:p-8 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 border-2 border-emerald-500/50 space-y-6 shadow-2xl"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black uppercase tracking-wider mb-2">
                  <Code2 className="w-3.5 h-3.5" />
                  <span>💻 DASTURLASH POLIGONI VA KOD BALLARI BOSHQARUVI</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  Kod Yozish Ballari va Qoidalarini Boshqarish
                </h2>
                <p className="text-xs text-slate-300 mt-1 max-w-2xl">
                  O'quvchilar Python, C++, JavaScript va HTML kodlarini yozganda yoki masalalarni yechganda beriladigan ballar va kunlik limitlarni belgilang.
                </p>
              </div>

              <button
                type="submit"
                disabled={isSavingCodingConfig}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-sky-500 hover:from-emerald-400 hover:to-sky-400 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg shadow-emerald-500/30 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Save className="w-4 h-4 fill-slate-950" />
                <span>{isSavingCodingConfig ? 'Saqlanmoqda...' : '💾 Barcha Kod Ballarini Saqlash'}</span>
              </button>
            </div>

            {codingSaveStatus && (
              <div className="p-4 rounded-xl bg-emerald-950/80 border border-emerald-500/60 text-xs font-bold text-emerald-200 flex items-center justify-between">
                <span>{codingSaveStatus}</span>
                <button
                  type="button"
                  onClick={() => setCodingSaveStatus(null)}
                  className="text-emerald-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-2">
                <label className="block text-xs font-bold text-emerald-300">
                  🐍 Python Masalasi Balli
                </label>
                <input
                  type="number"
                  min="0"
                  value={codingConfig.pythonReward}
                  onChange={(e) => setCodingConfig({ ...codingConfig, pythonReward: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm font-mono font-bold text-white focus:outline-none focus:border-emerald-500"
                />
                <span className="text-[10px] text-slate-400">Har bir muvaffaqiyatli kod uchun</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-sky-500/30 space-y-2">
                <label className="block text-xs font-bold text-sky-300">
                  ⚙️ C++ Algoritmi Balli
                </label>
                <input
                  type="number"
                  min="0"
                  value={codingConfig.cppReward}
                  onChange={(e) => setCodingConfig({ ...codingConfig, cppReward: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm font-mono font-bold text-white focus:outline-none focus:border-sky-500"
                />
                <span className="text-[10px] text-slate-400">Har bir C++ topshirig'i uchun</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-amber-500/30 space-y-2">
                <label className="block text-xs font-bold text-amber-300">
                  ⚡ JavaScript / Web Balli
                </label>
                <input
                  type="number"
                  min="0"
                  value={codingConfig.jsReward}
                  onChange={(e) => setCodingConfig({ ...codingConfig, jsReward: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm font-mono font-bold text-white focus:outline-none focus:border-amber-500"
                />
                <span className="text-[10px] text-slate-400">Frontend va skript mashqlari</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-purple-500/30 space-y-2">
                <label className="block text-xs font-bold text-purple-300">
                  🏆 Olimpiada Dasturlash Balli
                </label>
                <input
                  type="number"
                  min="0"
                  value={codingConfig.olimpiadaReward}
                  onChange={(e) => setCodingConfig({ ...codingConfig, olimpiadaReward: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm font-mono font-bold text-white focus:outline-none focus:border-purple-500"
                />
                <span className="text-[10px] text-slate-400">Murakkab olimpiada masalalari</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-slate-950 border border-yellow-500/30 space-y-2">
                <label className="block text-xs font-bold text-yellow-300">
                  🪙 Oltin Tanga Bonusi (+Coins)
                </label>
                <input
                  type="number"
                  min="0"
                  value={codingConfig.awardCoinsBonus}
                  onChange={(e) => setCodingConfig({ ...codingConfig, awardCoinsBonus: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm font-mono font-bold text-white focus:outline-none focus:border-yellow-500"
                />
                <span className="text-[10px] text-slate-400">Har bir yechilgan kod uchun tanga</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-rose-500/30 space-y-2">
                <label className="block text-xs font-bold text-rose-300">
                  📅 Kunlik Maksimal Ball Limiti
                </label>
                <input
                  type="number"
                  min="10"
                  value={codingConfig.dailyMaxScore}
                  onChange={(e) => setCodingConfig({ ...codingConfig, dailyMaxScore: Number(e.target.value) || 100 })}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sm font-mono font-bold text-white focus:outline-none focus:border-rose-500"
                />
                <span className="text-[10px] text-slate-400">Spamdan himoya qilish uchun limit</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-sky-500/30 space-y-2">
                <label className="block text-xs font-bold text-sky-300">
                  🌐 Raqamli Ustoz Google Sites Linki
                </label>
                <input
                  type="url"
                  value={codingConfig.digitalMentorExternalUrl || ''}
                  onChange={(e) => setCodingConfig({ ...codingConfig, digitalMentorExternalUrl: e.target.value })}
                  placeholder="https://sites.google.com/..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-sky-500"
                />
                <span className="text-[10px] text-slate-400">Yangi tabda ochiladigan Google Sites havolasi</span>
              </div>
            </div>
          </form>

          {/* O'quvchilar Dasturlash Ballari Ro'yxati */}
          <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Laptop className="w-5 h-5 text-emerald-400" />
                  <span>O'quvchilarning Dasturlash Natijalari va Ballari</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Har bir o'quvchining dasturlash ballini bevosita ko'ring, qo'shing yoki kamaytiring.
                </p>
              </div>

              <div className="relative min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={codingStudentSearch}
                  onChange={(e) => setCodingStudentSearch(e.target.value)}
                  placeholder="O'quvchini qidirish..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-950 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    <th className="py-3 px-3">O'rin</th>
                    <th className="py-3 px-3">O'quvchi</th>
                    <th className="py-3 px-3">Dasturlash Balli 💻</th>
                    <th className="py-3 px-3">Jami Ball ⚡</th>
                    <th className="py-3 px-3">Yechilgan Kodlar</th>
                    <th className="py-3 px-3 text-right">Tezkor Kod Balli Boshqaruvi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-xs">
                  {users
                    .filter((u) => {
                      if (!codingStudentSearch.trim()) return true;
                      const q = codingStudentSearch.toLowerCase();
                      return (
                        (u.name || '').toLowerCase().includes(q) ||
                        (u.username || '').toLowerCase().includes(q) ||
                        (u.region || '').toLowerCase().includes(q)
                      );
                    })
                    .slice(0, 25)
                    .map((u, idx) => (
                      <tr key={`code_u_${u.id}_${idx}`} className="hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-3 font-mono font-bold text-slate-400">
                          #{idx + 1}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center font-bold text-white text-xs shrink-0 overflow-hidden">
                              {u.avatarUrl ? (
                                <img src={u.avatarUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <span>{u.name.charAt(0)}</span>
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-white flex items-center gap-1.5">
                                <span>{u.name}</span>
                                {u.customBadge && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                                    {u.customBadge}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-400">
                                @{u.username} · {u.region || "O'zbekiston"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono font-black text-emerald-400 text-sm">
                          💻 {u.codingScore || 0}
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-amber-300">
                          ⚡ {u.totalScore}
                        </td>
                        <td className="py-3 px-3 font-mono text-sky-300 font-semibold">
                          🧩 {u.solvedCodingCount || 0} ta
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleAdjustStudentCodingScore(u.id, 20, "Python amaliyot topshirig'i")}
                              className="px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-[10px] font-bold text-emerald-200 cursor-pointer"
                            >
                              +20 💻
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdjustStudentCodingScore(u.id, 50, "C++ va Algoritm masalasi")}
                              className="px-2.5 py-1 rounded bg-teal-500/20 hover:bg-teal-500/35 border border-teal-500/40 text-[10px] font-bold text-teal-200 cursor-pointer"
                            >
                              +50 ⚡
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdjustStudentCodingScore(u.id, 100, "Respublika Dasturlash Olimpiadasi")}
                              className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-[10px] font-bold text-amber-200 cursor-pointer"
                            >
                              +100 🏆
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdjustStudentCodingScore(u.id, -50, "Qoida buzilishi / plagiat")}
                              className="px-2 py-1 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-500/40 text-[10px] font-bold text-rose-300 cursor-pointer"
                            >
                              -50 ⚠️
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustCodingUser(u);
                                setAdjustCodingDelta(50);
                              }}
                              className="px-2.5 py-1 rounded bg-sky-600/30 hover:bg-sky-600/50 border border-sky-500/40 text-[10px] font-bold text-sky-200 cursor-pointer"
                            >
                              ✏️ Maxsus
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: RASMIY BILDIRISHNOMALAR VA E'LONLAR MARKAZI                   */}
      {/* ===================================================================== */}
      {activeSection === 'announcements' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <form
                onSubmit={handleSendPlatformNotification}
                className="p-6 rounded-2xl bg-gradient-to-b from-sky-950/40 to-slate-900 border-2 border-sky-500/50 space-y-4 shadow-xl"
              >
                <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3">
                  <Megaphone className="w-5 h-5 text-sky-400" />
                  <div>
                    <h2 className="text-base font-extrabold text-white">
                      📢 Barcha Foydalanuvchilarga Haqiqiy Bildirishnoma Yuborish
                    </h2>
                    <p className="text-xs text-slate-300">
                      Ushbu bildirishnoma sayt tepasidagi qo'ng'iroqchada barcha a'zolarga qizil nuqta bilan ko'rinadi va saqlanadi.
                    </p>
                  </div>
                </div>

                {notifStatus && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-sky-500/40 text-xs font-bold text-sky-200">
                    {notifStatus}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    Sarlavha *
                  </label>
                  <input
                    type="text"
                    required
                    value={notifTitle}
                    onChange={(e) => setNotifTitle(e.target.value)}
                    placeholder="🏆 Respublika CHSB Olimpiadasi #5 Ochildi!"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1.5">
                    Bildirishnoma Matni *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={notifText}
                    onChange={(e) => setNotifText(e.target.value)}
                    placeholder="Barcha 5-11 sinf o'quvchilari uchun yangi masalalar bosqichi yuklandi. Eng yuqori ball to'plaganlar Oltin sertifikat bilan taqdirlanadi!"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      Belgi (Emoji)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {['📢', '🏆', '🛍️', '🧑‍🏫', '⚡', '⭐', '🚀', '🎁'].map((emoji, idx) => (
                        <button
                          key={`adm_notif_emo_${idx}`}
                          type="button"
                          onClick={() => setNotifIcon(emoji)}
                          className={`w-9 h-9 rounded-xl text-lg flex items-center justify-center border cursor-pointer ${
                            notifIcon === emoji
                              ? 'bg-sky-500/25 border-sky-400 ring-2 ring-sky-400'
                              : 'bg-slate-950 border-slate-800 hover:bg-slate-800'
                          }`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      O'tish bo'limi (Tab)
                    </label>
                    <select
                      value={notifTab}
                      onChange={(e) => setNotifTab(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none"
                    >
                      <option value="home">Bosh sahifa</option>
                      <option value="contests">Olimpiadalar</option>
                      <option value="shop">Do'kon & Bozor</option>
                      <option value="raqamli_ustoz">Raqamli Ustoz (O'yin)</option>
                      <option value="kitestgram">KitestGram (Chat)</option>
                      <option value="gameball">Kiteshot 3D</option>
                      <option value="courses">Video Kurslar</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Tashqi havola (ixtiyoriy YouTube yoki kanal)
                  </label>
                  <input
                    type="url"
                    value={notifLinkUrl}
                    onChange={(e) => setNotifLinkUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@FC_UZB-67b"
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none"
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={isBusyAction}
                    className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs flex items-center gap-2 shadow-lg shadow-sky-600/25 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>Haqiqiy Bildirishnomani Tarqatish</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Notification Live Card Preview */}
            <div className="lg:col-span-5 space-y-4">
              <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">
                  👁️ Foydalanuvchi Ekranida Ko'rinishi (Preview):
                </div>

                <div className="p-4 rounded-2xl bg-slate-950 border border-sky-500/40 space-y-2">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl">{notifIcon || '📢'}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-extrabold text-white flex items-center gap-2">
                        <span>{notifTitle || "Sarlavha bu yerda ko'rinadi"}</span>
                        <span className="w-2 h-2 rounded-full bg-rose-500 inline-block animate-ping"></span>
                      </div>
                      <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                        {notifText || "Bildirishnoma tavsifi matni bu yerda aks ettiriladi."}
                      </p>
                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-[10px] font-mono text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/30">
                          Bo'lim: {notifTab}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">Hozirgina</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400 space-y-1">
                  <div className="font-bold text-slate-300">ℹ️ Qanday ishlaydi:</div>
                  <p>1. Bildirishnoma bazaga doimiy saqlanadi (hech qachon o'chib ketmaydi).</p>
                  <p>2. Har bir foydalanuvchining shaxsiy "O'qilgan" holati qayd qilinadi.</p>
                  <p>3. WebSocket orqali onlayn turgan foydalanuvchilarga bir zumda yetkaziladi.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: RAQAMLI USTOZ & KOD O'YINI NAZORATI                           */}
      {/* ===================================================================== */}
      {activeSection === 'digital_game' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-gradient-to-r from-orange-950/40 via-slate-900 to-amber-950/40 border-2 border-orange-500/50 space-y-4 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-500/20 text-orange-300 text-xs font-black uppercase tracking-wider mb-1">
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Google Ilhomlantirgan Raqamli Ta'lim</span>
                </div>
                <h2 className="text-xl font-extrabold text-white">
                  🧑‍🏫 Raqamli Ustoz — Interaktiv Kod va Vazifalar Nazorati
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  5 ta interaktiv mentor bosqichi, Python kod poligonlari, savollar va ball mukofotlarini monitoring qilish.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
                  🟢 5 ta Bosqich Faol
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-950 border border-orange-500/30 space-y-2">
                <div className="flex items-center gap-2 text-orange-400 font-extrabold text-sm">
                  <span>🧑‍🏫 1. Azizbek Ustoz</span>
                  <span className="text-[10px] bg-orange-500/20 px-2 py-0.5 rounded text-orange-200">Algoritm</span>
                </div>
                <p className="text-xs text-slate-300">
                  O'zgaruvchilar, arifmetik ifodalar va xotira boshqaruvi.
                </p>
                <div className="text-xs font-mono text-amber-300">
                  🎁 Mukofot: +25 Ball · +15 Coins · +1 ⭐
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-sky-500/30 space-y-2">
                <div className="flex items-center gap-2 text-sky-400 font-extrabold text-sm">
                  <span>👩‍💻 2. Malika Ustoz</span>
                  <span className="text-[10px] bg-sky-500/20 px-2 py-0.5 rounded text-sky-200">Python</span>
                </div>
                <p className="text-xs text-slate-300">
                  Shart operatorlari (if/else), boolean mantiq va tarmoqlanish.
                </p>
                <div className="text-xs font-mono text-amber-300">
                  🎁 Mukofot: +30 Ball · +20 Coins · +1 ⭐
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-purple-500/30 space-y-2">
                <div className="flex items-center gap-2 text-purple-400 font-extrabold text-sm">
                  <span>🤖 3. KitestAI Pro</span>
                  <span className="text-[10px] bg-purple-500/20 px-2 py-0.5 rounded text-purple-200">AI Prompt</span>
                </div>
                <p className="text-xs text-slate-300">
                  Prompt engineering, sun'iy intellektga aniq vazifa berish san'ati.
                </p>
                <div className="text-xs font-mono text-amber-300">
                  🎁 Mukofot: +40 Ball · +25 Coins · +2 ⭐
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-2">
                <div className="flex items-center gap-2 text-emerald-400 font-extrabold text-sm">
                  <span>🛡️ 4. Jasur Ustoz</span>
                  <span className="text-[10px] bg-emerald-500/20 px-2 py-0.5 rounded text-emerald-200">Kiberxavfsizlik</span>
                </div>
                <p className="text-xs text-slate-300">
                  Kuchli parollar, hashing, ikki bosqichli autentifikatsiya (2FA).
                </p>
                <div className="text-xs font-mono text-amber-300">
                  🎁 Mukofot: +50 Ball · +30 Coins · +2 ⭐
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-rose-500/30 space-y-2">
                <div className="flex items-center gap-2 text-rose-400 font-extrabold text-sm">
                  <span>⚔️ 5. Respublika Duellari</span>
                  <span className="text-[10px] bg-rose-500/20 px-2 py-0.5 rounded text-rose-200">Final</span>
                </div>
                <p className="text-xs text-slate-300">
                  Olimpiada murakkablik darajasi (Big-O, binary search, dinamik dasturlash).
                </p>
                <div className="text-xs font-mono text-amber-300">
                  🎁 Mukofot: +100 Ball · +60 Coins · +5 ⭐
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-pink-500/30 space-y-2">
                <div className="flex items-center gap-2 text-pink-400 font-extrabold text-sm">
                  <span>🎮 Kiteshot 3D Portal</span>
                  <span className="text-[10px] bg-pink-500/20 px-2 py-0.5 rounded text-pink-200">O'yin</span>
                </div>
                <p className="text-xs text-slate-300">
                  Ball to'lab kirish portali. G'olibga +3 ball, boshqa o'rinlarga +1 ball taqsimlanadi.
                </p>
                <div className="text-xs font-mono text-emerald-300">
                  🟢 3D Muhit To'liq Faol
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION: MEDIA & VIDEO MANAGEMENT ("video va rasmlarni almashtirish") */}
      {/* ========================================================= */}
      {activeSection === 'media_management' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveMediaConfig}
            className="p-6 sm:p-8 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-rose-950/40 border-2 border-rose-500/50 space-y-6 shadow-2xl"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-black uppercase tracking-wider mb-2">
                  <Video className="w-3.5 h-3.5" />
                  <span>🎬 PLATFORMA MEDIA VA BRENDING BOSHQARUVI</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  Video va Rasmlarni Real-Vaqtda Almashtirish
                </h2>
                <p className="text-xs text-slate-300 mt-1 max-w-2xl">
                  Bosh sahifadagi kirish videosi, brending bannerlari, platforma emblemasi va YouTube havolasini ushbu joydan to'g'ridan-to'g'ri o'zgartiring.
                </p>
              </div>

              <button
                type="submit"
                disabled={isSavingMedia}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-rose-600 via-pink-600 to-indigo-600 hover:from-rose-500 hover:to-indigo-500 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-rose-600/30 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingMedia ? 'Saqlanmoqda...' : '💾 Barcha Media O‘zgarishlarni Saqlash'}</span>
              </button>
            </div>

            {mediaSaveStatus && (
              <div className="p-4 rounded-xl bg-emerald-950/80 border border-emerald-500/60 text-xs font-bold text-emerald-200 flex items-center justify-between">
                <span>{mediaSaveStatus}</span>
                <button
                  type="button"
                  onClick={() => setMediaSaveStatus(null)}
                  className="text-emerald-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Card 1: Entrance Video URL */}
              <div className="p-5 rounded-2xl bg-slate-950 border border-rose-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-rose-300 font-extrabold text-sm">
                    <Video className="w-4 h-4" />
                    <span>1. Bosh Kirish Videosi (YouTube / MP4)</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                    Live Stream / Dars
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Video Havolasi (URL)
                  </label>
                  <input
                    type="url"
                    value={adminEntranceVideoUrl}
                    onChange={(e) => setAdminEntranceVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-rose-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAdminEntranceVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-slate-300 cursor-pointer"
                  >
                    Demo Video
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminEntranceVideoUrl('https://www.youtube.com/@FC_UZB-67b')}
                    className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/30 text-[10px] font-mono text-rose-300 cursor-pointer"
                  >
                    @FC_UZB-67b Rasmiy
                  </button>
                </div>

                <div className="rounded-xl overflow-hidden bg-slate-900 border border-slate-800 p-2 text-center text-xs text-slate-400 aspect-video flex items-center justify-center">
                  {adminEntranceVideoUrl ? (
                    <div className="w-full h-full flex flex-col items-center justify-center text-rose-400 space-y-1">
                      <Play className="w-8 h-8 fill-rose-500/20 text-rose-400" />
                      <span className="text-[11px] font-mono text-slate-300 truncate max-w-xs px-2">
                        {adminEntranceVideoUrl}
                      </span>
                    </div>
                  ) : (
                    <span>Video havolasi kiritilmagan</span>
                  )}
                </div>
              </div>

              {/* Card 2: Banner Image URL */}
              <div className="p-5 rounded-2xl bg-slate-950 border border-sky-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sky-300 font-extrabold text-sm">
                    <Sparkles className="w-4 h-4" />
                    <span>2. Bosh Sahifa Asosiy Banner Rasmi</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                    Olimpiada / CHSB
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Banner Rasm Havolasi (URL yoki Local Path)
                  </label>
                  <input
                    type="text"
                    value={adminBannerImageUrl}
                    onChange={(e) => setAdminBannerImageUrl(e.target.value)}
                    placeholder="/assets/aistudio/Document_18_1_d651c584.jpg"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAdminBannerImageUrl('/assets/aistudio/Document_18_1_d651c584.jpg')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-sky-300 cursor-pointer"
                  >
                    1-Hujjat (Qo'lyozma)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminBannerImageUrl('/assets/aistudio/Document_18_2_0b71b289.jpg')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-sky-300 cursor-pointer"
                  >
                    2-Hujjat (Sxema)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdminBannerImageUrl('/assets/aistudio/Document_18_3_2dc70583.jpg')}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-sky-300 cursor-pointer"
                  >
                    3-Hujjat (Quiz/IDE)
                  </button>
                </div>

                <div className="rounded-xl overflow-hidden bg-slate-900 border border-slate-800 h-40 flex items-center justify-center p-2">
                  {adminBannerImageUrl ? (
                    <img
                      src={adminBannerImageUrl}
                      alt="Banner Preview"
                      className="max-h-full max-w-full rounded-lg object-contain shadow-md"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <span className="text-xs text-slate-500">Rasm tanlanmagan</span>
                  )}
                </div>
              </div>

              {/* Card 3: Branding Emblem / Logo */}
              <div className="p-5 rounded-2xl bg-slate-950 border border-amber-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-300 font-extrabold text-sm">
                    <Crown className="w-4 h-4" />
                    <span>3. Platforma Brend Emblemasi / Logotipi</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                    PNG / SVG / URL
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Logotip URL (Bo'sh qoldirilsa asl KIDTEST logotipi ishlatiladi)
                  </label>
                  <input
                    type="text"
                    value={adminBrandingLogoUrl}
                    onChange={(e) => setAdminBrandingLogoUrl(e.target.value)}
                    placeholder="https://... yoki bo'sh"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="flex items-center gap-4 pt-2">
                  <div className="w-16 h-16 rounded-2xl bg-slate-900 border-2 border-amber-400 flex items-center justify-center p-2 shadow-lg shrink-0">
                    <img
                      src={adminBrandingLogoUrl || KIDTEST_LOGO_DATA_URL}
                      alt="Logo Preview"
                      className="w-full h-full object-contain rounded-xl"
                    />
                  </div>
                  <div className="text-xs text-slate-300 leading-relaxed">
                    Ushbu logo barcha sahifalarda, baraban markazida va sertifikatlarda namoyon bo'ladi.
                  </div>
                </div>
              </div>

              {/* Card 4: Official YouTube Channel */}
              <div className="p-5 rounded-2xl bg-slate-950 border border-rose-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-rose-400 font-extrabold text-sm">
                    <Youtube className="w-4 h-4" />
                    <span>4. Rasmiy YouTube Kanali Havolasi</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                    @FC_UZB-67b
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    YouTube Kanal Havolasi
                  </label>
                  <input
                    type="url"
                    value={adminYoutubeChannelUrl}
                    onChange={(e) => setAdminYoutubeChannelUrl(e.target.value)}
                    placeholder="https://www.youtube.com/@FC_UZB-67b"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-rose-400"
                  />
                </div>

                <div className="pt-2">
                  <a
                    href={adminYoutubeChannelUrl || OFFICIAL_YOUTUBE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/40 text-xs font-bold text-rose-200 transition-all"
                  >
                    <Youtube className="w-4 h-4 text-rose-400" />
                    <span>Kanalni Ochish va Tekshirish</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          </form>

          {/* Media Gallery / Elementlar Ro'yxati */}
          <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Video className="w-5 h-5 text-rose-400" />
                  <span>Yuklangan Video va Rasmlar Ro'yxati ({mediaItems.length})</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Admin paneldan video va rasmlarni almashtirish, qo'shish va o'chirish imkoniyati
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingMediaId(null);
                  setMediaFormTitle('');
                  setMediaFormType('video');
                  setMediaFormUrl('');
                  setMediaFormCategory('Darslar');
                  setMediaFormDesc('');
                  setIsAddMediaModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-rose-500/20 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>➕ Yangi Video yoki Rasm Qo'shish</span>
              </button>
            </div>

            {mediaItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Hozircha qo'shimcha media elementlari mavjud emas. Yuqoridagi tugma orqali yangi video yoki rasm qo'shishingiz mumkin.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {mediaItems.map((item, idx) => (
                  <div
                    key={`adm_media_${item.id || 'm'}_${idx}`}
                    className="rounded-xl bg-slate-950 border border-slate-800 hover:border-rose-500/40 p-4 space-y-3 transition-all flex flex-col justify-between"
                  >
                    <div className="space-y-2.5">
                      <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center">
                        {item.type === 'video' ? (
                          <div className="flex flex-col items-center justify-center text-rose-400 gap-1.5 p-2 text-center">
                            <Play className="w-8 h-8 fill-rose-500/20 text-rose-400" />
                            <span className="text-[10px] font-mono text-slate-400 truncate max-w-full px-2">
                              {item.url}
                            </span>
                          </div>
                        ) : (
                          <img
                            src={item.url}
                            alt={item.title}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        )}
                        <span
                          className={`absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded shadow ${
                            item.type === 'video'
                              ? 'bg-rose-600 text-white'
                              : 'bg-sky-600 text-white'
                          }`}
                        >
                          {item.type === 'video' ? '🎬 Video' : '🖼️ Rasm'}
                        </span>
                        <span className="absolute bottom-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950/80 text-amber-300 border border-amber-500/30">
                          🏷️ {item.category}
                        </span>
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-white line-clamp-1">{item.title}</h4>
                        {item.description && (
                          <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] text-sky-400 hover:text-sky-300 font-medium inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Ko'rish</span>
                      </a>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditMedia(item)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Almashtirish</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMediaItem(item.id)}
                          className="p-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900 text-rose-300 text-xs cursor-pointer"
                          title="O'chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* SECTION: TASHQI HAVOLALAR & INTEGRATSIYALAR               */}
      {/* ========================================================= */}
      {activeSection === 'external_links' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveExternalLinks}
            className="p-6 sm:p-8 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/40 border-2 border-sky-500/50 space-y-6 shadow-2xl"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/20 border border-sky-500/40 text-sky-300 text-xs font-black uppercase tracking-wider mb-2">
                  <Send className="w-3.5 h-3.5 text-sky-400" />
                  <span>⚡ TASHQI HAVOLALAR VA INTEGRATSIYALAR BOSHQARUVI</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  Telegram, Raqamli Ustoz, IDE va Ijtimoiy Tarmoq Havolalari
                </h2>
                <p className="text-xs text-slate-300 mt-1 max-w-2xl">
                  Foydalanuvchilar yuqori paneldagi [KitestGram], [Raqamli Ustoz] va menyudagi [Kod Yozish] tugmalarini bosganda ochiladigan manzillarni ushbu joydan kiriting va saqlang.
                </p>
              </div>

              <button
                type="submit"
                disabled={isSavingExtLinks}
                className="py-2.5 px-6 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-600 to-purple-600 hover:from-sky-400 hover:to-indigo-500 text-white font-extrabold text-xs shadow-lg shadow-sky-500/25 flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSavingExtLinks ? 'Saqlanmoqda...' : '💾 Havolalarni Saqlash (Cloud)'}</span>
              </button>
            </div>

            {extLinksMsg && (
              <div className="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-500 text-xs text-emerald-200 font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{extLinksMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* 1. Telegram / KitestGram URL */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-sky-300 flex items-center gap-2">
                    <Send className="w-4 h-4 text-sky-400" />
                    <span>✈️ KitestGram / Telegram Havolasi</span>
                  </label>
                  {extKitestGramUrl && (
                    <a
                      href={extKitestGramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-sky-400 hover:underline flex items-center gap-1"
                    >
                      <span>Tekshirish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={extKitestGramUrl}
                  onChange={(e) => setExtKitestGramUrl(e.target.value)}
                  placeholder="https://t.me/kitest_uz"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Yuqori paneldagi <b>[KitestGram]</b> tugmasi bosilganda ochiladi (Standart: <code>https://t.me/kitestai</code>).
                </p>
              </div>

              {/* 1.5. Telegram Bot (KitestBot) */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-cyan-300 flex items-center gap-2">
                    <KitestAiEmblemMark size={18} />
                    <span>🤖 KitestBot / Telegram Bot Havolasi</span>
                  </label>
                  {extKitestBotUrl && (
                    <a
                      href={extKitestBotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-cyan-400 hover:underline flex items-center gap-1"
                    >
                      <span>Tekshirish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={extKitestBotUrl}
                  onChange={(e) => setExtKitestBotUrl(e.target.value)}
                  placeholder="https://t.me/kitest"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Bosh sahifadagi <b>[🤖 Kitestbot]</b> tugmasi bosilganda Telegram bot ochiladi (Standart: <code>https://t.me/kitest</code>).
                </p>
              </div>

              {/* 1.6. Sun'iy Intellekt (AI) Havolasi */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-purple-300 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-purple-400" />
                    <span>✨ Sun'iy Intellekt (AI) Tashqi Havolasi (Ixtiyoriy)</span>
                  </label>
                  {extAiAssistantUrl && (
                    <a
                      href={extAiAssistantUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-purple-400 hover:underline flex items-center gap-1"
                    >
                      <span>Tekshirish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={extAiAssistantUrl}
                  onChange={(e) => setExtAiAssistantUrl(e.target.value)}
                  placeholder="Bo'sh qoldirilsa platformaning ichki Gemini AI tizimi ishlaydi"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-400 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Bo'sh qoldirilsa platformadagi rasmiy Gemini AI ochiladi; havola kiritilsa o'sha manzilga yo'naltiradi.
                </p>
              </div>

              {/* 2. Raqamli Ustoz URL */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-indigo-300 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-indigo-400" />
                    <span>🎓 Raqamli Ustoz Havolasi (Google / Web)</span>
                  </label>
                  {extRaqamliUstozUrl && (
                    <a
                      href={extRaqamliUstozUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-indigo-400 hover:underline flex items-center gap-1"
                    >
                      <span>Tekshirish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={extRaqamliUstozUrl}
                  onChange={(e) => setExtRaqamliUstozUrl(e.target.value)}
                  placeholder="https://raqamliustoz.uz yoki Google Sites manzili"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-indigo-400 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Yuqori paneldagi <b>[Raqamli Ustoz]</b> tugmasi bosilganda ochiladigan veb yoki Google Sites manzili.
                </p>
              </div>

              {/* 3. Kod Yozish & IDE URL */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-cyan-300 flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-cyan-400" />
                    <span>💻 Kod Yozish & IDE Tashqi Havolasi (Ixtiyoriy)</span>
                  </label>
                  {extKodYozishUrl && (
                    <a
                      href={extKodYozishUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-cyan-400 hover:underline flex items-center gap-1"
                    >
                      <span>Tekshirish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={extKodYozishUrl}
                  onChange={(e) => setExtKodYozishUrl(e.target.value)}
                  placeholder="Masalan: https://colab.research.google.com yoki https://replit.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Bo'sh qoldirilsa platformaning ichki Code Studio muhiti ochiladi; havola kiritilsa o'sha tashqi IDE ga yo'naltiradi.
                </p>
              </div>

              {/* 4. YouTube Rasmiy Kanal */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-rose-300 flex items-center gap-2">
                    <Youtube className="w-4 h-4 text-rose-500" />
                    <span>▶️ YouTube Rasmiy Kanal Havolasi</span>
                  </label>
                  {extYoutubeUrl && (
                    <a
                      href={extYoutubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-rose-400 hover:underline flex items-center gap-1"
                    >
                      <span>Tekshirish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={extYoutubeUrl}
                  onChange={(e) => setExtYoutubeUrl(e.target.value)}
                  placeholder="https://youtube.com/@kitest_uz"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-400 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Platformaning pastki footer qismidagi YouTube havolasi.
                </p>
              </div>

              {/* 5. GitHub Repozitoriy */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 md:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-purple-300 flex items-center gap-2">
                    <ExternalLink className="w-4 h-4 text-purple-400" />
                    <span>🐙 GitHub Loyiha Havolasi</span>
                  </label>
                  {extGithubUrl && (
                    <a
                      href={extGithubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-purple-400 hover:underline flex items-center gap-1"
                    >
                      <span>Tekshirish</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={extGithubUrl}
                  onChange={(e) => setExtGithubUrl(e.target.value)}
                  placeholder="https://github.com/kitest-platform"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-400 font-mono"
                />
                <p className="text-[10px] text-slate-400">
                  Platformaning pastki footer qismidagi GitHub havolasi.
                </p>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ========================================== */}
      {/* SECTION 2: SERTIFIKAT JOYLASH & 100% MARKAZ */}
      {/* ========================================== */}
      {activeSection === 'certificates' && (
        <div className="space-y-8">
          {/* 1. ADMIN STORE CERTIFICATE UPLOAD ("admin da ham boladi sertificat joylash unda ballni jozadi va sertificat yuklaydi") */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5">
              <form
                onSubmit={handleUploadStoreCertificate}
                className="p-6 rounded-2xl bg-gradient-to-b from-amber-950/35 to-slate-900 border-2 border-amber-500/60 space-y-4 shadow-xl"
              >
                <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
                  <Upload className="w-5 h-5 text-amber-400" />
                  <div>
                    <h2 className="text-base font-black text-white">
                      Sertifikat Joylash (Ball Yozish va Rasm Yuklash)
                    </h2>
                    <p className="text-xs text-slate-300">
                      Ball narxini yozing va sertifikatni yuklang — foydalanuvchi o'sha ballga yetganda maxsus video chiqib sotib oladi!
                    </p>
                  </div>
                </div>

                {storeCertStatus && (
                  <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/50 text-xs text-emerald-200 font-bold">
                    {storeCertStatus}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1">
                    Sertifikat Nomi *
                  </label>
                  <input
                    type="text"
                    required
                    value={storeCertTitle}
                    onChange={(e) => setStoreCertTitle(e.target.value)}
                    placeholder="Masalan: KidTest Oltin Olimpiada Sertifikati"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-amber-300 mb-1">
                      ⚡ Kerakli Ball Miqdori *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={storeCertRequiredPoints}
                      onChange={(e) =>
                        setStoreCertRequiredPoints(Number(e.target.value))
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-amber-500/60 text-sm font-mono font-black text-amber-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Fan yo'nalishi
                    </label>
                    <input
                      type="text"
                      value={storeCertSubject}
                      onChange={(e) => setStoreCertSubject(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Qisqacha Tavsif
                  </label>
                  <input
                    type="text"
                    value={storeCertDesc}
                    onChange={(e) => setStoreCertDesc(e.target.value)}
                    placeholder="Foydalanuvchi ushbu ballga yetganda..."
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                  />
                </div>

                {/* Upload Certificate File */}
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">
                      📄 Sertifikat Rasmini Yuklash:
                    </span>
                    <input
                      ref={storeCertFileRef}
                      type="file"
                      accept="image/*"
                      onChange={handleStoreCertImageFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => storeCertFileRef.current?.click()}
                      className="py-1.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Rasm Tanlash</span>
                    </button>
                  </div>

                  {storeCertImageUrl && (
                    <div className="flex items-center gap-3 pt-1">
                      <img
                        src={storeCertImageUrl}
                        alt="Cert"
                        className="w-20 h-14 object-cover rounded border border-amber-400"
                      />
                      <span className="text-xs text-emerald-400 font-bold">
                        ✅ Sertifikat rasmi tayyor!
                      </span>
                    </div>
                  )}

                  <input
                    type="text"
                    value={
                      storeCertImageUrl.startsWith('data:')
                        ? ''
                        : storeCertImageUrl
                    }
                    onChange={(e) => setStoreCertImageUrl(e.target.value)}
                    placeholder="Yoki sertifikat rasm URL manzilini kiriting..."
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isBusyAction}
                  className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    🎓 Sertifikatni va Ballni Tizimga Joylash
                  </span>
                </button>
              </form>
            </div>

            {/* List of Uploaded Store Certificates */}
            <div className="lg:col-span-7">
              <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Award className="w-5 h-5 text-amber-400" />
                      <span>
                        Ball Bilan Sotib Olinadigan Sertifikatlar ({storeCertificates.length})
                      </span>
                    </h2>
                    <p className="text-xs text-slate-400">
                      Foydalanuvchilar ushbu ballarga yetganda maxsus taqdimot videosi bilan sotib olishadi
                    </p>
                  </div>
                  {onOpenCertificatesStore && (
                    <button
                      type="button"
                      onClick={onOpenCertificatesStore}
                      className="py-2 px-3.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 text-xs font-extrabold"
                    >
                      Do'konni Ko'rish
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[430px] overflow-y-auto pr-1">
                  {storeCertificates.map((sc, idx) => (
                    <div
                      key={`adm_sc_${sc.id || 'sc'}_${idx}`}
                      className="p-4 rounded-xl bg-slate-950 border border-amber-500/40 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={sc.imageUrl || KIDTEST_LOGO_DATA_URL}
                          alt={sc.title}
                          className="w-14 h-14 rounded-lg object-cover border border-amber-400 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-mono font-black text-[10px]">
                            ⚡ {sc.requiredPoints} BALL
                          </span>
                          <h4 className="text-xs font-extrabold text-white mt-1 line-clamp-2">
                            {sc.title}
                          </h4>
                          <div className="text-[11px] text-sky-400">
                            {sc.subject}
                          </div>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleDeleteStoreCertificate(sc.id)}
                          className="py-1 px-2.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 text-[11px] font-bold flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>O'chirish</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Issue Custom Honorary / 100% Certificate */}
            <div className="lg:col-span-5">
              <form
                onSubmit={handleIssueCustomCertificate}
                className="p-6 rounded-2xl bg-slate-900/90 border border-amber-500/40 space-y-4 shadow-xl"
              >
                <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
                  <Award className="w-5 h-5 text-amber-400" />
                  <div>
                    <h2 className="text-base font-extrabold text-white">
                      Maxsus 100% Sertifikat Taqdim Etish
                    </h2>
                    <p className="text-xs text-slate-400">
                      Istalgan ishtirokchiga Admin nomidan rasmiy PNG sertifikat chiqarish
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Ishtirokchini tanlang
                  </label>
                  <select
                    value={certRecipientId}
                    onChange={(e) => setCertRecipientId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  >
                    {users.map((u, uIdx) => (
                      <option key={`cert_u_${u.id}_${uIdx}`} value={u.id} className="bg-slate-900">
                        {u.name} (@{u.username}) — {u.totalScore} ball
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Sertifikat / Musobaqa Nomi
                  </label>
                  <input
                    type="text"
                    required
                    value={certTitle}
                    onChange={(e) => setCertTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Fan yo'nalishi
                  </label>
                  <input
                    type="text"
                    required
                    value={certSubject}
                    onChange={(e) => setCertSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Berilgan Ball (100%)
                    </label>
                    <input
                      type="number"
                      value={certPoints}
                      onChange={(e) => setCertPoints(Number(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-amber-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Savollar Soni
                    </label>
                    <input
                      type="number"
                      value={certQuestions}
                      onChange={(e) => setCertQuestions(Number(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-emerald-300"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20"
                >
                  <GraduationCap className="w-4 h-4" />
                  <span>🎓 Sertifikat Yaratish va Yuklab Olish</span>
                </button>
              </form>
            </div>

            {/* List of all 100% Test Submissions */}
            <div className="lg:col-span-7 space-y-4">
              <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Award className="w-5 h-5 text-amber-400" />
                    <span>
                      Testlarni 100% Yechgan Ishtirokchilar ({perfectSubmissions.length})
                    </span>
                  </h2>
                </div>

                {perfectSubmissions.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Hozircha 100% yechilgan test natijalari mavjud emas. Chap tarafdagi shakl orqali istalgan ishtirokchiga sertifikat yaratishingiz mumkin.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                    {perfectSubmissions.map((sub, idx) => {
                      const owner = users.find((u) => u.id === sub.userId);
                      return (
                        <div
                          key={`adm_perf_sub_${sub.id || 's'}_${idx}`}
                          className="p-4 rounded-xl bg-slate-950 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-extrabold text-white">
                                {sub.userName}
                              </span>
                              <span className="text-xs font-mono text-slate-400">
                                @{sub.username}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                                🎓 100%
                              </span>
                            </div>
                            <div className="text-xs text-sky-400 font-semibold mt-0.5">
                              #{sub.testId}. {sub.testTitle} ({sub.subject})
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                              ✅ {sub.correctCount}/{sub.totalQuestions} to'g'ri · ⚡ +{sub.earnedPoints} ball
                            </div>
                          </div>

                          {onOpenCertificate && (
                            <button
                              onClick={() =>
                                onOpenCertificate({
                                  serialNumber: `KT-${sub.id
                                    .replace(/[^A-Z0-9]/gi, '')
                                    .slice(-6)
                                    .toUpperCase()}`,
                                  recipientName: sub.userName,
                                  recipientUsername: sub.username,
                                  region: owner?.region,
                                  district: owner?.district,
                                  institution: owner?.institution,
                                  testId: sub.testId,
                                  testTitle: sub.testTitle,
                                  subject: sub.subject,
                                  earnedPoints: sub.earnedPoints,
                                  maxPoints: sub.maxPoints,
                                  percentage: 100,
                                  grade: sub.grade || "5 (A'lo)",
                                  issuedAt: sub.submittedAt,
                                })
                              }
                              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0"
                            >
                              <Award className="w-3.5 h-3.5" />
                              <span>Sertifikatni Ochish</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* SECTION 3: ADD & MANAGE TEST CREATORS      */}
      {/* ========================================== */}
      {activeSection === 'creators' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5">
            <form
              onSubmit={handleAddCreator}
              className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4"
            >
              <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
                <UserPlus className="w-5 h-5 text-emerald-400" />
                <div>
                  <h2 className="text-base font-bold text-white">
                    Yangi Test Yaratuvchi Qo'shish
                  </h2>
                  <p className="text-xs text-slate-400">
                    Ustoz yoki ekspertga test yaratish huquqini berish
                  </p>
                </div>
              </div>

              {creatorStatus && (
                <div
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                    creatorStatus.type === 'success'
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {creatorStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <span>{creatorStatus.text}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Ism va Familiya *
                </label>
                <input
                  type="text"
                  required
                  value={creatorName}
                  onChange={(e) => setCreatorName(e.target.value)}
                  placeholder="Masalan: Sardor Alimov"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Username (Login) *
                </label>
                <input
                  type="text"
                  required
                  value={creatorUsername}
                  onChange={(e) => setCreatorUsername(e.target.value)}
                  placeholder="sardor_ustoz"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Email manzili *
                </label>
                <input
                  type="email"
                  required
                  value={creatorEmail}
                  onChange={(e) => setCreatorEmail(e.target.value)}
                  placeholder="ustoz@kitest.uz"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Kirish Paroli *
                </label>
                <input
                  type="text"
                  required
                  value={creatorPassword}
                  onChange={(e) => setCreatorPassword(e.target.value)}
                  placeholder="Kamida 4 ta belgi"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Mutaxassisligi / Izoh
                </label>
                <input
                  type="text"
                  value={creatorBio}
                  onChange={(e) => setCreatorBio(e.target.value)}
                  placeholder="Matematika va Fizika fani o'qituvchisi"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingCreator}
                className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-bold text-white transition-colors"
              >
                {isSubmittingCreator
                  ? "Qo'shilmoqda..."
                  : "Test Yaratuvchi Qo'shish"}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                <h2 className="text-base font-bold text-white">
                  Faol Test Yaratuvchilar ({creatorsList.length})
                </h2>
              </div>

              <div className="space-y-3">
                {creatorsList.map((creator, idx) => {
                  const isMainAdmin =
                    (creator.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
                  return (
                    <div
                      key={`adm_creator_${creator.id || 'cr'}_${idx}`}
                      className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm">
                            {creator.name}
                          </span>
                          <span className="text-xs font-mono text-slate-400">
                            @{creator.username}
                          </span>
                          {isMainAdmin ? (
                            <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[11px] font-black">
                              👑 Bosh Admin
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[11px] font-semibold">
                              ✨ Test Yaratuvchi
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 font-mono">
                          {creator.email}
                        </div>
                        {creator.bio && (
                          <div className="text-xs text-slate-500">
                            {creator.bio}
                          </div>
                        )}
                      </div>

                      {!isMainAdmin && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleToggleUserRole(creator)}
                            className="py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-300"
                          >
                            Huquqni olish
                          </button>
                          <button
                            onClick={() => handleDeleteUser(creator.id)}
                            className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* SECTION 4: ALL USERS & FULL USER EDITING   */}
      {/* ========================================== */}
      {activeSection === 'users' && (
        <div className="space-y-6">
          {/* Top Create New User + Search Panel */}
          <div className="p-5 rounded-2xl border border-emerald-500/40 bg-slate-900/85 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2 flex-wrap">
                  <Users className="w-5 h-5 text-emerald-400" />
                  <span>👥 Foydalanuvchilarni Tahrirlash va Yangi Qo&apos;shish</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-mono text-emerald-300">
                    Jami: {mergedAdminUsers.length} ta
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchAdminUsers()}
                    disabled={adminUsersLoading}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-sky-300 cursor-pointer disabled:opacity-50"
                  >
                    {adminUsersLoading ? 'Yangilanmoqda...' : '↻ Yangilaş'}
                  </button>
                </h3>
                <p className="text-xs text-slate-400">
                  Istalgan foydalanuvchining ismi, @username, emaili, paroli, ballari, tangalari va huquqlarini tahrirlang va saqlang
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Ism, @username yoki email qidirish..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
              </div>
            </div>

            <form
              onSubmit={handleCreateNewUserByAdmin}
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end"
            >
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Ism va Familiya *
                </label>
                <input
                  type="text"
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Masalan: Jasur Karimov"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  @username
                </label>
                <input
                  type="text"
                  value={newUserUsername}
                  onChange={(e) => setNewUserUsername(e.target.value)}
                  placeholder="jasur_karimov"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-sky-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="jasur@gmail.com"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Parol
                </label>
                <input
                  type="text"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-amber-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Boshlang&apos;ich Ball
                </label>
                <input
                  type="number"
                  value={newUserScore}
                  onChange={(e) => setNewUserScore(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-xs font-mono text-emerald-300"
                />
              </div>
              <button
                type="submit"
                disabled={isBusyAction}
                className="py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 shadow-lg cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Qo&apos;shish &amp; Saqlash</span>
              </button>
            </form>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/90 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    <th className="py-3.5 px-4">Foydalanuvchi</th>
                    <th className="py-3.5 px-4">Email &amp; Hudud</th>
                    <th className="py-3.5 px-4">Roli va Parol</th>
                    <th className="py-3.5 px-4">⚡ Ball / 🪙 Tanga / ⭐ Yulduz</th>
                    <th className="py-3.5 px-4 text-right">Tahrirlash va Boshqaruv</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 text-sm">
                  {filteredUsers.map((u, uIdx) => {
                    const isMainAdmin =
                      (u.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
                    return (
                      <tr key={`full_u_${u.id}_${uIdx}`} className="hover:bg-slate-800/40">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-white">{u.name}</div>
                          <div className="text-xs text-slate-400 font-mono">
                            @{u.username}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-300">
                          <div className="font-mono">{u.email}</div>
                          {u.region && (
                            <div className="text-[11px] text-slate-400">
                              📍 {u.region}
                              {u.district ? `, ${u.district}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isMainAdmin ? (
                              <span className="px-2.5 py-0.5 rounded bg-amber-500 text-slate-950 text-xs font-black">
                                👑 Bosh Admin
                              </span>
                            ) : u.role === 'creator' ? (
                              <span className="px-2.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-semibold">
                                ✨ Test Yaratuvchi
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded bg-slate-800 text-slate-300 text-xs">
                                🎓 Ishtirokchi
                              </span>
                            )}
                            {u.emailVerified && (
                              <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-[11px] font-mono text-emerald-300">
                                ✓ Email Tasdiqlangan
                              </span>
                            )}
                            {u.twoFactorEnabled && (
                              <span className="px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
                                🔐 2FA Faol
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-300">
                          ⚡ {u.totalScore} ball · 🪙 {u.coins ?? 0} · ⭐ {u.stars ?? 0}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {onViewUserProfile && (
                              <button
                                type="button"
                                onClick={() => onViewUserProfile(u)}
                                className="py-1.5 px-3 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Profilni Ko&apos;rish</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleOpenEditUser(u)}
                              className="py-1.5 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>✏️ Tahrirlash (Edit)</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenAddScoreModal(u)}
                              className="py-1.5 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Zap className="w-3.5 h-3.5" />
                              <span>+Ball</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleGrantUserWheel(u.id, true)}
                              className="py-1.5 px-3 rounded-lg bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/50 text-purple-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <span>🎡 +3 Baraban</span>
                            </button>

                            {!isMainAdmin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                                title="Foydalanuvchini o'chirish"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* SECTION 5: MANAGE TESTS                    */}
      {/* ========================================== */}
      {activeSection === 'tests' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/90 text-[11px] font-mono uppercase tracking-wider text-slate-400">
                  <th className="py-3.5 px-4">ID</th>
                  <th className="py-3.5 px-4">Test Nomi</th>
                  <th className="py-3.5 px-4">Fan / Savollar</th>
                  <th className="py-3.5 px-4">Muallif</th>
                  <th className="py-3.5 px-4">Yechilgan</th>
                  <th className="py-3.5 px-4 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {tests.map((t, tIdx) => (
                  <tr key={`adm_test_row_${t.id}_${tIdx}`} className="hover:bg-slate-800/40">
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-400">
                      #{t.id}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-white">
                      {t.title}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-300">
                      {t.subject} · {t.questions.length} savol ({t.totalPoints}{' '}
                      ball)
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400">
                      {t.authorName}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-emerald-400">
                      {t.passedAttempts}/{t.totalAttempts}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEditTest(t)}
                          className="py-1.5 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-xs font-bold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Tahrirlash</span>
                        </button>
                        <button
                          onClick={() => handleDeleteTest(t.id)}
                          className="py-1.5 px-3 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/30 text-xs font-medium text-rose-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>O'chirish</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Edit Test Modal with prominent Save buttons */}
          {editingTest && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
              <form
                onSubmit={handleSaveEditedTest}
                className="w-full max-w-lg rounded-2xl bg-slate-900 border-2 border-amber-500/50 p-6 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-extrabold text-white">
                      ✏️ Testni Tahrirlash (#{editingTest.id})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Test nomi, fani, vaqti va qiyinchilik darajasini o'zgartirib saqlang
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isBusyAction}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white shadow-lg cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      <span>Saqlash</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingTest(null)}
                      className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Test Nomi *
                  </label>
                  <input
                    type="text"
                    required
                    value={editTestTitle}
                    onChange={(e) => setEditTestTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Fan / Yo'nalish
                    </label>
                    <input
                      type="text"
                      value={editTestSubject}
                      onChange={(e) => setEditTestSubject(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Vaqt (daqiqa)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={editTestDuration}
                      onChange={(e) => setEditTestDuration(Number(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Tavsif
                  </label>
                  <input
                    type="text"
                    value={editTestDesc}
                    onChange={(e) => setEditTestDesc(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingTest(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={isBusyAction}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white shadow-lg cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Saqlash</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* ========================================== */}
      {/* SECTION 6: CONTESTS & CHAT BROADCAST       */}
      {/* ========================================== */}
      {activeSection === 'contests' && (
        <div className="space-y-8">
          {/* Admin Broadcast to Online Chat */}
          <form
            onSubmit={handleSendAdminBroadcast}
            className="p-6 rounded-2xl bg-gradient-to-r from-amber-950/40 via-slate-900 to-slate-900 border border-amber-500/40 space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Megaphone className="w-5 h-5 text-amber-400" />
                <div>
                  <h2 className="text-base font-extrabold text-white">
                    👑 Onlayn Chatga Rasmiy Admin E'lon Yuborish
                  </h2>
                  <p className="text-xs text-slate-400">
                    Xabaringiz barcha ishtirokchilarga oltin BOSH ADMIN nishoni va e'lon banneri bilan ko'rsatiladi.
                  </p>
                </div>
              </div>
            </div>

            {broadcastStatus && (
              <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200">
                {broadcastStatus}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Kanal (Xona)
                </label>
                <select
                  value={broadcastRoom}
                  onChange={(e) => setBroadcastRoom(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="global">Umumiy Muloqot</option>
                  <option value="chsb">CHSB va Olimpiada</option>
                  <option value="math">Matematika va Fizika</option>
                  <option value="it">Informatika va Dasturlash</option>
                </select>
              </div>
              <div className="sm:col-span-3 flex items-end gap-2">
                <input
                  type="text"
                  value={broadcastText}
                  onChange={(e) => setBroadcastText(e.target.value)}
                  placeholder="Masalan: Diqqat! Bugun soat 19:00 da Respublika CHSB Olimpiadasi boshlanadi!"
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-amber-500/40 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={isBusyAction || !broadcastText.trim()}
                  className="py-2.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>E'lon Yuborish</span>
                </button>
              </div>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5">
              <form
                onSubmit={handleCreateContest}
                className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4"
              >
                <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
                  <Trophy className="w-5 h-5 text-amber-400" />
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Yangi Olimpiada / Musobaqa Yaratish
                    </h2>
                    <p className="text-xs text-slate-400">
                      Testlarni birlashtirib rasmiy musobaqa e'lon qilish
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Olimpiada Nomi *
                  </label>
                  <input
                    type="text"
                    required
                    value={contestTitle}
                    onChange={(e) => setContestTitle(e.target.value)}
                    placeholder="KITEST Respublika Fan Olimpiadasi #4"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Qisqacha Tavsif
                  </label>
                  <input
                    type="text"
                    value={contestSubtitle}
                    onChange={(e) => setContestSubtitle(e.target.value)}
                    placeholder="Barcha fanlardan saralash bosqichi"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Boshlanish Vaqti
                    </label>
                    <input
                      type="text"
                      value={contestStartsAt}
                      onChange={(e) => setContestStartsAt(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Davomiyligi (daqiqa)
                    </label>
                    <input
                      type="number"
                      min={10}
                      max={300}
                      value={contestDuration}
                      onChange={(e) => setContestDuration(Number(e.target.value))}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Holati
                  </label>
                  <select
                    value={contestStatus}
                    onChange={(e) => setContestStatus(e.target.value as any)}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                  >
                    <option value="Running">Hozir davom etmoqda (Running)</option>
                    <option value="Upcoming">Kutilmoqda (Upcoming)</option>
                    <option value="Finished">Yakunlangan (Finished)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Olimpiadaga biriktirilgan testlar ({selectedTestIds.length}{' '}
                    ta tanlandi)
                  </label>
                  <div className="max-h-40 overflow-y-auto space-y-1.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                    {tests.map((t, tIdx) => {
                      const checked = selectedTestIds.includes(t.id);
                      return (
                        <label
                          key={`contest_t_${t.id}_${tIdx}`}
                          className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer hover:text-white py-1"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTestSelection(t.id)}
                            className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                          />
                          <span>
                            #{t.id}. {t.title} ({t.subject})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingContest}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-sm font-bold text-white transition-colors"
                >
                  {isSubmittingContest
                    ? 'Saqlanmoqda...'
                    : "Olimpiadani E'lon Qilish"}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {contests.map((c, idx) => (
                <div
                  key={`adm_contest_${c.id || 'c'}_${idx}`}
                  className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[11px] font-mono px-2 py-0.5 rounded font-semibold ${
                          c.status === 'Active'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : c.status === 'Upcoming'
                            ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {c.status}
                      </span>
                      <h3 className="text-base font-bold text-white">
                        {c.title}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-400">{c.description}</p>
                    <div className="flex items-center gap-4 text-xs text-slate-500 font-mono">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(c.startTime).toLocaleDateString('uz-UZ')}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {c.durationMinutes} daqiqa
                      </span>
                      <span>{c.testIds.length} ta test</span>
                    </div>
                  </div>

                  <button
                    onClick={() => handleDeleteContest(c.id)}
                    className="py-1.5 px-3 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/30 text-xs font-medium text-rose-200 inline-flex items-center gap-1.5 self-start sm:self-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>O'chirish</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: SECURITY & 2FA AUDIT LOGS                                    */}
      {/* ===================================================================== */}
      {activeSection === 'security_audit' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-slate-900 border border-cyan-500/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-cyan-400" />
                  <span>Xavfsizlik, 2FA Statusi &amp; Admin Audit Jurnal</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Admin sessiyasi faqat RAM da saqlanadi (brauzer yopilsa chiqadi), barcha buyruq va audit jurnali bazada saqlanadi.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchSecurityOverview}
                className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
              >
                {secSectionLoading ? 'Yangilanmoqda...' : 'Yangilash'}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 max-h-96 overflow-y-auto">
                <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider">
                  Foydalanuvchilar Xavfsizlik Holati ({securityUsersSummary.length})
                </h3>
                {securityUsersSummary.map((su) => (
                  <div
                    key={su.id}
                    className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {su.name} <span className="text-slate-400 font-mono">@{su.username}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{su.email}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          su.emailVerified
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {su.emailVerified ? 'Email ✓' : 'Email —'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          su.faceIdEnabled
                            ? 'bg-blue-500/20 text-blue-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {su.faceIdEnabled ? 'Face ID ✓' : 'Face —'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          su.twoFactor?.enabled
                            ? 'bg-cyan-500/20 text-cyan-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {su.twoFactor?.enabled
                          ? `2FA (${(su.twoFactor.methods || []).join(',')})`
                          : '2FA Yo‘q'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 max-h-96 overflow-y-auto">
                <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                  Saqlangan Admin &amp; Xavfsizlik Buyruqlari ({securityAuditLogs.length})
                </h3>
                {securityAuditLogs.length === 0 ? (
                  <p className="text-xs text-slate-500">Hali audit yozuvlari yo&apos;q.</p>
                ) : (
                  securityAuditLogs.map((log, idx) => (
                    <div
                      key={log.id || idx}
                      className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-cyan-300">{log.action}</span>
                        <span className="text-[11px] text-slate-500 font-mono">
                          {log.createdAt ? new Date(log.createdAt).toLocaleString('uz-UZ') : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {log.actorEmail} {log.details ? `· ${log.details}` : ''}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: KITEST LITE ROOMS MODERATION                                 */}
      {/* ===================================================================== */}
      {activeSection === 'kitest_lite_admin' && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-violet-500/30 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <Gamepad2 className="w-5 h-5 text-violet-400" />
                <span>KITEST QUIZ Jonli Xonalar ({adminLiteRooms.length})</span>
              </h2>
              <p className="text-xs text-slate-400">
                O&apos;qituvchilar ochgan barcha Kahoot-uslubidagi xonalarni kuzatish va yopish.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchLiteRoomsAdmin}
              className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
            >
              Yangilash
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {adminLiteRooms.length === 0 ? (
              <p className="text-xs text-slate-400">Faol yoki saqlangan KITEST QUIZ xonalari topilmadi.</p>
            ) : (
              adminLiteRooms.map((r) => (
                <div
                  key={r.pin}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-violet-500/20 text-violet-300 font-mono text-xs font-black">
                        PIN: {r.pin}
                      </span>
                      <span className="text-xs font-bold text-emerald-400 uppercase">{r.status}</span>
                    </div>
                    <h4 className="text-sm font-bold text-white truncate mt-1">{r.title}</h4>
                    <p className="text-xs text-slate-400">
                      Ustoz: {r.teacherName} · {r.participantCount} o&apos;quvchi · {r.subject}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteLiteRoomAdmin(r.pin)}
                    className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-200 border border-rose-500/30 text-xs font-bold cursor-pointer shrink-0"
                  >
                    Yopish
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: MEMORY GAMES & AI COACH ADMIN OVERSIGHT                      */}
      {/* ===================================================================== */}
      {activeSection === 'memory_games_admin' && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-cyan-500/30 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <Brain className="w-5 h-5 text-cyan-400" />
                <span>Xotira O&apos;yinlari &amp; AI Murabbiy Nazorati</span>
              </h2>
              <p className="text-xs text-slate-400">
                Platforma bo&apos;yicha 6 ta xotira o&apos;yini natijalari va aniqlik ko&apos;rsatkichlari (Cloud SQL).
              </p>
            </div>
            <button
              type="button"
              onClick={fetchMemoryGamesAdmin}
              className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Yangilash
            </button>
          </div>

          {adminMemoryOverview ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono tabular-nums">
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs text-slate-400">Jami partiyalar</div>
                  <div className="text-2xl font-black text-white mt-1">{adminMemoryOverview.totalPlays || 0}</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs text-slate-400">O&apos;rtacha aniqlik</div>
                  <div className="text-2xl font-black text-emerald-400 mt-1">{adminMemoryOverview.avgAccuracy || 0}%</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-xs text-slate-400">Faol o&apos;yinchilar</div>
                  <div className="text-2xl font-black text-cyan-400 mt-1">{adminMemoryOverview.uniquePlayers || 0}</div>
                </div>
              </div>

              {adminMemoryOverview.gameCounts && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {Object.entries(adminMemoryOverview.gameCounts).map(([gKey, stats]: [string, any]) => (
                    <div key={gKey} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                      <div className="font-bold text-white uppercase">{gKey.replace('_', ' ')}</div>
                      <div className="font-mono tabular-nums text-slate-400">
                        {stats.plays} o&apos;yin · O&apos;rt. {stats.avgScore} ball · {stats.avgAccuracy}%
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-300">So&apos;nggi natijalar</div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {(adminMemoryOverview.recentResults || []).map((r: any) => (
                    <div
                      key={r.id}
                      className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{r.userName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {r.gameType} · {r.difficulty} · {r.levelReached}-bosqich
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="font-bold text-emerald-400">{r.score} ball</div>
                        <div className="text-[11px] text-slate-400">{r.accuracyPct}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400">Statistika yuklanmoqda...</p>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: PUBLISHED AI STUDIO APPS MODERATION                          */}
      {/* ===================================================================== */}
      {activeSection === 'ai_apps_admin' && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-indigo-500/30 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                <KitestAiEmblemMark size={22} />
                <span>AI Studio Publish Qilingan Ilovalar ({adminAiApps.length})</span>
              </h2>
              <p className="text-xs text-slate-400">
                KITEST AI orqali yaratilgan va ommaga chop etilgan ilovalar, videolar va o&apos;yinlar.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchAiAppsAdmin}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              Yangilash
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {adminAiApps.length === 0 ? (
              <p className="text-xs text-slate-400">Hali publish qilingan AI ilovalar yo&apos;q.</p>
            ) : (
              adminAiApps.map((app) => (
                <div
                  key={app.slug}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-indigo-300">
                      <span>{app.mode || app.appType || 'app'}</span>
                      <span>·</span>
                      <span>{app.viewsCount || 0} ko&apos;rish</span>
                    </div>
                    <h4 className="text-sm font-bold text-white truncate mt-0.5">{app.title}</h4>
                    <p className="text-xs text-slate-400 truncate">
                      Muallif: {app.authorName} · /?app={app.slug}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAiAppAdmin(app.slug)}
                    className="px-3 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-200 border border-rose-500/30 text-xs font-bold cursor-pointer shrink-0"
                  >
                    O&apos;chirish
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: OWNER & GLOBAL MEMORY GOVERNANCE                             */}
      {/* ===================================================================== */}
      {activeSection === 'governance' && (
        <div className="space-y-6">
          <div className="p-5 rounded-2xl bg-slate-900 border border-emerald-500/30 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Database className="w-5 h-5 text-emerald-400" />
                  <span>Owner Boshqaruvi, Cloud SQL Xotira &amp; Moderatsiya</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Platforma Egasi: <span className="font-mono text-emerald-300">{governanceData?.ownerEmail || ADMIN_EMAIL}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={fetchGovernanceOverview}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                {secSectionLoading ? 'Yangilanmoqda...' : 'Yangilash'}
              </button>
            </div>

            {govStatusMsg && (
              <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs font-bold text-emerald-200">
                {govStatusMsg}
              </div>
            )}

            {/* Cloud SQL Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] text-slate-400">AI Loyihalar</div>
                <div className="text-xl font-black font-mono tabular-nums text-white mt-1">
                  {governanceData?.storageOverview?.aiProjectsCount ?? 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] text-slate-400">Loyiha Fayllari</div>
                <div className="text-xl font-black font-mono tabular-nums text-sky-400 mt-1">
                  {governanceData?.storageOverview?.projectFilesCount ?? 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] text-slate-400">Yuklangan Media</div>
                <div className="text-xl font-black font-mono tabular-nums text-purple-400 mt-1">
                  {governanceData?.storageOverview?.uploadedFilesCount ?? 0}
                  <span className="text-xs text-slate-400 ml-1">
                    ({((governanceData?.storageOverview?.totalUploadedBytes || 0) / (1024 * 1024)).toFixed(2)} MB)
                  </span>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] text-slate-400">KITEST Quizlar</div>
                <div className="text-xl font-black font-mono tabular-nums text-amber-400 mt-1">
                  {governanceData?.storageOverview?.quizGamesCount ?? 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] text-slate-400">Turnirlar</div>
                <div className="text-xl font-black font-mono tabular-nums text-emerald-400 mt-1">
                  {governanceData?.storageOverview?.tournamentsCount ?? 0}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800">
                <div className="text-[11px] text-slate-400">Xato Loglari</div>
                <div className="text-xl font-black font-mono tabular-nums text-rose-400 mt-1">
                  {governanceData?.storageOverview?.errorCount ?? 0}
                </div>
              </div>
            </div>

            {/* Global AI & Quiz Settings */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
              <h3 className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                AI Studio &amp; Quiz Tizim Qoidalari (Doimiy SQL Sozlamalari)
              </h3>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={governanceData?.aiRules?.aiEnabled !== false}
                    onChange={(e) =>
                      setGovernanceData((prev: any) => ({
                        ...(prev || {}),
                        aiRules: { ...(prev?.aiRules || {}), aiEnabled: e.target.checked },
                      }))
                    }
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>AI Studio Generatsiya Faol</span>
                </label>

                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={governanceData?.aiRules?.quizPublicCreation !== false}
                    onChange={(e) =>
                      setGovernanceData((prev: any) => ({
                        ...(prev || {}),
                        aiRules: { ...(prev?.aiRules || {}), quizPublicCreation: e.target.checked },
                      }))
                    }
                    className="w-4 h-4 accent-emerald-500"
                  />
                  <span>Ommaviy Viktorinalar Yaratishga Ruxsat</span>
                </label>

                <select
                  value={governanceData?.aiRules?.defaultModel || 'gemini-4-hydrogen'}
                  onChange={(e) =>
                    setGovernanceData((prev: any) => ({
                      ...(prev || {}),
                      aiRules: { ...(prev?.aiRules || {}), defaultModel: e.target.value },
                    }))
                  }
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen (Asosiy)</option>
                  <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Tezkor)</option>
                </select>

                <button
                  type="button"
                  disabled={govSaving}
                  onClick={async () => {
                    setGovSaving(true);
                    setGovStatusMsg('');
                    try {
                      const res = await fetch('/api/admin/governance/settings', {
                        method: 'PUT',
                        headers: adminHeaders,
                        body: JSON.stringify(governanceData?.aiRules || {}),
                      });
                      if (res.ok) {
                        setGovStatusMsg('Tizim qoidalari Cloud SQL ga saqlandi!');
                      }
                    } catch {}
                    setGovSaving(false);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  Saqlash
                </button>
              </div>
            </div>

            {/* Delegated Admins & Creators Role Controls + Recent Activity Logs */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 max-h-80 overflow-y-auto">
                <h3 className="text-xs font-bold text-sky-300 uppercase tracking-wider">
                  Owner Rollari &amp; Admin Huquqlari
                </h3>
                {users
                  .filter((u) => (u.email || '').toLowerCase() !== ADMIN_EMAIL.toLowerCase())
                  .slice(0, 25)
                  .map((u) => (
                    <div
                      key={`gov_u_${u.id}`}
                      className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{u.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono truncate">@{u.username} · {u.role}</div>
                      </div>
                      <select
                        value={u.role}
                        onChange={async (e) => {
                          const nextRole = e.target.value;
                          const res = await fetch('/api/admin/governance/admin-role', {
                            method: 'PUT',
                            headers: adminHeaders,
                            body: JSON.stringify({ userId: u.id, role: nextRole }),
                          });
                          if (res.ok) {
                            setGovStatusMsg(`@${u.username} roli ${nextRole} ga yangilandi!`);
                            await onRefreshData();
                          } else {
                            const d = await res.json().catch(() => ({}));
                            setGovStatusMsg(d.error || 'Faqat Owner o‘zgartira oladi.');
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-white"
                      >
                        <option value="user">user</option>
                        <option value="creator">creator</option>
                        <option value="admin">admin</option>
                      </select>
                    </div>
                  ))}
              </div>

              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5 max-h-80 overflow-y-auto">
                <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                  Quiz Shikoyatlari ({quizReports.length}) &amp; Faoliyat Jurnali
                </h3>
                {quizReports.map((rep) => (
                  <div key={`rep_${rep.id}`} className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{rep.reporterName}: {rep.reason}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {rep.quizKey || rep.roomPin} · {rep.status}
                      </div>
                    </div>
                    {rep.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/kitest-lite/reports/${rep.id}`, {
                            method: 'PATCH',
                            headers: adminHeaders,
                            body: JSON.stringify({ status: 'resolved' }),
                          });
                          void fetchGovernanceOverview();
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
                      >
                        Hal qilindi
                      </button>
                    )}
                  </div>
                ))}
                {(governanceData?.storageOverview?.recentLogs || []).map((log: any, idx: number) => (
                  <div key={`glog_${log.id || idx}`} className="p-2 rounded-lg bg-slate-900/70 border border-slate-800/80 text-[11px]">
                    <div className="flex justify-between text-slate-400 font-mono">
                      <span className={log.level === 'error' ? 'text-rose-400 font-bold' : 'text-emerald-300'}>
                        {log.category} · {log.action}
                      </span>
                      <span>{log.createdAt ? new Date(log.createdAt).toLocaleTimeString('uz-UZ') : ''}</span>
                    </div>
                    <div className="text-slate-200 mt-0.5">{log.message}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DEDICATED "BALL QO'SHISH" MODAL                                       */}
      {/* ===================================================================== */}
      {isAddScoreModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <form
            onSubmit={handleSubmitAddScoreModal}
            className="w-full max-w-md rounded-2xl bg-slate-900 border-2 border-amber-500/60 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    ⚡ Ishtirokchiga Ball Qo'shish
                  </h3>
                  <p className="text-xs text-slate-400">
                    Tanlangan foydalanuvchiga bonus ball va unvon berish
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddScoreModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Ishtirokchini tanlang *
              </label>
              <select
                value={scoreTargetUserId}
                onChange={(e) => setScoreTargetUserId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              >
                {users.map((u, uIdx) => (
                  <option key={`score_target_u_${u.id}_${uIdx}`} value={u.id}>
                    {u.name} (@{u.username}) — Hozirgi: {u.totalScore} ball
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Qo'shiladigan Ball miqdori (+Ball) *
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {[25, 50, 100, 250, 500, 1000].map((amt, aIdx) => (
                  <button
                    key={`adm_amt_${amt}_${aIdx}`}
                    type="button"
                    onClick={() => setScoreDeltaAmount(amt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition-all ${
                      scoreDeltaAmount === amt
                        ? 'bg-amber-500 text-slate-950 border-amber-300'
                        : 'bg-slate-950 text-amber-300 border-slate-800'
                    }`}
                  >
                    +{amt} ball
                  </button>
                ))}
              </div>
              <input
                type="number"
                value={scoreDeltaAmount}
                onChange={(e) => setScoreDeltaAmount(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-amber-500/40 text-sm font-mono font-bold text-amber-300"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-yellow-300 mb-1">
                  🪙 Qo'shiladigan Tanga (+Coins)
                </label>
                <input
                  type="number"
                  value={coinsDeltaAmount}
                  onChange={(e) => setCoinsDeltaAmount(Number(e.target.value))}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-yellow-500/40 text-sm font-mono font-bold text-yellow-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-sky-300 mb-1">
                  ⭐ Qo'shiladigan Yulduz (+Stars)
                </label>
                <input
                  type="number"
                  value={starsDeltaAmount}
                  onChange={(e) => setStarsDeltaAmount(Number(e.target.value))}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-sky-500/40 text-sm font-mono font-bold text-sky-300"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Maxsus Unvon / Nishon (ixtiyoriy)
              </label>
              <input
                type="text"
                value={scoreCustomBadge}
                onChange={(e) => setScoreCustomBadge(e.target.value)}
                placeholder="Masalan: 🏆 Olimpiada G'olibi"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsAddScoreModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={isBusyAction}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-lg shadow-amber-500/20"
              >
                <Zap className="w-4 h-4" />
                <span>⚡ Ball · 🪙 Tanga · ⭐ Yulduz Qo'shish</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================== */}
      {/* GLOBAL FULL USER EDIT MODAL (WORKS ON ALL TABS) */}
      {/* ========================================== */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto">
          <form
            onSubmit={handleSaveEditedUser}
            className="w-full max-w-2xl rounded-2xl bg-slate-900 border-2 border-amber-500/50 p-6 space-y-4 shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 gap-2">
              <div>
                <h3 className="text-base font-extrabold text-white">
                  ✏️ {editingUser.name} (@{editingUser.username}) — Foydalanuvchini To&apos;liq Tahrirlash
                </h3>
                <p className="text-xs text-slate-400">
                  Ism, Username, Email, Parol, Hudud, Maktab, Ball, Tanga, Yulduz va Huquqlarni o&apos;zgartirib saqlang
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isBusyAction}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white shadow-lg cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>💾 Saqlash</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* User Name, Username, Email & Region Editing */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  👤 Ism va Familiya
                </label>
                <input
                  type="text"
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  🔗 Username (@login)
                </label>
                <input
                  type="text"
                  value={editUserUsername}
                  onChange={(e) => setEditUserUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-sky-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  📧 Email manzili
                </label>
                <input
                  type="email"
                  value={editUserEmail}
                  onChange={(e) => setEditUserEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  📍 Viloyat / Hudud
                </label>
                <input
                  type="text"
                  value={editUserRegion}
                  onChange={(e) => setEditUserRegion(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  🏫 Maktab / OTM
                </label>
                <input
                  type="text"
                  value={editUserSchool}
                  onChange={(e) => setEditUserSchool(e.target.value)}
                  placeholder="15-maktab / TATU"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  📝 Bio / Qisqacha
                </label>
                <input
                  type="text"
                  value={editUserBio}
                  onChange={(e) => setEditUserBio(e.target.value)}
                  placeholder="Foydalanuvchi haqida..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-amber-300 mb-1">
                  ⚡ Jami Ball
                </label>
                <input
                  type="number"
                  value={editScore}
                  onChange={(e) => setEditScore(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-amber-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-yellow-300 mb-1">
                  🪙 Tanga (Coins)
                </label>
                <input
                  type="number"
                  value={editCoins}
                  onChange={(e) => setEditCoins(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-yellow-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-sky-300 mb-1">
                  ⭐ Yulduz (Stars)
                </label>
                <input
                  type="number"
                  value={editStars}
                  onChange={(e) => setEditStars(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-sky-300"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-purple-300 mb-1">
                  🎡 Baraban Soni
                </label>
                <input
                  type="number"
                  min={0}
                  value={editWheelSpins}
                  onChange={(e) => setEditWheelSpins(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-purple-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-amber-300 mb-1">
                  🔑 Foydalanuvchi Paroli (Ko&apos;rish / Yangi parol o&apos;rnatish)
                </label>
                <input
                  type="text"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Yangi parol kiriting..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 text-sm font-mono text-amber-200"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  🏅 Daraja Sinfi (F dan SSS gacha)
                </label>
                <select
                  value={editRankClass}
                  onChange={(e) => setEditRankClass(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono"
                >
                  <option value="auto">Avtomatik (Ball bo&apos;yicha)</option>
                  {RANK_CLASS_LIST.map((rc, idx) => (
                    <option key={`adm_rc_${rc}_${idx}`} value={rc}>
                      Daraja: {rc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Granular User Permissions Matrix */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-indigo-500/30 space-y-2">
              <div className="text-xs font-extrabold text-indigo-300">
                🛡️ Foydalanuvchi Huquqlari (Ruxsatnomalar):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editUserPermissions.canCreateTests)}
                    onChange={(e) =>
                      setEditUserPermissions((p) => ({
                        ...p,
                        canCreateTests: e.target.checked,
                      }))
                    }
                  />
                  <span>✨ Test Yaratish</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editUserPermissions.canHostDigitalMentor)}
                    onChange={(e) =>
                      setEditUserPermissions((p) => ({
                        ...p,
                        canHostDigitalMentor: e.target.checked,
                      }))
                    }
                  />
                  <span>🧑‍🏫 Raqamli Ustoz Xonasi Ochish</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editUserPermissions.canHostMajlis)}
                    onChange={(e) =>
                      setEditUserPermissions((p) => ({
                        ...p,
                        canHostMajlis: e.target.checked,
                      }))
                    }
                  />
                  <span>🎥 Video Majlis Boshqarish</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editUserPermissions.canModerateChat)}
                    onChange={(e) =>
                      setEditUserPermissions((p) => ({
                        ...p,
                        canModerateChat: e.target.checked,
                      }))
                    }
                  />
                  <span>💬 Chat Moderatorligi</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editUserPermissions.canUploadCourses)}
                    onChange={(e) =>
                      setEditUserPermissions((p) => ({
                        ...p,
                        canUploadCourses: e.target.checked,
                      }))
                    }
                  />
                  <span>🎬 Video Dars Yuklash</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editUserPermissions.canEditPlatformMedia)}
                    onChange={(e) =>
                      setEditUserPermissions((p) => ({
                        ...p,
                        canEditPlatformMedia: e.target.checked,
                      }))
                    }
                  />
                  <span>🖼️ Video & Rasmlarni Boshqarish</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editUserPermissions.canTakeScreenshots)}
                    onChange={(e) =>
                      setEditUserPermissions((p) => ({
                        ...p,
                        canTakeScreenshots: e.target.checked,
                      }))
                    }
                  />
                  <span>📸 Skrinshot Olishga Ruxsat</span>
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={isBusyAction}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white shadow-lg cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>💾 Saqlash (Barcha O&apos;zgarishlar)</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================= */}
      {/* MEDIA ADD / EDIT MODAL ("video va rasmlarni almashtirish, qo'shish") */}
      {/* ========================================================= */}
      {isAddMediaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto">
          <form
            onSubmit={handleSaveMediaItem}
            className="w-full max-w-lg rounded-2xl bg-slate-900 border-2 border-rose-500/50 p-6 space-y-4 shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Video className="w-5 h-5 text-rose-400" />
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    {editingMediaId ? "✏️ Media Elementini Tahrirlash / Almashtirish" : "➕ Yangi Video yoki Rasm Qo'shish"}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Platforma video va rasmlarini to'liq boshqaring
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddMediaModalOpen(false);
                  setEditingMediaId(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Turi *
                </label>
                <select
                  value={mediaFormType}
                  onChange={(e) => setMediaFormType(e.target.value as 'video' | 'image')}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="video">🎬 Video (YouTube / MP4)</option>
                  <option value="image">🖼️ Rasm (Banner / Ilustratsiya)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  Kategoriya *
                </label>
                <input
                  type="text"
                  required
                  value={mediaFormCategory}
                  onChange={(e) => setMediaFormCategory(e.target.value)}
                  placeholder="Darslar, Olimpiada, Taqdimot..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Media Nomi / Sarlavha *
              </label>
              <input
                type="text"
                required
                value={mediaFormTitle}
                onChange={(e) => setMediaFormTitle(e.target.value)}
                placeholder="Masalan: Python Algoritmlar Darsi #1"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                URL Havolasi *
              </label>
              <input
                type="text"
                required
                value={mediaFormUrl}
                onChange={(e) => setMediaFormUrl(e.target.value)}
                placeholder="https://... yoki /assets/..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Tavsif (ixtiyoriy)
              </label>
              <textarea
                rows={2}
                value={mediaFormDesc}
                onChange={(e) => setMediaFormDesc(e.target.value)}
                placeholder="Media haqida qisqacha izoh..."
                className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            {/* Live Preview Box */}
            {mediaFormUrl && (
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                <span className="text-[10px] font-mono text-slate-400">Ko'rinish:</span>
                <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-900 flex items-center justify-center">
                  {mediaFormType === 'video' ? (
                    <div className="flex flex-col items-center justify-center text-rose-400 gap-1">
                      <Play className="w-8 h-8 fill-rose-500/20 text-rose-400" />
                      <span className="text-[10px] font-mono text-slate-300 truncate max-w-xs px-2">{mediaFormUrl}</span>
                    </div>
                  ) : (
                    <img
                      src={mediaFormUrl}
                      alt="Preview"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsAddMediaModalOpen(false);
                  setEditingMediaId(null);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={isSubmittingMediaForm}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 text-white text-xs font-black flex items-center gap-1.5 shadow-lg shadow-rose-500/25 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{isSubmittingMediaForm ? "Saqlanmoqda..." : "💾 Saqlash"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================= */}
      {/* CUSTOM CODING SCORE ADJUST MODAL                         */}
      {/* ========================================================= */}
      {adjustCodingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border-2 border-emerald-500/50 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Code2 className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    💻 Kod Yozish Ballini O'zgartirish
                  </h3>
                  <p className="text-xs text-slate-400">
                    {adjustCodingUser.name} (@{adjustCodingUser.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdjustCodingUser(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-2 gap-2 text-center text-xs">
              <div>
                <span className="text-slate-400 block text-[11px]">Hozirgi Kod Balli:</span>
                <span className="font-mono font-bold text-emerald-400 text-sm">
                  💻 {adjustCodingUser.codingScore || 0}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">Umumiy Balli:</span>
                <span className="font-mono font-bold text-amber-300 text-sm">
                  ⚡ {adjustCodingUser.totalScore}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Tezkor Shabloni Tanlang:
              </label>
              <div className="flex flex-wrap gap-2">
                {[+20, +50, +100, +200, -20, -50].map((d, idx) => (
                  <button
                    key={`adm_delta_${d}_${idx}`}
                    type="button"
                    onClick={() => setAdjustCodingDelta(d)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                      adjustCodingDelta === d
                        ? d > 0
                          ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                          : 'bg-rose-500 text-white border-rose-300'
                        : d > 0
                        ? 'bg-slate-950 text-emerald-300 border-slate-800'
                        : 'bg-slate-950 text-rose-300 border-slate-800'
                    }`}
                  >
                    {d > 0 ? `+${d}` : d} ball
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Qo'shiladigan / Ayiriladigan Ball (Delta):
              </label>
              <input
                type="number"
                value={adjustCodingDelta}
                onChange={(e) => setAdjustCodingDelta(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-sm font-mono font-bold text-emerald-300"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Sababi / Izoh:
              </label>
              <input
                type="text"
                value={adjustCodingReason}
                onChange={(e) => setAdjustCodingReason(e.target.value)}
                placeholder="Masalan: Kod Olimpiadasidagi g'alaba uchun"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustCodingUser(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isBusyAction}
                onClick={() => handleAdjustStudentCodingScore(adjustCodingUser.id, adjustCodingDelta, adjustCodingReason)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                <span>{isBusyAction ? "Saqlanmoqda..." : "⚡ Kod Ballini Saqlash"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
