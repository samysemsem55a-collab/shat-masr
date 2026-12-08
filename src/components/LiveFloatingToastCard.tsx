import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Send, Volume2, VolumeX, X } from 'lucide-react';
import { User } from '../types/chat';
import { AvatarWithFrame } from './AvatarWithFrame';
import { VerifiedBadge } from '../utils/verifiedBadge';

export interface LiveFloatingToastItem {
  key: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  preview: string;
  typeBadge: string;
  primaryLabel: string;
  secondaryLabel?: string;
  quickReplyEnabled?: boolean;
  onQuickReply?: (text: string) => Promise<void> | void;
  onPrimary: () => void;
  onSecondary?: () => void;
  onDismiss: () => void;
}

interface LiveFloatingToastCardProps {
  item: LiveFloatingToastItem;
  senderUser: Partial<User>;
  notifSoundMuted: boolean;
  onToggleMute: () => void;
  autoDismissMs?: number;
}

export const LiveFloatingToastCard: React.FC<LiveFloatingToastCardProps> = ({
  item,
  senderUser,
  notifSoundMuted,
  onToggleMute,
  autoDismissMs = 5000,
}) => {
  const [replyText, setReplyText] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const dismissRef = useRef(item.onDismiss);
  dismissRef.current = item.onDismiss;

  const isPaused = isHovered || isPressed || isInputFocused || replyText.trim().length > 0 || isSendingReply;

  useEffect(() => {
    if (isPaused) return;
    const timer = setTimeout(() => {
      dismissRef.current();
    }, autoDismissMs);
    return () => clearTimeout(timer);
  }, [isPaused, autoDismissMs, item.key]);

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = replyText.trim();
    if (!trimmed || !item.onQuickReply || isSendingReply) return;
    setIsSendingReply(true);
    try {
      await item.onQuickReply(trimmed);
      setReplyText('');
      item.onDismiss();
    } finally {
      setIsSendingReply(false);
    }
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -20, scale: 0.96 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setIsPressed(false);
      }}
      onPointerDown={() => setIsPressed(true)}
      onPointerUp={() => setIsPressed(false)}
      onPointerCancel={() => setIsPressed(false)}
      onClick={item.onPrimary}
      style={{ willChange: 'transform, opacity' }}
      className="pointer-events-auto cursor-pointer flex flex-col gap-2 px-3 py-2.5 rounded-2xl bg-gradient-to-l from-[#FFFBF0] via-[#FFF8E7] to-[#FEF3C7] dark:from-slate-900 dark:via-slate-900 dark:to-slate-800 border border-amber-300/85 dark:border-amber-600/50 shadow-xl text-slate-900 dark:text-slate-100"
    >
      <div className="flex items-center justify-between gap-2.5">
        {/* Avatar with rank frame */}
        <div className="shrink-0">
          <AvatarWithFrame user={senderUser} size="sm" />
        </div>

        {/* Name + verified badge + preview + type badge */}
        <div className="min-w-0 flex-1 text-right">
          <div className="flex items-center gap-1 min-w-0">
            <span className="text-xs font-black text-slate-900 dark:text-white truncate">
              {item.senderName}
            </span>
            <VerifiedBadge verified={senderUser.verified} role={senderUser.role} size="xs" />
          </div>
          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate leading-snug">
            {item.preview}
          </p>
          <span className="text-[9.5px] font-bold text-amber-800 dark:text-amber-300 block">
            {item.typeBadge}
          </span>
        </div>

        {/* Actions */}
        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={item.onPrimary}
            className="px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-[11px] font-black shadow-xs active:scale-95 transition cursor-pointer"
          >
            {item.primaryLabel}
          </button>
          {item.secondaryLabel && item.onSecondary && (
            <button
              type="button"
              onClick={item.onSecondary}
              className="px-2 py-1 rounded-full bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-black cursor-pointer"
            >
              {item.secondaryLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            title={notifSoundMuted ? 'تشغيل صوت الإشعارات' : 'كتم صوت الإشعارات'}
            aria-label={notifSoundMuted ? 'تشغيل صوت الإشعارات' : 'كتم صوت الإشعارات'}
            className="p-1.5 rounded-full hover:bg-amber-200/60 dark:hover:bg-slate-700 text-amber-900 dark:text-amber-300 cursor-pointer"
          >
            {notifSoundMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={item.onDismiss}
            aria-label="إغلاق"
            className="p-1.5 rounded-full hover:bg-amber-200/60 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Quick Reply Bar for incoming DMs */}
      {item.quickReplyEnabled && item.onQuickReply && (
        <form
          onSubmit={handleSendReply}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 pt-1 border-t border-amber-200/70 dark:border-slate-700/80"
        >
          <input
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            onFocus={() => setIsInputFocused(true)}
            onBlur={() => setIsInputFocused(false)}
            placeholder="اكتب رداً سريعاً..."
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-white/90 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700 text-[11.5px] font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={!replyText.trim() || isSendingReply}
            aria-label="إرسال الرد السريع"
            className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white text-[11px] font-black flex items-center gap-1 transition cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            <Send className="w-3 h-3" />
            <span>رد</span>
          </button>
        </form>
      )}
    </motion.div>
  );
};
