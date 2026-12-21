import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  MonitorSmartphone,
  LogOut,
  Users,
  ScanFace,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Copy,
  Eraser,
  ShieldAlert,
} from 'lucide-react';
import { User } from '../types';
import {
  getKitestAuthHeaders,
  setInMemoryUserSessionToken,
} from '../utils/authHeaders';
import { playKitestSound } from './KitestEmblem';
import { FaceIdScannerModal } from './FaceIdScannerModal';

interface SessionRow {
  sessionId: string;
  deviceLabel: string;
  ipMasked: string;
  createdAt: string;
  lastActiveAt: string;
  revokedAt: string | null;
  isCurrent: boolean;
}

interface OtherActiveUserRow {
  userId: string;
  name: string;
  username: string;
  role: string;
  loggedInAt: string;
  deviceLabel: string;
}

interface SecuritySummaryResponse {
  success: boolean;
  isAdmin: boolean;
  security: {
    hasLocalPassword: boolean;
    emailVerified: boolean;
    faceIdEnabled: boolean;
    twoFactorEnabled: boolean;
    twoFactor: {
      email2faEnabled: boolean;
      phoneNumber: string;
      phone2faEnabled: boolean;
      securityPinEnabled: boolean;
      hasPin8: boolean;
      backupCodesRemaining: number;
    };
    singleSessionGuardEnabled: boolean;
  };
  sessions: SessionRow[];
  otherActiveUsers: OtherActiveUserRow[];
}

export interface SecuritySettingsPanelProps {
  currentUser: User | null;
  isAdminUnlocked?: boolean;
  soundEnabled?: boolean;
  onRequireLogin?: () => void;
  onUpdateUser?: (updated: User, allUsers?: User[]) => void;
  onForceLogout?: () => void;
  onDeleteAccount?: (remainingUsers?: User[]) => void;
}

function evaluatePasswordStrength(pass: string): {
  score: number;
  label: string;
  colorClass: string;
} {
  if (!pass) return { score: 0, label: '', colorClass: 'bg-slate-700' };
  let score = 0;
  if (pass.length >= 6) score += 1;
  if (pass.length >= 10) score += 1;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
  if (/\d/.test(pass) || /[^A-Za-z0-9]/.test(pass)) score += 1;
  if (score <= 1) return { score: 1, label: 'Kuchsiz', colorClass: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: "O'rtacha", colorClass: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Yaxshi', colorClass: 'bg-sky-500' };
  return { score: 4, label: 'Kuchli', colorClass: 'bg-emerald-500' };
}

export const SecuritySettingsPanel: React.FC<SecuritySettingsPanelProps> = ({
  currentUser,
  isAdminUnlocked = false,
  soundEnabled = true,
  onRequireLogin,
  onUpdateUser,
  onForceLogout,
  onDeleteAccount,
}) => {
  const isGuest = !currentUser || Boolean(currentUser.isIncognito);

  const [loadingSummary, setLoadingSummary] = useState(false);
  const [summary, setSummary] = useState<SecuritySummaryResponse | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrPass, setShowCurrPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [revokeOthersOnPassChange, setRevokeOthersOnPassChange] = useState(true);
  const [savingPassword, setSavingPassword] = useState(false);

  // Sessions & logout state
  const [sessionBusy, setSessionBusy] = useState(false);

  // 2FA state
  const [twoFaEmail, setTwoFaEmail] = useState(false);
  const [twoFaSms, setTwoFaSms] = useState(false);
  const [twoFaPhone, setTwoFaPhone] = useState('');
  const [twoFaHasPin8, setTwoFaHasPin8] = useState(false);
  const [twoFaPin8Input, setTwoFaPin8Input] = useState('');
  const [twoFaClearPin8, setTwoFaClearPin8] = useState(false);
  const [twoFaBackupRemaining, setTwoFaBackupRemaining] = useState(0);
  const [generatedBackupCodes, setGeneratedBackupCodes] = useState<string[]>([]);
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  // Face ID & Delete confirmation
  const [faceScannerOpen, setFaceScannerOpen] = useState(false);
  const [faceBusy, setFaceBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const fetchSummary = useCallback(async () => {
    if (isGuest) return;
    setLoadingSummary(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch('/api/auth/security-summary', { headers });
      const data = await res.json();
      if (res.ok && data.success) {
        setSummary(data);
        const tf = data.security?.twoFactor;
        if (tf) {
          setTwoFaEmail(Boolean(tf.email2faEnabled));
          setTwoFaSms(Boolean(tf.phone2faEnabled));
          setTwoFaPhone(String(tf.phoneNumber || ''));
          setTwoFaHasPin8(Boolean(tf.hasPin8 || tf.securityPinEnabled));
          setTwoFaBackupRemaining(Number(tf.backupCodesRemaining) || 0);
        }
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingSummary(false);
    }
  }, [isGuest]);

  useEffect(() => {
    void fetchSummary();
  }, [fetchSummary, currentUser?.id, isAdminUnlocked]);

  if (isGuest || !currentUser) {
    return (
      <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center space-y-3">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h3 className="text-sm font-extrabold text-white">
          Xavfsizlik sozlamalari uchun hisobingizga kiring
        </h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Parolni o&apos;zgartirish, boshqa qurilma va hisoblarni chiqarish, 2-bosqichli himoya hamda Face ID funksiyalari tizimga kirgan foydalanuvchilar uchun ishlaydi.
        </p>
        {onRequireLogin && (
          <button
            type="button"
            onClick={onRequireLogin}
            className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold cursor-pointer"
          >
            Tizimga kirish
          </button>
        )}
      </div>
    );
  }

  const strength = evaluatePasswordStrength(newPassword);
  const hasLocalPassword = summary?.security?.hasLocalPassword ?? true;
  const isAdminSession = Boolean(isAdminUnlocked || summary?.isAdmin);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    if (newPassword.trim().length < 4) {
      setStatusBanner({ type: 'err', text: "Yangi parol kamida 4 ta belgidan iborat bo'lishi kerak!" });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setStatusBanner({ type: 'err', text: 'Yangi parol va tasdiqlash paroli bir-biriga mos emas!' });
      return;
    }
    setSavingPassword(true);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmNewPassword,
          revokeOtherSessions: revokeOthersOnPassChange,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({ type: 'err', text: data.error || "Parolni o'zgartirishda xatolik!" });
        playKitestSound('warning', soundEnabled);
      } else {
        if (data.sessionToken) {
          const isAdminAcc = currentUser.role === 'admin';
          setInMemoryUserSessionToken(data.sessionToken, { ephemeralOnly: isAdminAcc });
          if (!isAdminAcc) {
            try {
              sessionStorage.setItem('kitest_session_token', data.sessionToken);
            } catch {}
          }
        }
        if (data.user) {
          onUpdateUser?.(data.user);
        }
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        playKitestSound('victory', soundEnabled);
        setStatusBanner({
          type: 'ok',
          text: data.message || 'Parol muvaffaqiyatli yangilandi!',
        });
        await fetchSummary();
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik!" });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setSessionBusy(true);
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/auth/sessions/revoke-others', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.sessionToken) {
          const isAdminAcc = currentUser.role === 'admin';
          setInMemoryUserSessionToken(data.sessionToken, { ephemeralOnly: isAdminAcc });
          if (!isAdminAcc) {
            try {
              sessionStorage.setItem('kitest_session_token', data.sessionToken);
            } catch {}
          }
        }
        playKitestSound('success', soundEnabled);
        setStatusBanner({
          type: 'ok',
          text: data.message || 'Boshqa barcha qurilmalar chiqarib yuborildi!',
        });
        await fetchSummary();
      } else {
        setStatusBanner({ type: 'err', text: data.error || 'Sessiyalarni yopishda xatolik!' });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik!" });
    } finally {
      setSessionBusy(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setSessionBusy(true);
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/auth/sessions/revoke-all', {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        playKitestSound('click', soundEnabled);
        onForceLogout?.();
      } else {
        setStatusBanner({ type: 'err', text: data.error || 'Chiqishda xatolik!' });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik!" });
    } finally {
      setSessionBusy(false);
    }
  };

  const handleRevokeTargetUser = async (targetUserId?: string, allOthers?: boolean) => {
    setSessionBusy(true);
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/auth/sessions/revoke-target', {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetUserId, allOthers }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        playKitestSound('success', soundEnabled);
        setStatusBanner({
          type: 'ok',
          text: data.message || 'Tanlangan hisoblar tizimdan chiqarildi!',
        });
        await fetchSummary();
      } else {
        setStatusBanner({ type: 'err', text: data.error || 'Ruxsat rad etildi!' });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik!" });
    } finally {
      setSessionBusy(false);
    }
  };

  const handleClearBrowserSavedTraces = () => {
    try {
      const keysToClear = [
        'kitest_local_state',
        'kitest_saved_accounts',
        'kitest_recent_accounts',
        'kitest_guest_history',
      ];
      let cleared = 0;
      for (const k of keysToClear) {
        if (localStorage.getItem(k) !== null) {
          localStorage.removeItem(k);
          cleared += 1;
        }
      }
      playKitestSound('success', soundEnabled);
      setStatusBanner({
        type: 'ok',
        text:
          cleared > 0
            ? `Brauzer xotirasidagi ${cleared} ta saqlangan kirish izi va kesh tozalandi!`
            : "Brauzerda ortiqcha saqlangan hisob izlari topilmadi — hammasi toza!",
      });
    } catch {
      setStatusBanner({ type: 'err', text: 'Brauzer keshini tozalashda xatolik!' });
    }
  };

  const handleSave2fa = async (regenerateBackupCodes = false) => {
    setTwoFaBusy(true);
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/auth/2fa/settings', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email2faEnabled: twoFaEmail,
          phone2faEnabled: twoFaSms,
          phoneNumber: twoFaPhone.trim(),
          securityPin8: twoFaPin8Input.length === 8 ? twoFaPin8Input : undefined,
          disablePin8: twoFaClearPin8,
          regenerateBackupCodes,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.backupCodes || data.generatedBackupCodes)) {
          setGeneratedBackupCodes(data.backupCodes || data.generatedBackupCodes);
        }
        if (data.settings) {
          setTwoFaHasPin8(Boolean(data.settings.hasPin8 || data.settings.securityPinEnabled));
          setTwoFaBackupRemaining(Number(data.settings.backupCodesRemaining) || 0);
        }
        if (data.user) {
          onUpdateUser?.(data.user, Array.isArray(data.users) ? data.users : undefined);
        }
        setTwoFaPin8Input('');
        setTwoFaClearPin8(false);
        playKitestSound('success', soundEnabled);
        setStatusBanner({
          type: 'ok',
          text: regenerateBackupCodes
            ? '10 ta yangi bir martalik Backup Code yaratildi!'
            : '2-Bosqichli Himoya (2FA) sozlamalari saqlandi!',
        });
      } else {
        setStatusBanner({ type: 'err', text: data.error || '2FA saqlashda xatolik!' });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik!" });
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisableFaceId = async () => {
    setFaceBusy(true);
    setStatusBanner(null);
    try {
      const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/auth/profile/${currentUser.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ clearFaceId: true }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onUpdateUser?.(data.user, Array.isArray(data.users) ? data.users : undefined);
        playKitestSound('click', soundEnabled);
        setStatusBanner({ type: 'ok', text: "Face ID biometrik himoyasi o'chirildi." });
        await fetchSummary();
      } else {
        setStatusBanner({ type: 'err', text: data.error || "Face ID o'chirishda xatolik!" });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik!" });
    } finally {
      setFaceBusy(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      const headers = await getKitestAuthHeaders();
      const res = await fetch(`/api/users/${currentUser.id}/account`, {
        method: 'DELETE',
        headers,
      });
      const data = await res.json();
      if (res.ok && data.success) {
        playKitestSound('click', soundEnabled);
        onDeleteAccount?.(Array.isArray(data.users) ? data.users : undefined);
      } else {
        setStatusBanner({ type: 'err', text: data.error || "Hisobni o'chirishda xatolik!" });
      }
    } catch {
      setStatusBanner({ type: 'err', text: "Server bilan bog'lanishda xatolik!" });
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <div className="space-y-5">
      {statusBanner && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          {statusBanner.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* 1. Security Status Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="text-[11px] text-slate-400">Parol Himoyasi</div>
          <div className="text-xs font-extrabold text-white">
            {hasLocalPassword ? 'Shifrlangan (Scrypt)' : 'Google OAuth'}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="text-[11px] text-slate-400">2-Bosqichli Himoya</div>
          <div
            className={`text-xs font-extrabold ${
              twoFaEmail || twoFaSms || twoFaHasPin8 ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {twoFaEmail || twoFaSms || twoFaHasPin8 ? 'Faol' : "O'chirilgan"}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="text-[11px] text-slate-400">Face ID</div>
          <div
            className={`text-xs font-extrabold ${
              currentUser.faceIdEnabled ? 'text-cyan-400' : 'text-slate-400'
            }`}
          >
            {currentUser.faceIdEnabled ? 'Ulangan' : 'Ulanmagan'}
          </div>
        </div>
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
          <div className="text-[11px] text-slate-400">Sessiya Nazorati</div>
          <div className="text-xs font-extrabold text-emerald-400">1 Qurilma Rejimi</div>
        </div>
      </div>

      {/* 2. Change Password Section */}
      <form
        onSubmit={handleChangePassword}
        className="p-4 sm:p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" />
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-white">
                Parolni O&apos;zgartirish
              </h3>
              <p className="text-[11px] text-slate-400">
                {hasLocalPassword
                  ? "Xavfsizlik uchun avval joriy parolingizni tasdiqlang, so'ng yangi parol kiriting."
                  : "Google orqali ochilgan hisobingiz uchun mustaqil mahalliy parol o'rnating."}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {hasLocalPassword && (
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Hozirgi parol
              </label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showCurrPass ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Eski parolingiz"
                  className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showCurrPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Yangi parol
            </label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showNewPass ? 'text' : 'password'}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Kamida 4 ta belgi"
                className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => setShowNewPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                {showNewPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
            {newPassword && (
              <div className="mt-1.5 flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${strength.colorClass}`}
                    style={{ width: `${strength.score * 25}%` }}
                  />
                </div>
                <span className="text-[10px] font-bold text-slate-300">{strength.label}</span>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Yangi parolni tasdiqlang
            </label>
            <div className="relative">
              <Lock className="w-3.5 h-3.5 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showConfirmPass ? 'text' : 'password'}
                required
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Qayta kiriting"
                className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                {showConfirmPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={revokeOthersOnPassChange}
              onChange={(e) => setRevokeOthersOnPassChange(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
            <span>Parol o&apos;zgartirilganda boshqa qurilmalarni chiqarib yuborish</span>
          </label>

          <button
            type="submit"
            disabled={savingPassword}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{savingPassword ? 'Saqlanmoqda...' : 'Parolni Yangilash'}</span>
          </button>
        </div>
      </form>

      {/* 3. Active Sessions & Sign Out Other Accounts/Devices */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <MonitorSmartphone className="w-4 h-4 text-sky-400" />
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-white">
                Faol Sessiyalar va Boshqa Hisoblarni Chiqarish
              </h3>
              <p className="text-[11px] text-slate-400">
                Hisobingiz ochiq turgan boshqa qurilmalarni darhol yopish yoki brauzerdagi qoldiq kirish izlarini tozalash.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchSummary()}
            disabled={loadingSummary}
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
            title="Sessiyalarni yangilash"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Action buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={sessionBusy}
            onClick={handleRevokeOtherSessions}
            className="py-2.5 px-3 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-sky-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Boshqa qurilmalarni chiqarish</span>
          </button>

          <button
            type="button"
            disabled={sessionBusy}
            onClick={handleRevokeAllSessions}
            className="py-2.5 px-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Hamma qurilmalardan chiqish</span>
          </button>

          <button
            type="button"
            onClick={handleClearBrowserSavedTraces}
            className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5 text-emerald-400" />
            <span>Brauzer keshini tozalash</span>
          </button>
        </div>

        {/* Session List */}
        <div className="space-y-2">
          {(summary?.sessions || []).length === 0 ? (
            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-xs text-slate-400">
              Faqat joriy brauzer sessiyasi faol.
            </div>
          ) : (
            (summary?.sessions || []).slice(0, 5).map((sess) => (
              <div
                key={sess.sessionId}
                className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-white flex items-center gap-2">
                    <span>{sess.deviceLabel}</span>
                    {sess.isCurrent ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                        Joriy qurilma
                      </span>
                    ) : sess.revokedAt ? (
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] font-semibold">
                        Yopilgan
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                        Faol
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {sess.ipMasked} · Oxirgi faollik: {new Date(sess.lastActiveAt).toLocaleString()}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Admin-only active other accounts control */}
        {isAdminSession && (
          <div className="pt-3 border-t border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-amber-300">
                <Users className="w-4 h-4" />
                <span>
                  Platformadagi Boshqa Faol Accountlar ({summary?.otherActiveUsers?.length || 0})
                </span>
              </div>
              {(summary?.otherActiveUsers?.length || 0) > 0 && (
                <button
                  type="button"
                  disabled={sessionBusy}
                  onClick={() => void handleRevokeTargetUser(undefined, true)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  Barcha boshqa accountlarni chiqarish
                </button>
              )}
            </div>

            {(summary?.otherActiveUsers || []).length === 0 ? (
              <p className="text-[11px] text-slate-400">
                Hozirda sizdan tashqari boshqa faol sessiyadagi hisoblar mavjud emas.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {summary?.otherActiveUsers.map((u) => (
                  <div
                    key={u.userId}
                    className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {u.name} <span className="text-slate-400 font-mono">@{u.username}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {u.deviceLabel} · Rol: {u.role}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={sessionBusy}
                      onClick={() => void handleRevokeTargetUser(u.userId, false)}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      Chiqarish
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 4. Two-Factor Authentication (2FA) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-950 border border-indigo-500/30 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-white">
                2-Bosqichli Himoya (2FA), 8-Xonali PIN va Backup Kodlar
              </h3>
              <p className="text-[11px] text-slate-400">
                Kirishda qo&apos;shimcha Email kodi, SMS kodi yoki 8 xonali maxfiy PIN so&apos;rashni yoqing.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
            <div>
              <div className="font-bold text-white">Email 2FA Kodi</div>
              <div className="text-[11px] text-slate-400">Kirishda 6 xonali tasdiqlash kodi</div>
            </div>
            <input
              type="checkbox"
              checked={twoFaEmail}
              onChange={(e) => setTwoFaEmail(e.target.checked)}
              className="w-4 h-4 accent-cyan-500"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 cursor-pointer">
            <div>
              <div className="font-bold text-white">Telefon SMS 2FA</div>
              <div className="text-[11px] text-slate-400">SMS orqali bir martalik kod</div>
            </div>
            <input
              type="checkbox"
              checked={twoFaSms}
              onChange={(e) => setTwoFaSms(e.target.checked)}
              className="w-4 h-4 accent-cyan-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              Telefon raqam (SMS uchun)
            </label>
            <input
              type="tel"
              value={twoFaPhone}
              onChange={(e) => setTwoFaPhone(e.target.value)}
              placeholder="+998 90 123 45 67"
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-300 mb-1">
              8-xonali Maxfiy PIN {twoFaHasPin8 ? "(O'rnatilgan)" : ''}
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={twoFaPin8Input}
                onChange={(e) => {
                  setTwoFaPin8Input(e.target.value.replace(/\D/g, '').slice(0, 8));
                  setTwoFaClearPin8(false);
                }}
                placeholder="8 ta raqam"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white font-mono focus:outline-none focus:border-cyan-400"
              />
              {twoFaHasPin8 && (
                <button
                  type="button"
                  onClick={() => {
                    setTwoFaClearPin8((v) => !v);
                    setTwoFaPin8Input('');
                  }}
                  className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                    twoFaClearPin8
                      ? 'bg-rose-600 text-white border-rose-500'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {twoFaClearPin8 ? "O'chiriladi" : "O'chirish"}
                </button>
              )}
            </div>
          </div>
        </div>

        {generatedBackupCodes.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-amber-300">
                10 ta Bir Martalik Backup Codes:
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(generatedBackupCodes.join('\n'));
                  setStatusBanner({ type: 'ok', text: 'Backup kodlar nusxalandi!' });
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-black flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Nusxalash</span>
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 font-mono text-xs text-amber-100">
              {generatedBackupCodes.map((c) => (
                <div
                  key={c}
                  className="px-2 py-1 rounded bg-slate-950/90 border border-amber-500/20 text-center"
                >
                  {c}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">
            Qolgan Backup Codes: <strong className="text-white font-mono">{twoFaBackupRemaining}</strong>
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={twoFaBusy}
              onClick={() => void handleSave2fa(true)}
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Backup Kod Yaratish
            </button>
            <button
              type="button"
              disabled={twoFaBusy}
              onClick={() => void handleSave2fa(false)}
              className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {twoFaBusy ? 'Saqlanmoqda...' : '2FA Saqlash'}
            </button>
          </div>
        </div>
      </div>

      {/* 5. Biometric Face ID & Account Removal */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <ScanFace className="w-4 h-4 text-cyan-400" />
            <div className="text-xs font-extrabold text-white">Face ID Biometrik Kirish</div>
          </div>
          <p className="text-[11px] text-slate-400">
            {currentUser.faceIdEnabled
              ? 'Yuz tasviri orqali tezkor kirish yoqilgan.'
              : "Kamera orqali yuzingizni ro'yxatdan o'tkazib tezkor kirishni yoqing."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={faceBusy}
              onClick={() => setFaceScannerOpen(true)}
              className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
            >
              {currentUser.faceIdEnabled ? 'Face ID Yangilash' : 'Face ID Yoqish'}
            </button>
            {currentUser.faceIdEnabled && (
              <button
                type="button"
                disabled={faceBusy}
                onClick={handleDisableFaceId}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                O&apos;chirish
              </button>
            )}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-950 border border-rose-500/25 space-y-3">
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-400" />
            <div className="text-xs font-extrabold text-rose-300">Xavfli Zona · Hisobni O&apos;chirish</div>
          </div>
          <p className="text-[11px] text-slate-400">
            Hisob o&apos;chirilsa username va email bo&apos;shatiladi, barcha shaxsiy sessiyalar yakunlanadi.
          </p>
          {!confirmDeleteOpen ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold cursor-pointer"
            >
              Hisobni o&apos;chirish...
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={handleConfirmDeleteAccount}
                className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold cursor-pointer"
              >
                {deletingAccount ? "O'chirilmoqda..." : "Ha, o'chirilsin"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Bekor qilish
              </button>
            </div>
          )}
        </div>
      </div>

      {faceScannerOpen && (
        <FaceIdScannerModal
          isOpen={faceScannerOpen}
          mode="enroll"
          targetUser={currentUser}
          initialLogin={currentUser.username || currentUser.email}
          soundEnabled={soundEnabled}
          onClose={() => setFaceScannerOpen(false)}
          onEnrolled={async (photoDataUrl: string, descriptor?: number[]) => {
            setFaceScannerOpen(false);
            setFaceBusy(true);
            try {
              const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
              const res = await fetch(`/api/auth/profile/${currentUser.id}`, {
                method: 'PUT',
                headers,
                body: JSON.stringify({
                  faceIdDataUrl: photoDataUrl,
                  faceDescriptor: descriptor,
                  faceIdEnabled: true,
                }),
              });
              const data = await res.json();
              if (res.ok && data.user) {
                onUpdateUser?.(data.user, Array.isArray(data.users) ? data.users : undefined);
                playKitestSound('victory', soundEnabled);
                setStatusBanner({ type: 'ok', text: 'Face ID muvaffaqiyatli biriktirildi!' });
                await fetchSummary();
              }
            } catch {
              setStatusBanner({ type: 'err', text: 'Face ID saqlashda xatolik!' });
            } finally {
              setFaceBusy(false);
            }
          }}
        />
      )}
    </div>
  );
};
