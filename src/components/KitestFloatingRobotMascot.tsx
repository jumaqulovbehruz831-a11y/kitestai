import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ChevronRight, Zap } from 'lucide-react';
import { playKitestSound } from './KitestEmblem';
import { KitestAiEmblemMark } from './KitestAiEmblem';

interface KitestFloatingRobotMascotProps {
  onOpenAi: () => void;
  soundEnabled?: boolean;
}

export const KitestFloatingRobotMascot: React.FC<KitestFloatingRobotMascotProps> = ({
  onOpenAi,
  soundEnabled = true,
}) => {
  const [bubbleDismissed, setBubbleDismissed] = useState(false);

  const handleClick = () => {
    playKitestSound('coin', soundEnabled);
    onOpenAi();
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex items-center gap-3 select-none pointer-events-auto">
      <AnimatePresence>
        {!bubbleDismissed && (
          <motion.div
            key="floating-robot-bubble"
            initial={{ opacity: 0, x: 20, scale: 0.9 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 10, scale: 0.9 }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
            onClick={handleClick}
            className="group cursor-pointer hidden sm:flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-white/95 hover:bg-amber-50/90 dark:bg-slate-900/95 dark:hover:bg-slate-800 border border-amber-300/85 dark:border-amber-400/45 text-slate-900 dark:text-slate-100 shadow-[0_8px_28px_rgba(245,158,11,0.2)] backdrop-blur-md transition-all hover:border-amber-400"
          >
            <KitestAiEmblemMark size={20} />
            <div className="flex flex-col">
              <span className="text-[11px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5 leading-tight">
                <span>KITESTAI Yordamchi</span>
                <ChevronRight className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 group-hover:translate-x-0.5 transition-transform" />
              </span>
              <span className="text-[9px] text-slate-500 dark:text-slate-400 font-medium">
                Cheksiz xotira, test va fanlar bo&apos;yicha yordam
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setBubbleDismissed(true);
              }}
              title="Yashirish"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-white/10 transition-colors ml-1"
            >
              <X className="w-3 h-3" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        animate={{
          y: [-4, 4, -4],
          rotate: [-1.5, 1.5, -1.5],
        }}
        transition={{
          duration: 3.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.95 }}
        onClick={handleClick}
        className="relative cursor-pointer group"
        title="KITESTAI Yordamchisini ochish"
      >
        <div className="absolute -inset-2 rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 opacity-45 blur-md group-hover:opacity-80 group-hover:blur-lg transition-all" />

        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
          className="absolute -inset-1 rounded-full border border-dashed border-amber-400/70 pointer-events-none"
        />

        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white dark:bg-slate-900 border-2 border-amber-400/90 shadow-[0_6px_26px_rgba(245,158,11,0.34)] overflow-hidden flex items-center justify-center">
          <KitestAiEmblemMark size={44} />
        </div>

        <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4">
          <span className="relative inline-flex rounded-full h-4 w-4 bg-amber-400 border-2 border-white dark:border-slate-900 items-center justify-center shadow-xs">
            <Zap className="w-2 h-2 text-slate-950" />
          </span>
        </span>
      </motion.div>
    </div>
  );
};
