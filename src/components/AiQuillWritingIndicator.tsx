import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { KitestAnimatedRibbonEmblem } from './KitestAiEmblem';

/**
 * Realistic tilted graphite pencil sitting right at the live writing tip of the AI answer,
 * gently scribbling with subtle golden ink glow as each letter/word appears.
 */
export const AiInlineWritingPencil: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-hidden="true"
    className={`relative inline-flex items-center justify-center ml-0.5 align-baseline ${className}`}
  >
    {/* Tiny glowing ink dot at the exact tip where the letter is being written */}
    <motion.span
      animate={{ scale: [0.6, 1.35, 0.6], opacity: [0.5, 1, 0.5] }}
      transition={{ duration: 0.42, repeat: Infinity, ease: 'easeInOut' }}
      className="absolute -left-0.5 bottom-0 w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]"
    />
    <motion.span
      initial={{ opacity: 0, scale: 0.7 }}
      animate={{
        opacity: 1,
        scale: 1,
        x: [0, 2.5, -1, 2, 0],
        y: [-2, -5.5, -1.5, -4.5, -2],
        rotate: [-14, -2, -18, -5, -14],
      }}
      transition={{
        duration: 0.52,
        repeat: Infinity,
        ease: 'easeInOut',
      }}
      className="inline-flex items-center origin-bottom-left"
    >
      <svg
        viewBox="0 0 24 24"
        className="w-[18px] h-[18px] drop-shadow-[0_3px_6px_rgba(180,83,9,0.45)]"
        fill="none"
      >
        <path
          d="M16.5 3.5L20.5 7.5L8.2 19.8L3.2 20.8L4.2 15.8L16.5 3.5Z"
          fill="#FBBF24"
          stroke="#B45309"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path d="M14.2 5.8L18.2 9.8" stroke="#FFFBEB" strokeWidth="1.6" strokeLinecap="round" />
        <path
          d="M16.5 3.5L18 2C18.8 1.2 20.2 1.2 21 2L22 3C22.8 3.8 22.8 5.2 22 6L20.5 7.5L16.5 3.5Z"
          fill="#FB7185"
        />
        <path d="M4.2 15.8L8.2 19.8L3.2 20.8L4.2 15.8Z" fill="#FDE6C4" />
        <path d="M4.4 18.8L5.2 19.6L3.2 20.8L4.4 18.8Z" fill="#0F172A" />
      </svg>
    </motion.span>
  </span>
);

/**
 * Smoothly reveals incoming AI text as if a pencil is genuinely writing each word in real time.
 * Tuned brisk and responsive so even single-burst fast answers animate smoothly with zero sluggishness.
 */
export function useSmoothPencilText(
  fullText: string,
  active: boolean,
  onDone?: () => void
): {
  visibleText: string;
  isTyping: boolean;
} {
  const [cursor, setCursor] = useState<number>(() => (active ? 0 : fullText.length));
  const fullRef = useRef(fullText);
  const onDoneRef = useRef(onDone);
  const finishedRef = useRef(false);
  fullRef.current = fullText;
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!active) {
      finishedRef.current = false;
      setCursor(fullText.length);
      return;
    }
    if (!fullText) {
      finishedRef.current = false;
      setCursor(0);
      return;
    }

    const timer = window.setInterval(() => {
      setCursor((prev) => {
        const target = fullRef.current.length;
        if (prev >= target) {
          if (target > 0 && !finishedRef.current) {
            finishedRef.current = true;
            window.setTimeout(() => onDoneRef.current?.(), 0);
          }
          return prev;
        }
        finishedRef.current = false;
        const backlog = target - prev;
        // Lively handwriting cadence: crisp letter-by-letter feel on short replies, fast sweep on long replies
        const step =
          backlog > 420
            ? Math.ceil(backlog / 12)
            : backlog > 180
              ? 12
              : backlog > 70
                ? 7
                : backlog > 24
                  ? 4
                  : 2;
        return Math.min(target, prev + step);
      });
    }, 16);

    return () => window.clearInterval(timer);
  }, [active, fullText]);

  const safeCursor = Math.min(cursor, fullText.length);
  return {
    visibleText: active ? fullText.slice(0, safeCursor) : fullText,
    isTyping: active && safeCursor < fullText.length,
  };
}

/**
 * Renders the exact entrance/loading KITEST emotion (`KitestAnimatedRibbonEmblem`)
 * framelessly beside the AI response start — matching the splash & login entrance emblem!
 */
export const AiResponseEmblemMark: React.FC<{
  showSantaHat?: boolean;
  isForming?: boolean;
  size?: 'sm' | 'md';
}> = ({ isForming = false, size = 'md' }) => {
  const iconSize = size === 'sm' ? 36 : 44;

  return (
    <div className="relative shrink-0 flex items-center justify-center">
      <KitestAnimatedRibbonEmblem size={iconSize} loop={isForming} />
    </div>
  );
};

/**
 * Frameless inline AI entrance emotion indicator shown when the AI is thinking or starting a reply.
 * Uses the exact same KITEST animated emblem shown on entry/loading!
 */
export const AiQuillWritingIndicator: React.FC<{
  statusText?: string;
  showSantaHat?: boolean;
  compact?: boolean;
  isWritingText?: boolean;
}> = ({
  statusText = 'KITESTAI yozmoqda...',
  showSantaHat = true,
  compact = false,
  isWritingText = false,
}) => (
  <div className="inline-flex items-center gap-2.5 py-0.5">
    <AiResponseEmblemMark
      showSantaHat={showSantaHat}
      isForming={!isWritingText}
      size={compact ? 'sm' : 'md'}
    />
    {!isWritingText && (
      <span className="text-xs sm:text-[13px] font-medium text-slate-500 dark:text-sky-200/85 flex items-center gap-1.5">
        <span>{statusText}</span>
        <span className="inline-flex items-center gap-0.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              animate={{ opacity: [0.25, 1, 0.25] }}
              transition={{ duration: 0.9, delay: i * 0.16, repeat: Infinity }}
              className="w-1 h-1 rounded-full bg-amber-400"
            />
          ))}
        </span>
      </span>
    )}
  </div>
);

/**
 * Smooth pencil-written text wrapper for the newest AI message so even fast single-burst
 * responses glide smoothly onto screen with the live writing pencil right at the tip.
 */
export const PencilRevealBlock: React.FC<{
  text: string;
  active: boolean;
  renderContent: (visible: string) => React.ReactNode;
  onComplete?: () => void;
}> = ({ text, active, renderContent, onComplete }) => {
  const { visibleText, isTyping } = useSmoothPencilText(text, active, onComplete);
  return (
    <>
      {renderContent(visibleText || (active ? '' : text))}
      {isTyping && <AiInlineWritingPencil />}
    </>
  );
};
