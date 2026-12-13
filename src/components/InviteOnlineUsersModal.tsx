import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  UserPlus,
  Search,
  Check,
  Gamepad2,
  Swords,
  Video,
  Send,
  FileText,
  ArrowRightLeft,
  Sparkles,
  Loader2,
  Phone,
} from 'lucide-react';
import { User, OnlinePresenceUser } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import { playKitestSound } from './KitestEmblem';

export type InviteActivityType =
  | 'quiz'
  | 'duel'
  | 'majlis'
  | 'kitestgram'
  | 'test'
  | 'trade'
  | 'voice_call'
  | 'video_call'
  | 'custom';

export interface InviteModalOptions {
  defaultType?: InviteActivityType;
  targetUserId?: string;
  pin?: string;
  testId?: string;
  testTitle?: string;
}

interface InviteOnlineUsersModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  onlineUsers: OnlinePresenceUser[];
  allUsers: User[];
  soundEnabled?: boolean;
  initialOptions?: InviteModalOptions | null;
  onRequireLogin: () => void;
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

const ACTIVITY_OPTIONS: Array<{
  id: InviteActivityType;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
  color: string;
}> = [
  {
    id: 'voice_call',
    label: "Ovozli Qo'ng'iroq",
    desc: 'Jonli WebRTC ovozli aloqa',
    icon: Phone,
    color: 'from-emerald-600 to-green-600',
  },
  {
    id: 'video_call',
    label: "Video Qo'ng'iroq",
    desc: 'Jonli kamera va ovoz',
    icon: Video,
    color: 'from-sky-600 to-blue-600',
  },
  {
    id: 'quiz',
    label: 'KITEST QUIZ',
    desc: 'Jonli Kahoot viktorina',
    icon: Gamepad2,
    color: 'from-violet-600 to-indigo-600',
  },
  {
    id: 'duel',
    label: '1v1 Duel',
    desc: 'Tezkor algoritm bellashuvi',
    icon: Swords,
    color: 'from-rose-600 to-orange-600',
  },
  {
    id: 'majlis',
    label: 'Video Majlis',
    desc: 'Jonli video dars / suhbat',
    icon: Video,
    color: 'from-pink-600 to-rose-600',
  },
  {
    id: 'kitestgram',
    label: 'KitestGram',
    desc: 'Tezkor shaxsiy chat',
    icon: Send,
    color: 'from-sky-500 to-blue-600',
  },
  {
    id: 'test',
    label: 'Test Yechish',
    desc: 'Birgalikda test ishlash',
    icon: FileText,
    color: 'from-teal-600 to-emerald-600',
  },
  {
    id: 'trade',
    label: 'P2P Savdo',
    desc: 'Tanga va yulduz almashish',
    icon: ArrowRightLeft,
    color: 'from-amber-500 to-orange-600',
  },
];

export const InviteOnlineUsersModal: React.FC<InviteOnlineUsersModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onlineUsers,
  allUsers,
  soundEnabled = true,
  initialOptions,
  onRequireLogin,
  onStartCall,
}) => {
  const [inviteType, setInviteType] = useState<InviteActivityType>('quiz');
  const [pinCode, setPinCode] = useState('');
  const [note, setNote] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sendingToId, setSendingToId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setInviteType(initialOptions?.defaultType || 'quiz');
    setPinCode(initialOptions?.pin || '');
    setNote('');
    setStatusMsg(null);
    setSentIds({});
  }, [isOpen, initialOptions]);

  const combinedDirectory = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        username: string;
        avatarUrl?: string;
        avatarEmoji?: string;
        role?: string;
        isOnline: boolean;
        activity?: string;
      }
    >();

    for (const ou of onlineUsers || []) {
      const uid = ou.userId || (ou as any).id;
      if (!uid || uid === 'guest_active' || uid === currentUser?.id) continue;
      map.set(uid, {
        id: uid,
        name: ou.name || 'Foydalanuvchi',
        username: ou.username || 'user',
        avatarUrl: ou.avatarUrl,
        avatarEmoji: ou.avatarEmoji,
        role: (ou as any).role,
        isOnline: true,
        activity: ou.currentActivity || 'Platformada faol',
      });
    }

    for (const u of allUsers || []) {
      if (!u.id || u.id === currentUser?.id || u.isIncognito) continue;
      const existing = map.get(u.id);
      if (existing) {
        map.set(u.id, {
          ...existing,
          name: u.name || existing.name,
          username: u.username || existing.username,
          avatarUrl: u.avatarUrl || existing.avatarUrl,
          avatarEmoji: u.avatarEmoji || existing.avatarEmoji,
          role: u.role || existing.role,
        });
      } else {
        map.set(u.id, {
          id: u.id,
          name: u.name,
          username: u.username,
          avatarUrl: u.avatarUrl,
          avatarEmoji: u.avatarEmoji,
          role: u.role,
          isOnline: false,
          activity: u.ratingTitle || 'Ishtirokchi',
        });
      }
    }

    let items = Array.from(map.values());
    if (initialOptions?.targetUserId) {
      items.sort((a, b) => {
        if (a.id === initialOptions.targetUserId) return -1;
        if (b.id === initialOptions.targetUserId) return 1;
        return Number(b.isOnline) - Number(a.isOnline);
      });
    } else {
      items.sort((a, b) => Number(b.isOnline) - Number(a.isOnline));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      items = items.filter(
        (u) =>
          (u.name || '').toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q)
      );
    }
    return items.slice(0, 40);
  }, [onlineUsers, allUsers, currentUser?.id, searchQuery, initialOptions?.targetUserId]);

  if (!isOpen) return null;

  const triggerDirectCall = (
    targetUser: {
      id: string;
      name: string;
      username: string;
      avatarUrl?: string;
      role?: string;
    },
    callType: 'voice' | 'video'
  ) => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    if (onStartCall) {
      playKitestSound('click', soundEnabled);
      onStartCall(targetUser, callType);
      onClose();
      return;
    }
    void handleSendInvite(targetUser);
  };

  const handleSendInvite = async (targetUser: {
    id: string;
    name: string;
    username: string;
    avatarUrl?: string;
    role?: string;
  }) => {
    if (!currentUser || currentUser.isIncognito) {
      onRequireLogin();
      return;
    }
    if ((inviteType === 'voice_call' || inviteType === 'video_call') && onStartCall) {
      triggerDirectCall(targetUser, inviteType === 'video_call' ? 'video' : 'voice');
      return;
    }
    setSendingToId(targetUser.id);
    setStatusMsg(null);
    playKitestSound('click', soundEnabled);

    const selectedMeta = ACTIVITY_OPTIONS.find((a) => a.id === inviteType);
    const computedLabel =
      inviteType === 'quiz' && pinCode.trim()
        ? `KITEST QUIZ (PIN: ${pinCode.trim()})`
        : inviteType === 'test' && initialOptions?.testTitle
        ? `Test: ${initialOptions.testTitle}`
        : selectedMeta?.label || 'KITEST Taklif';

    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/invites/send', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          senderId: currentUser.id,
          senderSnapshot: currentUser,
          targetUserId: targetUser.id,
          inviteType,
          activityLabel: computedLabel,
          pin: inviteType === 'quiz' && pinCode.trim() ? pinCode.trim() : undefined,
          testId: initialOptions?.testId,
          testTitle: initialOptions?.testTitle,
          note: note.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        playKitestSound('success', soundEnabled);
        setSentIds((prev) => ({ ...prev, [targetUser.id]: true }));
        setStatusMsg({
          type: 'ok',
          text: `${targetUser.name} ekraniga jonli chaqiruv yuborildi!`,
        });
      } else {
        setStatusMsg({
          type: 'err',
          text: data.error || 'Chaqiruv yuborishda xatolik yuz berdi.',
        });
      }
    } catch {
      setStatusMsg({
        type: 'err',
        text: "Server bilan bog'lanishda xatolik yuz berdi.",
      });
    } finally {
      setSendingToId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-gradient-to-r from-emerald-600/10 via-blue-600/5 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/25">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Qo&apos;ng&apos;iroq va Jonli Chaqiruv
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                To&apos;g&apos;ridan-to&apos;g&apos;ri ovozli/video qo&apos;ng&apos;iroq qiling yoki faoliyatga taklif yuboring
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Activity Type Picker */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Nima uchun chaqirmoqchisiz?
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ACTIVITY_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = inviteType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInviteType(opt.id)}
                    className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-emerald-500/40'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-xl bg-gradient-to-br ${opt.color} text-white flex items-center justify-center shrink-0`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {opt.label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {opt.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional PIN & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {inviteType === 'quiz' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  KITEST QUIZ PIN kodi (ixtiyoriy)
                </label>
                <input
                  type="text"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="Masalan: 482910"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white font-mono"
                />
              </div>
            )}
            <div className={inviteType === 'quiz' ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                Qisqa xabar (ixtiyoriy)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={120}
                placeholder="Masalan: Keling, hozir boshlaymiz!"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          {statusMsg && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold border ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {/* User Search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ism yoki @username bo'yicha qidirish..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Directory List */}
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {combinedDirectory.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                <Sparkles className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                Hozircha boshqa foydalanuvchilar topilmadi.
              </div>
            ) : (
              combinedDirectory.map((person) => {
                const isSending = sendingToId === person.id;
                const isSent = Boolean(sentIds[person.id]);
                const isCallSelected =
                  inviteType === 'voice_call' || inviteType === 'video_call';
                return (
                  <div
                    key={person.id}
                    className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 flex items-center justify-between gap-2 sm:gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        {person.avatarUrl ? (
                          <img
                            src={person.avatarUrl}
                            alt={person.name}
                            className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-indigo-600 text-white font-bold text-sm flex items-center justify-center">
                            {person.avatarEmoji || person.name.charAt(0).toUpperCase()}
                          </div>
                        )}
                        {person.isOnline && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {person.name}
                          </span>
                          {person.isOnline && (
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                              Onlayn
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          @{person.username} · {person.activity}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onStartCall && (
                        <>
                          <button
                            type="button"
                            onClick={() => triggerDirectCall(person, 'voice')}
                            className="p-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white transition-colors cursor-pointer"
                            title={`${person.name}ga ovozli qo'ng'iroq qilish`}
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerDirectCall(person, 'video')}
                            className="p-2 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-600 text-sky-700 dark:text-sky-300 hover:text-white transition-colors cursor-pointer"
                            title={`${person.name}ga video qo'ng'iroq qilish`}
                          >
                            <Video className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={isSending}
                        onClick={() => void handleSendInvite(person)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                          isSent
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                            : isCallSelected
                            ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-xs'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                        }`}
                      >
                        {isSending ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isSent ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Yuborildi</span>
                          </>
                        ) : isCallSelected ? (
                          <>
                            {inviteType === 'video_call' ? (
                              <Video className="w-3.5 h-3.5" />
                            ) : (
                              <Phone className="w-3.5 h-3.5" />
                            )}
                            <span>Qo&apos;ng&apos;iroq</span>
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Chaqirish</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
