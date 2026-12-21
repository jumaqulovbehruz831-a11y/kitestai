import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Send,
  Search,
  Paperclip,
  Smile,
  Mic,
  Square,
  Phone,
  Video,
  CheckCheck,
  X,
  Reply,
  Trash2,
  Copy,
  Check,
  Users,
  Bookmark,
  ShieldCheck,
  Sparkles,
  Image as ImageIcon,
  Volume2,
  Play,
  Pause,
  ArrowLeft,
  UserPlus,
  Gift,
  FileText,
  Film,
  Home,
  MessageCircle,
  PlayCircle,
  BookOpen,
  Trophy,
  Download,
  Bot,
  Radio,
} from 'lucide-react';
import { User, ChatMessage, ADMIN_EMAIL } from '../types';
import { playKitestSound } from './KitestEmblem';
import {
  getInMemoryUserSessionToken,
  getInMemoryAdminSessionToken,
} from '../utils/authHeaders';
import { triggerScreenEmotionBurst, triggerSantaFlightNow } from './NewYearOverlay';

interface KitestGramViewProps {
  currentUser: User | null;
  users: User[];
  soundEnabled?: boolean;
  onRequireLogin: () => void;
  onOpenMajlis?: () => void;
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
    targetUserId?: string;
  }) => void;
  onStartCall?: (
    targetUser: {
      id: string;
      name: string;
      username: string;
      avatarUrl?: string;
      role?: string;
    },
    callType: 'voice' | 'video'
  ) => void;
}

interface SafeUserSummary {
  id: string;
  name: string;
  username: string;
  role: string;
  region?: string;
  totalScore?: number;
  rating?: number;
  ratingTitle?: string;
  avatarUrl?: string;
  avatarEmoji?: string;
  avatarColor?: string;
  isPremium?: boolean;
  isOnline?: boolean;
}

interface TelegramChat {
  id: string;
  type: 'ai' | 'channel' | 'group' | 'dm' | 'saved';
  name: string;
  subtitle: string;
  avatarEmoji?: string;
  avatarColor?: string;
  avatarUrl?: string;
  isVerified?: boolean;
  isPinned?: boolean;
  isOnline?: boolean;
  recipientUser?: SafeUserSummary;
}

interface AnimatedStickerDef {
  id: string;
  emoji: string;
  label: string;
  anim: 'bounce' | 'spin' | 'pulse' | 'wave' | 'float' | 'tada' | 'snow';
  bg: string;
}

interface AnimatedGifDef {
  id: string;
  label: string;
  subtitle: string;
  emoji: string;
  gradient: string;
  accent: string;
}

const DEFAULT_ROOMS: TelegramChat[] = [
  {
    id: 'ai_tutor',
    type: 'ai',
    name: 'KITEST AI 🤖',
    subtitle: 'Onlayn • 24/7 aqlli yordamçi',
    avatarEmoji: '🤖',
    avatarColor: 'bg-gradient-to-tr from-sky-400 via-blue-500 to-indigo-600',
    isVerified: true,
    isPinned: true,
    isOnline: true,
  },
  {
    id: 'gram_news',
    type: 'channel',
    name: 'KITEST Rasmiy Yangiliklar',
    subtitle: 'Rasmiy e\'lonlar va yangilanışlar',
    avatarEmoji: '📢',
    avatarColor: 'bg-gradient-to-tr from-cyan-500 to-blue-600',
    isVerified: true,
    isPinned: true,
  },
  {
    id: 'gram_olimpiada',
    type: 'group',
    name: 'Olimpiada & Testlar Klubi',
    subtitle: 'Bepul muhokama va masalalar',
    avatarEmoji: '🏆',
    avatarColor: 'bg-gradient-to-tr from-amber-400 to-orange-600',
    isPinned: true,
  },
  {
    id: 'gram_it',
    type: 'group',
    name: 'IT & Dasturçilar',
    subtitle: 'Python, JS, C++ va loyihalar',
    avatarEmoji: '💻',
    avatarColor: 'bg-gradient-to-tr from-emerald-500 to-teal-600',
  },
  {
    id: 'gram_kiteshot',
    type: 'group',
    name: 'Kiteshot 3D Jamiyati',
    subtitle: 'Duel va musobaqalar xonasi',
    avatarEmoji: '🎮',
    avatarColor: 'bg-gradient-to-tr from-fuchsia-500 to-indigo-600',
  },
  {
    id: 'gram_admin_dm',
    type: 'dm',
    name: 'Boş Admin',
    subtitle: 'Tögridan-tögri aloqa',
    avatarEmoji: '👑',
    avatarColor: 'bg-gradient-to-tr from-yellow-400 to-amber-600',
    isVerified: true,
  },
  {
    id: 'gram_saved',
    type: 'saved',
    name: 'Saqlangan Xabarlar',
    subtitle: 'Şaxsiy bulutli xotira',
    avatarEmoji: '🔖',
    avatarColor: 'bg-gradient-to-tr from-blue-600 to-indigo-700',
  },
];

const QUICK_EMOJIS = [
  '👍', '❤️', '🔥', '👏', '🎉', '🤩', '🚀', '💯', '😂', '🤔', '⚡', '💡',
  '❄️', '🎄', '🎅', '🎁', '✨', '☃️', '😎', '🙌', '📚', '🏆', '🎵', '💎',
];

const ANIMATED_STICKERS: AnimatedStickerDef[] = [
  { id: 'st_santa', emoji: '🎅', label: 'Yangi Yil!', anim: 'tada', bg: 'from-rose-500/30 to-red-700/20' },
  { id: 'st_tree', emoji: '🎄', label: 'Bayram muborak', anim: 'pulse', bg: 'from-emerald-500/30 to-teal-700/20' },
  { id: 'st_snow', emoji: '☃️', label: 'Qorboğ', anim: 'wave', bg: 'from-sky-400/30 to-blue-600/20' },
  { id: 'st_gift', emoji: '🎁', label: 'Sovğa!', anim: 'bounce', bg: 'from-amber-400/30 to-orange-600/20' },
  { id: 'st_rocket', emoji: '🚀', label: 'Olğa!', anim: 'float', bg: 'from-indigo-500/30 to-violet-600/20' },
  { id: 'st_fire', emoji: '🔥', label: 'Ajoyib!', anim: 'pulse', bg: 'from-orange-500/30 to-rose-600/20' },
  { id: 'st_trophy', emoji: '🏆', label: 'Çempion!', anim: 'tada', bg: 'from-yellow-400/30 to-amber-600/20' },
  { id: 'st_brain', emoji: '🧠', label: 'Zöri!', anim: 'float', bg: 'from-pink-500/30 to-purple-600/20' },
  { id: 'st_code', emoji: '💻', label: 'Kod yozamiz', anim: 'bounce', bg: 'from-cyan-500/30 to-blue-700/20' },
  { id: 'st_flake', emoji: '❄️', label: 'Qor uçquni', anim: 'spin', bg: 'from-sky-300/30 to-indigo-500/20' },
  { id: 'st_party', emoji: '🥳', label: 'Tabrik!', anim: 'tada', bg: 'from-fuchsia-500/30 to-amber-500/20' },
  { id: 'st_star', emoji: '🌟', label: 'Yulduz!', anim: 'snow', bg: 'from-yellow-300/30 to-sky-500/20' },
];

const ANIMATED_GIFS: AnimatedGifDef[] = [
  { id: 'gif_newyear', label: 'Yangi Yil muborak!', subtitle: '2026 bayram şukuhi', emoji: '🎆', gradient: 'from-indigo-900 via-blue-700 to-amber-500', accent: 'text-amber-200' },
  { id: 'gif_applause', label: 'Qarsaklar!', subtitle: 'Ajoyib natija!', emoji: '👏', gradient: 'from-sky-900 via-blue-600 to-cyan-400', accent: 'text-sky-100' },
  { id: 'gif_coding', label: 'Kod qaynayapti!', subtitle: '100% fokus', emoji: '⚡', gradient: 'from-slate-900 via-indigo-800 to-emerald-500', accent: 'text-emerald-200' },
  { id: 'gif_snow', label: 'Qişki ertak', subtitle: 'Qor yoğmoqda', emoji: '❄️', gradient: 'from-slate-950 via-sky-800 to-indigo-600', accent: 'text-sky-200' },
  { id: 'gif_winner', label: 'Ğalaba!', subtitle: 'Birinçi örin', emoji: '🏆', gradient: 'from-amber-900 via-orange-600 to-yellow-400', accent: 'text-yellow-100' },
  { id: 'gif_laugh', label: 'Juda kulgili!', subtitle: 'Kayfiyat 100%', emoji: '😂', gradient: 'from-fuchsia-900 via-purple-600 to-pink-500', accent: 'text-pink-100' },
  { id: 'gif_rocket', label: 'Raketa tezligi!', subtitle: 'Start!', emoji: '🚀', gradient: 'from-blue-950 via-violet-700 to-sky-500', accent: 'text-violet-100' },
  { id: 'gif_love', label: 'Rahmat döstim!', subtitle: 'Samimiy tilak', emoji: '❤️', gradient: 'from-rose-950 via-rose-600 to-orange-400', accent: 'text-rose-100' },
];

const getStickerAnimation = (anim?: string) => {
  switch (anim) {
    case 'spin':
      return { rotate: [0, 360] };
    case 'pulse':
      return { scale: [1, 1.18, 1] };
    case 'wave':
      return { rotate: [-12, 12, -12], y: [0, -3, 0] };
    case 'float':
      return { y: [0, -8, 0], x: [0, 2, -2, 0] };
    case 'tada':
      return { scale: [1, 1.2, 1.05, 1.2, 1], rotate: [0, -10, 10, -6, 0] };
    case 'snow':
      return { y: [0, -5, 0], rotate: [0, 15, -15, 0], scale: [1, 1.1, 1] };
    case 'bounce':
    default:
      return { y: [0, -10, 0], scale: [1, 1.08, 1] };
  }
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

/** Festive KITESTGRAMM emblem with fluffy red-and-white Santa hat */
const KitestGramLogo: React.FC<{ showHat?: boolean; size?: 'sm' | 'lg' }> = ({
  showHat = true,
  size = 'lg',
}) => (
  <div className={`relative inline-flex items-center justify-center ${size === 'lg' ? 'w-20 h-20' : 'w-11 h-11'}`}>
    <div
      className={`rounded-3xl bg-gradient-to-br from-sky-400 via-blue-600 to-indigo-800 border border-sky-300/45 shadow-[0_0_28px_rgba(56,189,248,0.45)] flex items-center justify-center ${
        size === 'lg' ? 'w-16 h-16' : 'w-10 h-10 rounded-2xl'
      }`}
    >
      <svg viewBox="0 0 64 64" className={size === 'lg' ? 'w-11 h-11' : 'w-7 h-7'} fill="none" aria-hidden="true">
        <path d="M18 12V44M18 30L39 12M25 26L44 44" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M14 48C22 44 28 45 32 50C36 45 42 44 50 48" stroke="#BAE6FD" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M18 54C24 51 29 52 32 55C35 52 40 51 46 54" stroke="#7DD3FC" strokeWidth="2.5" strokeLinecap="round" opacity="0.85" />
      </svg>
    </div>
    {showHat && (
      <svg
        viewBox="0 0 56 40"
        className={`absolute pointer-events-none drop-shadow-[0_4px_8px_rgba(0,0,0,0.45)] ${
          size === 'lg' ? 'w-14 h-10 -top-2 -right-1' : 'w-8 h-6 -top-2 -right-1.5'
        }`}
        fill="none"
        aria-hidden="true"
      >
        <path d="M10 26C12 12 28 3 41 11C46 14 48 18 49 23C43 18 35 16 28 19C22 21 15 24 10 26Z" fill="#E11D48" />
        <path d="M16 22C20 12 31 8 39 13" stroke="#FB7185" strokeWidth="2.5" strokeLinecap="round" opacity="0.65" />
        <rect x="6" y="23" width="32" height="8" rx="4" fill="#FFFFFF" />
        <circle cx="49" cy="24" r="5" fill="#FFFFFF" />
      </svg>
    )}
  </div>
);

/** Decorative winter snowman SVG for the right rail */
const WinterSnowman: React.FC = () => (
  <svg viewBox="0 0 120 110" className="w-28 h-24 drop-shadow-[0_8px_20px_rgba(14,165,233,0.3)]" fill="none" aria-hidden="true">
    <ellipse cx="60" cy="100" rx="44" ry="8" fill="#BAE6FD" opacity="0.35" />
    <circle cx="60" cy="74" r="24" fill="#F8FAFC" />
    <circle cx="60" cy="41" r="16" fill="#FFFFFF" />
    {/* Buttons */}
    <circle cx="60" cy="67" r="2.2" fill="#0F172A" />
    <circle cx="60" cy="76" r="2.2" fill="#0F172A" />
    {/* Eyes & carrot nose */}
    <circle cx="55" cy="38" r="1.8" fill="#0F172A" />
    <circle cx="65" cy="38" r="1.8" fill="#0F172A" />
    <path d="M60 42L73 45L60 47Z" fill="#F97316" />
    <path d="M54 49C57 52 63 52 66 49" stroke="#0F172A" strokeWidth="1.6" strokeLinecap="round" />
    {/* Red scarf */}
    <path d="M46 53C53 57 67 57 74 53" stroke="#E11D48" strokeWidth="5.5" strokeLinecap="round" />
    <path d="M68 55L74 71" stroke="#BE123C" strokeWidth="5" strokeLinecap="round" />
    {/* Top hat */}
    <rect x="44" y="25" width="32" height="5" rx="2.5" fill="#1E293B" />
    <rect x="49" y="10" width="22" height="17" rx="3" fill="#0F172A" />
    <rect x="49" y="21" width="22" height="3.5" fill="#E11D48" />
    {/* Stick arms */}
    <path d="M38 69L20 57M24 60L20 52" stroke="#78350F" strokeWidth="2.8" strokeLinecap="round" />
    <path d="M82 69L100 57M96 60L100 52" stroke="#78350F" strokeWidth="2.8" strokeLinecap="round" />
  </svg>
);

/** Reusable voice message bubble with live play/pause toggle */
const VoiceMessagePlayer: React.FC<{
  msgId: string;
  audioDataUrl?: string;
  durationSec?: number;
  isMine: boolean;
  playingId: string | null;
  setPlayingId: (id: string | null) => void;
}> = ({ msgId, audioDataUrl, durationSec, isMine, playingId, setPlayingId }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const isPlaying = playingId === msgId;
  const bars = [35, 65, 90, 50, 80, 45, 95, 60, 40, 75, 55, 85, 45, 70, 35, 60];

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.play().catch(() => setPlayingId(null));
    } else {
      el.pause();
    }
  }, [isPlaying, setPlayingId]);

  if (!audioDataUrl) {
    return (
      <div className="flex items-center gap-2 text-xs text-sky-100/90">
        <Volume2 className="w-4 h-4 shrink-0" />
        <span>Ovozli xabar {durationSec ? `(${durationSec}s)` : ''}</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5 min-w-[205px] max-w-[260px]">
      <audio
        ref={audioRef}
        src={audioDataUrl}
        onEnded={() => setPlayingId(null)}
        preload="metadata"
        className="hidden"
      />
      <button
        type="button"
        onClick={() => setPlayingId(isPlaying ? null : msgId)}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
          isMine
            ? 'bg-white text-blue-600'
            : 'bg-gradient-to-tr from-sky-500 to-blue-600 text-white'
        }`}
      >
        {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current translate-x-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-end gap-[2px] h-6">
          {bars.map((h, i) => (
            <motion.span
              key={i}
              animate={isPlaying ? { height: [`${h * 0.4}%`, `${h}%`, `${h * 0.45}%`] } : { height: `${h * 0.65}%` }}
              transition={isPlaying ? { duration: 0.6 + (i % 4) * 0.12, repeat: Infinity } : { duration: 0.2 }}
              className={`w-[3px] rounded-full ${isMine ? 'bg-white/85' : 'bg-sky-400/85'}`}
              style={{ height: `${h * 0.65}%` }}
            />
          ))}
        </div>
        <div className={`text-[10px] mt-0.5 font-medium ${isMine ? 'text-blue-100' : 'text-sky-200/75'}`}>
          {durationSec ? `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, '0')}` : 'Ovozli xabar'}
        </div>
      </div>
    </div>
  );
};

export const KitestGramView: React.FC<KitestGramViewProps> = ({
  currentUser,
  users,
  soundEnabled = true,
  onRequireLogin,
  onOpenMajlis,
  onOpenInviteModal,
  onStartCall,
}) => {
  const [activeChatId, setActiveChatId] = useState<string>('ai_tutor');
  const [activeTab, setActiveTab] = useState<'all' | 'ai' | 'friends' | 'groups'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'emoji' | 'gif' | 'sticker'>('emoji');
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [attachedVideo, setAttachedVideo] = useState<string | null>(null);
  const [attachedFile, setAttachedFile] = useState<{ url: string; name: string; size: string } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [unreadByRoom, setUnreadByRoom] = useState<Record<string, number>>({});
  const [typingUsers, setTypingUsers] = useState<Record<string, { name: string; expiresAt: number }>>({});
  const [statusNotice, setStatusNotice] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [serverUsers, setServerUsers] = useState<SafeUserSummary[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [isWsLive, setIsWsLive] = useState(false);
  const [newYearOn, setNewYearOn] = useState<boolean>(
    () => typeof window === 'undefined' || localStorage.getItem('kitest_new_year_mode') !== 'false'
  );

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordSecRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const activeChatIdRef = useRef<string>(activeChatId);
  const lastTypingSentRef = useRef<number>(0);

  // React to New Year mode toggle live
  useEffect(() => {
    const syncNewYear = () => {
      setNewYearOn(localStorage.getItem('kitest_new_year_mode') !== 'false');
    };
    window.addEventListener('kitest:newyear-change', syncNewYear);
    window.addEventListener('storage', syncNewYear);
    return () => {
      window.removeEventListener('kitest:newyear-change', syncNewYear);
      window.removeEventListener('storage', syncNewYear);
    };
  }, []);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
    setUnreadByRoom((prev) => {
      if (!prev[activeChatId]) return prev;
      const next = { ...prev };
      delete next[activeChatId];
      return next;
    });
  }, [activeChatId]);

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice((prev) => (prev === msg ? '' : prev)), 4000);
  };

  // Merge ALL registered users (no .slice cap!) from server + prop
  const mergedUsers = useMemo<SafeUserSummary[]>(() => {
    const map = new Map<string, SafeUserSummary>();
    for (const u of users || []) {
      if (!u?.id) continue;
      map.set(String(u.id), {
        id: String(u.id),
        name: u.name,
        username: u.username,
        role: u.role,
        region: u.region,
        totalScore: u.totalScore,
        rating: u.rating,
        ratingTitle: u.ratingTitle,
        avatarUrl: u.avatarUrl,
        avatarEmoji: u.avatarEmoji,
        avatarColor: u.avatarColor,
        isPremium: Boolean(u.isPremium),
        isOnline: onlineUserIds.has(String(u.id)),
      });
    }
    for (const su of serverUsers) {
      if (!su?.id) continue;
      const prev = map.get(String(su.id));
      map.set(String(su.id), {
        ...prev,
        ...su,
        isOnline: Boolean(su.isOnline) || onlineUserIds.has(String(su.id)),
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      if ((a.role === 'admin') !== (b.role === 'admin')) return a.role === 'admin' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [users, serverUsers, onlineUserIds]);

  const allChats = useMemo<TelegramChat[]>(() => {
    const list: TelegramChat[] = DEFAULT_ROOMS.map((room) => {
      if (room.id === 'gram_admin_dm') {
        const adminObj = mergedUsers.find(
          (u) => u.role === 'admin' || u.username === 'behruz_admin' || u.username === 'bosh_admin'
        );
        return {
          ...room,
          name: adminObj?.name || 'Boş Admin',
          avatarUrl: adminObj?.avatarUrl,
          isOnline: Boolean(adminObj?.isOnline),
          recipientUser: adminObj,
        };
      }
      return room;
    });

    // Show EVERY registered user in KitestGramm (no artificial limit!)
    mergedUsers
      .filter((u) => u.id !== currentUser?.id)
      .forEach((u) => {
        if (u.role === 'admin' && list.some((c) => c.id === 'gram_admin_dm' && c.recipientUser?.id === u.id)) {
          return;
        }
        list.push({
          id: `dm_${u.id}`,
          type: 'dm',
          name: u.name,
          subtitle: u.isOnline
            ? 'Onlayn • faol'
            : `@${u.username}${u.ratingTitle ? ` • ${u.ratingTitle}` : ''}`,
          avatarEmoji: u.avatarEmoji,
          avatarColor: u.avatarColor || 'bg-gradient-to-tr from-blue-600 to-indigo-700',
          avatarUrl: u.avatarUrl,
          isVerified: u.role === 'admin' || u.isPremium,
          isOnline: u.isOnline,
          recipientUser: u,
        });
      });

    return list;
  }, [mergedUsers, currentUser?.id]);

  const filteredChats = useMemo(() => {
    return allChats.filter((c) => {
      if (activeTab === 'ai' && c.type !== 'ai') return false;
      if (activeTab === 'friends' && c.type !== 'dm' && c.type !== 'saved') return false;
      if (activeTab === 'groups' && c.type !== 'group' && c.type !== 'channel') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.subtitle.toLowerCase().includes(q) ||
          (c.recipientUser?.username || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allChats, activeTab, searchQuery]);

  const activeChat = useMemo(
    () => allChats.find((c) => c.id === activeChatId) || allChats[0],
    [allChats, activeChatId]
  );

  // Fast synchronous auth headers (never blocks chat send on Firebase token refresh)
  const getFastChatHeaders = (extra: Record<string, string> = {}): Record<string, string> => {
    const headers: Record<string, string> = { ...extra };
    const sess = getInMemoryUserSessionToken();
    if (sess) headers['x-kitest-session'] = sess;
    const adminSess = getInMemoryAdminSessionToken();
    if (adminSess) headers['x-admin-session'] = adminSess;
    if (currentUser?.id) headers['x-kitest-user-id'] = currentUser.id;
    if (currentUser?.email) headers['x-user-email'] = currentUser.email;
    return headers;
  };

  // Lookup avatar map once so compact messages without embedded base64 still render real photos
  const avatarByUserId = useMemo(() => {
    const m = new Map<string, string>();
    for (const u of mergedUsers) {
      if (u.id && u.avatarUrl) m.set(u.id, u.avatarUrl);
    }
    return m;
  }, [mergedUsers]);

  // O(N) memoized last message per room (eliminates O(N*M) array cloning/reversing per render)
  const lastMessageByRoom = useMemo(() => {
    const m = new Map<string, ChatMessage>();
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (msg?.roomId && !m.has(msg.roomId)) {
        m.set(msg.roomId, msg);
      }
    }
    return m;
  }, [messages]);

  // Merge messages idempotently while preserving in-flight optimistic messages safely
  const mergeMessages = (incomingList: ChatMessage[]) => {
    setMessages((prev) => {
      const map = new Map<string, ChatMessage>();
      for (const m of prev) if (m?.id) map.set(m.id, m);
      for (const m of incomingList) if (m?.id) map.set(m.id, m);
      return Array.from(map.values())
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .slice(-500);
    });
  };

  // Initial fetch + fast 1.5s safety fallback ONLY while WS is disconnected
  const fetchMessages = async () => {
    try {
      const res = await fetch('/api/chat/messages');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.messages)) {
        mergeMessages(data.messages);
      }
      if (Array.isArray(data.allUsers)) {
        setServerUsers(data.allUsers);
      }
      if (Array.isArray(data.onlineUsers)) {
        setOnlineUserIds(new Set(data.onlineUsers.map((o: any) => String(o?.id || o?.userId || ''))));
      }
    } catch {}
  };

  useEffect(() => {
    void fetchMessages();
    const interval = setInterval(() => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) {
        void fetchMessages();
      }
    }, 1500);
    return () => clearInterval(interval);
  }, []);

  // Real-time WebSocket (<50ms delivery, 1s reconnect)
  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByCleanup = false;

    const connectWs = () => {
      try {
        const ws = new WebSocket(`${protocol}//${window.location.host}/ws/chat`);
        wsRef.current = ws;

        ws.onopen = () => {
          setIsWsLive(true);
          if (currentUser) {
            ws.send(
              JSON.stringify({
                type: 'presence:identify',
                user: {
                  id: currentUser.id,
                  name: currentUser.name,
                  username: currentUser.username,
                  role: currentUser.role,
                  region: currentUser.region,
                },
                currentTab: 'kitestgram',
                currentActivity: 'KITESTGRAMMda faol',
              })
            );
          }
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'chat:init') {
              if (Array.isArray(data.messages)) mergeMessages(data.messages);
              if (Array.isArray(data.onlineUsers)) {
                setOnlineUserIds(new Set(data.onlineUsers.map((o: any) => String(o?.id || o?.userId || ''))));
              }
            } else if (data.type === 'presence:update' && Array.isArray(data.onlineUsers)) {
              setOnlineUserIds(new Set(data.onlineUsers.map((o: any) => String(o?.id || o?.userId || ''))));
            } else if (data.type === 'chat:message_created' && data.message) {
              const incoming: ChatMessage = data.message;
              const incomingTempId: string | undefined = data.clientTempId;
              setMessages((prev) => {
                // Exact ID match -> update in place
                if (prev.some((m) => m.id === incoming.id)) {
                  return prev
                    .filter((m) => !incomingTempId || m.id !== incomingTempId)
                    .map((m) => (m.id === incoming.id ? incoming : m));
                }
                // Replace matching optimistic message (by clientTempId first, then sender/room/text fallback)
                let replaced = false;
                const next = prev.map((m) => {
                  if (
                    incomingTempId && m.id === incomingTempId
                  ) {
                    replaced = true;
                    return incoming;
                  }
                  if (
                    !replaced &&
                    m.id.startsWith('temp_gram_') &&
                    m.roomId === incoming.roomId &&
                    m.text === incoming.text &&
                    (m.senderId === incoming.senderId || incoming.senderId === currentUser?.id)
                  ) {
                    replaced = true;
                    return incoming;
                  }
                  return m;
                });
                return (replaced ? next : [...next, incoming]).slice(-500);
              });

              if (incoming.senderId !== currentUser?.id) {
                setTypingUsers((prev) => {
                  if (!prev[incoming.senderId]) return prev;
                  const next = { ...prev };
                  delete next[incoming.senderId];
                  return next;
                });

                const roomKey = String(incoming.roomId || 'global');
                if (roomKey !== activeChatIdRef.current) {
                  setUnreadByRoom((prev) => ({
                    ...prev,
                    [roomKey]: (prev[roomKey] || 0) + 1,
                  }));
                  playKitestSound('coin', soundEnabled);
                } else {
                  playKitestSound('click', soundEnabled);
                }
              }
            } else if (data.type === 'chat:message_updated' && data.message) {
              const updated: ChatMessage = data.message;
              setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
            } else if (data.type === 'chat:message_deleted' && data.messageId) {
              setMessages((prev) => prev.filter((m) => m.id !== data.messageId));
            } else if (data.type === 'chat:typing' && data.userId) {
              if (data.roomId === activeChatIdRef.current && data.userId !== currentUser?.id) {
                setTypingUsers((prev) => ({
                  ...prev,
                  [data.userId]: {
                    name: data.userName || 'Foydalanuvçi',
                    expiresAt: Date.now() + 3000,
                  },
                }));
              }
            }
          } catch {}
        };

        ws.onclose = () => {
          setIsWsLive(false);
          if (wsRef.current === ws) wsRef.current = null;
          if (!closedByCleanup) {
            reconnectTimer = setTimeout(connectWs, 1000);
          }
        };
      } catch {}
    };

    connectWs();
    const pruneTimer = setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => {
        const entries = Object.entries(prev).filter(([, v]) => v.expiresAt > now);
        if (entries.length === Object.keys(prev).length) return prev;
        return Object.fromEntries(entries);
      });
    }, 1000);

    return () => {
      closedByCleanup = true;
      clearInterval(pruneTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [currentUser?.id, soundEnabled]);

  // Typing ping throttled
  const notifyTyping = () => {
    if (!currentUser || wsRef.current?.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 1500) return;
    lastTypingSentRef.current = now;
    try {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat:typing',
          roomId: activeChatId,
          userId: currentUser.id,
          userName: currentUser.name,
        })
      );
    } catch {}
  };

  // Messages for active room
  const chatMessages = useMemo(() => {
    const serverMsgs = messages.filter((m) => m.roomId === activeChatId);
    if (serverMsgs.length > 0) return serverMsgs;

    if (activeChatId === 'ai_tutor') {
      return [
        {
          id: 'ai_welcome_1',
          roomId: 'ai_tutor',
          senderId: 'kitest_ai_bot',
          senderName: 'KITEST AI 🤖',
          senderUsername: 'kitest_ai',
          senderRole: 'ai' as const,
          isAi: true,
          text: `Salom${currentUser ? `, ${currentUser.name.split(' ')[0]}` : ''}! 👋 Men — KITEST AI!\n\nMenga istalgan savol, kod, rasm, video yoki ovozli xabar yuboring — darhol javob beraman!`,
          reactions: { '🔥': ['sys'] },
          createdAt: new Date(Date.now() - 60000).toISOString(),
        },
      ];
    }
    return [];
  }, [messages, activeChatId, currentUser]);

  useEffect(() => {
    const box = messagesContainerRef.current;
    if (box) {
      box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    }
  }, [chatMessages.length]);

  // Send payload (shared by text, media, voice, sticker, GIF)
  const dispatchMessage = async (opts: {
    text?: string;
    imageUrl?: string;
    videoUrl?: string;
    audioDataUrl?: string;
    voiceDurationSec?: number;
    gifLabel?: string;
    stickerEmoji?: string;
    stickerLabel?: string;
    stickerAnim?: string;
    fileUrl?: string;
    fileName?: string;
    fileSize?: string;
  }) => {
    if (!currentUser) {
      onRequireLogin();
      return;
    }

    const cleanText = String(opts.text ?? '').trim();
    if (
      !cleanText &&
      !opts.imageUrl &&
      !opts.videoUrl &&
      !opts.audioDataUrl &&
      !opts.gifLabel &&
      !opts.stickerEmoji &&
      !opts.fileUrl
    ) {
      return;
    }

    const resolvedRecipientId =
      activeChat.recipientUser?.id ||
      (activeChatId.startsWith('dm_') ? activeChatId.slice(3) : undefined) ||
      (activeChatId === 'gram_admin_dm'
        ? mergedUsers.find((u) => u.role === 'admin')?.id
        : undefined);

    const displayText =
      cleanText ||
      (opts.audioDataUrl
        ? `🎤 Ovozli xabar${opts.voiceDurationSec ? ` (${opts.voiceDurationSec}s)` : ''}`
        : opts.videoUrl
          ? '🎬 Video xabar'
          : opts.gifLabel
            ? `🎞️ GIF: ${opts.gifLabel}`
            : opts.stickerEmoji
              ? `${opts.stickerEmoji} ${opts.stickerLabel || 'Stiker'}`
              : opts.fileName
                ? `📎 ${opts.fileName}`
                : opts.imageUrl
                  ? '🖼️ Rasm'
                  : '');

    const tempId = `temp_gram_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const optimistic: ChatMessage = {
      id: tempId,
      roomId: activeChatId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderUsername: currentUser.username,
      senderRole: currentUser.role,
      senderAvatarUrl: currentUser.avatarUrl,
      senderAvatarEmoji: currentUser.avatarEmoji,
      isPremium: currentUser.isPremium,
      recipientId: resolvedRecipientId,
      text: displayText,
      imageUrl: opts.imageUrl,
      videoUrl: opts.videoUrl,
      audioDataUrl: opts.audioDataUrl,
      voiceDurationSec: opts.voiceDurationSec,
      gifLabel: opts.gifLabel,
      stickerEmoji: opts.stickerEmoji,
      stickerLabel: opts.stickerLabel,
      stickerAnim: opts.stickerAnim,
      fileUrl: opts.fileUrl,
      fileName: opts.fileName,
      fileSize: opts.fileSize,
      replyTo: replyingTo
        ? { id: replyingTo.id, senderName: replyingTo.senderName, text: replyingTo.text.slice(0, 80) }
        : undefined,
      reactions: {},
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimistic]);
    setInputText('');
    setAttachedImage(null);
    setAttachedVideo(null);
    setAttachedFile(null);
    setReplyingTo(null);
    setPickerOpen(false);
    setAttachMenuOpen(false);
    playKitestSound('success', soundEnabled);

    try {
      const headers = getFastChatHeaders({ 'Content-Type': 'application/json' });
      const lightweightUserSnapshot = {
        id: currentUser.id,
        name: currentUser.name,
        username: currentUser.username,
        email: currentUser.email,
        role: currentUser.role,
        region: currentUser.region,
        avatarEmoji: currentUser.avatarEmoji,
        isPremium: currentUser.isPremium,
      };
      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          clientTempId: tempId,
          roomId: activeChatId,
          senderId: currentUser.id,
          recipientId: resolvedRecipientId,
          userSnapshot: lightweightUserSnapshot,
          text: displayText,
          imageUrl: opts.imageUrl,
          videoUrl: opts.videoUrl,
          audioDataUrl: opts.audioDataUrl,
          voiceDurationSec: opts.voiceDurationSec,
          gifLabel: opts.gifLabel,
          stickerEmoji: opts.stickerEmoji,
          stickerLabel: opts.stickerLabel,
          stickerAnim: opts.stickerAnim,
          fileUrl: opts.fileUrl,
          fileName: opts.fileName,
          fileSize: opts.fileSize,
          askAi: activeChatId === 'ai_tutor',
          replyTo: optimistic.replyTo,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.message) {
        const saved: ChatMessage = data.message;
        setMessages((prev) => {
          // Race-safe reconcile: never delete `saved` if WS already delivered it before fetch resolved
          const hasSaved = prev.some((m) => m.id === saved.id);
          if (hasSaved) {
            return prev
              .filter((m) => m.id !== tempId)
              .map((m) => (m.id === saved.id ? saved : m));
          }
          const hasTemp = prev.some((m) => m.id === tempId);
          if (hasTemp) {
            return prev.map((m) => (m.id === tempId ? saved : m));
          }
          return [...prev, saved].slice(-500);
        });
      } else if (!res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        showNotice(data.error || 'Xabar yuborib bölmadi. Qayta urinib köring.');
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      showNotice('Tarmoq xatosi — xabar yuborilmadi, qayta urinib köring.');
    }
  };

  const handleSendText = () => {
    void dispatchMessage({
      text: inputText,
      imageUrl: attachedImage || undefined,
      videoUrl: attachedVideo || undefined,
      fileUrl: attachedFile?.url,
      fileName: attachedFile?.name,
      fileSize: attachedFile?.size,
    });
  };

  // Real MediaRecorder voice message recording!
  const stopVoiceStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => () => stopVoiceStream(), []);

  const handleToggleVoiceRecord = async () => {
    if (!currentUser) {
      onRequireLogin();
      return;
    }

    if (isRecordingVoice && mediaRecorderRef.current) {
      setIsRecordingVoice(false);
      mediaRecorderRef.current.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      showNotice('Brauzeringiz ovoz yozishni qöllab-quvvatlamaydi.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordSecRef.current = 0;
      setRecordingSeconds(0);
      setIsRecordingVoice(true);
      playKitestSound('click', soundEnabled);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const finalSec = Math.max(1, recordSecRef.current);
        stopVoiceStream();
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        if (blob.size > 5 * 1024 * 1024) {
          showNotice('Ovozli xabar 5 MB dan oşmasliği kerak!');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          void dispatchMessage({
            audioDataUrl: String(reader.result || ''),
            voiceDurationSec: finalSec,
          });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      timerRef.current = setInterval(() => {
        recordSecRef.current += 1;
        setRecordingSeconds(recordSecRef.current);
      }, 1000);
    } catch {
      stopVoiceStream();
      setIsRecordingVoice(false);
      showNotice('Mikrofonga ruxsat berilmadi.');
    }
  };

  // Real photo / video / file upload handlers
  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>, kind: 'image' | 'video' | 'doc') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const maxBytes = kind === 'image' ? 8 * 1024 * 1024 : 14 * 1024 * 1024;
    if (file.size > maxBytes) {
      showNotice(`Fayl hajmi ${kind === 'image' ? '8' : '14'} MB dan oşmasliği kerak!`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (kind === 'image') setAttachedImage(dataUrl);
      else if (kind === 'video') setAttachedVideo(dataUrl);
      else setAttachedFile({ url: dataUrl, name: file.name, size: formatFileSize(file.size) });
      setAttachMenuOpen(false);
    };
    reader.readAsDataURL(file);
  };

  const handleReact = async (msgId: string, emoji: string) => {
    if (!currentUser) {
      onRequireLogin();
      return;
    }
    playKitestSound('click', soundEnabled);
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId) return m;
        const r = { ...m.reactions };
        const arr = r[emoji] || [];
        if (arr.includes(currentUser.id)) {
          r[emoji] = arr.filter((uid) => uid !== currentUser.id);
          if (r[emoji].length === 0) delete r[emoji];
        } else {
          r[emoji] = [...arr, currentUser.id];
        }
        return { ...m, reactions: r };
      })
    );
    try {
      const headers = getFastChatHeaders({ 'Content-Type': 'application/json' });
      await fetch(`/api/chat/messages/${encodeURIComponent(msgId)}/react`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ messageId: msgId, emoji, userId: currentUser.id }),
      });
    } catch {}
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDelete = async (msgId: string) => {
    if (!currentUser) return;
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    try {
      const headers = getFastChatHeaders();
      await fetch(`/api/chat/messages/${encodeURIComponent(msgId)}`, { method: 'DELETE', headers });
    } catch {}
  };

  const handleNavJump = (screen: string) => {
    window.dispatchEvent(
      new CustomEvent('kitest:ai_action', { detail: { action: 'navigate', screen } })
    );
  };

  const onlineCount = useMemo(
    () => mergedUsers.filter((u) => u.isOnline).length,
    [mergedUsers]
  );

  const typingList = Object.values(typingUsers);

  const navItems = [
    { label: 'Boş sahifa', icon: Home, onClick: () => handleNavJump('home') },
    { label: 'Chat', icon: MessageCircle, active: true, onClick: () => setMobileShowChat(false) },
    { label: 'Video kurslar', icon: PlayCircle, onClick: () => handleNavJump('courses') },
    { label: '3D Kitoblar', icon: BookOpen, onClick: () => handleNavJump('books') },
    { label: 'KITESTQuiz', icon: Trophy, onClick: () => handleNavJump('quiz') },
    { label: 'AI yordamçi', icon: Sparkles, onClick: () => handleNavJump('ai_studio') },
  ];

  return (
    <div className="relative flex h-[calc(100dvh-6.25rem)] max-h-[calc(100dvh-6.25rem)] min-h-[540px] max-w-[1440px] mx-auto rounded-[28px] border border-sky-400/25 bg-[#050c24] shadow-[0_24px_80px_rgba(2,8,28,0.85)] overflow-hidden text-slate-100">
      {/* Subtle twinkling cosmic stars backdrop */}
      {newYearOn && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-0">
          {[
            { top: '6%', left: '12%', s: 3, d: 2.2 },
            { top: '14%', left: '42%', s: 2, d: 3.1 },
            { top: '9%', left: '78%', s: 3, d: 2.6 },
            { top: '26%', left: '63%', s: 2, d: 3.5 },
            { top: '44%', left: '89%', s: 3, d: 2.9 },
            { top: '72%', left: '18%', s: 2, d: 2.4 },
            { top: '83%', left: '54%', s: 3, d: 3.2 },
            { top: '65%', left: '82%', s: 2, d: 2.8 },
          ].map((st, idx) => (
            <motion.span
              key={idx}
              animate={{ opacity: [0.25, 0.95, 0.25], scale: [0.8, 1.35, 0.8] }}
              transition={{ duration: st.d, repeat: Infinity, delay: idx * 0.25 }}
              className="absolute rounded-full bg-sky-200"
              style={{ top: st.top, left: st.left, width: st.s, height: st.s }}
            />
          ))}
        </div>
      )}

      {/* ========= 1. LEFT BRAND / NAV RAIL (Desktop xl+) ========= */}
      <nav className="relative z-10 hidden xl:flex w-52 shrink-0 flex-col border-r border-sky-400/15 bg-gradient-to-b from-[#081332]/95 via-[#07112b]/95 to-[#09173a]/95 p-3.5">
        <div className="flex flex-col items-center text-center pt-1 pb-4 border-b border-sky-400/15">
          <KitestGramLogo showHat={newYearOn} size="lg" />
          <div className="mt-1.5 text-sm font-extrabold tracking-wider text-white">KITESTGRAMM</div>
          <div className="text-[10.5px] text-sky-200/70">Bilim • AI • İmconiyat</div>
        </div>

        <div className="mt-4 space-y-1 flex-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs font-semibold transition-all cursor-pointer ${
                  item.active
                    ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-[0_0_22px_rgba(59,130,246,0.55)]'
                    : 'text-sky-100/80 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
          {newYearOn && (
            <button
              type="button"
              onClick={() => {
                triggerSantaFlightNow();
                triggerScreenEmotionBurst('🎄', 10);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-xs font-semibold text-amber-200 hover:bg-amber-400/10 transition-colors cursor-pointer"
            >
              <span>🎅</span>
              <span>Qorboboni uçiriş</span>
            </button>
          )}
        </div>

        {newYearOn && (
          <div className="mt-3 rounded-2xl border border-amber-300/25 bg-gradient-to-br from-amber-500/15 via-blue-900/40 to-rose-500/15 p-3 text-center">
            <div className="text-xs font-extrabold italic text-amber-200 leading-tight">
              Yangi Yil muborak!
            </div>
            <div className="mt-1 text-[10px] text-sky-100/75">
              KITESTGRAMM bilan yanada bilimli böling! ❤️
            </div>
          </div>
        )}
      </nav>

      {/* ========= 2. CHATS SIDEBAR ========= */}
      <aside
        className={`relative z-10 ${
          mobileShowChat ? 'hidden md:flex' : 'flex'
        } w-full md:w-[300px] lg:w-[320px] shrink-0 min-h-0 flex-col border-r border-sky-400/15 bg-[#081538]/90 backdrop-blur-md`}
      >
        <div className="p-3.5 border-b border-sky-400/15 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="xl:hidden">
                <KitestGramLogo showHat={newYearOn} size="sm" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-white leading-tight">Chatlar</h2>
                <div className="flex items-center gap-1.5 text-[10.5px] text-sky-200/70">
                  <span className={`w-1.5 h-1.5 rounded-full ${isWsLive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                  <span>{mergedUsers.length} foydalanuvçi • {onlineCount} onlayn</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {onOpenMajlis && (
                <button
                  type="button"
                  onClick={onOpenMajlis}
                  title="Video Majlis"
                  className="w-8 h-8 rounded-xl bg-white/8 hover:bg-sky-500/25 border border-sky-400/20 flex items-center justify-center text-sky-200 cursor-pointer"
                >
                  <Radio className="w-4 h-4" />
                </button>
              )}
              {onOpenInviteModal && (
                <button
                  type="button"
                  onClick={() => onOpenInviteModal({ defaultType: 'kitestgram' })}
                  title="Taklif yuboriş"
                  className="w-8 h-8 rounded-xl bg-white/8 hover:bg-sky-500/25 border border-sky-400/20 flex items-center justify-center text-sky-200 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-sky-300/60 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Foydalanuvçi yoki chat qidiriş..."
              className="w-full pl-9 pr-3 py-2 rounded-2xl bg-[#0c1d49] border border-sky-400/20 text-xs text-white placeholder-sky-200/45 focus:outline-none focus:border-sky-400/60"
            />
          </div>

          {/* Clean underline filter tabs */}
          <div className="flex items-center justify-between border-b border-sky-400/15 text-xs font-semibold">
            {(
              [
                ['all', 'Barçasi'],
                ['ai', 'AI'],
                ['friends', 'Döstlar'],
                ['groups', 'Guruhlar'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`pb-2 px-1.5 border-b-2 transition-colors cursor-pointer ${
                  activeTab === key
                    ? 'border-sky-400 text-sky-200'
                    : 'border-transparent text-sky-200/55 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable ALL chats & users list */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
          {filteredChats.map((chat) => {
            const isSelected = chat.id === activeChatId;
            const unread = unreadByRoom[chat.id] || 0;
            const lastMsg = lastMessageByRoom.get(chat.id);
            return (
              <button
                key={chat.id}
                type="button"
                onClick={() => {
                  setActiveChatId(chat.id);
                  setMobileShowChat(true);
                }}
                className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-all cursor-pointer border ${
                  isSelected
                    ? 'bg-gradient-to-r from-blue-600/35 to-sky-500/20 border-sky-400/45 shadow-[0_0_18px_rgba(56,189,248,0.18)]'
                    : 'border-transparent hover:bg-white/6'
                }`}
              >
                <div className="relative shrink-0">
                  {chat.avatarUrl ? (
                    <img
                      src={chat.avatarUrl}
                      alt={chat.name}
                      className="w-11 h-11 rounded-full object-cover border border-sky-300/30"
                    />
                  ) : (
                    <div
                      className={`w-11 h-11 rounded-full ${
                        chat.avatarColor || 'bg-blue-600'
                      } flex items-center justify-center text-lg shadow-md border border-white/15`}
                    >
                      {chat.type === 'ai' ? <Bot className="w-5 h-5 text-white" /> : chat.avatarEmoji || '💬'}
                    </div>
                  )}
                  {chat.isOnline && (
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#081538]" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-xs font-bold text-white truncate">{chat.name}</span>
                      {chat.isVerified && <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                    </div>
                    {lastMsg && (
                      <span className="text-[10px] text-sky-200/50 shrink-0">
                        {formatTime(lastMsg.createdAt)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 mt-0.5">
                    <span className="text-[11px] text-sky-200/65 truncate">
                      {lastMsg ? lastMsg.text : chat.subtitle}
                    </span>
                    {unread > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {unread}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {filteredChats.length === 0 && (
            <div className="py-10 text-center text-xs text-sky-200/50">
              Heç narsa topilmadi
            </div>
          )}
        </div>
      </aside>

      {/* ========= 3. ACTIVE CHAT STAGE ========= */}
      <main
        className={`relative z-10 ${
          mobileShowChat ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 min-h-0 flex-col bg-gradient-to-b from-[#07153a]/90 via-[#05102b]/95 to-[#061333]/95`}
      >
        {/* Chat Header */}
        <header className="px-4 py-3 border-b border-sky-400/15 bg-[#0a1b44]/85 backdrop-blur-md flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileShowChat(false)}
              className="md:hidden w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="relative shrink-0">
              {activeChat.avatarUrl ? (
                <img
                  src={activeChat.avatarUrl}
                  alt={activeChat.name}
                  className="w-10 h-10 rounded-full object-cover border border-sky-300/35"
                />
              ) : (
                <div
                  className={`w-10 h-10 rounded-full ${
                    activeChat.avatarColor || 'bg-blue-600'
                  } flex items-center justify-center text-lg border border-white/15`}
                >
                  {activeChat.type === 'ai' ? <Bot className="w-5 h-5 text-white" /> : activeChat.avatarEmoji || '💬'}
                </div>
              )}
              {activeChat.isOnline && (
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0a1b44]" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-extrabold text-white truncate">{activeChat.name}</h3>
                {activeChat.isVerified && <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />}
              </div>
              <div className="text-[11px] text-emerald-300/90 truncate">
                {typingList.length > 0
                  ? `${typingList.map((t) => t.name).join(', ')} yozmoqda...`
                  : activeChat.isOnline
                    ? 'Onlayn ●'
                    : activeChat.subtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onStartCall && activeChat.recipientUser && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onStartCall(
                      {
                        id: activeChat.recipientUser!.id,
                        name: activeChat.recipientUser!.name,
                        username: activeChat.recipientUser!.username,
                        avatarUrl: activeChat.recipientUser!.avatarUrl,
                        role: activeChat.recipientUser!.role,
                      },
                      'voice'
                    )
                  }
                  title="Ovozli qönğiroq"
                  className="w-9 h-9 rounded-xl hover:bg-sky-500/20 text-sky-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStartCall(
                      {
                        id: activeChat.recipientUser!.id,
                        name: activeChat.recipientUser!.name,
                        username: activeChat.recipientUser!.username,
                        avatarUrl: activeChat.recipientUser!.avatarUrl,
                        role: activeChat.recipientUser!.role,
                      },
                      'video'
                    )
                  }
                  title="Video qönğiroq"
                  className="w-9 h-9 rounded-xl hover:bg-sky-500/20 text-sky-200 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Video className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => triggerScreenEmotionBurst(newYearOn ? '❄️' : '✨', 12)}
              title="Qişki emotsiya"
              className="w-9 h-9 rounded-xl hover:bg-sky-500/20 text-sky-200 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Winter hero banner inside chat */}
        {newYearOn && (
          <div className="mx-3 mt-3 px-4 py-2.5 rounded-2xl border border-amber-300/25 bg-gradient-to-r from-[#0d2259]/90 via-[#122e73]/85 to-[#0b1f4f]/90 flex items-center justify-between gap-3 shrink-0 shadow-[0_6px_24px_rgba(37,99,235,0.22)]">
            <div className="min-w-0">
              <div className="text-xs font-extrabold tracking-wide text-amber-200 truncate">
                KITESTGRAMM • Yangi Yil muborak! ✨
              </div>
              <div className="text-[10.5px] text-sky-100/75 truncate">
                Video, rasm, ovozli xabar, GIF, stiker va fayllar 1 soniyada yetib boradi!
              </div>
            </div>
            <span className="text-xl shrink-0">🎄</span>
          </div>
        )}

        {/* Notice toast */}
        <AnimatePresence>
          {statusNotice && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mx-4 mt-2 px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-xs text-rose-100"
            >
              {statusNotice}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Messages Stream */}
        <div
          ref={messagesContainerRef}
          className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 space-y-3"
        >
          {chatMessages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center py-10">
              <div className="text-5xl mb-2">💬</div>
              <div className="text-sm font-bold text-white">Suhbatni boşlang!</div>
              <div className="text-xs text-sky-200/60 mt-1 max-w-xs">
                Xabar, rasm, video, ovozli xabar, animatsiyali stiker yoki GIF yuboring.
              </div>
            </div>
          )}

          {chatMessages.map((msg) => {
            const isMine = currentUser && msg.senderId === currentUser.id;
            const isStickerOnly = Boolean(msg.stickerEmoji) && !msg.imageUrl && !msg.videoUrl && !msg.audioDataUrl;
            const reactionEntries = Object.entries(msg.reactions || {});
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.16 }}
                className={`group flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
              >
                {!isMine && (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-sm shrink-0 overflow-hidden border border-sky-300/30">
                    {(msg.senderAvatarUrl || avatarByUserId.get(msg.senderId)) ? (
                      <img
                        src={msg.senderAvatarUrl || avatarByUserId.get(msg.senderId)}
                        alt={msg.senderName}
                        className="w-full h-full object-cover"
                      />
                    ) : msg.isAi ? (
                      <Bot className="w-4 h-4 text-white" />
                    ) : (
                      <span>{msg.senderAvatarEmoji || msg.senderName.charAt(0).toUpperCase()}</span>
                    )}
                  </div>
                )}

                <div className={`max-w-[82%] sm:max-w-[68%] flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`relative rounded-2xl transition-all ${
                      isStickerOnly
                        ? 'bg-transparent p-1'
                        : isMine
                          ? 'bg-gradient-to-br from-[#2563eb] via-[#2b70f5] to-[#1d4ed8] text-white rounded-br-sm px-3.5 py-2.5 shadow-[0_8px_24px_rgba(37,99,235,0.35)] border border-sky-300/25'
                          : 'bg-[#0f1f48]/95 text-slate-100 rounded-bl-sm px-3.5 py-2.5 border border-sky-400/20 shadow-[0_8px_24px_rgba(2,8,28,0.45)]'
                    }`}
                  >
                    {!isMine && !isStickerOnly && (
                      <div className="text-[11px] font-bold text-sky-300 mb-0.5 flex items-center gap-1">
                        <span>{msg.senderName}</span>
                        {msg.senderRole === 'admin' && <span title="Admin">👑</span>}
                      </div>
                    )}

                    {/* Reply preview */}
                    {msg.replyTo && !isStickerOnly && (
                      <div className="mb-1.5 pl-2 border-l-2 border-sky-300/80 text-[11px] opacity-85 truncate max-w-xs">
                        <span className="font-bold">{msg.replyTo.senderName}:</span> {msg.replyTo.text}
                      </div>
                    )}

                    {/* Image */}
                    {msg.imageUrl && (
                      <img
                        src={msg.imageUrl}
                        alt="Rasm"
                        onClick={() => setLightboxImage(msg.imageUrl!)}
                        className="mb-1.5 rounded-xl max-h-72 w-auto object-cover cursor-pointer border border-white/15"
                      />
                    )}

                    {/* Inline Video Player */}
                    {msg.videoUrl && (
                      <div className="mb-1.5 rounded-xl overflow-hidden bg-black border border-white/15 max-w-sm">
                        <video src={msg.videoUrl} controls playsInline className="w-full max-h-72 object-contain" />
                      </div>
                    )}

                    {/* Real Voice Message */}
                    {msg.audioDataUrl && (
                      <div className="mb-1">
                        <VoiceMessagePlayer
                          msgId={msg.id}
                          audioDataUrl={msg.audioDataUrl}
                          durationSec={msg.voiceDurationSec}
                          isMine={Boolean(isMine)}
                          playingId={playingVoiceId}
                          setPlayingId={setPlayingVoiceId}
                        />
                      </div>
                    )}

                    {/* Animated Sticker (smooth hover + lightweight bounce on mount only to avoid lag) */}
                    {msg.stickerEmoji && (
                      <div className="flex flex-col items-center py-1">
                        <motion.span
                          className="text-7xl leading-none select-none cursor-default"
                          initial={{ scale: 0.72, y: 10 }}
                          animate={{ scale: 1, y: 0 }}
                          whileHover={getStickerAnimation(msg.stickerAnim)}
                          transition={{ duration: 0.45, ease: 'easeOut' }}
                        >
                          {msg.stickerEmoji}
                        </motion.span>
                        {msg.stickerLabel && (
                          <span className="mt-1 px-2 py-0.5 rounded-full bg-[#091533]/90 border border-sky-400/30 text-[10px] font-bold text-sky-200">
                            {msg.stickerLabel}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Animated GIF Card (crisp lightweight CSS pulse on badge instead of heavy infinite loop) */}
                    {msg.gifLabel && (
                      (() => {
                        const preset = ANIMATED_GIFS.find((g) => g.label === msg.gifLabel) || ANIMATED_GIFS[0];
                        return (
                          <motion.div
                            whileHover={{ scale: 1.03 }}
                            className={`mb-1 w-64 h-36 rounded-2xl bg-gradient-to-br ${preset.gradient} relative overflow-hidden border border-white/20 flex flex-col items-center justify-center text-center p-3 shadow-lg`}
                          >
                            <div className="text-5xl mb-1 transition-transform duration-300 hover:scale-125">
                              {preset.emoji}
                            </div>
                            <div className={`text-sm font-black ${preset.accent}`}>{msg.gifLabel}</div>
                            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/45 text-[9px] font-black tracking-wider text-white">
                              GIF
                            </span>
                          </motion.div>
                        );
                      })()
                    )}

                    {/* File Attachment */}
                    {msg.fileUrl && (
                      <a
                        href={msg.fileUrl}
                        download={msg.fileName || 'fayl'}
                        className="mb-1.5 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-black/25 hover:bg-black/40 border border-white/15 text-xs max-w-xs"
                      >
                        <FileText className="w-5 h-5 text-sky-300 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-bold truncate">{msg.fileName || 'Fayl'}</div>
                          {msg.fileSize && <div className="text-[10px] opacity-75">{msg.fileSize}</div>}
                        </div>
                        <Download className="w-4 h-4 shrink-0 text-sky-200" />
                      </a>
                    )}

                    {/* Text (hide duplicate caption for sticker/GIF cards) */}
                    {msg.text && !isStickerOnly && !msg.gifLabel && !msg.audioDataUrl && (
                      <div className="text-xs sm:text-[13.5px] whitespace-pre-wrap leading-relaxed break-words">
                        {msg.text}
                      </div>
                    )}

                    {/* Timestamp + delivery ticks */}
                    <div
                      className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                        isMine ? 'text-blue-100/80' : 'text-sky-200/55'
                      }`}
                    >
                      <span>{formatTime(msg.createdAt)}</span>
                      {isMine && <CheckCheck className="w-3.5 h-3.5 text-sky-200" />}
                    </div>

                    {/* Hover quick actions */}
                    <div
                      className={`absolute -top-3 ${
                        isMine ? 'left-0 -translate-x-full pr-1' : 'right-0 translate-x-full pl-1'
                      } hidden group-hover:flex items-center gap-0.5 z-20`}
                    >
                      {['❤️', '🔥', '👍'].map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => void handleReact(msg.id, em)}
                          className="w-6 h-6 rounded-full bg-[#0c1d49] border border-sky-400/30 hover:scale-125 text-xs flex items-center justify-center cursor-pointer transition-transform"
                        >
                          {em}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setReplyingTo(msg)}
                        title="Javob beriş"
                        className="w-6 h-6 rounded-full bg-[#0c1d49] border border-sky-400/30 text-sky-200 flex items-center justify-center cursor-pointer"
                      >
                        <Reply className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.text)}
                        title="Nusxalaş"
                        className="w-6 h-6 rounded-full bg-[#0c1d49] border border-sky-400/30 text-sky-200 flex items-center justify-center cursor-pointer"
                      >
                        {copiedId === msg.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      </button>
                      {(isMine || currentUser?.role === 'admin' || currentUser?.email?.toLowerCase() === ADMIN_EMAIL) && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(msg.id)}
                          title="Öçiriş"
                          className="w-6 h-6 rounded-full bg-[#0c1d49] border border-rose-400/40 text-rose-300 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Reaction pills */}
                  {reactionEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {reactionEntries.map(([em, uids]) => {
                        const mine = currentUser && uids.includes(currentUser.id);
                        return (
                          <button
                            key={em}
                            type="button"
                            onClick={() => void handleReact(msg.id, em)}
                            className={`px-2 py-0.5 rounded-full text-[11px] flex items-center gap-1 border cursor-pointer ${
                              mine
                                ? 'bg-sky-500/30 border-sky-400/60 text-white'
                                : 'bg-[#0b1c45] border-sky-400/20 text-sky-200'
                            }`}
                          >
                            <span>{em}</span>
                            <span className="font-bold">{uids.length}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Media attachment preview strip */}
        {(attachedImage || attachedVideo || attachedFile || replyingTo) && (
          <div className="px-4 py-2 border-t border-sky-400/15 bg-[#0a1b44]/95 flex flex-wrap items-center gap-2 shrink-0">
            {replyingTo && (
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-xl bg-sky-500/15 border border-sky-400/30 text-xs max-w-xs">
                <Reply className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span className="truncate">{replyingTo.senderName}: {replyingTo.text}</span>
                <button type="button" onClick={() => setReplyingTo(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {attachedImage && (
              <div className="relative">
                <img src={attachedImage} alt="preview" className="w-12 h-12 rounded-xl object-cover border border-sky-300/40" />
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
            {attachedVideo && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-xs">
                <Film className="w-4 h-4 text-indigo-300" />
                <span>Video tayyor</span>
                <button type="button" onClick={() => setAttachedVideo(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {attachedFile && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-xs">
                <FileText className="w-4 h-4 text-emerald-300" />
                <span className="truncate max-w-[160px]">{attachedFile.name}</span>
                <button type="button" onClick={() => setAttachedFile(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3-Tab Emoji / GIF / Sticker Picker */}
        <AnimatePresence>
          {pickerOpen && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="mx-3 mb-2 rounded-2xl border border-sky-400/25 bg-[#0a193f]/98 backdrop-blur-xl shadow-2xl overflow-hidden shrink-0"
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-sky-400/15">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['emoji', 'Emoji'],
                      ['gif', 'GIF'],
                      ['sticker', 'Stikerlar'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setPickerTab(k)}
                      className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        pickerTab === k
                          ? 'bg-sky-500 text-white'
                          : 'text-sky-200/70 hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setPickerOpen(false)} className="text-sky-200/70 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 max-h-52 overflow-y-auto">
                {pickerTab === 'emoji' && (
                  <div className="grid grid-cols-8 sm:grid-cols-12 gap-1.5">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setInputText((prev) => prev + em)}
                        className="h-9 rounded-xl hover:bg-white/10 text-xl flex items-center justify-center cursor-pointer transition-transform hover:scale-125"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {pickerTab === 'gif' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ANIMATED_GIFS.map((gif) => (
                      <button
                        key={gif.id}
                        type="button"
                        onClick={() => void dispatchMessage({ gifLabel: gif.label })}
                        className={`h-20 rounded-xl bg-gradient-to-br ${gif.gradient} p-2 flex flex-col items-center justify-center text-center border border-white/15 hover:scale-[1.03] transition-transform cursor-pointer`}
                      >
                        <span className="text-2xl">{gif.emoji}</span>
                        <span className={`text-[10px] font-extrabold truncate max-w-full ${gif.accent}`}>{gif.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {pickerTab === 'sticker' && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {ANIMATED_STICKERS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          void dispatchMessage({
                            stickerEmoji: st.emoji,
                            stickerLabel: st.label,
                            stickerAnim: st.anim,
                          })
                        }
                        className={`rounded-xl bg-gradient-to-br ${st.bg} border border-sky-300/20 p-2 flex flex-col items-center justify-center hover:scale-105 transition-transform cursor-pointer`}
                      >
                        <span className="text-3xl leading-none transition-transform duration-200 group-hover:scale-125">
                          {st.emoji}
                        </span>
                        <span className="text-[9.5px] font-bold text-sky-100 mt-1 truncate max-w-full">
                          {st.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Attachment Menu */}
        <AnimatePresence>
          {attachMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="mx-3 mb-2 p-2 rounded-2xl border border-sky-400/25 bg-[#0a193f]/98 flex items-center gap-2 shrink-0"
            >
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/30 text-xs font-bold text-sky-100 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-sky-300" />
                Rasm
              </button>
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/30 text-xs font-bold text-indigo-100 cursor-pointer"
              >
                <Film className="w-4 h-4 text-indigo-300" />
                Video
              </button>
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/30 text-xs font-bold text-emerald-100 cursor-pointer"
              >
                <FileText className="w-4 h-4 text-emerald-300" />
                Fayl
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hidden real file inputs */}
        <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handlePickFile(e, 'image')} />
        <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={(e) => handlePickFile(e, 'video')} />
        <input ref={docInputRef} type="file" accept=".pdf,.doc,.docx,.txt,.zip,.py,.js,.ts,.json,.csv,.pptx" className="hidden" onChange={(e) => handlePickFile(e, 'doc')} />

        {/* Composer Bar */}
        <div className="p-3 border-t border-sky-400/15 bg-[#09173a]/90 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 px-2 py-1.5 rounded-full bg-[#0d1f4c] border border-sky-400/25 shadow-[0_0_24px_rgba(37,99,235,0.18)]">
            <button
              type="button"
              onClick={() => {
                setAttachMenuOpen(false);
                setPickerOpen((v) => !v);
              }}
              title="Emoji, GIF va Stikerlar"
              className="w-9 h-9 rounded-full hover:bg-white/10 text-sky-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Smile className="w-5 h-5" />
            </button>

            {isRecordingVoice ? (
              <div className="flex-1 flex items-center gap-2 px-2 text-xs font-bold text-rose-300">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
                <span>
                  Ovoz yozilmoqda... {Math.floor(recordingSeconds / 60)}:
                  {String(recordingSeconds % 60).padStart(2, '0')}
                </span>
              </div>
            ) : (
              <input
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  notifyTyping();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendText();
                  }
                }}
                placeholder="Xabar yozing..."
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-white placeholder-sky-200/45 focus:outline-none px-1"
              />
            )}

            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                setAttachMenuOpen((v) => !v);
              }}
              title="Rasm, video yoki fayl biriktiriş"
              className="w-9 h-9 rounded-full hover:bg-white/10 text-sky-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerScreenEmotionBurst('🎁', 12);
                void dispatchMessage({
                  stickerEmoji: '🎁',
                  stickerLabel: 'Bayram sovğasi!',
                  stickerAnim: 'tada',
                });
              }}
              title="Sovğa yuboriş"
              className="hidden sm:flex w-9 h-9 rounded-full hover:bg-white/10 text-amber-300 items-center justify-center shrink-0 cursor-pointer"
            >
              <Gift className="w-4 h-4" />
            </button>

            {inputText.trim() || attachedImage || attachedVideo || attachedFile ? (
              <button
                type="button"
                onClick={handleSendText}
                title="Yuboriş"
                className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-600 to-sky-400 hover:brightness-110 text-white flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(56,189,248,0.55)] cursor-pointer transition-all"
              >
                <Send className="w-4 h-4 -rotate-6" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleToggleVoiceRecord()}
                title={isRecordingVoice ? 'Töxtatiş va yuboriş' : 'Ovozli xabar yoziş'}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                  isRecordingVoice
                    ? 'bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.65)] animate-pulse'
                    : 'bg-gradient-to-tr from-blue-600 to-sky-400 text-white hover:brightness-110'
                }`}
              >
                {isRecordingVoice ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      </main>

      {/* ========= 4. RIGHT PROFILE / REAL STATS RAIL (Desktop 2xl+) ========= */}
      <aside className="relative z-10 hidden 2xl:flex w-64 shrink-0 flex-col border-l border-sky-400/15 bg-gradient-to-b from-[#081332]/95 via-[#07112b]/95 to-[#09183f]/95 p-4">
        <div className="flex flex-col items-center text-center pt-2">
          <KitestGramLogo showHat={newYearOn} size="lg" />
          <div className="mt-2 flex items-center gap-1">
            <h3 className="text-sm font-extrabold text-white">KITESTGRAMM</h3>
            <ShieldCheck className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-[11px] text-sky-200/60">@kitestgramm</div>
          <p className="mt-2 text-[11.5px] text-sky-100/80 leading-relaxed">
            Ta&apos;lim, AI va jonli muloqot bitta platformada!
          </p>
        </div>

        {/* Real Live Statistics */}
        <div className="mt-5 rounded-2xl border border-sky-400/20 bg-[#0d1f4c]/75 p-3.5 space-y-3">
          <div className="text-xs font-extrabold text-white">Jonli statistika</div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/25 flex items-center justify-center text-sky-300">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-black text-white">{mergedUsers.length}</div>
              <div className="text-[10.5px] text-sky-200/65">Foydalanuvçilar</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-300">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <div>
              <div className="text-sm font-black text-white">{onlineCount}</div>
              <div className="text-[10.5px] text-sky-200/65">Hozir onlayn</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/25 flex items-center justify-center text-indigo-300">
              <Bookmark className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-black text-white">{messages.length}</div>
              <div className="text-[10.5px] text-sky-200/65">Saqlangan xabarlar</div>
            </div>
          </div>
        </div>

        {newYearOn && (
          <div className="mt-auto pt-4 flex flex-col items-center">
            <WinterSnowman />
          </div>
        )}
      </aside>

      {/* Photo Lightbox */}
      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <img src={lightboxImage} alt="Rasm" className="max-w-full max-h-[88vh] rounded-2xl shadow-2xl" />
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
