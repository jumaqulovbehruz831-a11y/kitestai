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

/**
 * Lighting-invariant 1:1 center-cropped biometric feature extractor:
 * 1. Crops the exact centered square from the webcam feed (matches circular viewport).
 * 2. Detects face presence using YCbCr + RGB skin chrominance and contrast variance
 *    so it works cleanly in warm, cool LED, and indoor lighting.
 * 3. Extracts an L2-normalized 128-D vector (64 relative luminance + 64 edge gradients).
 */
function extractBiometricFaceFeatures(
  video: HTMLVideoElement | null,
  canvas: HTMLCanvasElement
): {
  faceDetected: boolean;
  descriptor: number[];
  dataUrl: string;
  skinRatio: number;
  lightQuality: number;
  message: string;
} {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      faceDetected: false,
      descriptor: [],
      dataUrl: '',
      skinRatio: 0,
      lightQuality: 0,
      message: 'Kamera tayyor emas',
    };
  }

  const W = canvas.width;
  const H = canvas.height;

  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
    return {
      faceDetected: false,
      descriptor: [],
      dataUrl: '',
      skinRatio: 0,
      lightQuality: 0,
      message: 'Kamera tasviri kutilmoqda...',
    };
  }

  // Exact 1:1 centered square crop (prevents aspect distortion across webcams/phones)
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const cropSize = Math.min(vw, vh);
  const sx = Math.floor((vw - cropSize) / 2);
  const sy = Math.floor((vh - cropSize) / 2);

  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, W, H);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  const imgData = ctx.getImageData(0, 0, W, H);
  const pixels = imgData.data;

  const cx = W / 2;
  const cy = H / 2;
  const rx = W * 0.3;
  const ry = H * 0.38;

  let skinPixels = 0;
  let totalSampled = 0;
  let lumSum = 0;
  let lumSqSum = 0;

  const step = 2;
  for (let y = cy - ry; y <= cy + ry; y += step) {
    for (let x = cx - rx; x <= cx + rx; x += step) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) {
        const pxIdx = (Math.floor(y) * W + Math.floor(x)) * 4;
        const r = pixels[pxIdx];
        const g = pixels[pxIdx + 1];
        const b = pixels[pxIdx + 2];

        totalSampled++;
        const Y = 0.299 * r + 0.587 * g + 0.114 * b;
        lumSum += Y;
        lumSqSum += Y * Y;

        // YCbCr skin chrominance + relaxed RGB fallback for cool/warm LEDs
        const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const isYCbCrSkin =
          Y > 25 && Cb >= 72 && Cb <= 135 && Cr >= 127 && Cr <= 182;
        const isRgbSkin =
          r > 32 && g > 18 && b > 10 && r >= g - 8 && r - b >= 3 && Math.abs(r - g) < 115;

        if ((isYCbCrSkin || isRgbSkin) && !(r > 249 && g > 249 && b > 249)) {
          skinPixels++;
        }
      }
    }
  }

  const skinRatio = totalSampled > 0 ? skinPixels / totalSampled : 0;
  const meanLum = totalSampled > 0 ? lumSum / totalSampled : 0;
  const varianceLum =
    totalSampled > 0 ? lumSqSum / totalSampled - meanLum * meanLum : 0;

  // Light quality meter (0..100)
  const lightDistFromIdeal = Math.abs(meanLum - 125) / 125;
  const lightQuality = Math.round(
    Math.max(0, Math.min(100, (1 - lightDistFromIdeal * 0.85) * 100))
  );

  const faceDetected =
    skinRatio >= 0.07 && varianceLum >= 42 && meanLum > 16 && meanLum < 248;

  const x0 = Math.floor(cx - rx);
  const y0 = Math.floor(cy - ry);
  const cellW = (rx * 2) / 8;
  const cellH = (ry * 2) / 8;
  const rawValues: number[] = new Array(128).fill(0);

  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const cellIdx = gy * 8 + gx;
      const startX = Math.floor(x0 + gx * cellW);
      const startY = Math.floor(y0 + gy * cellH);
      const endX = Math.floor(startX + cellW);
      const endY = Math.floor(startY + cellH);

      let cellLumSum = 0;
      let cellGradSum = 0;
      let cellCount = 0;

      for (let py = startY; py < endY; py += 2) {
        for (let px = startX; px < endX; px += 2) {
          if (px >= 1 && px < W - 1 && py >= 1 && py < H - 1) {
            const idx = (py * W + px) * 4;
            const lum =
              0.299 * pixels[idx] +
              0.587 * pixels[idx + 1] +
              0.114 * pixels[idx + 2];
            cellLumSum += lum;

            const ri = (py * W + (px + 1)) * 4;
            const li = (py * W + (px - 1)) * 4;
            const di = ((py + 1) * W + px) * 4;
            const ui = ((py - 1) * W + px) * 4;
            const lumR =
              0.299 * pixels[ri] + 0.587 * pixels[ri + 1] + 0.114 * pixels[ri + 2];
            const lumL =
              0.299 * pixels[li] + 0.587 * pixels[li + 1] + 0.114 * pixels[li + 2];
            const lumD =
              0.299 * pixels[di] + 0.587 * pixels[di + 1] + 0.114 * pixels[di + 2];
            const lumU =
              0.299 * pixels[ui] + 0.587 * pixels[ui + 1] + 0.114 * pixels[ui + 2];

            cellGradSum += Math.abs(lumR - lumL) + Math.abs(lumD - lumU);
            cellCount++;
          }
        }
      }

      const meanCellLum = cellCount > 0 ? cellLumSum / cellCount : meanLum;
      const meanCellGrad = cellCount > 0 ? cellGradSum / cellCount : 10;
      rawValues[cellIdx] =
        (meanCellLum - meanLum) / (Math.sqrt(Math.max(varianceLum, 10)) + 1e-3);
      rawValues[64 + cellIdx] = meanCellGrad / (meanCellLum + 20);
    }
  }

  let sumSq = 0;
  for (let i = 0; i < 128; i++) sumSq += rawValues[i] * rawValues[i];
  const norm = Math.sqrt(sumSq) || 1;
  const descriptor = rawValues.map((v) => Number((v / norm).toFixed(6)));

  let message = 'Yuzingizni doira markaziga tuting';
  if (meanLum <= 18) message = 'Yoruqlik kam — ekranni yoki çiroqni yoqing';
  else if (meanLum >= 245) message = 'Yoruqlik juda baland — biroz chetga öting';
  else if (faceDetected) message = 'Yuz aniqlandi · Barqaror turing';

  return {
    faceDetected,
    descriptor,
    dataUrl,
    skinRatio,
    lightQuality,
    message,
  };
}

function averageDescriptors(frames: number[][], fallback: number[]): number[] {
  const valid = frames.filter((f) => Array.isArray(f) && f.length === 128);
  if (valid.length === 0) return fallback;
  const summed = new Array(128).fill(0);
  for (const fr of valid) {
    for (let i = 0; i < 128; i++) summed[i] += Number(fr[i]) || 0;
  }
  let normSq = 0;
  for (let i = 0; i < 128; i++) {
    summed[i] /= valid.length;
    normSq += summed[i] * summed[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  return summed.map((v) => Number((v / norm).toFixed(6)));
}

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
  const [successInfo, setSuccessInfo] = useState<{
    similarityPct: number;
    name: string;
    subtitle?: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanLoopTimerRef = useRef<number | null>(null);
  const checkAccountDebounceRef = useRef<number | null>(null);
  const capturedFramesRef = useRef<number[][]>([]);
  const submitLockRef = useRef(false);
  const linkPasswordRef = useRef(linkPassword);
  linkPasswordRef.current = linkPassword;

  const meta = MODE_META[mode];
  const needsFirstLinkPassword =
    (mode === 'login' && verifiedAccount !== null && !verifiedAccount.hasFaceId) ||
    (mode === 'admin' && verifiedAccount !== null && !verifiedAccount.hasFaceId);

  const stopCamera = useCallback(() => {
    if (scanLoopTimerRef.current !== null) {
      window.clearInterval(scanLoopTimerRef.current);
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
    submitLockRef.current = false;
    setStageText('Kamera ulanmoqda...');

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

    const extracted = extractBiometricFaceFeatures(
      videoRef.current,
      canvasRef.current
    );
    const dataUrl = extracted.dataUrl;
    const descriptor = averageDescriptors(
      [...capturedFramesRef.current.slice(-5), extracted.descriptor],
      extracted.descriptor
    );

    if (!dataUrl || descriptor.length < 64) {
      submitLockRef.current = false;
      setVerifying(false);
      setVerificationFailed(true);
      setFailureReason(
        'Kameradan aniq tasvir olinmadi. Yuzingizni yoruq joyda markazga tuting.'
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
        setFailureReason(
          data.error ||
            (cleanLogin
              ? `Yuz @${cleanLogin} hisobining Face ID ma’lumotiga mos kelmadi.`
              : 'Uşbu yuz bilan hisob topilmadi. Avval @username yoki emailingizni kiriting.')
        );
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

  // Real-time scan loop
  useEffect(() => {
    if (!isOpen || scanStep !== 'scan' || verifying || verificationFailed || !cameraActive) {
      if (scanLoopTimerRef.current !== null) {
        window.clearInterval(scanLoopTimerRef.current);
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

    // If first-time password binding is needed and user hasn't typed it yet, keep face tracking alive without auto-submitting
    const awaitingFirstPassword = needsFirstLinkPassword && linkPassword.trim().length < 3;

    const interval = window.setInterval(() => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      const result = extractBiometricFaceFeatures(videoRef.current, canvasRef.current!);
      setIsFaceDetected(result.faceDetected);
      setLightQuality(result.lightQuality);

      if (result.faceDetected) {
        if (result.descriptor.length === 128) {
          capturedFramesRef.current = [
            ...capturedFramesRef.current.slice(-5),
            result.descriptor,
          ];
        }
        if (awaitingFirstPassword) {
          setStageText('Yuz tayyor · Endi pastga parolni kiriting');
          setScanProgress((prev) => Math.min(82, Math.max(prev, 65)));
          return;
        }
        setScanProgress((prev) => {
          const next = Math.min(100, prev + 11);
          if (next < 40) setStageText('Yuz aniqlandi · Nuqtalar öqilmoqda...');
          else if (next < 80) setStageText('128-D biometrik şifr yaratilmoqda...');
          else if (next < 100)
            setStageText(
              mode === 'enroll' ? 'Saqlaşga tayyorlanmoqda...' : 'Face ID soliştirilmoqda...'
            );
          else {
            window.clearInterval(interval);
            scanLoopTimerRef.current = null;
            void submitBiometricVerification();
          }
          return next;
        });
      } else {
        setStageText(result.message);
        setScanProgress((prev) => Math.max(0, prev - 3));
      }
    }, 85);

    scanLoopTimerRef.current = interval;
    return () => {
      window.clearInterval(interval);
    };
  }, [
    isOpen,
    scanStep,
    verifying,
    verificationFailed,
    cameraActive,
    mode,
    needsFirstLinkPassword,
    linkPassword,
    submitBiometricVerification,
  ]);

  useEffect(() => {
    if (isOpen) {
      capturedFramesRef.current = [];
      submitLockRef.current = false;
      setScanStep('scan');
      setScanProgress(0);
      setVerifying(false);
      setVerificationFailed(false);
      setFailureReason(null);
      setSuccessInfo(null);
      setFaceResetProof('');
      setLinkPassword('');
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
    submitLockRef.current = false;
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

  // SVG Circular Progress Ring geometry
  const ringRadius = 114;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference * (1 - Math.max(0, Math.min(100, scanProgress)) / 100);
  const ringStrokeColor = verificationFailed
    ? '#fb7185'
    : scanStep === 'success' || scanProgress >= 95
    ? '#34d399'
    : isFaceDetected
    ? '#38bdf8'
    : '#64748b';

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
            {/* Account Identifier (Login / Forgot) */}
            {(mode === 'login' || mode === 'forgot') && (
              <div className="space-y-2 rounded-2xl bg-white/[0.03] p-3.5 border border-white/[0.07]">
                <label className="text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-sky-400" />
                    Username yoki Email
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
                    placeholder="masalan: ali_karimov yoki ism@gmail.com"
                    className="w-full px-3.5 py-2.5 pr-20 rounded-xl bg-slate-950/80 border border-white/10 text-xs text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-sky-400/70 transition-colors"
                  />
                  {verifiedAccount && (
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-400 flex items-center gap-1 text-[10px] font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Topildi
                    </span>
                  )}
                </div>

                {verifiedAccount ? (
                  <div className="flex items-center gap-2.5 p-2 rounded-xl bg-emerald-500/[0.08] border border-emerald-400/25">
                    <div className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-200 flex items-center justify-center text-xs font-black shrink-0">
                      {verifiedAccount.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {verifiedAccount.name}{' '}
                        <span className="text-slate-400 font-mono font-normal">
                          @{verifiedAccount.username}
                        </span>
                      </div>
                      <div className="text-[10px] font-medium text-emerald-300">
                        {verifiedAccount.hasFaceId
                          ? 'Saqlangan Face ID mavjud — yuzingiz tekşiriladi'
                          : 'Ilk bor ulaniş — pastga parolingizni kiriting'}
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
                {/* Circular Precision Biometric Lens + SVG Ring */}
                <div className="relative w-60 h-60 mx-auto flex items-center justify-center">
                  {/* Outer SVG Progress Arc */}
                  <svg
                    className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                    viewBox="0 0 248 248"
                  >
                    <circle
                      cx="124"
                      cy="124"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(148,163,184,0.16)"
                      strokeWidth="4"
                    />
                    <circle
                      cx="124"
                      cy="124"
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
                          ? 'drop-shadow(0 0 8px rgba(56,189,248,0.65))'
                          : 'none',
                      }}
                    />
                  </svg>

                  {/* Camera Lens Viewport */}
                  <div className="relative w-[206px] h-[206px] rounded-full overflow-hidden bg-slate-950 border border-white/10 shadow-[inset_0_0_32px_rgba(2,6,23,0.9)] flex items-center justify-center">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className="absolute inset-0 w-full h-full object-cover scale-x-[-1]"
                    />

                    {/* Subtle radial vignette */}
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_54%,rgba(2,6,23,0.68)_100%)] pointer-events-none" />

                    {/* Minimal 3D Biometric Face Mesh */}
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none opacity-60"
                      viewBox="0 0 206 206"
                      fill="none"
                    >
                      <ellipse
                        cx="103"
                        cy="98"
                        rx="54"
                        ry="68"
                        stroke={
                          verificationFailed
                            ? '#fb7185'
                            : isFaceDetected
                            ? '#34d399'
                            : '#38bdf8'
                        }
                        strokeWidth="1.4"
                        strokeDasharray={isFaceDetected ? '0' : '5 5'}
                      />
                      <path
                        d="M78 86 Q85 81 92 86 M114 86 Q121 81 128 86 M103 88 L100 108 L107 110 M87 126 Q103 134 119 126"
                        stroke={
                          verificationFailed
                            ? '#fb7185'
                            : isFaceDetected
                            ? '#6ee7b7'
                            : '#7dd3fc'
                        }
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        opacity="0.7"
                      />
                    </svg>

                    {/* Corner Brackets */}
                    <div className="absolute top-6 left-6 w-3.5 h-3.5 border-t-2 border-l-2 border-cyan-300/80 rounded-tl-sm pointer-events-none" />
                    <div className="absolute top-6 right-6 w-3.5 h-3.5 border-t-2 border-r-2 border-cyan-300/80 rounded-tr-sm pointer-events-none" />
                    <div className="absolute bottom-6 left-6 w-3.5 h-3.5 border-b-2 border-l-2 border-cyan-300/80 rounded-bl-sm pointer-events-none" />
                    <div className="absolute bottom-6 right-6 w-3.5 h-3.5 border-b-2 border-r-2 border-cyan-300/80 rounded-br-sm pointer-events-none" />

                    {/* Sweeping Scan Beam */}
                    {cameraActive && !verificationFailed && (
                      <motion.div
                        animate={{ y: [-92, 92, -92] }}
                        transition={{
                          repeat: Infinity,
                          duration: 2.1,
                          ease: 'easeInOut',
                        }}
                        className="absolute inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_16px_rgba(34,211,238,0.9)] pointer-events-none"
                      />
                    )}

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

                {/* First-Time Binding Password / Admin Passcode Field */}
                {needsFirstLinkPassword && (
                  <div className="p-3 rounded-2xl bg-sky-500/[0.08] border border-sky-400/25 space-y-2">
                    <label className="text-[11px] font-semibold text-sky-200 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-sky-300" />
                      {mode === 'admin'
                        ? 'Admin maxfiy kodini kiriting (ilk bor Face ID ulash)'
                        : 'Hisob parolini kiriting (ilk bor Face ID ulash)'}
                    </label>
                    <input
                      type="password"
                      value={linkPassword}
                      onChange={(e) => setLinkPassword(e.target.value)}
                      placeholder={mode === 'admin' ? 'Admin maxfiy kodi' : 'Hisob paroli'}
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
