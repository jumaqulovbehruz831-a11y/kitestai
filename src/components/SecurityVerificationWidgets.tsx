import React, { useState } from 'react';
import {
  Mail,
  CheckCircle2,
  ShieldCheck,
  Smartphone,
  KeyRound,
  Lock,
  Send,
  X,
  RefreshCw,
} from 'lucide-react';
import { User } from '../types';

export interface EmailOtpVerificationBlockProps {
  email: string;
  purpose?: 'register' | 'reset';
  variant?: 'light' | 'dark';
  verifiedProof: string;
  onVerified: (proofToken: string) => void;
  onResetVerification?: () => void;
}

export const EmailOtpVerificationBlock: React.FC<EmailOtpVerificationBlockProps> = ({
  email,
  purpose = 'register',
  variant = 'light',
  verifiedProof,
  onVerified,
  onResetVerification,
}) => {
  const [codeKey, setCodeKey] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [maskedTarget, setMaskedTarget] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [statusError, setStatusError] = useState('');

  const isDark = variant === 'dark';

  const handleSendCode = async () => {
    const target = email.trim().toLowerCase();
    if (!target || !target.includes('@')) {
      setStatusError("Avval to'g'ri email manzilini kiriting!");
      return;
    }
    setSending(true);
    setStatusError('');
    try {
      const res = await fetch('/api/auth/send-verification-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'email', purpose, target }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusError(data.error || 'Kod yuborishda xatolik yuz berdi');
      } else {
        setCodeKey(data.codeKey || '');
        setPreviewCode(data.previewCode || '');
        setMaskedTarget(data.maskedTarget || target);
        setCodeSent(true);
      }
    } catch {
      setStatusError("Server bilan bog'lanishda xatolik");
    } finally {
      setSending(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!codeInput.trim()) {
      setStatusError('6 xonali kodni kiriting!');
      return;
    }
    setVerifying(true);
    setStatusError('');
    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'email',
          purpose,
          target: email.trim().toLowerCase(),
          codeKey,
          code: codeInput.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.valid && data.proofToken) {
        onVerified(data.proofToken);
      } else {
        setStatusError(data.error || "Tasdiqlash kodi noto'g'ri!");
      }
    } catch {
      setStatusError("Server bilan bog'lanishda xatolik");
    } finally {
      setVerifying(false);
    }
  };

  if (verifiedProof) {
    return (
      <div
        className={`mt-2 p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
          isDark
            ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
        }`}
      >
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Email muvaffaqiyatli tasdiqlandi</span>
        </div>
        {onResetVerification && (
          <button
            type="button"
            onClick={() => {
              setCodeSent(false);
              setCodeInput('');
              setPreviewCode('');
              onResetVerification();
            }}
            className="text-[11px] underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            Almashtirish
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`mt-2 p-3 rounded-xl border space-y-2.5 ${
        isDark ? 'bg-slate-900/90 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-800'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5 text-blue-500" />
          <span>Email tasdiqlash kodi (6 xonali)</span>
        </span>
        <button
          type="button"
          disabled={sending || !email.trim()}
          onClick={handleSendCode}
          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
        >
          {sending ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
          <span>{codeSent ? 'Qayta yuborish' : 'Kod yuborish'}</span>
        </button>
      </div>

      {codeSent && (
        <div className="space-y-2">
          {previewCode && (
            <div
              className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                isDark
                  ? 'bg-sky-950/60 border-sky-500/40 text-sky-200'
                  : 'bg-blue-50 border-blue-200 text-blue-800'
              }`}
            >
              <span>{maskedTarget} pochtangizga kelgan kod:</span>
              <button
                type="button"
                onClick={() => setCodeInput(previewCode)}
                className="font-mono font-bold px-2 py-0.5 rounded bg-blue-600 text-white cursor-pointer"
              >
                {previewCode}
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="6 xonali kodni kiriting"
              className={`flex-1 px-3 py-2 rounded-lg border text-xs font-mono tracking-widest outline-none ${
                isDark
                  ? 'bg-slate-950 border-slate-700 text-white focus:border-blue-500'
                  : 'bg-white border-slate-300 text-slate-900 focus:border-blue-500'
              }`}
            />
            <button
              type="button"
              disabled={verifying || codeInput.length < 6}
              onClick={handleVerifyCode}
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              {verifying ? '...' : 'Tasdiqlash'}
            </button>
          </div>
        </div>
      )}

      {statusError && <p className="text-[11px] font-medium text-rose-500">{statusError}</p>}
    </div>
  );
};

export interface TwoFactorChallengeData {
  challengeToken: string;
  methods: ('email' | 'sms' | 'pin8' | 'backup')[];
  maskedEmail?: string;
  maskedPhone?: string;
  email?: string;
}

export interface TwoFactorVerifiedPayload {
  user: User;
  users?: User[];
  sessionToken?: string;
  adminSessionToken?: string;
  remainingBackupCodes?: number;
}

interface TwoFactorChallengeModalProps {
  challenge: TwoFactorChallengeData | null;
  onCancel: () => void;
  onVerified: (data: TwoFactorVerifiedPayload) => void;
}

export const TwoFactorChallengeModal: React.FC<TwoFactorChallengeModalProps> = ({
  challenge,
  onCancel,
  onVerified,
}) => {
  const availableMethods = challenge?.methods?.length ? challenge.methods : ['email'];
  const [selectedMethod, setSelectedMethod] = useState<'email' | 'sms' | 'pin8' | 'backup'>(
    (availableMethods[0] as any) || 'email'
  );
  const [code, setCode] = useState('');
  const [codeKey, setCodeKey] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  if (!challenge) return null;

  const activeMethod = availableMethods.includes(selectedMethod)
    ? selectedMethod
    : (availableMethods[0] as 'email' | 'sms' | 'pin8' | 'backup');

  const handleSendOtp = async (channel: 'email' | 'sms') => {
    setSendingOtp(true);
    setError('');
    try {
      const res = await fetch('/api/auth/2fa/send-challenge-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken: challenge.challengeToken, channel }),
      });
      const data = await res.json();
      if (res.ok) {
        setCodeKey(data.codeKey || '');
        setPreviewCode(data.previewCode || '');
      } else {
        setError(data.error || 'Kod yuborilmadi');
      }
    } catch {
      setError("Server bilan bog'lanishda xatolik");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Tasdiqlash kodini kiriting!');
      return;
    }
    setVerifying(true);
    setError('');
    try {
      const res = await fetch('/api/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeToken: challenge.challengeToken,
          method: activeMethod,
          code: code.trim(),
          codeKey,
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        onVerified(data);
      } else {
        setError(data.error || "2-Step Verification kodi noto'g'ri!");
      }
    } catch {
      setError("Server bilan bog'lanishda xatolik");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-6 text-slate-100 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">2-Bosqichli Himoya (2FA)</h3>
              <p className="text-xs text-slate-400">
                {challenge.maskedEmail || challenge.email || 'Hisobingiz'} himoyalangan
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {availableMethods.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setSelectedMethod(m as any);
                setCode('');
                setPreviewCode('');
                setError('');
              }}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                activeMethod === m
                  ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {m === 'email' && <Mail className="w-3.5 h-3.5" />}
              {m === 'sms' && <Smartphone className="w-3.5 h-3.5" />}
              {m === 'pin8' && <Lock className="w-3.5 h-3.5" />}
              {m === 'backup' && <KeyRound className="w-3.5 h-3.5" />}
              <span>
                {m === 'email'
                  ? 'Email kod'
                  : m === 'sms'
                  ? 'SMS kod'
                  : m === 'pin8'
                  ? '8-xonali kod'
                  : 'Backup kod'}
              </span>
            </button>
          ))}
        </div>

        {(activeMethod === 'email' || activeMethod === 'sms') && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={sendingOtp}
              onClick={() => handleSendOtp(activeMethod)}
              className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-sky-300 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {sendingOtp
                  ? 'Yuborilmoqda...'
                  : activeMethod === 'sms'
                  ? `SMS kod yuborish (${challenge.maskedPhone || 'telefon'})`
                  : `Email kod yuborish (${challenge.maskedEmail || 'email'})`}
              </span>
            </button>
            {previewCode && (
              <div className="p-2 rounded-lg bg-sky-950/60 border border-sky-500/40 text-xs text-sky-200 flex items-center justify-between">
                <span>Tasdiqlash kodi:</span>
                <button
                  type="button"
                  onClick={() => setCode(previewCode)}
                  className="font-mono font-bold px-2 py-0.5 rounded bg-sky-600 text-white cursor-pointer"
                >
                  {previewCode}
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-3">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={
              activeMethod === 'pin8'
                ? '8 xonali xavfsizlik kodini kiriting'
                : activeMethod === 'backup'
                ? 'ABCD-1234 zaxira kodini kiriting'
                : '6 xonali tasdiqlash kodini kiriting'
            }
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white font-mono outline-none focus:border-blue-500"
          />

          {error && <p className="text-xs text-rose-400 font-medium">{error}</p>}

          <button
            type="submit"
            disabled={verifying}
            className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-sm font-bold text-white cursor-pointer transition-colors"
          >
            {verifying ? 'Tekshirilmoqda...' : 'Tasdiqlash va Kirish'}
          </button>
        </form>
      </div>
    </div>
  );
};
