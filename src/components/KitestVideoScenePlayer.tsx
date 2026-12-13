import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Maximize2, Minimize2, Video, Loader2 } from 'lucide-react';

export interface KitestVideoScenePlayerProps {
  title: string;
  url?: string;
  htmlCode?: string;
  aspectRatio?: string;
  durationSec?: number;
  compact?: boolean;
}

export const KitestVideoScenePlayer: React.FC<KitestVideoScenePlayerProps> = ({
  title,
  url,
  htmlCode,
  aspectRatio = '16:9',
  durationSec = 8,
  compact = false,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const safeFileBase = (title || 'kitest_ai_video').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 48);
  const isVertical = aspectRatio === '9:16';

  const handleExportWebm = async () => {
    setExportMsg(null);
    const iframe = iframeRef.current;
    try {
      const doc = iframe?.contentDocument;
      const canvas = doc?.querySelector('canvas') as HTMLCanvasElement | null;
      const captureFn =
        canvas && typeof (canvas as any).captureStream === 'function'
          ? (canvas as any).captureStream.bind(canvas)
          : null;

      if (canvas && captureFn && typeof MediaRecorder !== 'undefined') {
        setIsRecording(true);
        setReplayKey((k) => k + 1);
        await new Promise((r) => setTimeout(r, 320));
        const liveCanvas = (iframeRef.current?.contentDocument?.querySelector('canvas') ||
          canvas) as HTMLCanvasElement;
        const stream: MediaStream = (liveCanvas as any).captureStream(30);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
        const recorder = mime
          ? new MediaRecorder(stream, { mimeType: mime })
          : new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: mime || 'video/webm' });
          const blobUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = blobUrl;
          a.download = `${safeFileBase}.webm`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
          setIsRecording(false);
          setExportMsg('WebM video yuklandi');
          setTimeout(() => setExportMsg(null), 3000);
        };
        recorder.start(200);
        const ms = Math.min(12000, Math.max(3000, (durationSec || 8) * 1000));
        setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, ms);
        return;
      }
    } catch {
      setIsRecording(false);
    }

    // Clean fallback: download standalone HTML animated scene
    if (htmlCode) {
      const blob = new Blob([htmlCode], { type: 'text/html;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${safeFileBase}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);
    } else if (url) {
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeFileBase}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  return (
    <div
      className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden ${
        isExpanded ? 'fixed inset-4 z-50 flex flex-col shadow-2xl' : 'w-full'
      }`}
    >
      <div className="px-3 py-2 border-b border-slate-800 bg-slate-900 flex items-center justify-between gap-2 text-xs text-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <Video className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="font-semibold truncate">{title}</span>
          <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
            {durationSec}s · {aspectRatio}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {exportMsg && (
            <span className="text-[11px] text-emerald-400 font-medium hidden sm:inline">
              {exportMsg}
            </span>
          )}
          <button
            type="button"
            onClick={() => setReplayKey((k) => k + 1)}
            title="Qayta o'ynatish"
            className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            {!compact && <span>Qayta</span>}
          </button>

          <button
            type="button"
            disabled={isRecording}
            onClick={() => void handleExportWebm()}
            title="Video yuklab olish (.webm)"
            className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
          >
            {isRecording ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Download className="w-3 h-3" />
            )}
            <span>{isRecording ? 'Yozilmoqda...' : 'Yuklab olish'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            title={isExpanded ? 'Kichraytirish' : 'Kattalashtirish'}
            className="p-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            {isExpanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      <div
        className={`bg-black flex items-center justify-center ${
          isExpanded ? 'flex-1 min-h-0 p-3' : 'w-full'
        }`}
      >
        <div
          className={`w-full overflow-hidden ${
            isExpanded
              ? 'h-full max-w-6xl mx-auto'
              : isVertical
              ? 'aspect-[9/16] max-w-[300px] mx-auto'
              : compact
              ? 'aspect-video max-h-60'
              : 'aspect-video max-h-[420px]'
          }`}
        >
          <iframe
            key={replayKey}
            ref={iframeRef}
            title={title}
            srcDoc={htmlCode || undefined}
            src={!htmlCode && url ? url : undefined}
            sandbox="allow-scripts allow-same-origin"
            className="w-full h-full border-0 bg-black"
          />
        </div>
      </div>
    </div>
  );
};
