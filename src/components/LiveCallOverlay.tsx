import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneIncoming,
  Maximize2,
  Minimize2,
  ShieldCheck,
} from 'lucide-react';
import { User } from '../types';
import { getKitestAuthHeaders } from '../utils/authHeaders';
import { playKitestSound } from './KitestEmblem';

export interface ActiveCallSession {
  callId: string;
  direction: 'outgoing' | 'incoming';
  callType: 'voice' | 'video';
  peerUser: {
    id: string;
    name: string;
    username: string;
    avatarUrl?: string;
    role?: string;
  };
  status: 'ringing_out' | 'ringing_in' | 'connecting' | 'connected' | 'ended';
  startedAt?: number;
}

export interface IncomingCallSignalPayload {
  type: string;
  callId: string;
  callType?: 'voice' | 'video';
  fromUserId: string;
  fromName?: string;
  fromUsername?: string;
  fromAvatar?: string;
  targetUserId?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  reason?: string;
  _sigId?: string;
}

interface LiveCallOverlayProps {
  currentUser: User | null;
  session: ActiveCallSession | null;
  latestSignal: IncomingCallSignalPayload | null;
  signalQueue?: IncomingCallSignalPayload[];
  onConsumeSignals?: (sigIds: string[]) => void;
  onForwardSignal?: (sig: IncomingCallSignalPayload) => void;
  soundEnabled?: boolean;
  onUpdateSession: React.Dispatch<React.SetStateAction<ActiveCallSession | null>>;
  onStopRingtone?: () => void;
  onWsSend?: (payload: Record<string, any>) => boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

function createSilentAudioTrack(): MediaStreamTrack | null {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const dst = ctx.createMediaStreamDestination();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(dst);
    osc.start();
    return dst.stream.getAudioTracks()[0] || null;
  } catch {
    return null;
  }
}

export const LiveCallOverlay: React.FC<LiveCallOverlayProps> = ({
  currentUser,
  session,
  latestSignal,
  signalQueue = [],
  onConsumeSignals,
  onForwardSignal,
  soundEnabled = true,
  onUpdateSession,
  onStopRingtone,
  onWsSend,
}) => {
  const [micMuted, setMicMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isMinimized, setIsMinimized] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const activeCallIdRef = useRef<string | null>(null);
  const initializedOutgoingIdRef = useRef<string | null>(null);
  const offerSentForCallRef = useRef<string | null>(null);
  const processedSigKeysRef = useRef<Set<string>>(new Set());
  const signalChainRef = useRef<Promise<void>>(Promise.resolve());
  const ringbackTimerRef = useRef<number | null>(null);
  const localVideoElRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoElRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioElRef = useRef<HTMLAudioElement | null>(null);

  const sendSignal = useCallback(
    async (
      type: string,
      targetUserId: string,
      callId: string,
      extra: Record<string, any> = {}
    ) => {
      if (!currentUser) return;
      const payload = {
        type,
        callId,
        callType: session?.callType || extra.callType || 'voice',
        fromUserId: currentUser.id,
        fromName: currentUser.name,
        fromUsername: currentUser.username,
        fromAvatar: currentUser.avatarUrl || '',
        targetUserId,
        ...extra,
      };
      onWsSend?.(payload);
      try {
        const headers = await getKitestAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/call/signal', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ...payload,
            senderSnapshot: currentUser,
          }),
        });
      } catch {}
    },
    [currentUser, session?.callType, onWsSend]
  );

  const cleanupPeerAndMedia = useCallback(() => {
    if (ringbackTimerRef.current) {
      window.clearInterval(ringbackTimerRef.current);
      ringbackTimerRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    pendingIceRef.current = [];
    initializedOutgoingIdRef.current = null;
    offerSentForCallRef.current = null;
    activeCallIdRef.current = null;
  }, []);

  const acquireLocalStream = useCallback(async (wantVideo: boolean): Promise<MediaStream> => {
    setMediaNotice(null);
    if (localStreamRef.current) {
      return localStreamRef.current;
    }
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: wantVideo
            ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
            : false,
        });
        localStreamRef.current = stream;
        return stream;
      } catch {
        if (wantVideo) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            localStreamRef.current = audioOnly;
            setVideoEnabled(false);
            setMediaNotice("Kamera ruxsati berilmadi — ovozli rejimda ulanmoqda.");
            return audioOnly;
          } catch {}
        }
      }
    }
    const fallbackStream = new MediaStream();
    const silentTrack = createSilentAudioTrack();
    if (silentTrack) fallbackStream.addTrack(silentTrack);
    localStreamRef.current = fallbackStream;
    setVideoEnabled(false);
    setMediaNotice("Mikrofon/kameralar çeklangan (tinglaş rejimi faol).");
    return fallbackStream;
  }, []);

  const attachMediaElements = useCallback(() => {
    if (localVideoElRef.current && localStreamRef.current) {
      localVideoElRef.current.srcObject = localStreamRef.current;
      localVideoElRef.current.play().catch(() => {});
    }
    if (remoteVideoElRef.current && remoteStreamRef.current) {
      remoteVideoElRef.current.srcObject = remoteStreamRef.current;
      remoteVideoElRef.current.play().catch(() => {});
    }
    if (remoteAudioElRef.current && remoteStreamRef.current) {
      remoteAudioElRef.current.srcObject = remoteStreamRef.current;
      remoteAudioElRef.current.muted = !speakerEnabled;
      remoteAudioElRef.current.play().catch(() => {});
    }
  }, [speakerEnabled]);

  const createPeerConnection = useCallback(
    async (targetUserId: string, callId: string, wantVideo: boolean) => {
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {}
      }
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      const localStream = await acquireLocalStream(wantVideo);
      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });
      attachMediaElements();

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendSignal('call:ice', targetUserId, callId, {
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = remoteStreamRef.current || new MediaStream();
        if (event.streams && event.streams[0]) {
          event.streams[0].getTracks().forEach((t) => {
            if (!stream.getTracks().some((ex) => ex.id === t.id)) {
              stream.addTrack(t);
            }
          });
        } else if (event.track) {
          stream.addTrack(event.track);
        }
        remoteStreamRef.current = stream;
        attachMediaElements();
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === 'connected') {
          setMediaNotice(null);
          if (ringbackTimerRef.current) {
            window.clearInterval(ringbackTimerRef.current);
            ringbackTimerRef.current = null;
          }
          onUpdateSession((prev) =>
            prev && prev.callId === callId
              ? {
                  ...prev,
                  status: 'connected',
                  startedAt: prev.startedAt || Date.now(),
                }
              : prev
          );
          attachMediaElements();
          playKitestSound('success', soundEnabled);
        } else if (state === 'disconnected') {
          setMediaNotice("Aloqa kuçsizlandi, qayta tiklanmoqda...");
          try {
            if (typeof (pc as any).restartIce === 'function') {
              (pc as any).restartIce();
            }
          } catch {}
        } else if (state === 'failed' || state === 'closed') {
          onUpdateSession((prev) => {
            if (!prev || prev.callId !== callId) return prev;
            return null;
          });
        }
      };

      return pc;
    },
    [acquireLocalStream, attachMediaElements, sendSignal, onUpdateSession, soundEnabled]
  );

  // Initialize outgoing call ring when outgoing session starts
  useEffect(() => {
    if (!session || session.direction !== 'outgoing') return;
    if (initializedOutgoingIdRef.current === session.callId) return;

    initializedOutgoingIdRef.current = session.callId;
    activeCallIdRef.current = session.callId;
    setMicMuted(false);
    setVideoEnabled(session.callType === 'video');
    setElapsedSec(0);
    setMediaNotice(null);

    void sendSignal('call:ring', session.peerUser.id, session.callId, {
      callType: session.callType,
    });

    // Subtle outgoing ringback pulse every 3s while ringing
    playKitestSound('tick', soundEnabled);
    ringbackTimerRef.current = window.setInterval(() => {
      playKitestSound('tick', soundEnabled);
    }, 3000);

    // Timeout unanswered call after 45s
    const ringTimeout = window.setTimeout(() => {
      onUpdateSession((prev) => {
        if (prev && prev.callId === session.callId && prev.status === 'ringing_out') {
          void sendSignal('call:end', session.peerUser.id, session.callId, {
            reason: 'Javob berilmadi',
          });
          cleanupPeerAndMedia();
          return null;
        }
        return prev;
      });
    }, 45_000);

    return () => {
      window.clearTimeout(ringTimeout);
    };
  }, [session, sendSignal, soundEnabled, onUpdateSession, cleanupPeerAndMedia]);

  // Reset UI state when a new incoming call arrives
  useEffect(() => {
    if (!session) {
      cleanupPeerAndMedia();
      return;
    }
    if (session.direction === 'incoming' && activeCallIdRef.current !== session.callId) {
      activeCallIdRef.current = session.callId;
      setMicMuted(false);
      setVideoEnabled(session.callType === 'video');
      setElapsedSec(0);
      setMediaNotice(null);
    }
  }, [session, cleanupPeerAndMedia]);

  // Fast HTTP signal polling backup during active calls (750ms) so ICE/offer/answer never stalls
  useEffect(() => {
    if (!session || !currentUser?.id) return;
    const pollSignals = async () => {
      try {
        const headers = await getKitestAuthHeaders();
        const res = await fetch(
          `/api/call/signals?userId=${encodeURIComponent(currentUser.id)}`,
          { headers }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data?.signals)) {
          for (const sig of data.signals) {
            onForwardSignal?.(sig);
          }
        }
      } catch {}
    };
    const timer = window.setInterval(() => {
      void pollSignals();
    }, 750);
    return () => window.clearInterval(timer);
  }, [session?.callId, currentUser?.id, onForwardSignal]);

  // Process all queued signaling messages in strict FIFO order without drops
  useEffect(() => {
    const batch: IncomingCallSignalPayload[] = [
      ...(Array.isArray(signalQueue) ? signalQueue : []),
      ...(latestSignal ? [latestSignal] : []),
    ];
    if (batch.length === 0 || !session) return;

    const processSingleSignal = async (sig: IncomingCallSignalPayload) => {
      if (!sig || !sig.type) return;
      if (sig.callId && sig.callId !== session.callId) return;

      const dedupKey =
        sig._sigId ||
        `${sig.type}:${sig.callId}:${sig.sdp?.type || ''}:${sig.candidate?.candidate || ''}`;
      if (processedSigKeysRef.current.has(dedupKey)) return;
      processedSigKeysRef.current.add(dedupKey);
      if (processedSigKeysRef.current.size > 300) {
        const first = processedSigKeysRef.current.values().next().value;
        if (first) processedSigKeysRef.current.delete(first);
      }

      const targetId = session.peerUser.id;
      const callId = session.callId;

      if (sig.type === 'call:accept' && session.direction === 'outgoing') {
        if (offerSentForCallRef.current === callId) return;
        offerSentForCallRef.current = callId;
        if (ringbackTimerRef.current) {
          window.clearInterval(ringbackTimerRef.current);
          ringbackTimerRef.current = null;
        }
        onUpdateSession((prev) =>
          prev && prev.callId === callId ? { ...prev, status: 'connecting' } : prev
        );
        const pc = await createPeerConnection(targetId, callId, session.callType === 'video');
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: session.callType === 'video',
        });
        await pc.setLocalDescription(offer);
        await sendSignal('call:offer', targetId, callId, { sdp: offer });
      } else if (sig.type === 'call:offer' && sig.sdp) {
        const pc =
          pcRef.current ||
          (await createPeerConnection(targetId, callId, session.callType === 'video'));
        if (pc.remoteDescription && pc.signalingState !== 'have-local-offer') {
          return;
        }
        await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        for (const cand of pendingIceRef.current) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch {}
        }
        pendingIceRef.current = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await sendSignal('call:answer', targetId, callId, { sdp: answer });
        onUpdateSession((prev) =>
          prev && prev.callId === callId
            ? { ...prev, status: 'connected', startedAt: prev.startedAt || Date.now() }
            : prev
        );
      } else if (sig.type === 'call:answer' && sig.sdp && pcRef.current) {
        if (pcRef.current.signalingState !== 'have-local-offer') return;
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(sig.sdp));
        for (const cand of pendingIceRef.current) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
          } catch {}
        }
        pendingIceRef.current = [];
        onUpdateSession((prev) =>
          prev && prev.callId === callId
            ? { ...prev, status: 'connected', startedAt: prev.startedAt || Date.now() }
            : prev
        );
      } else if (sig.type === 'call:ice' && sig.candidate) {
        if (pcRef.current && pcRef.current.remoteDescription) {
          try {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(sig.candidate));
          } catch {}
        } else {
          pendingIceRef.current.push(sig.candidate);
        }
      } else if (
        sig.type === 'call:decline' ||
        sig.type === 'call:end' ||
        sig.type === 'call:busy'
      ) {
        onStopRingtone?.();
        playKitestSound('warning', soundEnabled);
        cleanupPeerAndMedia();
        onUpdateSession(null);
      }
    };

    const consumedIds: string[] = [];
    for (const sig of batch) {
      if (sig._sigId) consumedIds.push(sig._sigId);
      signalChainRef.current = signalChainRef.current
        .then(() => processSingleSignal(sig))
        .catch(() => {});
    }
    if (consumedIds.length > 0) {
      onConsumeSignals?.(consumedIds);
    }
  }, [
    latestSignal,
    signalQueue,
    session,
    createPeerConnection,
    sendSignal,
    onUpdateSession,
    cleanupPeerAndMedia,
    onStopRingtone,
    onConsumeSignals,
    soundEnabled,
  ]);

  // Call duration timer & real audio level meter
  useEffect(() => {
    if (!session || session.status !== 'connected') {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);

    let rafId = 0;
    let audioCtx: AudioContext | null = null;
    try {
      const streamToMonitor = remoteStreamRef.current || localStreamRef.current;
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (streamToMonitor && streamToMonitor.getAudioTracks().length > 0 && AudioCtx) {
        audioCtx = new AudioCtx();
        const src = audioCtx.createMediaStreamSource(streamToMonitor);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 32;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          const avg = data.reduce((s, v) => s + v, 0) / Math.max(1, data.length);
          setRemoteAudioLevel(Math.min(1, avg / 110));
          rafId = requestAnimationFrame(tick);
        };
        tick();
      }
    } catch {}

    return () => {
      window.clearInterval(timer);
      if (rafId) cancelAnimationFrame(rafId);
      if (audioCtx) audioCtx.close().catch(() => {});
    };
  }, [session?.status, session?.callId]);

  useEffect(() => {
    attachMediaElements();
  }, [attachMediaElements, isMinimized, session?.status]);

  if (!session) return null;

  const handleAcceptIncoming = async () => {
    onStopRingtone?.();
    playKitestSound('success', soundEnabled);
    if (remoteAudioElRef.current) {
      remoteAudioElRef.current.muted = false;
      remoteAudioElRef.current.play().catch(() => {});
    }
    onUpdateSession((prev) => (prev ? { ...prev, status: 'connecting' } : null));
    await createPeerConnection(
      session.peerUser.id,
      session.callId,
      session.callType === 'video'
    );
    await sendSignal('call:accept', session.peerUser.id, session.callId, {
      callType: session.callType,
    });
  };

  const handleDeclineOrEnd = async () => {
    onStopRingtone?.();
    const signalType = session.status === 'ringing_in' ? 'call:decline' : 'call:end';
    await sendSignal(signalType, session.peerUser.id, session.callId, {
      callType: session.callType,
    });
    cleanupPeerAndMedia();
    onUpdateSession(null);
  };

  const handleToggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !nextMuted;
      });
    }
  };

  const handleToggleCamera = () => {
    const nextEnabled = !videoEnabled;
    setVideoEnabled(nextEnabled);
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = nextEnabled;
      });
    }
  };

  const handleToggleSpeaker = () => {
    const next = !speakerEnabled;
    setSpeakerEnabled(next);
    if (remoteAudioElRef.current) {
      remoteAudioElRef.current.muted = !next;
    }
    if (remoteVideoElRef.current) {
      remoteVideoElRef.current.muted = !next;
    }
  };

  const formattedTime = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
    elapsedSec % 60
  ).padStart(2, '0')}`;

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-[120] w-72 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl p-3 text-white flex items-center justify-between gap-3">
        <audio ref={remoteAudioElRef} autoPlay playsInline className="hidden" />
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-emerald-600 flex items-center justify-center text-sm font-bold shrink-0">
            {session.peerUser.avatarUrl ? (
              <img
                src={session.peerUser.avatarUrl}
                alt={session.peerUser.name}
                className="w-full h-full rounded-full object-cover"
              />
            ) : (
              session.peerUser.name.charAt(0).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">{session.peerUser.name}</div>
            <div className="text-[11px] font-mono tabular-nums text-emerald-400">
              {session.status === 'connected' ? formattedTime : 'Ulanmoqda...'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            title="Kattalaştiriş"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDeclineOrEnd()}
            className="p-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
            title="Yakunlaş"
          >
            <PhoneOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
      <audio ref={remoteAudioElRef} autoPlay playsInline className="hidden" />

      <div className="w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden text-white flex flex-col">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span className="font-semibold">
              {session.callType === 'video' ? 'Jonli Video Qönğiroq' : 'Jonli Ovozli Qönğiroq'}
            </span>
            <span className="text-slate-500">·</span>
            <span className="font-mono tabular-nums text-emerald-400">
              {session.status === 'ringing_out'
                ? 'Çaqirilmoqda...'
                : session.status === 'ringing_in'
                ? 'Kiruvçi qönğiroq'
                : session.status === 'connecting'
                ? 'Ulanmoqda...'
                : formattedTime}
            </span>
          </div>
          {session.status !== 'ringing_in' && (
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
              title="Kiçiklaştiriş"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Video / Avatar Stage */}
        <div className="relative bg-slate-950 min-h-[300px] flex flex-col items-center justify-center p-6">
          {session.callType === 'video' && session.status === 'connected' ? (
            <>
              <video
                ref={remoteVideoElRef}
                autoPlay
                playsInline
                className="w-full h-72 object-cover rounded-2xl bg-slate-900 border border-slate-800"
              />
              <video
                ref={localVideoElRef}
                autoPlay
                muted
                playsInline
                className="w-28 h-20 object-cover rounded-xl bg-slate-800 border-2 border-slate-700 shadow-lg absolute bottom-8 right-8"
              />
            </>
          ) : (
            <div className="text-center space-y-4">
              <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
                {session.status !== 'connected' && (
                  <div className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping" />
                )}
                <div
                  className="w-24 h-24 rounded-full bg-gradient-to-br from-emerald-600 to-sky-600 flex items-center justify-center text-3xl font-black border-2 border-white/25 overflow-hidden shadow-xl transition-transform"
                  style={{
                    transform:
                      session.status === 'connected'
                        ? `scale(${1 + remoteAudioLevel * 0.14})`
                        : undefined,
                  }}
                >
                  {session.peerUser.avatarUrl ? (
                    <img
                      src={session.peerUser.avatarUrl}
                      alt={session.peerUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    session.peerUser.name.charAt(0).toUpperCase()
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-xl font-extrabold text-white">{session.peerUser.name}</h3>
                <p className="text-xs font-mono text-slate-400 mt-0.5">
                  @{session.peerUser.username}
                </p>
              </div>

              {session.status === 'connected' && (
                <div className="flex items-center justify-center gap-1.5 h-6">
                  {[0.4, 0.7, 1.0, 0.8, 0.5, 0.9, 0.6].map((mult, idx) => (
                    <div
                      key={idx}
                      className="w-1.5 rounded-full bg-emerald-400 transition-all duration-100"
                      style={{
                        height: `${Math.max(6, Math.round(6 + remoteAudioLevel * 20 * mult))}px`,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {mediaNotice && (
            <div className="mt-4 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-200 text-center">
              {mediaNotice}
            </div>
          )}
        </div>

        {/* Bottom Call Controls */}
        <div className="p-5 bg-slate-900 border-t border-slate-800">
          {session.status === 'ringing_in' ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void handleDeclineOrEnd()}
                className="py-3.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Rad etiş</span>
              </button>
              <button
                type="button"
                onClick={() => void handleAcceptIncoming()}
                className="py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-600/30"
              >
                {session.callType === 'video' ? (
                  <Video className="w-4 h-4" />
                ) : (
                  <PhoneIncoming className="w-4 h-4" />
                )}
                <span>Javob beriş</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleToggleMic}
                className={`p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                  micMuted
                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                    : 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-white'
                }`}
                title={micMuted ? 'Mikrofonni yoqiş' : 'Mikrofonni öçiriş'}
              >
                {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              {session.callType === 'video' && (
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  className={`p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                    !videoEnabled
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                      : 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-white'
                  }`}
                  title={videoEnabled ? 'Kamerani öçiriş' : 'Kamerani yoqiş'}
                >
                  {videoEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleSpeaker}
                className={`p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                  !speakerEnabled
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : 'bg-slate-800 border-slate-700 hover:bg-slate-700 text-white'
                }`}
                title={speakerEnabled ? 'Ovozni öçiriş' : 'Ovozni yoqiş'}
              >
                {speakerEnabled ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={() => void handleDeclineOrEnd()}
                className="px-6 py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm flex items-center gap-2 cursor-pointer shadow-lg shadow-rose-600/30"
              >
                <PhoneOff className="w-5 h-5" />
                <span>Tugatiş</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
