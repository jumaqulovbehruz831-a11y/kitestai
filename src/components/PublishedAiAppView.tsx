import React, { useEffect, useState } from 'react';
import { PublishedAiApp } from '../types';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  RefreshCw,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';

interface PublishedAiAppViewProps {
  slug: string;
  onBackToPlatform: () => void;
  onRemixInStudio?: (app: PublishedAiApp) => void;
}

export const PublishedAiAppView: React.FC<PublishedAiAppViewProps> = ({
  slug,
  onBackToPlatform,
  onRemixInStudio,
}) => {
  const [app, setApp] = useState<PublishedAiApp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const loadApp = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/ai-apps/${encodeURIComponent(slug)}`);
      const data = await res.json();
      if (!res.ok || !data.app) {
        setError(data.error || 'Publish qilingan AI ilova topilmadi.');
      } else {
        setApp(data.app);
      }
    } catch {
      setError("Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadApp();
  }, [slug]);

  const liveRawUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/live/${encodeURIComponent(slug)}`;

  const handleCopyShareLink = () => {
    const shareUrl = `${window.location.origin}/app/${encodeURIComponent(slug)}/`;
    navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadHtml = () => {
    if (!app) return;
    const blob = new Blob([app.htmlCode], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${app.slug || 'kitest-ai-app'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-3 p-6">
        <RefreshCw className="w-7 h-7 text-sky-400 animate-spin" />
        <p className="text-sm text-slate-300 font-medium">
          KITEST AI loyihasi yuklanmoqda...
        </p>
      </div>
    );
  }

  if (error || !app) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
          <Sparkles className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-extrabold">{error || 'Ilova topilmadi'}</h1>
        <p className="text-xs text-slate-400 max-w-md">
          Ushbu havola o&apos;chirilgan bo&apos;lishi yoki manzil noto&apos;g&apos;ri kiritilgan bo&apos;lishi mumkin.
        </p>
        <button
          type="button"
          onClick={onBackToPlatform}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>KITEST Platformasiga qaytish</span>
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <header className="h-14 px-4 sm:px-6 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToPlatform}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
            title="Platformaga qaytish"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold text-white truncate">{app.title}</h1>
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <UserIcon className="w-3 h-3" />
                {app.authorName}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-mono">
                <Eye className="w-3 h-3" />
                {app.viewsCount || 1}
              </span>
              <span>·</span>
              <span className="uppercase font-mono text-sky-400">
                {app.mode || app.appType || 'app'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={liveRawUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
            title="Mustaqil sahifada oçiş"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Live URL</span>
          </a>

          <button
            type="button"
            onClick={handleCopyShareLink}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copied ? 'Nusxalandi' : 'Havola'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadHtml}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">HTML</span>
          </button>

          {onRemixInStudio && (
            <button
              type="button"
              onClick={() => onRemixInStudio(app)}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Studiyada Oçiş</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 bg-slate-950 p-2 sm:p-3 flex flex-col">
        <iframe
          title={app.title}
          srcDoc={app.htmlCode}
          sandbox="allow-scripts allow-forms allow-modals"
          className="w-full flex-1 min-h-[calc(100vh-5rem)] rounded-xl border border-slate-800 bg-white"
        />
      </div>
    </div>
  );
};
