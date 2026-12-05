import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  Share2,
} from 'lucide-react';
import { Book3DItem } from '../types';

interface PublishedBookReaderViewProps {
  slug: string;
  onBackToPlatform: () => void;
}

export const PublishedBookReaderView: React.FC<PublishedBookReaderViewProps> = ({
  slug,
  onBackToPlatform,
}) => {
  const [book, setBook] = useState<Book3DItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pageIdx, setPageIdx] = useState(0);
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev'>('next');
  const [copiedLink, setCopiedLink] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    let active = true;
    const loadBook = async () => {
      setLoading(true);
      setError('');
      try {
        const res = await fetch(`/api/books/by-slug/${encodeURIComponent(slug)}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.book) {
          throw new Error(data.error || '3D Kitob topilmadi.');
        }
        if (active) {
          setBook(data.book);
          setPageIdx(0);
          document.title = `${data.book.title} — KITEST 3D Kutubxona`;
        }
      } catch (err: any) {
        if (active) {
          setError(err?.message || 'Kitobni yuklashda xatolik.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadBook();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleCopyShareUrl = () => {
    const shareUrl = `${window.location.origin}/book/${encodeURIComponent(
      book?.slug || slug
    )}`;
    navigator.clipboard?.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070b14] text-white flex flex-col items-center justify-center p-6 space-y-4">
        <Loader2 className="w-10 h-10 text-sky-400 animate-spin" />
        <p className="text-sm font-bold text-slate-300">
          3D Kitob ochilmoqda...
        </p>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="min-h-screen bg-[#070b14] text-white flex flex-col items-center justify-center p-6 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
          <BookOpen className="w-8 h-8" />
        </div>
        <div className="space-y-2 max-w-md">
          <h1 className="text-2xl font-black">Kitob topilmadi</h1>
          <p className="text-sm text-slate-400">
            {error || "Ushbu manzildagi 3D kitob mavjud emas."}
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToPlatform}
          className="px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>KITEST Platformasiga o&apos;tish</span>
        </button>
      </div>
    );
  }

  const pages = book.pages || [];
  const currentPage = pages[Math.min(pageIdx, Math.max(0, pages.length - 1))] || null;

  return (
    <div
      className={`min-h-screen bg-gradient-to-br from-[#070b14] via-[#0e1529] to-[#090d1a] text-white flex flex-col ${
        isFullscreen ? 'p-4 sm:p-8' : ''
      }`}
    >
      {/* Top Ochiq Kutubxona Header (Inkognito / Account shart emas) */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-[#0b1120]/95 backdrop-blur-md border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToPlatform}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>KITEST</span>
          </button>
          <div className="min-w-0">
            <div className="text-sm font-black truncate flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{book.title}</span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {book.subject} · Muallif: {book.authorName} · Accountsiz Ochiq Mutolaa
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {copiedLink ? 'Havola nusxalandi' : 'Havolani ulashish'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            title="To'liq ekran"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main 3D Flipbook Spread */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-8 flex flex-col justify-center space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-amber-400 font-bold uppercase">
              {book.coverSubtitle || 'KITEST 3D KUTUBXONASI'}
            </div>
            <h1 className="text-xl sm:text-3xl font-black mt-0.5">{book.title}</h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageIdx === 0}
              onClick={() => {
                setFlipDirection('prev');
                setPageIdx((p) => Math.max(0, p - 1));
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Oldingi</span>
            </button>
            <span className="px-3.5 py-2 rounded-xl bg-indigo-500/20 border border-indigo-500/40 text-xs font-mono font-bold tabular-nums">
              {pageIdx + 1} / {pages.length}
            </span>
            <button
              type="button"
              disabled={pageIdx >= pages.length - 1}
              onClick={() => {
                setFlipDirection('next');
                setPageIdx((p) => Math.min(pages.length - 1, p + 1));
              }}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Keyingi</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {currentPage && (
          <div style={{ perspective: '1800px' }}>
            <AnimatePresence mode="wait">
              <motion.div
                key={`pub_book_page_${pageIdx}`}
                initial={{
                  opacity: 0,
                  rotateY: flipDirection === 'next' ? 28 : -28,
                  scale: 0.96,
                }}
                animate={{ opacity: 1, rotateY: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  rotateY: flipDirection === 'next' ? -22 : 22,
                  scale: 0.96,
                }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                style={{ transformStyle: 'preserve-3d' }}
                className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden shadow-[0_25px_70px_rgba(0,0,0,0.7)] border border-amber-500/40"
              >
                {/* Left 3D Spine & Cover Face */}
                <div
                  className={`lg:col-span-5 p-6 sm:p-8 bg-gradient-to-br ${book.coverColor} flex flex-col justify-between space-y-6`}
                >
                  <div className="space-y-2">
                    <span className="px-2.5 py-1 rounded-lg bg-black/30 text-amber-300 text-[11px] font-mono font-bold inline-block">
                      3D KITOB · {book.subject.toUpperCase()}
                    </span>
                    <h2 className="text-xl sm:text-2xl font-black text-white leading-snug pt-2">
                      {currentPage.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed">
                      {book.description}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-mono text-amber-200 font-bold">
                      SAHIFALAR ({pages.length}):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {pages.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            setFlipDirection(i > pageIdx ? 'next' : 'prev');
                            setPageIdx(i);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer ${
                            i === pageIdx
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-black/35 text-white hover:bg-black/50'
                          }`}
                        >
                          {i + 1}-bet
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Open Page */}
                <div className="lg:col-span-7 p-6 sm:p-10 bg-slate-900 flex flex-col justify-between space-y-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs font-mono text-slate-400 border-b border-slate-800 pb-3">
                      <span>KITEST 3D KUTUBXONASI</span>
                      <span className="text-amber-400 font-bold">{pageIdx + 1}-SAHIFA</span>
                    </div>

                    <p className="text-sm sm:text-base text-slate-100 leading-relaxed whitespace-pre-line">
                      {currentPage.content}
                    </p>

                    {currentPage.formulaOrHighlight && (
                      <div className="p-4 rounded-2xl bg-slate-950 border border-amber-400/40 font-mono text-xs sm:text-sm text-amber-300 whitespace-pre-wrap">
                        {currentPage.formulaOrHighlight}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-800 text-xs text-slate-400">
                    <span>Muallif: {book.authorName}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleCopyShareUrl}
                        className="inline-flex items-center gap-1 text-emerald-400 hover:underline font-semibold cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedLink ? 'Nusxalandi' : `/book/${book.slug || book.id}`}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </main>
    </div>
  );
};
