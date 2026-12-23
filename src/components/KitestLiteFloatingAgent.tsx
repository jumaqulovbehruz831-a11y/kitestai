import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowUp,
  Check,
  Copy,
  Download,
  FileText,
  Laptop,
  Lock,
  Mic,
  MicOff,
  Monitor,
  Navigation,
  Sparkles,
  X,
} from 'lucide-react';
import type { User } from '../types';
import type { KitestLiteTaskPlan } from '../services/kitestLitePlanner';

interface KitestLiteFloatingAgentProps {
  currentUser: User | null;
  onOpenPremium: () => void;
}

const LOCAL_AGENT_URL = 'http://127.0.0.1:47821';

const QUICK_TASKS = [
  'Wordda tuğilgan kun tabriknomasi yozib ber',
  'Testlar bölimiga öt',
  'Menga zamonaviy rezyume yozib ber',
  'Kalkulyatorni oç',
];

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function downloadRealWordDoc(title: string, content: string): void {
  const safeTitle = escapeHtml(title || 'KitestLite Hujjat');
  const paragraphs = String(content || '')
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `<p style="margin:0 0 10px 0;line-height:1.6;">${escapeHtml(line)}</p>` : '<p style="margin:0 0 10px 0;">&nbsp;</p>'))
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${safeTitle}</title>
<style>body{font-family:Calibri,Arial,sans-serif;font-size:12pt;color:#111827;padding:24px;}h1{font-size:18pt;color:#0f172a;margin:0 0 16px 0;border-bottom:2px solid #0ea5e9;padding-bottom:6px;}</style>
</head><body><h1>${safeTitle}</h1>${paragraphs}</body></html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (title || 'KitestLite_Hujjat').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'KitestLite_Hujjat';
  a.href = url;
  a.download = `${slug}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const KitestLiteFloatingAgent: React.FC<KitestLiteFloatingAgentProps> = ({
  currentUser,
  onOpenPremium,
}) => {
  const isAllowed = Boolean(
    currentUser?.isPremium ||
      currentUser?.role === 'admin' ||
      (currentUser?.email || '').toLowerCase() === 'jumaqulovbehruz831@gmail.com'
  );

  const [panelOpen, setPanelOpen] = useState(false);
  const [desktopHelpOpen, setDesktopHelpOpen] = useState(false);
  const [agentOnline, setAgentOnline] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [statusText, setStatusText] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  // Draggable + autonomous roaming orb position
  const [orbPos, setOrbPos] = useState<{ x: number; y: number }>(() => {
    const h = typeof window !== 'undefined' ? window.innerHeight : 760;
    return { x: 18, y: Math.max(90, h - 148) };
  });
  const [isFlying, setIsFlying] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [clickRipple, setClickRipple] = useState<{ x: number; y: number; id: number } | null>(null);
  const dragRef = useRef<{ active: boolean; moved: boolean; startX: number; startY: number; ox: number; oy: number }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    ox: 0,
    oy: 0,
  });

  // Live Word-style editor state
  const [docOpen, setDocOpen] = useState(false);
  const [docTitle, setDocTitle] = useState('');
  const [docFullContent, setDocFullContent] = useState('');
  const [docTypedContent, setDocTypedContent] = useState('');
  const [docTyping, setDocTyping] = useState(false);
  const [copied, setCopied] = useState(false);
  const [windowsMsg, setWindowsMsg] = useState('');

  const typingTimerRef = useRef<number>(0);
  const recogRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const mountedRef = useRef(true);
  const runCommandRef = useRef<(raw: string) => Promise<void>>(async () => {});

  // Keep orb inside viewport on resize
  useEffect(() => {
    const onResize = () => {
      setOrbPos((prev) => ({
        x: Math.max(10, Math.min(window.innerWidth - 66, prev.x)),
        y: Math.max(10, Math.min(window.innerHeight - 66, prev.y)),
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Poll local Windows Desktop Agent quietly when panel is open
  const checkWindowsAgent = useCallback(async (): Promise<boolean> => {
    try {
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 900);
      const res = await fetch(`${LOCAL_AGENT_URL}/ping`, { signal: ctrl.signal });
      window.clearTimeout(t);
      if (res.ok) {
        const d = await res.json().catch(() => ({}));
        const ok = Boolean(d?.ok);
        setAgentOnline(ok);
        return ok;
      }
    } catch {}
    setAgentOnline(false);
    return false;
  }, []);

  useEffect(() => {
    if (!panelOpen && !docOpen) return;
    void checkWindowsAgent();
    const id = window.setInterval(() => void checkWindowsAgent(), 5000);
    return () => window.clearInterval(id);
  }, [checkWindowsAgent, docOpen, panelOpen]);

  const stopMediaTracks = useCallback(() => {
    const stream = mediaStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (typingTimerRef.current) window.clearInterval(typingTimerRef.current);
      try {
        recogRef.current?.stop();
      } catch {}
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      stopMediaTracks();
    };
  }, [stopMediaTracks]);

  // Autonomous visible flight + click ripple animation
  const flyOrbTo = useCallback(async (x: number, y: number, ripple = true) => {
    const clampedX = Math.max(14, Math.min(window.innerWidth - 68, x));
    const clampedY = Math.max(14, Math.min(window.innerHeight - 68, y));
    setIsFlying(true);
    setOrbPos({ x: clampedX, y: clampedY });
    await new Promise((r) => window.setTimeout(r, 520));
    setIsFlying(false);
    if (ripple) {
      setClickRipple({ x: clampedX + 26, y: clampedY + 26, id: Date.now() });
      window.setTimeout(() => setClickRipple(null), 650);
    }
  }, []);

  const typeIntoWordLive = useCallback((title: string, content: string) => {
    if (typingTimerRef.current) window.clearInterval(typingTimerRef.current);
    setDocTitle(title);
    setDocFullContent(content);
    setDocTypedContent('');
    setDocOpen(true);
    setDocTyping(true);
    setWindowsMsg('');

    let idx = 0;
    const step = content.length > 420 ? 5 : content.length > 180 ? 3 : 2;
    typingTimerRef.current = window.setInterval(() => {
      idx = Math.min(content.length, idx + step);
      setDocTypedContent(content.slice(0, idx));
      if (idx >= content.length) {
        window.clearInterval(typingTimerRef.current);
        typingTimerRef.current = 0;
        setDocTyping(false);
      }
    }, 18);
  }, []);

  const sendToWindowsAgent = useCallback(
    async (endpoint: '/open-word' | '/open-app', payload: Record<string, any>) => {
      const online = await checkWindowsAgent();
      if (!online) {
        setWindowsMsg('Windows Agent ulanmagan. Pastdan «Windows» tugmasi orqali 1-marta işga tuşiring yoki .doc yuklab oling.');
        return false;
      }
      try {
        const res = await fetch(`${LOCAL_AGENT_URL}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const d = await res.json().catch(() => ({}));
        setWindowsMsg(d?.message || (res.ok ? 'Windows dasturida oçildi!' : 'Xatolik yuz berdi.'));
        return res.ok;
      } catch {
        setWindowsMsg('Windows Agent bilan aloqa uzildi.');
        return false;
      }
    },
    [checkWindowsAgent]
  );

  const runCommand = useCallback(
    async (raw: string) => {
      const prompt = raw.trim();
      if (!prompt || busy) return;
      if (!isAllowed) {
        setPanelOpen(false);
        onOpenPremium();
        return;
      }

      setBusy(true);
      setCommandInput('');
      setStatusText('Bajarilmoqda...');
      setWindowsMsg('');

      try {
        const res = await fetch('/api/kitestlite/plan-task', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt }),
        });
        const data = await res.json().catch(() => ({}));
        const plan: KitestLiteTaskPlan | undefined = data?.plan;
        if (!res.ok || !plan) {
          setStatusText(data?.error || 'Buyruqni bajarib bölmadi.');
          setBusy(false);
          return;
        }

        setStatusText(plan.spokenSummary || 'Tayyor!');

        if (plan.action === 'navigate' && plan.targetSection) {
          // Fly orb toward center-top nav area, click visibly, then switch section
          await flyOrbTo(window.innerWidth * 0.48, 86, true);
          window.dispatchEvent(new CustomEvent('kitest:ai_action', { detail: { type: 'navigate', section: plan.targetSection } }));
          setPanelOpen(false);
          setBusy(false);
          return;
        }

        if (plan.action === 'windows_app' && plan.windowsApp) {
          await flyOrbTo(window.innerWidth * 0.5, window.innerHeight * 0.46, true);
          const sent = await sendToWindowsAgent('/open-app', {
            app: plan.windowsApp,
            title: plan.title,
            content: plan.content,
          });
          if (!sent && plan.content) {
            typeIntoWordLive(plan.title, plan.content);
          } else if (!sent) {
            setDesktopHelpOpen(true);
          }
          setBusy(false);
          return;
        }

        if (plan.action === 'word_doc' || plan.content) {
          // Fly right next to the live Word page & type it right in front of the user's eyes!
          setPanelOpen(false);
          await flyOrbTo(Math.max(24, window.innerWidth * 0.5 - 300), Math.max(90, window.innerHeight * 0.24), true);
          typeIntoWordLive(plan.title, plan.content || prompt);
          // If local Windows Agent is running, ALSO open genuine Microsoft Word!
          const online = await checkWindowsAgent();
          if (online) {
            void sendToWindowsAgent('/open-word', {
              title: plan.title,
              content: plan.content || prompt,
            });
          }
        }
      } catch {
        setStatusText('Tarmoq xatoligi yuz berdi.');
      } finally {
        setBusy(false);
      }
    },
    [busy, checkWindowsAgent, flyOrbTo, isAllowed, onOpenPremium, sendToWindowsAgent, typeIntoWordLive]
  );

  useEffect(() => {
    runCommandRef.current = runCommand;
  }, [runCommand]);

  const toggleVoiceMic = async () => {
    if (transcribing) return;

    // Stop active MediaRecorder recording and transcribe via backend Gemini API
    if (listening && mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopMediaTracks();
        setListening(false);
      }
      return;
    }

    // Stop active SpeechRecognition fallback
    if (listening && recogRef.current) {
      try {
        recogRef.current.stop();
      } catch {}
      setListening(false);
      return;
    }

    const canUseMediaRecorder =
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia);

    if (canUseMediaRecorder) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;
        const preferredMime =
          ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
            MediaRecorder.isTypeSupported?.(m)
          ) || '';
        const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
        audioChunksRef.current = [];
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };

        recorder.onstop = async () => {
          const mimeType = (recorder.mimeType || preferredMime || 'audio/webm').split(';')[0].trim() || 'audio/webm';
          const blob = new Blob(audioChunksRef.current, { type: mimeType });
          audioChunksRef.current = [];
          mediaRecorderRef.current = null;
          stopMediaTracks();

          if (!mountedRef.current) return;
          setListening(false);

          if (blob.size < 256) {
            setStatusText('Ovoz juda qisqa, qayta urinib köring.');
            return;
          }

          setTranscribing(true);
          setStatusText('Ovoz aniqlanmoqda...');
          try {
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error('read_failed'));
              reader.readAsDataURL(blob);
            });
            const audioBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
            const res = await fetch('/api/ai/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64, mimeType, language: 'uz' }),
            });
            const data = await res.json().catch(() => ({}));
            if (!mountedRef.current) return;
            const text = String(data?.text || '').trim();
            if (!res.ok || !text) {
              setStatusText(data?.error || 'Ovoz aniqlanmadi, qayta urinib köring.');
              return;
            }
            setCommandInput(text);
            void runCommandRef.current(text);
          } catch {
            if (mountedRef.current) {
              setStatusText('Ovozni tanişda xatolik yuz berdi.');
            }
          } finally {
            if (mountedRef.current) setTranscribing(false);
          }
        };

        recorder.onerror = () => {
          mediaRecorderRef.current = null;
          stopMediaTracks();
          if (mountedRef.current) {
            setListening(false);
            setStatusText('Mikrofon xatoligi yuz berdi.');
          }
        };

        recorder.start();
        setListening(true);
        setStatusText('Tinglayapman... tugatiş uçun yana bosing.');
        return;
      } catch {
        stopMediaTracks();
        setListening(false);
        setStatusText('Mikrofonga ruxsat berilmagan — pastga yozing.');
        return;
      }
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setStatusText('Brauzer mikrofonni qöllamadi — pastga yozing.');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'uz-UZ';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    recogRef.current = rec;
    setListening(true);
    setStatusText('Tinglayapman...');
    rec.onresult = (ev: any) => {
      const text = String(ev?.results?.[0]?.[0]?.transcript || '').trim();
      setListening(false);
      if (text) void runCommandRef.current(text);
    };
    rec.onerror = () => {
      setListening(false);
      setStatusText('Ovoz eshitilmadi, qayta urinib köring.');
    };
    rec.onend = () => setListening(false);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  };

  // Drag handlers for moving the floating orb freely on desktop/mobile
  const onPointerDownOrb = (e: React.PointerEvent) => {
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      ox: orbPos.x,
      oy: orbPos.y,
    };
    setIsDragging(true);
  };

  const onPointerMoveOrb = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) dragRef.current.moved = true;
    setOrbPos({
      x: Math.max(10, Math.min(window.innerWidth - 66, dragRef.current.ox + dx)),
      y: Math.max(10, Math.min(window.innerHeight - 66, dragRef.current.oy + dy)),
    });
  };

  const onPointerUpOrb = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    setIsDragging(false);
    if (!moved && e.type !== 'pointercancel') {
      if (!isAllowed) {
        onOpenPremium();
        return;
      }
      setPanelOpen((v) => !v);
    }
  };

  // Only render the floating roaming orb for Premium users or Admin
  if (!isAllowed) return null;

  return (
    <>
      {/* Autonomous Click Ripple Trail */}
      <AnimatePresence>
        {clickRipple && (
          <motion.div
            key={clickRipple.id}
            initial={{ opacity: 0.9, scale: 0.3 }}
            animate={{ opacity: 0, scale: 2.6 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            style={{ left: clickRipple.x - 24, top: clickRipple.y - 24 }}
            className="fixed z-[114] w-12 h-12 rounded-full border-2 border-sky-400 bg-sky-400/20 pointer-events-none"
          />
        )}
      </AnimatePresence>

      {/* Living Draggable / Autonomous Floating Orb */}
      <motion.div
        initial={false}
        animate={{ x: orbPos.x, y: orbPos.y, scale: isFlying ? 1.16 : 1 }}
        transition={
          isDragging
            ? { duration: 0 }
            : { type: 'spring', stiffness: 220, damping: 24 }
        }
        onPointerDown={onPointerDownOrb}
        onPointerMove={onPointerMoveOrb}
        onPointerUp={onPointerUpOrb}
        onPointerCancel={onPointerUpOrb}
        title="KitestLite — Premium Yordamçi"
        className="fixed z-[119] w-[54px] h-[54px] rounded-full cursor-grab active:cursor-grabbing select-none touch-none flex items-center justify-center shadow-[0_12px_36px_rgba(14,165,233,0.48)]"
        style={{
          left: 0,
          top: 0,
          background:
            'radial-gradient(circle at 32% 28%, #e0f2fe 0%, #38bdf8 40%, #2563eb 78%, #1e1b4b 100%)',
        }}
      >
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 9, repeat: Infinity, ease: 'linear' }}
          className="absolute inset-[-3px] rounded-full border border-sky-300/60 border-t-white/90 pointer-events-none"
        />
        <span className="relative flex items-center justify-center text-white drop-shadow">
          {busy ? <Sparkles className="w-5 h-5 animate-pulse" /> : <Navigation className="w-5 h-5 -rotate-12" />}
        </span>
        {agentOnline && (
          <span
            title="Windows Agent ulangan"
            className="absolute right-0.5 bottom-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-950"
          />
        )}
      </motion.div>

      {/* Compact Command Popover */}
      <AnimatePresence>
        {panelOpen && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            transition={{ duration: 0.18 }}
            className="fixed left-3 bottom-24 sm:left-5 sm:bottom-20 z-[116] w-[328px] sm:w-[360px] max-w-[calc(100vw-1.5rem)] rounded-3xl bg-white/95 dark:bg-slate-950/95 text-slate-900 dark:text-white border border-sky-200/70 dark:border-sky-500/30 shadow-[0_24px_64px_rgba(2,6,23,0.42)] backdrop-blur-xl p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center text-white shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold leading-tight truncate">KitestLite</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <span className={`w-1.5 h-1.5 rounded-full ${agentOnline ? 'bg-emerald-500' : 'bg-sky-400'}`} />
                    {agentOnline ? 'Windows Agent ulangan' : 'Brauzer + Word rejimi'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDesktopHelpOpen((v) => !v)}
                  title="Windows bilan ulash"
                  className="h-8 px-2.5 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-medium flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Laptop className="w-3.5 h-3.5" />
                  Windows
                </button>
                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {desktopHelpOpen && (
              <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200/70 dark:border-sky-800/60 p-3 space-y-2 text-[11px] leading-relaxed text-slate-700 dark:text-sky-100">
                <div className="font-semibold flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5 text-sky-500" />
                  Haqiqiy Windows Word / dasturlarni boşqariş
                </div>
                <p>
                  Brauzer xavfsizligi sababli taşqi Windows dasturlarini töğridan-töğri açiş uçun şu kiçik yordamçini bir marta işga tuşiring:
                </p>
                <div className="flex gap-1.5">
                  <a
                    href="/api/kitestlite/windows-agent"
                    className="flex-1 py-1.5 px-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-center font-medium flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    Agent (.py)
                  </a>
                  <a
                    href="/api/kitestlite/windows-launcher"
                    className="flex-1 py-1.5 px-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-center font-medium flex items-center justify-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    Start (.bat)
                  </a>
                </div>
                <p className="text-[10px] opacity-80">
                  Ikkalasini bitta papkaga saqlab <b>start_kitestlite_agent.bat</b> ni ikki marta bosing. Qolgan payt Kitest Word va <b>.doc</b> fayl yuklaş darhol işlaydi!
                </p>
              </div>
            )}

            {!isAllowed && (
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/50 p-2.5 flex items-center gap-2 text-xs">
                <Lock className="w-4 h-4 text-amber-500 shrink-0" />
                <span>KitestLite Premium obuna uçun.</span>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {QUICK_TASKS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void runCommand(q)}
                  className="px-2.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800/90 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-[11px] font-medium transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {statusText && (
              <div className="text-xs text-sky-600 dark:text-sky-300 font-medium px-1">
                {statusText}
              </div>
            )}
            {windowsMsg && (
              <div className="text-[11px] text-amber-600 dark:text-amber-300 px-1 leading-snug">
                {windowsMsg}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runCommand(commandInput);
              }}
              className="flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-3 pr-1.5 py-1"
            >
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="Ayting: Wordda tabriknoma yoz..."
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm focus:outline-none py-1"
              />
              <button
                type="button"
                onClick={() => void toggleVoiceMic()}
                disabled={transcribing}
                aria-label="Ovozli buyruq"
                className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors disabled:opacity-50 ${
                  listening
                    ? 'bg-rose-500 text-white animate-pulse'
                    : transcribing
                    ? 'bg-sky-500 text-white'
                    : 'hover:bg-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {listening ? (
                  <MicOff className="w-4 h-4" />
                ) : transcribing ? (
                  <Sparkles className="w-4 h-4 animate-spin" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
              <button
                type="submit"
                disabled={busy || !commandInput.trim()}
                aria-label="Bajariş"
                className="w-8 h-8 rounded-full bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Microsoft Word-Style Document Window (Types Right In Front Of Your Eyes!) */}
      <AnimatePresence>
        {docOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 20 }}
            transition={{ duration: 0.22 }}
            className="fixed inset-3 sm:inset-auto sm:top-16 sm:left-1/2 sm:-translate-x-1/2 sm:w-[680px] sm:max-h-[78vh] z-[117] rounded-2xl overflow-hidden shadow-[0_32px_90px_rgba(2,6,23,0.58)] border border-blue-700/40 bg-slate-100 flex flex-col"
          >
            {/* Word Blue Titlebar */}
            <div className="bg-[#185abd] text-white px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 shrink-0" />
                <span className="text-sm font-semibold truncate">{docTitle || 'Hujjat'} — KITEST Word</span>
                {docTyping && (
                  <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-full shrink-0">
                    Yozmoqda...
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typingTimerRef.current) window.clearInterval(typingTimerRef.current);
                  setDocTyping(false);
                  setDocOpen(false);
                }}
                className="w-7 h-7 rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Word Action Toolbar */}
            <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => downloadRealWordDoc(docTitle, docFullContent || docTypedContent)}
                className="h-8 px-3 rounded-lg bg-[#185abd] hover:bg-[#104a9f] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Word (.doc) yuklaş
              </button>
              <button
                type="button"
                onClick={() =>
                  void sendToWindowsAgent('/open-word', {
                    title: docTitle,
                    content: docFullContent || docTypedContent,
                  })
                }
                className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Laptop className="w-3.5 h-3.5" />
                Windows Wordda oçiş
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(`${docTitle}\n\n${docFullContent || docTypedContent}`);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                }}
                className="h-8 px-3 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Nusxalandi' : 'Nusxalaş'}
              </button>
              {windowsMsg && (
                <span className="text-[11px] text-amber-700 ml-1 truncate max-w-[260px]">
                  {windowsMsg}
                </span>
              )}
            </div>

            {/* White A4 Paper Canvas */}
            <div className="flex-1 overflow-y-auto bg-slate-200/80 p-4 sm:p-6">
              <div className="bg-white text-slate-900 rounded-md shadow-md border border-slate-200 p-6 sm:p-9 min-h-[260px] max-w-[600px] mx-auto font-serif">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 border-b-2 border-sky-500 pb-2 mb-4">
                  {docTitle}
                </h2>
                <div className="text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap">
                  {docTypedContent}
                  {docTyping && (
                    <span className="inline-block w-[2px] h-4 bg-[#185abd] ml-0.5 align-middle animate-pulse" />
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
