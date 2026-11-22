import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Send,
  Sparkles,
  Bot,
  User as UserIcon,
  Copy,
  Check,
  RotateCcw,
  Maximize2,
  Database,
} from 'lucide-react';
import { User } from '../types';
import { playKitestSound } from './KitestEmblem';
import { getKitestAuthHeaders } from '../utils/authHeaders';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

interface KitestAiSideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  soundEnabled?: boolean;
  onNavigateToFullTab?: () => void;
}

const DEFAULT_PROMPTS = [
  {
    label: 'Kvadrat tenglama formulasi',
    prompt:
      'Kvadrat tenglamani diskriminant orqali yechish formulasi va misolini tushuntirib ber.',
  },
  {
    label: 'Python saralash kodi',
    prompt:
      'Python dasturlash tilida QuickSort algoritmini yozib, qadam-baqadam tushuntir.',
  },
  {
    label: 'Olimpiada maslahat',
    prompt:
      "Respublika Fan Olimpiadasida yuqori ball olish uchun qanday tayyorgarlik ko'rish kerak?",
  },
  {
    label: 'Test savoli tuzib ber',
    prompt:
      "Informatika fanidan algoritmlar mavzusida 3 ta 4-variantli test savoli tuzib ber.",
  },
];

export const KitestAiSideDrawer: React.FC<KitestAiSideDrawerProps> = ({
  isOpen,
  onClose,
  currentUser,
  soundEnabled = true,
  onNavigateToFullTab,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'msg_welcome',
      role: 'model',
      text: `Assalomu alaykum, ${currentUser?.name || "do'stim"}! Men **KITESTAI** yordamchingizman.\n\nIstalgan savolingizni yozing — real vaqtda Gemini AI + Shaxsiy Xotira + Bilimlar Bazasi bilan javob beraman.`,
      timestamp: new Date().toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  ]);

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        inputRef.current?.focus();
      }, 150);
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, isLoading]);

  const handleSend = async (customText?: string) => {
    const textToSend = (customText || input).trim();
    if (!textToSend || isLoading) return;

    setInput('');
    playKitestSound('click', soundEnabled);

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text: textToSend,
      timestamp: new Date().toLocaleTimeString('uz-UZ', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);
    setStreamingText('');

    try {
      const headers = await getKitestAuthHeaders({
        'Content-Type': 'application/json',
      });
      const historyPayload = messages
        .filter((m) => m.id !== 'msg_welcome')
        .slice(-6)
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      const res = await fetch('/api/ai/chat-stream', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          conversationId,
          message: textToSend,
          userName: currentUser?.name || "O'quvchi",
          history: historyPayload,
          useRag: true,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Server xatosi (${res.status})`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("Stream qo'llab-quvvatlanmadi");

      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          const dataLines = block
            .split('\n')
            .filter((l) => l.startsWith('data: '))
            .map((l) => l.slice(6));
          for (const raw of dataLines) {
            try {
              const evt = JSON.parse(raw);
              if (evt.type === 'meta' && evt.conversationId) {
                setConversationId(evt.conversationId);
              } else if (evt.type === 'delta') {
                accumulated += evt.text || '';
                setStreamingText(accumulated);
              } else if (evt.type === 'done') {
                accumulated = evt.answer || accumulated;
              } else if (evt.type === 'error') {
                throw new Error(evt.error || 'AI xatosi');
              }
            } catch (parseErr: any) {
              if (parseErr?.message && parseErr.message !== 'Unexpected end of JSON input') {
                throw parseErr;
              }
            }
          }
        }
      }

      playKitestSound('success', soundEnabled);

      setMessages((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          role: 'model',
          text: accumulated || "Javob bo'sh qaytdi.",
          timestamp: new Date().toLocaleTimeString('uz-UZ', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'model',
          text: `Xatolik: ${err?.message || "Server bilan bog'lanib bo'lmadi."}`,
          timestamp: new Date().toLocaleTimeString('uz-UZ', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } finally {
      setIsLoading(false);
      setStreamingText('');
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    playKitestSound('coin', soundEnabled);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleClearChat = () => {
    playKitestSound('click', soundEnabled);
    setConversationId(null);
    setMessages([
      {
        id: `msg_welcome_${Date.now()}`,
        role: 'model',
        text: `Suhbat yangilandi. ${currentUser?.name || "Do'stim"}, yangi savolingizni yozing.`,
        timestamp: new Date().toLocaleTimeString('uz-UZ', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      },
    ]);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="ai_drawer_backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-slate-900/40 dark:bg-black/60 backdrop-blur-xs transition-opacity"
        />
      )}

      {isOpen && (
        <motion.aside
          key="ai_drawer_panel"
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 26, stiffness: 260 }}
          className="fixed top-0 right-0 bottom-0 z-50 w-full sm:w-[460px] md:w-[500px] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl text-slate-900 dark:text-slate-100"
        >
          <header className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5" />
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-1.5">
                  <span>KITESTAI Ustoz</span>
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-sky-400" />
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Database className="w-3 h-3 text-emerald-500" />
                  <span>Gemini SSE · Xotira &amp; RAG faol</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleClearChat}
                title="Yangi suhbat"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              {onNavigateToFullTab && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateToFullTab();
                  }}
                  title="To'liq ekranga ochish"
                  className="p-2 rounded-lg text-indigo-600 dark:text-sky-400 hover:bg-indigo-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                title="Yopish"
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </header>

          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 shrink-0">
            <div className="flex flex-wrap gap-1.5">
              {DEFAULT_PROMPTS.map((p, idx) => (
                <button
                  key={`drawer_prompt_${idx}`}
                  type="button"
                  onClick={() => handleSend(p.prompt)}
                  className="text-xs font-medium py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-white dark:bg-slate-950">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <motion.div
                  key={`drawer_msg_${msg.id}_${idx}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 mt-1">
                      <Bot className="w-4 h-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed relative group ${
                      isUser
                        ? 'bg-indigo-600 text-white rounded-tr-xs'
                        : 'bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 rounded-tl-xs'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.text, msg.id)}
                      className="absolute top-2 right-2 p-1 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                      title="Nusxa olish"
                    >
                      {copiedId === msg.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <div className="space-y-2 whitespace-pre-wrap break-words pr-6">
                      {msg.text}
                    </div>

                    <div
                      className={`text-[10px] mt-1.5 text-right font-mono tabular-nums ${
                        isUser ? 'text-indigo-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {msg.timestamp}
                    </div>
                  </div>

                  {isUser && (
                    <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-1">
                      <UserIcon className="w-4 h-4" />
                    </div>
                  )}
                </motion.div>
              );
            })}

            {isLoading && (
              <div className="flex gap-3 items-start">
                <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 animate-spin" />
                </div>
                <div className="max-w-[85%] py-2.5 px-4 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                  {streamingText || 'KITESTAI javob tayyorlamoqda...'}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <div className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-end gap-2"
            >
              <div className="flex-1 relative">
                <textarea
                  ref={inputRef}
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="Savolingizni yozing..."
                  className="w-full py-2.5 px-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 focus:border-indigo-500 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none resize-none transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className={`p-3 rounded-xl font-bold text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  input.trim() && !isLoading
                    ? 'bg-indigo-600 hover:bg-indigo-500'
                    : 'bg-slate-300 dark:bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
