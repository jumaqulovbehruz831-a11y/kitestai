import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import { User } from '../types';
import { playKitestSound } from './KitestEmblem';
import {
  getKitestAuthHeaders,
  setInMemoryAdminSessionToken,
  setInMemoryUserSessionToken,
} from '../utils/authHeaders';
import {
  averageNeuralDescriptors,
  detectAndEmbedFace,
  loadFaceBiometricModels,
  trackFaceLandmarksFast,
} from '../services/faceBiometricEngine';
import {
  FaceMeshOverlay,
  FacePoint,
  FaceBox,
} from './FaceMeshOverlay';
import {
  ScanFace,
  X,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  Camera,
  UserCheck,
  AlertTriangle,
  SunMedium,
  Lock,
  Fingerprint,
} from 'lucide-react';

export type FaceScannerMode = 'login' | 'enroll' | 'forgot' | 'admin';

interface FaceIdScannerModalProps {
  isOpen: boolean;
  mode: FaceScannerMode;
  initialLogin?: string;
  targetUser?: User | null;
  title?: string;
  subtitle?: string;
  soundEnabled?: boolean;
  onClose: () => void;
  onEnrolled?: (faceDataUrl: string, descriptor?: number[]) => void;
  onLoginSuccess?: (
    user: User,
    allUsers?: User[],
    sessionToken?: string,
    adminSessionToken?: string
  ) => void;
  onAdminUnlocked?: (
    adminSessionToken: string,
    adminUser?: User,
    allUsers?: User[]
  ) => void;
  onVerified?: (
    faceDataUrl?: string,
    login?: string,
    newPassword?: string,
    descriptor?: number[]
  ) => void;
}

// Real neural biometric detection (TinyFaceDetector + 68 landmarks + 128-D ResNet embedding)
// is provided by ../services/faceBiometricEngine.ts using local /models weights.

const MODE_META: Record<
  FaceScannerMode,
  { badge: string; title: string; subtitle: string; accent: string }
> = {
  enroll: {
    badge: 'Kiritiş',
    title: 'Face ID Saqlaş',
    subtitle: 'Yuzingizni bir marta skanerlab hisobingizga biriktiring',
    accent: 'from-cyan-400 via-sky-500 to-indigo-500',
  },
  login: {
    badge: 'Tekşiriş',
    title: 'Face ID bilan Kiriş',
    subtitle: 'Hisobingizni tasdiqlang va tezda tizimga kiring',
    accent: 'from-sky-400 via-blue-500 to-violet-500',
  },
  forgot: {
    badge: 'Tiklaş',
    title: 'Face ID Parolni Tiklaş',
    subtitle: 'Avval yuzingizni tasdiqlang, keyin yangi parol örnating',
    accent: 'from-indigo-400 via-sky-500 to-emerald-500',
  },
  admin: {
    badge: 'Boş Admin',
    title: 'Admin Face ID Tekşiruvi',
    subtitle: 'Admin panelga faqat tasdiqlangan @behruz_admin yuzi bilan kiriş',
    accent: 'from-amber-400 via-sky-400 to-indigo-500',
  },
};

export const FaceIdScannerModal: React.FC<FaceIdScannerModalProps> = ({
  isOpen,
  mode,
  initialLogin = '',
  targetUser = null,
  title,
  subtitle,
  soundEnabled = true,
  onClose,
  onEnrolled,
  onLoginSuccess,
  onAdminUnlocked,
  onVerified,
}) => {
  const [scanStep, setScanStep] = useState<'scan' | 'new_password' | 'success'>('scan');
  const [scanProgress, setScanProgress] = useState(0);
  const [stageText, setStageText] = useState('Biometrik kamera ulanmoqda...');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lightQuality, setLightQuality] = useState(0);

  const [loginInput, setLoginInput] = useState(
    initialLogin || targetUser?.username || targetUser?.email || ''
  );
  const [linkPassword, setLinkPassword] = useState('');
  const [verifiedAccount, setVerifiedAccount] = useState<{
    id?: string;
    username: string;
    name: string;
    email: string;
    hasFaceId: boolean;
    avatarUrl?: string;
  } | null>(null);
  const [isCheckingAccount, setIsCheckingAccount] = useState(false);
  const [accountCheckError, setAccountCheckError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [faceResetProof, setFaceResetProof] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verificationFailed, setVerificationFailed] = useState(false);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const [isFaceDetected, setIsFaceDetected] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [forcePasswordUpgrade, setForcePasswordUpgrade] = useState(false);
  const [successInfo, setSuccessInfo] = useState<{
    similarityPct: number;
    name: string;
    subtitle?: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopTimerRef = useRef<number | null>(null);
  const checkAccountDebounceRef = useRef<number | null>(null);
  const capturedFramesRef = useRef<number[][]>([]);
  const smoothedLandmarksRef = useRef<FacePoint[]>([]);
  const smoothedBoxRef = useRef<FaceBox | null>(null);
  const stableFramesRef = useRef(0);
  const lastCaptureAtRef = useRef(0);
  const detectBusyRef = useRef(false);
  const submitLockRef = useRef(false);

  const meta = MODE_META[mode];
  // Never prompt for a password inside regular Face ID login!
  // Only allow first-time admin passcode setup inside admin mode when admin v2 Face ID is not enrolled yet.
  const needsFirstLinkPassword =
    mode === 'admin' && (forcePasswordUpgrade || (verifiedAccount !== null && !verifiedAccount.hasFaceId));

  // Keep latest form/account values in refs so typing a username NEVER restarts or freezes the camera loop!
  const linkPasswordRef = useRef(linkPassword);
  linkPasswordRef.current = linkPassword;
  const loginInputRef = useRef(loginInput);
  loginInputRef.current = loginInput;
  const verifiedAccountRef = useRef(verifiedAccount);
  verifiedAccountRef.current = verifiedAccount;
  const accountCheckErrorRef = useRef(accountCheckError);
  accountCheckErrorRef.current = accountCheckError;
  const isCheckingAccountRef = useRef(isCheckingAccount);
  isCheckingAccountRef.current = isCheckingAccount;
  const needsFirstLinkPasswordRef = useRef(needsFirstLinkPassword);
  needsFirstLinkPasswordRef.current = needsFirstLinkPassword;

  const stopCamera = useCallback(() => {
    if (scanLoopTimerRef.current !== null) {
      window.clearTimeout(scanLoopTimerRef.current);
      scanLoopTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const verifyAccountExistence = useCallback(async (accountLogin: string) => {
    const clean = accountLogin.trim().replace(/^@+/, '');
    if (!clean) {
      setVerifiedAccount(null);
      setAccountCheckError(null);
      return;
    }

    setIsCheckingAccount(true);
    setAccountCheckError(null);

    try {
      const res = await fetch('/api/auth/verify-email-for-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean }),
      });
      const data = await res.json();

      if (res.ok && data.user) {
        setVerifiedAccount({
          id: data.user.id,
          username: data.user.username,
          name: data.user.name,
          email: data.user.email,
          hasFaceId: Boolean(data.hasFaceId),
          avatarUrl: data.user.avatarUrl,
        });
        setAccountCheckError(null);
      } else {
        setVerifiedAccount(null);
        setAccountCheckError(
          data.error || 'Uşbu username yoki email bilan hisob topilmadi'
        );
      }
    } catch {
      setAccountCheckError("Server bilan boğlanişda xatolik");
    } finally {
      setIsCheckingAccount(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'admin') {
      // Check real admin Face ID status from server so first-time setup asks for passcode cleanly
      fetch('/api/auth/enrolled-faces')
        .then((r) => r.json())
        .then((d) => {
          const af = d?.adminFace;
          setVerifiedAccount({
            id: af?.userId,
            username: af?.username || 'behruz_admin',
            name: af?.name || 'Behruz Jumaqulov',
            email: af?.email || 'jumaqulovbehruz831@gmail.com',
            hasFaceId: Boolean(af?.hasFaceId),
          });
        })
        .catch(() => {
          setVerifiedAccount({
            username: 'behruz_admin',
            name: 'Behruz Jumaqulov',
            email: 'jumaqulovbehruz831@gmail.com',
            hasFaceId: false,
          });
        });
      return;
    }

    if (mode === 'enroll') {
      if (targetUser) {
        setVerifiedAccount({
          id: targetUser.id,
          username: targetUser.username,
          name: targetUser.name,
          email: targetUser.email,
          hasFaceId: Boolean(targetUser.faceIdEnabled),
          avatarUrl: targetUser.avatarUrl,
        });
      } else {
        setVerifiedAccount(null);
      }
      setAccountCheckError(null);
      return;
    }

    if (checkAccountDebounceRef.current !== null) {
      window.clearTimeout(checkAccountDebounceRef.current);
    }

    if (loginInput.trim()) {
      checkAccountDebounceRef.current = window.setTimeout(() => {
        void verifyAccountExistence(loginInput);
      }, 300);
    } else {
      setVerifiedAccount(null);
      setAccountCheckError(null);
    }

    return () => {
      if (checkAccountDebounceRef.current !== null) {
        window.clearTimeout(checkAccountDebounceRef.current);
      }
    };
  }, [isOpen, loginInput, mode, targetUser, verifyAccountExistence]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setVerificationFailed(false);
    setFailureReason(null);
    setScanProgress(0);
    setIsFaceDetected(false);
    smoothedLandmarksRef.current = [];
    smoothedBoxRef.current = null;
    stableFramesRef.current = 0;
    lastCaptureAtRef.current = 0;
    submitLockRef.current = false;
    detectBusyRef.current = false;
    setStageText('Biometrik neyrotarmoq yuklanmoqda...');
    void loadFaceBiometricModels().then((ok) => {
      setModelsReady(ok);
      if (!ok) {
        setCameraError('Biometrik model yuklanmadi. Sahifani yangilab qayta urining.');
      }
    });

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Brauzeringiz kamerani qöllab-quvvatlamaydi.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
      setStageText('Yuzingizni doira markaziga tuting');
    } catch {
      setCameraError(
        'Kameraga ruxsat berilmadi yoki kamera band. Brauzer sozlamalaridan ruxsat bering.'
      );
    }
  }, []);

  const submitBiometricVerification = useCallback(async () => {
    if (submitLockRef.current || !canvasRef.current || !videoRef.current) return;
    submitLockRef.current = true;
    setVerifying(true);
    setStageText(
      mode === 'enroll'
        ? 'Yuz ma’lumoti şifrlanib saqlanmoqda...'
        : 'Biometrik ma’lumot serverda tekşirilmoqda...'
    );

    const extracted = await detectAndEmbedFace(
      videoRef.current,
      canvasRef.current
    );
    if (extracted.landmarks.length >= 68 && extracted.box) {
      smoothedLandmarksRef.current = extracted.landmarks;
      smoothedBoxRef.current = extracted.box;
    }
    const dataUrl = extracted.dataUrl;
    const validFrames = extracted.faceDetected
      ? [...capturedFramesRef.current.slice(-3), extracted.descriptor]
      : capturedFramesRef.current.slice(-3);
    const descriptor = averageNeuralDescriptors(validFrames, extracted.descriptor);

    if (!dataUrl || descriptor.length !== 128) {
      submitLockRef.current = false;
      setVerifying(false);
      setVerificationFailed(true);
      setFailureReason(
        extracted.message ||
          'Kamerada haqiqiy inson yuzi aniqlanmadi. Yuzingizni yoruq joyda markazga tuting.'
      );
      return;
    }

    try {
      // 1. ENROLL MODE (Kiritiş): works BOTH during new registration (no targetUser yet) AND inside an existing account!
      if (mode === 'enroll') {
        const effectiveUser = targetUser || verifiedAccount;
        if (effectiveUser?.id) {
          const hdrs = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
          const res = await fetch('/api/auth/enroll-face', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({
              userId: effectiveUser.id,
              email: effectiveUser.email,
              username: effectiveUser.username,
              faceIdDataUrl: dataUrl,
              faceDescriptor: descriptor,
              faceDescriptorVersion: 2,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || 'Face ID ni saqlaşda xatolik yuz berdi');
          }
          playKitestSound('victory', soundEnabled);
          try {
            confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
          } catch {}
          setScanStep('success');
          setSuccessInfo({
            similarityPct: 100,
            name: effectiveUser.name,
            subtitle: 'Face ID hisobingizga muvaffaqiyatli saqlandi',
          });
          window.setTimeout(() => {
            onEnrolled?.(dataUrl, descriptor);
            onVerified?.(dataUrl, effectiveUser.username, undefined, descriptor);
            onClose();
          }, 850);
          return;
        }

        // Pre-registration Face ID capture (Account not created yet -> pass captured descriptor back to form!)
        playKitestSound('victory', soundEnabled);
        try {
          confetti({ particleCount: 65, spread: 58, origin: { y: 0.6 } });
        } catch {}
        setScanStep('success');
        setSuccessInfo({
          similarityPct: 100,
          name: 'Yuz namunasi tayyor!',
          subtitle: "Röyxatdan ötişni yakunlasangiz Face ID avtomatik saqlanadi",
        });
        window.setTimeout(() => {
          onEnrolled?.(dataUrl, descriptor);
          onVerified?.(dataUrl, undefined, undefined, descriptor);
          onClose();
        }, 750);
        return;
      }

      // 2. ADMIN MODE: Unlock @behruz_admin Admin Panel
      if (mode === 'admin') {
        const res = await fetch('/api/auth/face-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            isAdminFace: true,
            passcode: linkPasswordRef.current.trim() || undefined,
            faceIdDataUrl: dataUrl,
            faceDescriptor: descriptor,
            faceDescriptorVersion: 2,
          }),
        });
        const data = await res.json();

        if (res.ok && data.adminUnlocked && data.adminSessionToken) {
          setInMemoryAdminSessionToken(data.adminSessionToken);
          if (data.sessionToken) {
            setInMemoryUserSessionToken(data.sessionToken);
            try {
              sessionStorage.setItem('kitest_session_token', data.sessionToken);
            } catch {}
          }
          playKitestSound('victory', soundEnabled);
          try {
            confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
          } catch {}
          setScanStep('success');
          setSuccessInfo({
            similarityPct: data.similarityPct || 97,
            name: 'Behruz Jumaqulov (Boş Admin)',
            subtitle: 'Admin Panelga kiriş tasdiqlandi',
          });
          window.setTimeout(() => {
            if (data.user && onLoginSuccess) {
              onLoginSuccess(data.user, data.users, data.sessionToken, data.adminSessionToken);
            }
            onAdminUnlocked?.(data.adminSessionToken, data.user, data.users);
            onVerified?.(dataUrl, 'behruz_admin', undefined, descriptor);
            onClose();
          }, 800);
          return;
        }
        if (data?.needsBiometricUpgrade) {
          setForcePasswordUpgrade(true);
        }
        playKitestSound('warning', soundEnabled);
        setVerificationFailed(true);
        setFailureReason(
          data.error ||
            'Yuz mos kelmadi! Admin Panel faqat tasdiqlangan @behruz_admin yuzi bilan oçiladi.'
        );
        setVerifying(false);
        submitLockRef.current = false;
        return;
      }

      // 3. FORGOT PASSWORD MODE: Verify face first, then set new password
      if (mode === 'forgot') {
        const cleanLogin = (loginInput || verifiedAccount?.username || '').trim();
        const payload: Record<string, unknown> = {
          verifyOnly: true,
          faceIdDataUrl: dataUrl,
          faceDescriptor: descriptor,
          faceDescriptorVersion: 2,
          password: linkPasswordRef.current.trim() || undefined,
        };
        if (cleanLogin) payload.login = cleanLogin;

        const res = await fetch('/api/auth/face-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();

        if (res.ok && data.faceVerified) {
          playKitestSound('success', soundEnabled);
          if (data.faceResetProof) setFaceResetProof(data.faceResetProof);
          if (data.user) {
            setVerifiedAccount({
              id: data.user.id,
              username: data.user.username,
              name: data.user.name,
              email: data.user.email,
              hasFaceId: true,
            });
            setLoginInput(data.user.username);
          }
          setScanStep('new_password');
          setVerifying(false);
          submitLockRef.current = false;
          return;
        }
        playKitestSound('warning', soundEnabled);
        setVerificationFailed(true);
        setFailureReason(
          data.error ||
            (cleanLogin
              ? `Yuz @${cleanLogin} hisobining egasiga mos kelmadi.`
              : 'Uşbu yuz bilan saqlangan Face ID topilmadi. Avval @username kiriting.')
        );
        setVerifying(false);
        submitLockRef.current = false;
        return;
      }

      // 4. LOGIN MODE (Tekşiriş)
      const cleanLogin = (
        loginInput ||
        verifiedAccount?.username ||
        targetUser?.username ||
        targetUser?.email ||
        ''
      ).trim();

      const payload: Record<string, unknown> = {
        faceIdDataUrl: dataUrl,
        faceDescriptor: descriptor,
        faceDescriptorVersion: 2,
      };
      if (cleanLogin) payload.login = cleanLogin;
      if (linkPasswordRef.current.trim()) {
        payload.password = linkPasswordRef.current.trim();
      }

      const res = await fetch('/api/auth/face-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.ok && data.user) {
        if (data.sessionToken) {
          setInMemoryUserSessionToken(data.sessionToken);
          try {
            sessionStorage.setItem('kitest_session_token', data.sessionToken);
          } catch {}
        }
        if (data.adminSessionToken) {
          setInMemoryAdminSessionToken(data.adminSessionToken);
        }
        playKitestSound('victory', soundEnabled);
        try {
          confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } });
        } catch {}
        setScanStep('success');
        setSuccessInfo({
          similarityPct: data.similarityPct || 96,
          name: `${data.user.name} (@${data.user.username})`,
          subtitle: 'Biometrik tekşiruv muvaffaqiyatli yakunlandi',
        });
        window.setTimeout(() => {
          onLoginSuccess?.(
            data.user,
            data.users,
            data.sessionToken,
            data.adminSessionToken
          );
          onVerified?.(dataUrl, data.user.username, undefined, descriptor);
          onClose();
        }, 800);
      } else {
        playKitestSound('warning', soundEnabled);
        setVerificationFailed(true);
        if (data?.needsBiometricUpgrade || (res.status === 401 && cleanLogin)) {
          setFailureReason(
            'Bu hisobda yangi Face ID hali kiritilmagan. Avval hisobingizga kirib, Profil → Face ID bölimidan yuzingizni bir marta saqlang.'
          );
        } else {
          setFailureReason(
            data.error ||
              (cleanLogin
                ? `Yuz @${cleanLogin} hisobining Face ID ma’lumotiga mos kelmadi.`
                : 'Uşbu yuz bilan saqlangan Face ID topilmadi. Avval hisobingizga kirib yuzingizni saqlang.')
          );
        }
        setVerifying(false);
        submitLockRef.current = false;
      }
    } catch (err: any) {
      playKitestSound('warning', soundEnabled);
      setVerificationFailed(true);
      setFailureReason(err?.message || "Server bilan boğlanişda xatolik yuz berdi");
      setVerifying(false);
      submitLockRef.current = false;
    }
  }, [
    mode,
    targetUser,
    verifiedAccount,
    loginInput,
    soundEnabled,
    onEnrolled,
    onVerified,
    onLoginSuccess,
    onAdminUnlocked,
    onClose,
  ]);

  const submitBiometricVerificationRef = useRef(submitBiometricVerification);
  submitBiometricVerificationRef.current = submitBiometricVerification;

  // Silky real-time 68-point face contour tracking loop — completely decoupled from username typing!
  // Heavy 128-D ResNet captures are sequenced cleanly AFTER the live contour mesh locks onto the user's face.
  useEffect(() => {
    if (!isOpen || scanStep !== 'scan' || verifying || verificationFailed || !cameraActive || !modelsReady) {
      if (scanLoopTimerRef.current !== null) {
        window.clearTimeout(scanLoopTimerRef.current);
        scanLoopTimerRef.current = null;
      }
      return;
    }

    if (!canvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      canvasRef.current = c;
    }
    if (!trackCanvasRef.current) {
      const tc = document.createElement('canvas');
      tc.width = 224;
      tc.height = 224;
      trackCanvasRef.current = tc;
    }

    let cancelled = false;

    const runLoop = async () => {
      if (cancelled || submitLockRef.current) return;
      const video = videoRef.current;

      if (video && video.readyState >= 2 && !detectBusyRef.current) {
        detectBusyRef.current = true;
        try {
          const track = await trackFaceLandmarksFast(video, trackCanvasRef.current!);
          if (cancelled || submitLockRef.current) return;

          setLightQuality(track.lightQuality);
          setIsFaceDetected(track.faceDetected);

          if (track.landmarks.length >= 68 && track.box) {
            // Update refs directly so FaceMeshOverlay canvas interpolates at full 60 FPS with zero lag!
            smoothedLandmarksRef.current = track.landmarks;
            smoothedBoxRef.current = track.box;
          } else {
            smoothedLandmarksRef.current = [];
            smoothedBoxRef.current = null;
          }

          if (!track.faceDetected) {
            stableFramesRef.current = 0;
            capturedFramesRef.current = [];
            setStageText(track.message);
            setScanProgress((prev) => Math.max(0, prev - 6));
          } else {
            stableFramesRef.current += 1;

            const typedLogin = loginInputRef.current.trim();
            const acct = verifiedAccountRef.current;
            const acctErr = accountCheckErrorRef.current;
            const checking = isCheckingAccountRef.current;
            const awaitingAdminPasscode =
              needsFirstLinkPasswordRef.current && linkPasswordRef.current.trim().length < 3;

            // Keep live contour tracking running smoothly without auto-failing on invalid/unenrolled username
            if (mode === 'login' && typedLogin && checking) {
              setStageText('Hisob tekşirilmoqda · Yuz kuzatilmoqda...');
            } else if (mode === 'login' && typedLogin && acctErr) {
              setStageText('Username topilmadi — töğrilang yoki böş qoldiring');
              setScanProgress(0);
            } else if (mode === 'login' && typedLogin && acct && !acct.hasFaceId) {
              setStageText(`@${acct.username} uchun yangi Face ID saqlanmagan`);
              setScanProgress(35);
            } else if (awaitingAdminPasscode) {
              setStageText('Yuz aniqlandi · Pastga Admin maxfiy kodini kiriting');
              setScanProgress((prev) => Math.min(78, Math.max(prev, 60)));
            } else if (stableFramesRef.current < 5) {
              // Give the user a moment to watch the 68-point contour lines lock cleanly onto their face
              const warmPct = Math.min(24, stableFramesRef.current * 5);
              setScanProgress((prev) => Math.max(prev, warmPct));
              setStageText('Yuz chiziqlari moslaşmoqda · Barqaror turing');
            } else {
              // Sequence 128-D ResNet sample capture cleanly (one frame every ~320ms, never racing!)
              const now = performance.now();
              if (now - lastCaptureAtRef.current >= 320) {
                lastCaptureAtRef.current = now;
                // Yield one paint frame so the 60 FPS mesh draws smoothly right before capture
                await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
                if (cancelled || submitLockRef.current) return;

                const res = await detectAndEmbedFace(video, canvasRef.current!);
                if (cancelled || submitLockRef.current) return;

                if (res.landmarks.length >= 68 && res.box) {
                  smoothedLandmarksRef.current = res.landmarks;
                  smoothedBoxRef.current = res.box;
                }

                if (res.faceDetected && res.descriptor.length === 128) {
                  const updated = [...capturedFramesRef.current.slice(-2), res.descriptor];
                  capturedFramesRef.current = updated;
                  const count = updated.length;
                  const pct = count === 1 ? 45 : count === 2 ? 78 : 100;
                  setScanProgress(pct);
                  if (count === 1) setStageText('Qosh, köz, burun va yuz nuqtalari öqildi...');
                  else if (count === 2) setStageText('128-D biometrik şifr soliştilmoqda...');
                  else {
                    setStageText('Tasdiqlanmoqda...');
                    detectBusyRef.current = false;
                    void submitBiometricVerificationRef.current();
                    return;
                  }
                }
              }
            }
          }
        } finally {
          detectBusyRef.current = false;
        }
      }

      if (!cancelled && !submitLockRef.current) {
        scanLoopTimerRef.current = window.setTimeout(() => {
          void runLoop();
        }, 28);
      }
    };

    void runLoop();

    return () => {
      cancelled = true;
      if (scanLoopTimerRef.current !== null) {
        window.clearTimeout(scanLoopTimerRef.current);
        scanLoopTimerRef.current = null;
      }
    };
  }, [isOpen, scanStep, verifying, verificationFailed, cameraActive, modelsReady, mode]);

  useEffect(() => {
    if (isOpen) {
      capturedFramesRef.current = [];
      smoothedLandmarksRef.current = [];
      smoothedBoxRef.current = null;
      stableFramesRef.current = 0;
      lastCaptureAtRef.current = 0;
      submitLockRef.current = false;
      detectBusyRef.current = false;
      setScanStep('scan');
      setScanProgress(0);
      setVerifying(false);
      setVerificationFailed(false);
      setFailureReason(null);
      setSuccessInfo(null);
      setFaceResetProof('');
      setLinkPassword('');
      setForcePasswordUpgrade(false);
      setLoginInput(initialLogin || targetUser?.username || targetUser?.email || '');
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, initialLogin, targetUser, startCamera, stopCamera]);

  const handleRetryScan = () => {
    capturedFramesRef.current = [];
    smoothedLandmarksRef.current = [];
    smoothedBoxRef.current = null;
    stableFramesRef.current = 0;
    lastCaptureAtRef.current = 0;
    submitLockRef.current = false;
    detectBusyRef.current = false;
    setVerificationFailed(false);
    setFailureReason(null);
    setScanProgress(0);
    setVerifying(false);
    playKitestSound('click', soundEnabled);
    if (!cameraActive) void startCamera();
  };

  const handleManualCapture = () => {
    if (verifying || !cameraActive) return;
    if (needsFirstLinkPassword && linkPassword.trim().length < 3) {
      setVerificationFailed(true);
      setFailureReason(
        mode === 'admin'
          ? 'Birinçi marta Admin Face ID ulash uçun Admin maxfiy kodini kiriting.'
          : 'Birinçi marta Face ID ulash uçun hisobingiz parolini kiriting.'
      );
      return;
    }
    playKitestSound('click', soundEnabled);
    setScanProgress(100);
    void submitBiometricVerification();
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword.trim() || newPassword.length < 4) {
      setCameraError('Parol kamida 4 ta belgidan iborat bölsin.');
      return;
    }
    const cleanLogin = (loginInput || verifiedAccount?.username || '').trim();
    try {
      const res = await fetch('/api/auth/reset-password-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanLogin,
          login: cleanLogin,
          newPassword: newPassword.trim(),
          faceResetProof,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.sessionToken) {
          setInMemoryUserSessionToken(data.sessionToken);
          try {
            sessionStorage.setItem('kitest_session_token', data.sessionToken);
          } catch {}
        }
        playKitestSound('victory', soundEnabled);
        try {
          confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
        } catch {}
        setScanStep('success');
        setSuccessInfo({
          similarityPct: 100,
          name: cleanLogin,
          subtitle: 'Yangi parol muvaffaqiyatli saqlandi',
        });
        window.setTimeout(() => {
          if (data.user && onLoginSuccess) {
            onLoginSuccess(data.user, data.users, data.sessionToken);
          }
          onVerified?.(undefined, cleanLogin, newPassword.trim(), undefined);
          onClose();
        }, 850);
      } else {
        setCameraError(data.error || 'Parolni yangilaşda xatolik yuz berdi');
      }
    } catch {
      setCameraError('Parolni yangilaşda xatolik yuz berdi');
    }
  };

  if (!isOpen) return null;

  // SVG Circular Progress Ring geometry (larger modern biometric lens)
  const ringRadius = 128;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference * (1 - Math.max(0, Math.min(100, scanProgress)) / 100);
  const ringStrokeColor = verificationFailed
    ? '#fb7185'
    : scanStep === 'success' || scanProgress >= 95
    ? '#34d399'
    : isFaceDetected
    ? '#22d3ee'
    : '#64748b';
  const meshStatus = verificationFailed
    ? 'error'
    : scanStep === 'success'
    ? 'success'
    : scanProgress >= 70
    ? 'locked'
    : isFaceDetected
    ? 'tracking'
    : 'idle';

  return (
    <AnimatePresence>
      <div
        key="faceid-scanner-backdrop"
        className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 18 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-[430px] rounded-[28px] bg-[#071022]/95 text-white border border-sky-400/20 shadow-[0_28px_80px_rgba(2,6,23,0.75)] overflow-hidden my-auto"
        >
          {/* Ambient Top Aurora Glow */}
          <div
            className={`pointer-events-none absolute -top-24 inset-x-0 h-44 bg-gradient-to-b ${
              verificationFailed
                ? 'from-rose-500/25 via-rose-500/5 to-transparent'
                : scanStep === 'success'
                ? 'from-emerald-500/25 via-emerald-500/5 to-transparent'
                : 'from-sky-500/25 via-indigo-500/10 to-transparent'
            } blur-2xl`}
          />

          {/* Top Bar */}
          <div className="relative z-10 px-5 pt-5 pb-3.5 flex items-start justify-between gap-3 border-b border-white/[0.06]">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${meta.accent} p-[1px] shrink-0 shadow-lg`}
              >
                <div className="w-full h-full rounded-[15px] bg-[#071022] flex items-center justify-center">
                  {mode === 'enroll' ? (
                    <Fingerprint className="w-5 h-5 text-cyan-300" />
                  ) : mode === 'admin' ? (
                    <ShieldCheck className="w-5 h-5 text-amber-300" />
                  ) : (
                    <ScanFace className="w-5 h-5 text-sky-300" />
                  )}
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[15px] sm:text-base font-black text-white truncate">
                    {title || meta.title}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/25 text-[10px] font-bold tracking-wide text-sky-300 uppercase shrink-0">
                    {meta.badge}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                  {subtitle || meta.subtitle}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Yopiş"
              className="w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative z-10 p-5 space-y-4">
            {/* Account Identifier (Optional in login mode — direct face recognition works without typing!) */}
            {(mode === 'login' || mode === 'forgot') && (
              <div className="space-y-2 rounded-2xl bg-white/[0.03] p-3.5 border border-white/[0.07]">
                <label className="text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-sky-400" />
                    {mode === 'login' ? 'Username yoki Email (ixtiyoriy)' : 'Username yoki Email'}
                  </span>
                  {isCheckingAccount && (
                    <span className="text-sky-400 font-mono text-[10px] animate-pulse">
                      Tekşirilmoqda...
                    </span>
                  )}
                </label>

                <div className="relative">
                  <input
                    type="text"
                    value={loginInput}
                    onChange={(e) => setLoginInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (loginInput.trim()) void verifyAccountExistence(loginInput);
                      }
                    }}
                    placeholder={
                      mode === 'login'
                        ? 'Böş qoldirsangiz ham yuzingizdan topadi...'
                        : 'masalan: ali_karimov yoki ism@gmail.com'
                    }
                    className="w-full px-3.5 py-2.5 pr-24 rounded-xl bg-slate-950/80 border border-white/10 text-xs text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70 transition-colors"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                    {verifiedAccount && (
                      <span className="text-emerald-400 flex items-center gap-0.5 text-[10px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Topildi
                      </span>
                    )}
                    {loginInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setLoginInput('');
                          setVerifiedAccount(null);
                          setAccountCheckError(null);
                          capturedFramesRef.current = [];
                          stableFramesRef.current = 0;
                        }}
                        title="Tozalaş (faqat yuz bilan kiriş)"
                        className="w-5 h-5 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {verifiedAccount ? (
                  <div
                    className={`flex items-center gap-2.5 p-2 rounded-xl border ${
                      verifiedAccount.hasFaceId
                        ? 'bg-emerald-500/[0.08] border-emerald-400/25'
                        : 'bg-amber-500/[0.1] border-amber-400/30'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                        verifiedAccount.hasFaceId
                          ? 'bg-emerald-500/20 text-emerald-200'
                          : 'bg-amber-500/20 text-amber-200'
                      }`}
                    >
                      {verifiedAccount.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {verifiedAccount.name}{' '}
                        <span className="text-slate-400 font-mono font-normal">
                          @{verifiedAccount.username}
                        </span>
                      </div>
                      <div
                        className={`text-[10px] font-medium ${
                          verifiedAccount.hasFaceId ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                      >
                        {verifiedAccount.hasFaceId
                          ? 'Face ID mavjud — parolsiz yuz bilan tekşiriladi'
                          : 'Yangi Face ID kiritilmagan — avval Profil → Face ID dan saqlang'}
                      </div>
                    </div>
                  </div>
                ) : accountCheckError ? (
                  <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-400/25 text-rose-200 text-[11px] flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                    <span>{accountCheckError}</span>
                  </div>
                ) : null}
              </div>
            )}

            {/* SCAN STEP */}
            {scanStep === 'scan' && (
              <div className="space-y-4">
                {/* Circular Precision Biometric Lens + Live Tracking 68-Point Mesh */}
                <div className="relative w-[272px] h-[272px] mx-auto flex items-center justify-center">
                  {/* Outer SVG Progress Arc */}
                  <svg
                    className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                    viewBox="0 0 272 272"
                  >
                    <circle
                      cx="136"
                      cy="136"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(148,163,184,0.16)"
                      strokeWidth="4"
                    />
                    <circle
                      cx="136"
                      cy="136"
                      r={ringRadius}
                      fill="none"
                      stroke={ringStrokeColor}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                      className="transition-[stroke-dashoffset,stroke] duration-150 ease-out"
                      style={{
                        filter: isFaceDetected
                          ? 'drop-shadow(0 0 10px rgba(34,211,238,0.75))'
                          : 'none',
                      }}
                    />
                  </svg>

                  {/* Camera Lens Viewport */}
                  <div className="relative w-[236px] h-[236px] rounded-full overflow-hidden bg-slate-950 border border-white/10 shadow-[inset_0_0_32px_rgba(2,6,23,0.9)] flex items-center justify-center">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="absolute inset-0 w-full h-full object-cover scale-x-[-1]"
                    />

                    {/* Subtle radial vignette */}
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_54%,rgba(2,6,23,0.62)_100%)] pointer-events-none" />

                    {/* Modern 60 FPS Live 68-Point Anatomical Contour & Neural Mesh Tracking Canvas */}
                    <FaceMeshOverlay
                      landmarksRef={smoothedLandmarksRef}
                      boxRef={smoothedBoxRef}
                      status={meshStatus}
                      size={236}
                      scanProgress={scanProgress}
                    />

                    {/* Camera offline overlay */}
                    {!cameraActive && !cameraError && (
                      <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 text-slate-300">
                        <Camera className="w-6 h-6 text-sky-400 animate-pulse" />
                        <span className="text-[11px] font-medium">Kamera ulanmoqda...</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Status & Light Meter */}
                <div className="space-y-2 text-center">
                  <div className="text-xs font-bold text-white tracking-tight">
                    {stageText}
                  </div>
                  <div className="flex items-center justify-center gap-4 text-[10px] font-mono text-slate-400">
                    <span
                      className={
                        isFaceDetected ? 'text-emerald-300 font-bold' : 'text-amber-300'
                      }
                    >
                      {isFaceDetected ? '● Yuz topildi' : '○ Yuz kutilmoqda'}
                    </span>
                    <span className="flex items-center gap-1">
                      <SunMedium className="w-3 h-3 text-sky-300" />
                      Yoruqlik {lightQuality}%
                    </span>
                    <span>{scanProgress}%</span>
                  </div>
                </div>

                {/* First-Time Admin Passcode Setup (Admin mode only — regular Face ID login never asks for a password) */}
                {needsFirstLinkPassword && (
                  <div className="p-3 rounded-2xl bg-sky-500/[0.08] border border-sky-400/25 space-y-2">
                    <label className="text-[11px] font-semibold text-sky-200 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-sky-300" />
                      Admin maxfiy kodini kiriting (ilk bor Admin Face ID ulash)
                    </label>
                    <input
                      type="password"
                      value={linkPassword}
                      onChange={(e) => setLinkPassword(e.target.value)}
                      placeholder="Admin maxfiy kodi"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-400"
                    />
                  </div>
                )}

                {/* Action Buttons */}
                {!verificationFailed && cameraActive && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleManualCapture}
                      disabled={verifying}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-sky-900/40 flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>
                        {verifying
                          ? 'Bajarilmoqda...'
                          : mode === 'enroll'
                          ? 'Hozir saqlaş'
                          : 'Hozir tekşiriş'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRetryScan}
                      disabled={verifying}
                      title="Qayta skanerlaş"
                      className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Mismatch / Rejection Card */}
                {verificationFailed && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-3.5 rounded-2xl bg-rose-500/[0.12] border border-rose-400/40 text-rose-100 text-xs space-y-2.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-bold text-rose-200">
                          Face ID tasdiqlanmadi
                        </div>
                        <p className="text-[11px] text-rose-200/85 leading-relaxed">
                          {failureReason ||
                            'Kameradagi yuz hisob egasiga mos kelmadi. Yoruqroq joyda qayta urining.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRetryScan}
                      className="w-full py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Qaytadan uriniş</span>
                    </button>
                  </motion.div>
                )}
              </div>
            )}

            {/* NEW PASSWORD STEP (FORGOT) */}
            {scanStep === 'new_password' && (
              <form onSubmit={handleSaveNewPassword} className="space-y-4">
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-200 text-xs flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Face ID tasdiqlandi! Endi yangi parolni kiriting.</span>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                    Yangi parol
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Kamida 4 ta belgi"
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-white/10 bg-slate-950/90 text-white text-sm focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Yangi parolni saqlaş</span>
                </button>
              </form>
            )}

            {/* SUCCESS STEP */}
            {scanStep === 'success' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                className="py-6 text-center space-y-3"
              >
                <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/15 border-2 border-emerald-400 text-emerald-300 flex items-center justify-center shadow-[0_0_30px_rgba(52,211,153,0.35)]">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <h4 className="text-lg font-black text-white">
                  {successInfo?.name || 'Tasdiqlandi!'}
                </h4>
                <p className="text-xs text-emerald-300 font-medium">
                  {successInfo?.subtitle || 'Face ID muvaffaqiyatli bajarildi'}
                  {mode !== 'enroll' && successInfo?.similarityPct
                    ? ` · Moslik: ${successInfo.similarityPct}%`
                    : ''}
                </p>
              </motion.div>
            )}

            {/* Camera Error Fallback */}
            {cameraError && !verificationFailed && (
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-400/30 text-rose-200 text-xs flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{cameraError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 text-white font-semibold shrink-0 cursor-pointer"
                >
                  Ulaş
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
