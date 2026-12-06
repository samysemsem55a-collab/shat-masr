import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowRight, 
  Send, 
  Mic, 
  MicOff,
  Gift, 
  Sparkles, 
  Pin, 
  Check, 
  Play, 
  Pause, 
  X, 
  VolumeX, 
  Volume2,
  BookOpen, 
  Reply, 
  Users, 
  ShieldCheck, 
  ShieldAlert,
  Music,
  ChevronDown,
  Eye,
  Filter,
  Lock,
  Flag,
  Share2,
  Unlock,
  SlidersHorizontal,
  Search,
  Hand,
  Ban,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MoreVertical,
  Palette,
  Crown,
  Trash2,
  Copy,
  MessageCircle,
  UserPlus,
  Bell,
  Gamepad2,
  Heart,
  MessageSquareHeart,
  Scale
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { toast } from '../utils/appToast';
import { Room, Message, User, SpeakerSeat, GiftItem } from '../types/chat';
import { isUserAdminOrOwner, LUXURY_GIFTS } from '../data/seedData';
import { JoinRequestsManagerModal } from './JoinRequestsManagerModal';
import { ArabicMusicPlayerModal } from './ArabicMusicPlayerModal';
import { ChatWallpapersModal } from './ChatWallpapersModal';
import { AvatarWithFrame } from './AvatarWithFrame';
import { MessageStatusIcon } from './MessageStatusIcon';
import { BlurredChatImage } from './BlurredChatImage';
import { getRankDisplayMeta, hasPrivilegedRank } from '../utils/userRanks';
import { InlineRichText } from './InlineRichText';
import { offlineQueue } from '../services/offlineQueue';
import { buildSmartAssistantReply } from '../utils/translateMessage';
import { compressImageFileToBlob } from '../utils/imageCompression';
import { validateChatImageFile } from '../utils/imageModeration';
import { 
  ROOM_BACKGROUND_THEMES, 
  getRoomBackgroundThemeById,
  getNotificationBgPresetById,
  readSavedNotificationBgPresetId,
  hasSavedCustomNotificationBgPreset,
} from '../data/wallpapers';
import { 
  subscribeToRoomJoinRequests, 
  resolveRoomJoinRequest, 
  RoomJoinRequest,
  setRoomTyping,
  subscribeToRoomTyping,
  toggleMessageReaction,
  deleteRoomMessage,
  markRoomPrivateMessagesAsRead,
  setRoomPinnedMessage,
  subscribeToRoomPinnedMessage,
  PinnedRoomMessage,
  subscribeToRoomBackgroundTheme,
  setRoomLockState,
  subscribeToRoomLockState,
  contributeToSharedRoomMission,
  purgeRoomMessages,
  submitUserReport,
  adminUpdateUser,
  sendFriendRequest,
  uploadPrivateChatMedia,
  sendRoomInvitation,
  subscribeToRoomPublicMessageCount
} from '../services/firebase';
import { realtimeSocket } from '../services/realtimeSocket';
import { formatArabicTime, formatCompactArabicDateTime } from '../utils/dateFormat';
import { sounds } from '../utils/soundEffects';
import { filterInappropriateText } from '../services/contentFilter';
import { ChatGamesPanel } from '../modules/games/ChatGamesPanel';
import {
  ChatGameMode,
  ChatGameSessionState,
  dismissActiveRoomChatGame,
} from '../modules/games/chatGamesService';
import { useChatGameSubscription } from '../modules/games/useChatGamesHooks';

interface RoomActiveViewProps {
  room: Room;
  currentUser: User;
  messages: Message[];
  onBack: () => void;
  onSendMessage: (msg: Partial<Message>) => void;
  onOpenGiftModal: () => void;
  onUpdateSpeakers: (speakers: SpeakerSeat[]) => void;
  onUpdateRoomBackground?: (backgroundTheme: string) => void;
  onUpdateRoomLock?: (isLocked: boolean) => void;
  onOpenUserProfile: (user: User) => void;
  onOpenPrivateChatWith?: (user: User) => void;
  onOpenMessagesDrawer?: () => void;
  unreadPrivateCount?: number;
  pendingFriendRequestsCount?: number;
  unreadNotificationsCount?: number;
  onOpenFriendRequests?: () => void;
  onOpenNotifications?: () => void;
  isDarkMode?: boolean;
  onSendGiftToUser?: (user: User) => void;
  onOpenOnlineUsers: () => void;
  onUpdateUser?: (user: User) => void;
  onOpenWallet?: () => void;
  onTriggerGiftCelebration?: (gift: GiftItem, senderName: string, recipientName: string) => void;
  onLoadOlderMessages?: () => Promise<number>;
  hasMoreOlderMessages?: boolean;
  isLoadingOlderMessages?: boolean;
  onCloseRoom?: (roomId: string) => void;
  onlineUsersList?: User[];
}

const PUBLIC_REACTION_EMOJIS = ['❤️', '👍', '😂'] as const;

type HighlightPaletteKey = 'sky' | 'amber' | 'rose' | 'emerald';

const HIGHLIGHT_OPTIONS: Array<{
  key: HighlightPaletteKey;
  label: string;
  dotClass: string;
  lightBoxClass: string;
  darkBoxClass: string;
}> = [
  {
    key: 'sky',
    label: 'سماوي',
    dotClass: 'bg-sky-500',
    lightBoxClass: 'bg-sky-50/85 border border-sky-200/90',
    darkBoxClass: 'bg-sky-900/35 border border-sky-400/35',
  },
  {
    key: 'amber',
    label: 'ذهبي',
    dotClass: 'bg-amber-500',
    lightBoxClass: 'bg-amber-50/85 border border-amber-200/90',
    darkBoxClass: 'bg-amber-900/35 border border-amber-400/35',
  },
  {
    key: 'rose',
    label: 'وردي',
    dotClass: 'bg-rose-500',
    lightBoxClass: 'bg-rose-50/85 border border-rose-200/90',
    darkBoxClass: 'bg-rose-900/35 border border-rose-400/35',
  },
  {
    key: 'emerald',
    label: 'زمردي',
    dotClass: 'bg-emerald-500',
    lightBoxClass: 'bg-emerald-50/85 border border-emerald-200/90',
    darkBoxClass: 'bg-emerald-900/35 border border-emerald-400/35',
  },
];

const EMOJI_CATEGORIES = {
  faces: ['😀', '😂', '🤣', '🥹', '😊', '😍', '🥰', '😘', '😎', '🤩', '🥳', '😉', '🤗', '🤔', '😭', '🥺', '😡', '😱', '😴', '🤍', '👑', '💯', '✨', '🙏'],
  hearts: ['❤️', '🩷', '🧡', '💛', '💚', '💙', '💜', '🤍', '💖', '💝', '💘', '🫶', '🌹', '💐', '🌸', '🌺', '☕', '💎', '🕊️', '🌿', '🌙', '⭐', '🌟', '💫'],
  fun: ['🔥', '👏', '🙌', '👍', '👌', '🤝', '💪', '🎉', '🎊', '🎶', '🎵', '🎤', '🏆', '🥇', '⚡', '💥', '🎯', '🚀', '👀', '🤲', '💬', '🎧', '🥂', '🪄'],
  flags: ['🇪🇬', '🇸🇦', '🇦🇪', '🇲🇦', '🇮🇶', '🇰🇼', '🇩🇿', '🇸🇾', '🇯🇴', '🇵🇸', '🇱🇧', '🇹🇳', '🇴🇲', '🇧🇭', '🇶🇦', '🇾🇪', '🇸🇩', '🇱🇾', '🕌', '🕋', '📿', '🧿', '🦁', '🦅'],
};

export const WELCOME_PHRASES = [
  "يا هلا والله، نورت المجلس 🌸",
  "أهلاً وسهلاً بيك يا غالي 🇪🇬",
  "مساء الورد والياسمين والفل 🌹",
  "منور الشات يا ابن الأصول ☕",
  "حيّاك الله وبيّاك يا طيب ✨",
  "يا مرحب بيك وسط أهلك وناسك 👑",
  "سلام عليكم ورحمة الله وبركاته 🕊️",
  "شرفتنا وأسعدتنا بطلتك الحلوة 🌟",
  "أحلى مسا على عيون كل الحبايب 💖",
  "يا صباح ومساء الجمال والروقان 💫"
];

export const getRoomContainerStyle = (
  _roomId: string,
  _userWallpaperId?: string,
  roomBackgroundTheme?: string,
  _isDarkMode?: boolean
): React.CSSProperties => {
  // Strictly isolated from Private Chat wallpapers: public rooms only use room themes (or clean neutral default)
  if (roomBackgroundTheme && roomBackgroundTheme !== 'default') {
    const themeObj = getRoomBackgroundThemeById(roomBackgroundTheme);
    if (themeObj && Object.keys(themeObj.style).length > 0) {
      return themeObj.style;
    }
    if (
      roomBackgroundTheme.startsWith('#') ||
      roomBackgroundTheme.startsWith('linear-gradient') ||
      roomBackgroundTheme.startsWith('radial-gradient')
    ) {
      return { background: roomBackgroundTheme };
    }
  }
  return {};
};

const SENDER_STYLE_PALETTE = [
  { name: 'text-rose-700 chat-text-outline-strong' },
  { name: 'text-sky-800 chat-text-outline-strong' },
  { name: 'text-fuchsia-800 chat-text-outline-strong' },
  { name: 'text-teal-800 chat-text-outline-strong' },
  { name: 'text-indigo-800 chat-text-outline-strong' },
  { name: 'text-amber-800 chat-text-outline-strong' },
  { name: 'text-emerald-800 chat-text-outline-strong' },
  { name: 'text-purple-800 chat-text-outline-strong' },
];

const SENDER_STYLE_PALETTE_DARK = [
  { name: 'text-rose-300 chat-text-outline-strong-dark' },
  { name: 'text-sky-300 chat-text-outline-strong-dark' },
  { name: 'text-fuchsia-300 chat-text-outline-strong-dark' },
  { name: 'text-teal-300 chat-text-outline-strong-dark' },
  { name: 'text-indigo-300 chat-text-outline-strong-dark' },
  { name: 'text-amber-300 chat-text-outline-strong-dark' },
  { name: 'text-emerald-300 chat-text-outline-strong-dark' },
  { name: 'text-purple-300 chat-text-outline-strong-dark' },
];

function getSenderChatStyle(
  senderId: string,
  senderRole?: string,
  senderVipBadge?: string,
  isDark: boolean = false
) {
  const rankMeta = getRankDisplayMeta(senderRole, senderVipBadge);
  if (rankMeta.isPrivileged) {
    return {
      isPrivileged: true,
      name: isDark ? rankMeta.nameColorDarkClass : rankMeta.nameColorClass,
      rowBg: isDark ? rankMeta.msgBgDarkClass : rankMeta.msgBgClass,
      badge: rankMeta.shortIcon,
      rankMeta,
    };
  }
  let hash = 0;
  for (let i = 0; i < (senderId || 'u').length; i++) {
    hash = (hash * 31 + senderId.charCodeAt(i)) >>> 0;
  }
  const palette = isDark ? SENDER_STYLE_PALETTE_DARK : SENDER_STYLE_PALETTE;
  const picked = palette[hash % palette.length];
  return {
    isPrivileged: false,
    name: picked.name,
    rowBg: '',
    badge: '',
    rankMeta,
  };
}

interface RoomPublicMessageRowProps {
  msg: Message;
  isMe: boolean;
  isPrivateMsg: boolean;
  isSamePrevSender?: boolean;
  isDarkRoomBg: boolean;
  isHighlightedTarget: boolean;
  isPinnedMsg: boolean;
  isModerator: boolean;
  currentUserId: string;
  currentUserName: string;
  roomId: string;
  playingVoiceId: string | null;
  onRegisterRef: (msgId: string, el: HTMLDivElement | null) => void;
  onOpenUserProfile: (msg: Message, e?: React.MouseEvent | React.KeyboardEvent) => void;
  onDoubleTap: (msg: Message, e: React.MouseEvent | React.TouchEvent) => void;
  onOpenContextMenu: (msg: Message, x: number, y: number) => void;
  onReplyTo: (msg: Message) => void;
  onScrollToMessage: (msgId?: string) => void;
  onOpenLightbox: (url: string) => void;
  onTogglePlayVoice: (msgId: string, audioUrl?: string, duration?: number) => void;
  onTogglePin: (msg: Message) => void;
  onOpenReactionUsers: (emoji: string, users: string[]) => void;
}

const RoomPublicMessageRow = React.memo<RoomPublicMessageRowProps>(({
  msg,
  isMe,
  isPrivateMsg,
  isSamePrevSender = false,
  isDarkRoomBg,
  isHighlightedTarget,
  isPinnedMsg,
  isModerator,
  currentUserId,
  currentUserName,
  roomId,
  playingVoiceId,
  onRegisterRef,
  onOpenUserProfile,
  onDoubleTap,
  onOpenContextMenu,
  onReplyTo,
  onScrollToMessage,
  onOpenLightbox,
  onTogglePlayVoice,
  onTogglePin,
  onOpenReactionUsers,
}) => {
  const localLongPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localLongPressTriggeredRef = useRef<boolean>(false);
  const localTouchStartXRef = useRef<number>(0);
  const localTouchStartYRef = useRef<number>(0);
  const localTouchMovedRef = useRef<boolean>(false);
  const lastTouchHandledAtRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
    };
  }, []);

  const senderStyle = getSenderChatStyle(msg.senderId, msg.senderRole, msg.senderVipBadge, isDarkRoomBg);
  const senderNameClass = senderStyle.isPrivileged
    ? `${senderStyle.rankMeta.nameFontClass} ${senderStyle.name} inline-block font-black max-w-full`
    : `${senderStyle.rankMeta.nameFontClass} ${senderStyle.name} inline font-bold`;
  const msgTextOutlineClass = isDarkRoomBg ? 'chat-text-outline-strong-dark' : 'chat-text-outline-strong';

  const highlightOpt = msg.isHighlighted
    ? HIGHLIGHT_OPTIONS.find((h) => h.key === (msg.highlightColor || 'sky')) || HIGHLIGHT_OPTIONS[0]
    : null;
  const messageAccentClass = highlightOpt
    ? isDarkRoomBg
      ? highlightOpt.darkBoxClass
      : highlightOpt.lightBoxClass
    : '';

  const heartCount = Number(msg.reactions?.['❤️'] || 0);
  const userLikedHeart = msg.userReactions?.[currentUserId] === '❤️';
  const heartUsersList = msg.reactionUsers?.['❤️'] || [];
  const otherReactions = Object.entries(msg.reactions || {}).filter(
    ([emoji, count]) => emoji !== '❤️' && count > 0
  );

  return (
    <div
      data-preserve-light={!isDarkRoomBg ? 'true' : undefined}
      className={`chat-msg-row ${isDarkRoomBg ? 'chat-dark-bg' : ''} ${isSamePrevSender ? 'mt-[3px]' : 'mt-[6px]'} flex items-start gap-1.5 justify-start group rounded-xl transition-colors py-0.5 pr-0.5 pl-1.5 ${msgTextOutlineClass} ${messageAccentClass} ${
        isHighlightedTarget
          ? isDarkRoomBg
            ? 'bg-sky-400/20 ring-1 ring-sky-400'
            : 'bg-sky-100/70 ring-1 ring-sky-400'
          : isPrivateMsg
          ? 'border-r-2 border-amber-500 pr-1.5'
          : ''
      }`}
    >
      <AvatarWithFrame
        user={{
          id: msg.senderId,
          name: msg.senderName || 'عضو شات مصر',
          avatar: msg.senderAvatar,
          role: msg.senderRole,
          vipBadge: msg.senderVipBadge,
        }}
        size="sm"
        onClick={(e) => {
          e.stopPropagation();
          onOpenUserProfile(msg, e);
        }}
        title="خيارات التفاعل مع العضو"
        className="hover:scale-105 active:scale-95 transition-transform shrink-0"
      />

      <div
        ref={(el) => onRegisterRef(msg.id, el)}
        onClick={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[data-flag-action="true"]')) return;
          if (Date.now() - lastTouchHandledAtRef.current < 450) return;
          if (localLongPressTriggeredRef.current) {
            localLongPressTriggeredRef.current = false;
            return;
          }
          const selection = typeof window !== 'undefined' ? window.getSelection()?.toString()?.trim() : '';
          if (selection) return;
          onDoubleTap(msg, e);
        }}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[data-flag-action="true"]')) return;
          localLongPressTriggeredRef.current = false;
          if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
          localLongPressRef.current = setTimeout(() => {
            localLongPressTriggeredRef.current = true;
            onOpenContextMenu(msg, e.clientX, e.clientY);
          }, 550);
        }}
        onMouseUp={() => {
          if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
        }}
        onMouseLeave={() => {
          if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
        }}
        onTouchStart={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[data-flag-action="true"]')) return;
          const touch = e.touches[0];
          localTouchStartXRef.current = touch.clientX;
          localTouchStartYRef.current = touch.clientY;
          localTouchMovedRef.current = false;
          localLongPressTriggeredRef.current = false;
          if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
          localLongPressRef.current = setTimeout(() => {
            if (!localTouchMovedRef.current) {
              localLongPressTriggeredRef.current = true;
              if (navigator.vibrate) navigator.vibrate(50);
              lastTouchHandledAtRef.current = Date.now();
              onOpenContextMenu(msg, touch.clientX, touch.clientY);
            }
          }, 550);
        }}
        onTouchMove={(e) => {
          const touch = e.touches[0];
          if (
            Math.abs(touch.clientX - localTouchStartXRef.current) > 8 ||
            Math.abs(touch.clientY - localTouchStartYRef.current) > 8
          ) {
            localTouchMovedRef.current = true;
            lastTouchHandledAtRef.current = Date.now();
            if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
          }
        }}
        onTouchCancel={() => {
          localTouchMovedRef.current = true;
          lastTouchHandledAtRef.current = Date.now();
          if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
        }}
        onTouchEnd={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[data-flag-action="true"]')) {
            lastTouchHandledAtRef.current = Date.now();
            return;
          }
          if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
          if (localTouchMovedRef.current || localLongPressTriggeredRef.current) {
            lastTouchHandledAtRef.current = Date.now();
            return;
          }
          const selection = typeof window !== 'undefined' ? window.getSelection()?.toString()?.trim() : '';
          if (selection) {
            lastTouchHandledAtRef.current = Date.now();
            return;
          }
          const changed = e.changedTouches[0];
          const diff = localTouchStartXRef.current - changed.clientX;
          if (diff > 55) {
            lastTouchHandledAtRef.current = Date.now();
            sounds.playMessageSent();
            onReplyTo(msg);
            return;
          }
          lastTouchHandledAtRef.current = Date.now();
          onDoubleTap(msg, e);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
          onOpenContextMenu(msg, e.clientX, e.clientY);
        }}
        className="flex-1 min-w-0 text-right cursor-pointer select-text"
        style={{ touchAction: 'pan-y' }}
        title="اضغط للإعجاب بـ ❤️ أو اضغط مطولاً للخيارات"
      >
        {msg.replyTo && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              onScrollToMessage(msg.replyTo?.id);
            }}
            className={`mb-0.5 pr-2 border-r-2 border-sky-500 text-[11px] font-bold cursor-pointer truncate ${
              isDarkRoomBg
                ? 'text-white/95 hover:text-white chat-text-outline-dark'
                : 'text-slate-900 hover:text-slate-950 chat-text-outline-light'
            }`}
            title="اضغط للانتقال إلى الرسالة الأصلية"
          >
            <span className={`font-black ${isDarkRoomBg ? 'text-sky-300' : 'text-sky-700'}`}>رد على {msg.replyTo.senderName}: </span>
            <span>{filterInappropriateText(msg.replyTo.content)}</span>
          </div>
        )}

        {/* Sender Name Strictly Level with Avatar + Message Content Inline Beside Name + Compact Flag Anchored Directly at Far-Left End */}
        <div className="min-h-[38px] flex items-end justify-between gap-1.5">
          <div className="flex-1 min-w-0 text-right leading-[1.45] self-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenUserProfile(msg, e);
              }}
              className="inline-flex items-center align-middle ml-1.5 text-[13px] cursor-pointer hover:underline max-w-[68%] shrink-0"
            >
              <span className={`${senderNameClass} truncate py-[1px]`}>{msg.senderName || 'عضو شات مصر'}</span>
            </button>

            {isPrivateMsg && (
              <span className="inline-flex items-center align-middle ml-1.5 gap-0.5 px-1.5 py-0.5 rounded bg-amber-100/95 text-amber-900 text-[10px] font-black border border-amber-300/80 [text-shadow:none]">
                همس خاص 🔒
              </span>
            )}

            {msg.type === 'image' && (msg.mediaUrl || msg.imageUrl) ? (
              <span className={`inline align-middle text-xs font-bold ${isDarkRoomBg ? 'text-white/90' : 'text-slate-700'}`}>
                أرسل صورة 🖼️
              </span>
            ) : msg.type === 'sticker' ? (
              <span className="inline-block text-xl sm:text-2xl leading-none align-middle">
                <InlineRichText text={msg.stickerEmoji || msg.content || '✨'} />
              </span>
            ) : msg.type === 'voice' ? (
              <span
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center align-middle gap-2 px-2.5 py-0.5 rounded-full bg-white/95 border border-sky-200/80 shadow-2xs"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePlayVoice(msg.id, msg.audioUrl || msg.voiceUrl, msg.audioDuration);
                  }}
                  className="p-1 rounded-full bg-[#1E96E8] text-white transition-transform active:scale-95"
                >
                  {playingVoiceId === msg.id ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>

                <span className="inline-flex items-center gap-0.5">
                  <span className={`w-0.5 h-2 rounded-full ${playingVoiceId === msg.id ? 'animate-soundwave-1 bg-[#1E96E8]' : 'bg-slate-400'}`}></span>
                  <span className={`w-0.5 h-3 rounded-full ${playingVoiceId === msg.id ? 'animate-soundwave-2 bg-[#1E96E8]' : 'bg-slate-400'}`}></span>
                  <span className={`w-0.5 h-2 rounded-full ${playingVoiceId === msg.id ? 'animate-soundwave-3 bg-[#1E96E8]' : 'bg-slate-400'}`}></span>
                  <span className={`w-0.5 h-2.5 rounded-full ${playingVoiceId === msg.id ? 'animate-soundwave-4 bg-[#1E96E8]' : 'bg-slate-400'}`}></span>
                </span>

                <span className="text-[10px] font-mono text-slate-700 font-bold [text-shadow:none]">
                  {msg.audioDuration ? `0:${msg.audioDuration < 10 ? '0' : ''}${msg.audioDuration}` : '0:05'}
                </span>
              </span>
            ) : (
              <span
                className={`inline align-middle text-[13.5px] sm:text-sm font-bold whitespace-pre-wrap break-words ${
                  isDarkRoomBg ? 'text-white chat-text-outline-dark' : 'text-slate-950 chat-text-outline-light'
                }`}
              >
                <InlineRichText text={filterInappropriateText(msg.content || msg.text || '')} />
              </span>
            )}
          </div>

          {/* Compact Report/Options Flag Anchored Directly at Far-Left End (Never Triggers Like) */}
          <div className="shrink-0 flex items-end self-end pb-0.5">
            <button
              type="button"
              data-flag-action="true"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onMouseUp={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
                lastTouchHandledAtRef.current = Date.now();
                const touch = e.changedTouches[0];
                const rect = e.currentTarget.getBoundingClientRect();
                onOpenContextMenu(
                  msg,
                  touch ? touch.clientX : rect.left + rect.width / 2,
                  touch ? touch.clientY : rect.top + rect.height / 2
                );
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (localLongPressRef.current) clearTimeout(localLongPressRef.current);
                const rect = e.currentTarget.getBoundingClientRect();
                onOpenContextMenu(
                  msg,
                  e.clientX || rect.left + rect.width / 2,
                  e.clientY || rect.top + rect.height / 2
                );
              }}
              className={`p-1.5 rounded-lg transition-colors shrink-0 cursor-pointer ${
                isDarkRoomBg
                  ? 'text-slate-200/85 hover:text-rose-400 hover:bg-white/10'
                  : 'text-slate-500 hover:text-rose-600 hover:bg-slate-200/70'
              }`}
              title="خيارات الرسالة / إبلاغ / تثبيت"
            >
              <Flag className="w-3 h-3 fill-current pointer-events-none" />
            </button>
          </div>
        </div>

        {msg.type === 'image' && (msg.mediaUrl || msg.imageUrl) && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative mt-1 max-w-[240px] sm:max-w-[280px] rounded-xl overflow-hidden border border-slate-200/80 shadow-sm bg-slate-100"
          >
            <BlurredChatImage
              src={msg.mediaUrl || msg.imageUrl || ''}
              alt="صورة مرسلة في الغرفة"
              autoReveal={false}
              uploadProgress={msg.uploadProgress}
              onOpenFull={(url) => onOpenLightbox(url)}
              className="max-h-56 w-full object-cover rounded-xl"
            />
          </div>
        )}

        {/* Compact Bottom Reactions & Actions Row */}
        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDoubleTap(msg, e);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (heartUsersList.length > 0) onOpenReactionUsers('❤️', heartUsersList);
            }}
            title={
              heartUsersList.length > 0
                ? `إعجاب بـ ❤️ (${heartUsersList.join('، ')})`
                : 'أعجب بالرسالة ❤️'
            }
            className={`px-1.5 py-0.5 rounded-lg text-[10.5px] font-black inline-flex items-center gap-1 transition-transform active:scale-90 hover:scale-105 cursor-pointer ${
              userLikedHeart
                ? isDarkRoomBg
                  ? 'bg-rose-500/25 text-rose-300'
                  : 'bg-rose-50 text-rose-600'
                : isDarkRoomBg
                ? 'text-slate-200/85 hover:text-rose-300'
                : 'text-slate-600 hover:text-rose-600'
            }`}
          >
            <Heart
              className={`w-3 h-3 transition-transform ${
                userLikedHeart ? 'fill-rose-500 text-rose-500 scale-110' : ''
              }`}
            />
            {heartCount > 0 && <span className="tabular-nums">{heartCount}</span>}
          </button>

          {otherReactions.map(([emoji, count]) => {
            const userReacted = msg.userReactions && msg.userReactions[currentUserId] === emoji;
            const usersList = msg.reactionUsers?.[emoji] || [];
            return (
              <button
                key={emoji}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMessageReaction(roomId, msg.id, emoji, currentUserId, currentUserName, msg);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (usersList.length > 0) onOpenReactionUsers(emoji, usersList);
                }}
                title={`تفاعل: ${usersList.join('، ') || emoji}`}
                className={`px-0.5 py-0 text-[10px] font-black flex items-center gap-0.5 bg-transparent border-0 transition-transform active:scale-90 hover:scale-110 cursor-pointer ${
                  userReacted
                    ? isDarkRoomBg
                      ? 'text-sky-300 chat-text-outline-dark scale-105'
                      : 'text-[#1E96E8] chat-text-outline-light scale-105'
                    : isDarkRoomBg
                    ? 'text-slate-100 chat-text-outline-dark'
                    : 'text-slate-900 chat-text-outline-light'
                }`}
              >
                <span className="text-[11px] leading-none">{emoji}</span>
                <span className="tabular-nums">{count}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onReplyTo(msg);
            }}
            className={`text-[10px] font-black flex items-center gap-0.5 cursor-pointer ${
              isDarkRoomBg
                ? 'text-slate-100 hover:text-sky-300 chat-text-outline-dark'
                : 'text-slate-800 hover:text-[#1E96E8] chat-text-outline-light'
            }`}
            title="رد على الرسالة"
          >
            <Reply className="w-2.5 h-2.5" />
            <span>رد</span>
          </button>

          {isModerator && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(msg);
              }}
              className={`text-[10px] font-black flex items-center gap-0.5 cursor-pointer ${
                isPinnedMsg
                  ? isDarkRoomBg ? 'text-amber-300 chat-text-outline-dark' : 'text-amber-800 chat-text-outline-light'
                  : isDarkRoomBg ? 'text-slate-100 hover:text-amber-300 chat-text-outline-dark' : 'text-slate-800 hover:text-amber-800 chat-text-outline-light'
              }`}
              title={isPinnedMsg ? 'إلغاء تثبيت هذه الرسالة' : 'تثبيت الرسالة في أعلى الغرفة'}
            >
              <Pin className="w-2.5 h-2.5" />
              <span>{isPinnedMsg ? 'مثبتة' : 'تثبيت'}</span>
            </button>
          )}

          <div dir="ltr" className="inline-flex items-center gap-0.5 text-[10px] shrink-0">
            <span
              className={`font-bold tabular-nums whitespace-nowrap ${
                isDarkRoomBg
                  ? 'text-slate-100/90 chat-text-outline-dark'
                  : 'text-slate-700 chat-text-outline-light'
              }`}
            >
              {formatCompactArabicDateTime(msg.createdAt || msg.timestamp || Date.now())}
            </span>

            {isMe && (
              <MessageStatusIcon
                status={msg.status}
                variant={isDarkRoomBg ? 'room-dark' : 'room-light'}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

export const RoomActiveView: React.FC<RoomActiveViewProps> = ({
  room,
  currentUser,
  messages,
  onBack,
  onSendMessage,
  onOpenGiftModal,
  onUpdateSpeakers,
  onUpdateRoomBackground,
  onUpdateRoomLock,
  onOpenUserProfile,
  onOpenPrivateChatWith,
  onOpenMessagesDrawer,
  unreadPrivateCount = 0,
  pendingFriendRequestsCount = 0,
  unreadNotificationsCount = 0,
  onOpenFriendRequests,
  onOpenNotifications,
  isDarkMode,
  onSendGiftToUser,
  onOpenOnlineUsers,
  onUpdateUser,
  onOpenWallet,
  onTriggerGiftCelebration,
  onLoadOlderMessages,
  hasMoreOlderMessages = false,
  isLoadingOlderMessages = false,
  onCloseRoom,
  onlineUsersList = [],
}) => {
  // Chat Wallpapers Modal State (Select & Purchase) + Image Upload & Lightbox
  const [isWallpapersModalOpen, setIsWallpapersModalOpen] = useState(false);
  const [wallpapersModalMode, setWallpapersModalMode] = useState<'personal' | 'room' | 'notifications'>('personal');
  const [notifBgPresetId, setNotifBgPresetId] = useState<string>(() =>
    readSavedNotificationBgPresetId(currentUser)
  );
  const [isHeaderToolsOpen, setIsHeaderToolsOpen] = useState(false);
  const headerToolsRef = useRef<HTMLDivElement>(null);
  const roomImageInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingRoomImage, setIsUploadingRoomImage] = useState(false);
  const [optimisticRoomImages, setOptimisticRoomImages] = useState<Message[]>([]);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);

  useEffect(() => {
    setNotifBgPresetId(readSavedNotificationBgPresetId(currentUser));
    if (hasSavedCustomNotificationBgPreset(currentUser)) return;
    const timer = setInterval(() => {
      if (!hasSavedCustomNotificationBgPreset(currentUser)) {
        setNotifBgPresetId(readSavedNotificationBgPresetId(currentUser));
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [currentUser.id, currentUser.notificationBgPreset]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleNotifBgUpdated = (e: Event) => {
      const nextId = (e as CustomEvent<{ presetId?: string }>).detail?.presetId;
      if (nextId) {
        setNotifBgPresetId(nextId);
      } else {
        setNotifBgPresetId(readSavedNotificationBgPresetId(currentUser));
      }
    };
    window.addEventListener('shatmasr:notif_bg_updated', handleNotifBgUpdated);
    return () => window.removeEventListener('shatmasr:notif_bg_updated', handleNotifBgUpdated);
  }, [currentUser]);

  const notifBgPreset = getNotificationBgPresetById(notifBgPresetId);

  useEffect(() => {
    if (!isHeaderToolsOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (headerToolsRef.current && !headerToolsRef.current.contains(e.target as Node)) {
        setIsHeaderToolsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isHeaderToolsOpen]);

  // Top Message Type Filter State & Message Search & Join Mute & Live Audio Stage & Optional Highlight
  const [messageFilter, setMessageFilter] = useState<'all' | 'messages' | 'images' | 'gifts'>('all');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightColor, setHighlightColor] = useState<HighlightPaletteKey | null>(null);
  const [muteJoinNotices, setMuteJoinNotices] = useState<boolean>(Boolean(currentUser.muteJoinNotices));
  const [welcomeBannerStage, setWelcomeBannerStage] = useState<'welcome' | 'notice' | null>('welcome');
  const [raisedHandUserIds, setRaisedHandUserIds] = useState<string[]>([]);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const isLiveAudioRoom = room.roomType === 'live_audio' || room.category === 'live_audio';
  const lastSentSpamRef = useRef<{ ts: number; recentTexts: string[] }>({ ts: 0, recentTexts: [] });
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [invitedUserIds, setInvitedUserIds] = useState<Record<string, boolean>>({});
  const [isCloseRoomConfirmOpen, setIsCloseRoomConfirmOpen] = useState(false);
  const [liveSpeakers, setLiveSpeakers] = useState<SpeakerSeat[]>(() =>
    room.speakers && room.speakers.length > 0
      ? room.speakers
      : Array.from({ length: 6 }, (_, i) => ({ seatId: i + 1, user: null, isMuted: false, isTalking: false, isVideo: false }))
  );
  const [speakingUserIds, setSpeakingUserIds] = useState<Record<string, boolean>>({});
  const liveLocalStreamRef = useRef<MediaStream | null>(null);
  const livePeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const liveAudioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const liveAudioCtxRef = useRef<AudioContext | null>(null);
  const liveAnalyserTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpeakingEmitRef = useRef<boolean>(false);

  useEffect(() => {
    setMuteJoinNotices(Boolean(currentUser.muteJoinNotices));
  }, [currentUser.muteJoinNotices]);

  useEffect(() => {
    if (room.speakers && room.speakers.length > 0) {
      setLiveSpeakers(room.speakers);
    }
  }, [room.id, room.speakers]);

  const stopLocalMicStageResources = useCallback(() => {
    if (liveAnalyserTimerRef.current) {
      clearInterval(liveAnalyserTimerRef.current);
      liveAnalyserTimerRef.current = null;
    }
    if (liveAudioCtxRef.current) {
      liveAudioCtxRef.current.close().catch(() => {});
      liveAudioCtxRef.current = null;
    }
    if (liveLocalStreamRef.current) {
      liveLocalStreamRef.current.getTracks().forEach((t) => t.stop());
      liveLocalStreamRef.current = null;
    }
    if (lastSpeakingEmitRef.current) {
      lastSpeakingEmitRef.current = false;
      realtimeSocket.sendLiveAudioSpeaking(room.id, currentUser.id, false);
    }
    setSpeakingUserIds((prev) => ({ ...prev, [currentUser.id]: false }));
  }, [room.id, currentUser.id]);

  const cleanupAllLiveAudioStage = useCallback(() => {
    stopLocalMicStageResources();
    livePeersRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {}
    });
    livePeersRef.current.clear();
    liveAudioElsRef.current.forEach((el) => {
      try {
        el.pause();
        el.srcObject = null;
      } catch {}
    });
    liveAudioElsRef.current.clear();
  }, [stopLocalMicStageResources]);

  const createLiveAudioPeer = useCallback(
    (peerId: string) => {
      const existing = livePeersRef.current.get(peerId);
      if (existing && existing.connectionState !== 'closed') return existing;
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      if (liveLocalStreamRef.current) {
        liveLocalStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, liveLocalStreamRef.current!);
        });
      }
      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          realtimeSocket.sendLiveAudioSignal(room.id, peerId, {
            kind: 'ice',
            fromUserId: currentUser.id,
            candidate: ev.candidate,
          });
        }
      };
      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0] || new MediaStream([ev.track]);
        let audioEl = liveAudioElsRef.current.get(peerId);
        if (!audioEl) {
          audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.setAttribute('playsinline', 'true');
          liveAudioElsRef.current.set(peerId, audioEl);
        }
        audioEl.srcObject = remoteStream;
        audioEl.play().catch(() => {});
      };
      livePeersRef.current.set(peerId, pc);
      return pc;
    },
    [room.id, currentUser.id]
  );

  // Subscribe to Live Audio Stage raised hands, speakers, speaking pulse, and WebRTC signaling
  useEffect(() => {
    if (!isLiveAudioRoom) return;
    const unsubHands = realtimeSocket.subscribeToLiveAudioStage(room.id, (ids) => {
      setRaisedHandUserIds(ids || []);
      setIsHandRaised((ids || []).includes(currentUser.id));
    });
    const unsubSpeakers = realtimeSocket.subscribeToLiveAudioSpeakers(room.id, (nextSpeakers) => {
      if (Array.isArray(nextSpeakers) && nextSpeakers.length > 0) {
        setLiveSpeakers(nextSpeakers);
      }
    });
    const unsubSpeaking = realtimeSocket.subscribeToLiveAudioSpeaking(room.id, ({ userId, speaking }) => {
      if (!userId) return;
      setSpeakingUserIds((prev) => ({ ...prev, [userId]: Boolean(speaking) }));
    });
    const unsubSignals = realtimeSocket.subscribeToLiveAudioSignal(room.id, async (signal) => {
      if (!signal || !signal.fromUserId || signal.fromUserId === currentUser.id) return;
      const fromId = signal.fromUserId as string;
      try {
        if (signal.kind === 'speaker-ready') {
          realtimeSocket.sendLiveAudioSignal(room.id, fromId, {
            kind: 'listener-hello',
            fromUserId: currentUser.id,
          });
        } else if (signal.kind === 'listener-hello' && liveLocalStreamRef.current) {
          const oldPc = livePeersRef.current.get(fromId);
          if (oldPc) {
            try { oldPc.close(); } catch {}
            livePeersRef.current.delete(fromId);
          }
          const pc = createLiveAudioPeer(fromId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          realtimeSocket.sendLiveAudioSignal(room.id, fromId, {
            kind: 'offer',
            fromUserId: currentUser.id,
            sdp: offer,
          });
        } else if (signal.kind === 'offer' && signal.sdp) {
          const pc = createLiveAudioPeer(fromId);
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          realtimeSocket.sendLiveAudioSignal(room.id, fromId, {
            kind: 'answer',
            fromUserId: currentUser.id,
            sdp: answer,
          });
        } else if (signal.kind === 'answer' && signal.sdp) {
          const pc = livePeersRef.current.get(fromId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          }
        } else if (signal.kind === 'ice' && signal.candidate) {
          const pc = livePeersRef.current.get(fromId);
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
          }
        }
      } catch {}
    });

    // Greet any active speakers already on stage so listeners receive their live audio
    (room.speakers || []).forEach((s) => {
      if (s.user?.id && s.user.id !== currentUser.id) {
        realtimeSocket.sendLiveAudioSignal(room.id, s.user.id, {
          kind: 'listener-hello',
          fromUserId: currentUser.id,
        });
      }
    });

    return () => {
      unsubHands();
      unsubSpeakers();
      unsubSpeaking();
      unsubSignals();
      cleanupAllLiveAudioStage();
    };
  }, [room.id, isLiveAudioRoom, currentUser.id, createLiveAudioPeer, cleanupAllLiveAudioStage]);

  const myLiveSeat = useMemo(
    () => liveSpeakers.find((s) => s.user?.id === currentUser.id) || null,
    [liveSpeakers, currentUser.id]
  );

  // Sync local mic mute state & release mic if removed from seat by moderator
  useEffect(() => {
    if (!isLiveAudioRoom) return;
    if (!myLiveSeat && liveLocalStreamRef.current) {
      stopLocalMicStageResources();
    } else if (myLiveSeat && liveLocalStreamRef.current) {
      liveLocalStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !myLiveSeat.isMuted;
      });
      if (myLiveSeat.isMuted && lastSpeakingEmitRef.current) {
        lastSpeakingEmitRef.current = false;
        realtimeSocket.sendLiveAudioSpeaking(room.id, currentUser.id, false);
        setSpeakingUserIds((prev) => ({ ...prev, [currentUser.id]: false }));
      }
    }
  }, [isLiveAudioRoom, myLiveSeat, room.id, currentUser.id, stopLocalMicStageResources]);

  const handleClaimSpeakerSeat = async (seatId: number) => {
    if (!isLiveAudioRoom) return;
    if (liveSpeakers.some((s) => s.user?.id === currentUser.id)) {
      toast.info('أنت متواجد بالفعل على مقعد التحدث 🎙️');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      liveLocalStreamRef.current = stream;

      // Real speaking volume detection via Web Audio AnalyserNode
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        liveAudioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        liveAnalyserTimerRef.current = setInterval(() => {
          if (!liveLocalStreamRef.current) return;
          const track = liveLocalStreamRef.current.getAudioTracks()[0];
          const isMutedTrack = !track || !track.enabled;
          let speakingNow = false;
          if (!isMutedTrack) {
            analyser.getByteFrequencyData(bins);
            const avg = bins.reduce((a, b) => a + b, 0) / Math.max(1, bins.length);
            speakingNow = avg > 14;
          }
          if (speakingNow !== lastSpeakingEmitRef.current) {
            lastSpeakingEmitRef.current = speakingNow;
            realtimeSocket.sendLiveAudioSpeaking(room.id, currentUser.id, speakingNow);
            setSpeakingUserIds((prev) => ({ ...prev, [currentUser.id]: speakingNow }));
          }
        }, 180);
      }

      const nextSpeakers = liveSpeakers.map((s) =>
        s.seatId === seatId
          ? { ...s, user: currentUser, isMuted: false }
          : s.user?.id === currentUser.id
          ? { ...s, user: null, isMuted: false }
          : s
      );
      setLiveSpeakers(nextSpeakers);
      onUpdateSpeakers(nextSpeakers);
      realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, nextSpeakers);
      if (isHandRaised) {
        setIsHandRaised(false);
        realtimeSocket.sendLiveAudioRaiseHand(room.id, currentUser.id, false);
      }
      realtimeSocket.sendLiveAudioSignal(room.id, undefined, {
        kind: 'speaker-ready',
        fromUserId: currentUser.id,
      });
      sounds.playMicToggle(true);
      toast.success('تم فتح المايك وصعودك للمنصة الصوتية 🎙️');
    } catch {
      toast.error('تعذر الوصول إلى الميكروفون — يرجى السماح بصلاحية الصوت أولاً 🎙️');
    }
  };

  const handleLeaveSpeakerSeat = () => {
    stopLocalMicStageResources();
    const nextSpeakers = liveSpeakers.map((s) =>
      s.user?.id === currentUser.id ? { ...s, user: null, isMuted: false } : s
    );
    setLiveSpeakers(nextSpeakers);
    onUpdateSpeakers(nextSpeakers);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, nextSpeakers);
    sounds.playMicToggle(false);
    toast.info('تم النزول من مقعد التحدث');
  };

  const handleToggleSpeakerMute = (seat: SpeakerSeat) => {
    const canToggle = seat.user?.id === currentUser.id || isModerator;
    if (!canToggle || !seat.user) return;
    const nextMuted = !seat.isMuted;
    const nextSpeakers = liveSpeakers.map((s) =>
      s.seatId === seat.seatId ? { ...s, isMuted: nextMuted } : s
    );
    setLiveSpeakers(nextSpeakers);
    onUpdateSpeakers(nextSpeakers);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, nextSpeakers);
    sounds.playMicToggle(!nextMuted);
  };

  const handleKickSpeakerFromSeat = (seat: SpeakerSeat) => {
    if (!isModerator || !seat.user) return;
    const nextSpeakers = liveSpeakers.map((s) =>
      s.seatId === seat.seatId ? { ...s, user: null, isMuted: false } : s
    );
    setLiveSpeakers(nextSpeakers);
    onUpdateSpeakers(nextSpeakers);
    realtimeSocket.sendLiveAudioSpeakersUpdate(room.id, nextSpeakers);
    toast.info(`تم إنزال ${seat.user.name} من مقعد المايك`);
  };

  // Cleanup active voice playback & recorder streams on unmount
  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((t) => t.stop());
        audioStreamRef.current = null;
      }
    };
  }, []);

  // Room local welcome banner (0ms -> 3000ms warning -> 6000ms clear)
  useEffect(() => {
    setWelcomeBannerStage('welcome');
    const switchToNoticeTimer = setTimeout(() => {
      setWelcomeBannerStage('notice');
    }, 3000);
    const hideBannerTimer = setTimeout(() => {
      setWelcomeBannerStage(null);
    }, 6000);
    return () => {
      clearTimeout(switchToNoticeTimer);
      clearTimeout(hideBannerTimer);
    };
  }, [room.id]);

  // Message Draft Persistence per room (Requirement 4)
  const draftStorageKey = `arab_chat_draft_${room.id}`;
  const [inputText, setInputText] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(`arab_chat_draft_${room.id}`) || '';
    }
    return '';
  });

  // Restore draft when switching rooms
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedDraft = localStorage.getItem(`arab_chat_draft_${room.id}`) || '';
      setInputText(savedDraft);
    }
  }, [room.id]);

  const replyStorageKey = `arab_chat_reply_${room.id}`;
  const [replyingTo, setReplyingTo] = useState<Message | null>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(`arab_chat_reply_${room.id}`);
      if (saved) {
        try { return JSON.parse(saved); } catch {}
      }
    }
    return null;
  });

  const updateReplyingTo = useCallback((msg: Message | null) => {
    setReplyingTo(msg);
    if (typeof window !== 'undefined') {
      if (msg) {
        localStorage.setItem(replyStorageKey, JSON.stringify(msg));
      } else {
        localStorage.removeItem(replyStorageKey);
      }
    }
  }, [replyStorageKey]);

  // Realtime Typing Indicator State (strictly for other users in the room)
  const [typingUsers, setTypingUsers] = useState<{ id: string; name: string }[]>([]);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingEmitRef = useRef<number>(0);

  useEffect(() => {
    setTypingUsers([]);
    const unsub = subscribeToRoomTyping(room.id, currentUser.id, (users) => {
      setTypingUsers((users || []).filter((u) => u.id && u.id !== currentUser.id));
    });
    return () => {
      unsub();
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      lastTypingEmitRef.current = 0;
      setRoomTyping(room.id, currentUser, false);
    };
  }, [room.id, currentUser.id]);

  const isUserBannedNow = Boolean(
    currentUser.isBanned ||
    (typeof currentUser.bannedUntil === 'number' && currentUser.bannedUntil > Date.now())
  );

  const handleInputChange = (val: string) => {
    setInputText(val);
    if (typeof window !== 'undefined') {
      if (val.trim()) {
        localStorage.setItem(draftStorageKey, val);
      } else {
        localStorage.removeItem(draftStorageKey);
      }
    }

    if (isUserBannedNow || currentUser.isMuted) return;

    // Trigger typing state (throttled >= 2000ms + 3s stop-typing debounce)
    if (val.trim().length > 0) {
      const now = Date.now();
      if (now - lastTypingEmitRef.current >= 2000) {
        lastTypingEmitRef.current = now;
        setRoomTyping(room.id, currentUser, true);
      }
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        lastTypingEmitRef.current = 0;
        setRoomTyping(room.id, currentUser, false);
      }, 3000);
    } else {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      lastTypingEmitRef.current = 0;
      setRoomTyping(room.id, currentUser, false);
    }
  };

  // Double-tap heart floating animations
  const [floatingHearts, setFloatingHearts] = useState<{ id: string; x: number; y: number }[]>([]);

  const handleMessageDoubleTap = useCallback((msg: Message, e: React.MouseEvent | React.TouchEvent) => {
    if ((e.target as HTMLElement | null)?.closest?.('[data-flag-action="true"]')) return;
    const alreadyLiked = msg.userReactions?.[currentUser.id] === '❤️';
    toggleMessageReaction(room.id, msg.id, '❤️', currentUser.id, currentUser.name, msg);

    if (!alreadyLiked) {
      sounds.playCoinsReward();
      contributeToSharedRoomMission('likes', currentUser.id, 1).catch(() => {});

      // Spawn floating heart
      let clientX = typeof window !== 'undefined' ? window.innerWidth / 2 : 180;
      let clientY = typeof window !== 'undefined' ? window.innerHeight / 2 : 300;
      if ('clientX' in e && (e.clientX || e.clientY)) {
        clientX = e.clientX;
        clientY = e.clientY;
      } else if ('changedTouches' in e && e.changedTouches[0]) {
        clientX = e.changedTouches[0].clientX;
        clientY = e.changedTouches[0].clientY;
      } else if ('touches' in e && e.touches[0]) {
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
      }

      const heartId = `heart_${Date.now()}_${Math.random()}`;
      setFloatingHearts(prev => [...prev, { id: heartId, x: clientX, y: clientY }]);
      setTimeout(() => {
        setFloatingHearts(prev => prev.filter(h => h.id !== heartId));
      }, 1000);
    }
  }, [room.id, currentUser.id, currentUser.name]);

  // Invite & Share Room Link
  const [inviteToastOpen, setInviteToastOpen] = useState(false);
  const handleInviteMembers = () => {
    sounds.playCoinsReward();
    navigator.clipboard?.writeText(window.location.origin + '?room=' + room.id);
    setInviteToastOpen(true);
    setTimeout(() => setInviteToastOpen(false), 3000);
  };

  const handleShareRoom = async () => {
    sounds.playCoinsReward();
    const shareUrl = `${window.location.origin}?room=${room.id}`;
    const shareData = {
      title: `شات مصر — ${room.title}`,
      text: `انضم إلينا الآن في ${room.title} على شات مصر 🌸`,
      url: shareUrl,
    };
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {
        // Fallback to clipboard if user cancels or platform rejects
      }
    }
    try {
      await navigator.clipboard?.writeText(shareUrl);
      setInviteToastOpen(true);
      setTimeout(() => setInviteToastOpen(false), 3000);
    } catch {
      toast.info(`رابط الغرفة: ${shareUrl}`);
    }
  };

  // Reaction Users Details Modal
  const [reactionUsersModal, setReactionUsersModal] = useState<{ emoji: string; users: string[] } | null>(null);

  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [tasbeehCount, setTasbeehCount] = useState(0);
  const [showTasbeeh, setShowTasbeeh] = useState(false);

  // WhatsApp-Style Emotes Picker State
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [activeEmojiTab, setActiveEmojiTab] = useState<'faces' | 'hearts' | 'fun' | 'flags'>('faces');
  const emojiPickerRef = useRef<HTMLDivElement>(null);

  // Arabic Music Library Modal State (100 Songs & Live FM)
  const [isMusicModalOpen, setIsMusicModalOpen] = useState(false);

  // In-Room Interactive Chat Games (Saraha & Would You Rather)
  const [isRoomGamesOpen, setIsRoomGamesOpen] = useState(false);
  const [activeRoomGameMode, setActiveRoomGameMode] = useState<ChatGameMode>('saraha');
  const [roomGameState, setRoomGameState] = useState<ChatGameSessionState | null>(null);
  const roomGameScopeId = `room_${room.id}`;
  useChatGameSubscription(roomGameScopeId, true, (nextState) => {
    setRoomGameState(nextState);
    if (nextState?.activeMode) {
      setActiveRoomGameMode(nextState.activeMode);
    }
  });

  // Message Context Menu & Long-Press Deletion
  const [activeContextMenu, setActiveContextMenu] = useState<{ msg: Message; x: number; y: number } | null>(null);
  const messageRefs = useRef<{ [msgId: string]: HTMLDivElement | null }>({});
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const handleDeleteMessage = async (msgId: string) => {
    sounds.playMessageSent();
    setActiveContextMenu(null);
    await deleteRoomMessage(room.id, msgId);
    toast.success('تم حذف الرسالة 🗑️');
  };

  const scrollToMessage = useCallback((msgId?: string) => {
    if (!msgId) return;
    const el = messageRefs.current[msgId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(msgId);
      setTimeout(() => setHighlightedMsgId(null), 2500);
    }
  }, []);

  // Private Room Join Requests State
  const [isJoinRequestsOpen, setIsJoinRequestsOpen] = useState(false);
  const [pendingJoinRequests, setPendingJoinRequests] = useState<RoomJoinRequest[]>([]);

  // Real Audio MediaRecorder references
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Moderator, Pin & Custom Room Background state
  const isStrictOwner = isUserAdminOrOwner(currentUser);
  const isModerator =
    isStrictOwner ||
    room.ownerId === currentUser.id ||
    room.hostId === currentUser.id ||
    room.moderators?.includes(currentUser.id) ||
    currentUser.role === 'owner' ||
    currentUser.role === 'admin' ||
    currentUser.role === 'super_admin';
  const [isModeratorPanelOpen, setIsModeratorPanelOpen] = useState(false);
  const [liveRoomBackgroundTheme, setLiveRoomBackgroundTheme] = useState<string>(() => {
    if (room.backgroundTheme && room.backgroundTheme !== 'default') {
      return room.backgroundTheme;
    }
    try {
      const savedLocal = localStorage.getItem(`shat_masr_room_local_bg_${room.id}`);
      if (savedLocal) return savedLocal;
    } catch {}
    return 'default';
  });
  const [liveIsLocked, setLiveIsLocked] = useState<boolean>(Boolean(room.isLocked));
  const [newPinText, setNewPinText] = useState('');
  const [pinnedMessage, setPinnedMessage] = useState<PinnedRoomMessage | null>(
    room.pinnedMessage || (room.pinnedAnnouncement ? { id: 'ann_1', senderName: 'المشرف', content: room.pinnedAnnouncement } : null)
  );
  const [bannedUserIds, setBannedUserIds] = useState<string[]>(room.bannedUserIds || []);
  const [dismissedSystemMsgIds, setDismissedSystemMsgIds] = useState<string[]>([]);
  const scheduledSystemDismissRef = useRef<Set<string>>(new Set());
  const systemDismissTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const [dismissedJoinMsgIds, setDismissedJoinMsgIds] = useState<string[]>([]);
  const scheduledJoinDismissRef = useRef<Set<string>>(new Set());
  const joinDismissTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Clean up all system_welcome and join dismiss timers on room change or unmount
  useEffect(() => {
    scheduledSystemDismissRef.current.clear();
    scheduledJoinDismissRef.current.clear();
    setDismissedJoinMsgIds([]);
    return () => {
      systemDismissTimersRef.current.forEach((timer) => clearTimeout(timer));
      systemDismissTimersRef.current.clear();
      joinDismissTimersRef.current.forEach((timer) => clearTimeout(timer));
      joinDismissTimersRef.current.clear();
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((t) => t.stop());
        audioStreamRef.current = null;
      }
    };
  }, [room.id]);

  // Automatically dismiss system_welcome / bot banners (2000ms for entering user welcome, 5000ms for others)
  useEffect(() => {
    messages.forEach((m) => {
      if (m.type === 'system_welcome' && m.id && !scheduledSystemDismissRef.current.has(m.id)) {
        scheduledSystemDismissRef.current.add(m.id);
        const ttlMs = m.senderId === 'system_bot' || m.senderId === currentUser.id ? 2000 : 5000;
        const ageMs = typeof m.createdAt === 'number' ? Date.now() - m.createdAt : 0;
        if (ageMs >= ttlMs) {
          setDismissedSystemMsgIds((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
        } else {
          const delay = Math.max(200, ttlMs - Math.max(0, ageMs));
          const t = setTimeout(() => {
            systemDismissTimersRef.current.delete(m.id);
            setDismissedSystemMsgIds((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
          }, delay);
          systemDismissTimersRef.current.set(m.id, t);
        }
      }
    });
  }, [messages, currentUser.id]);

  // Keep join bubbles visible for 20s from arrival so everyone in the room sees the entry notice reliably
  useEffect(() => {
    messages.forEach((m) => {
      if (m.type === 'join' && m.id && !scheduledJoinDismissRef.current.has(m.id)) {
        scheduledJoinDismissRef.current.add(m.id);
        const msgTs =
          typeof m.timestamp === 'number'
            ? m.timestamp
            : typeof m.createdAt === 'number'
            ? m.createdAt
            : Date.now();
        const ageMs = Date.now() - msgTs;
        if (ageMs >= 60000) {
          setDismissedJoinMsgIds((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
        } else {
          const remainingMs = Math.max(4000, 20000 - Math.max(0, ageMs));
          const t = setTimeout(() => {
            joinDismissTimersRef.current.delete(m.id);
            setDismissedJoinMsgIds((prev) => (prev.includes(m.id) ? prev : [...prev, m.id]));
          }, remainingMs);
          joinDismissTimersRef.current.set(m.id, t);
        }
      }
    });
  }, [messages]);

  // Subscribe to real-time pinned message, lock status & custom background updates for ALL occupants in this room
  useEffect(() => {
    setPinnedMessage(
      room.pinnedMessage || (room.pinnedAnnouncement ? { id: 'ann_1', senderName: 'المشرف', content: room.pinnedAnnouncement } : null)
    );
    const unsubPinned = subscribeToRoomPinnedMessage(room.id, (remotePin) => {
      setPinnedMessage(remotePin);
    });

    setLiveRoomBackgroundTheme(room.backgroundTheme || 'default');
    const unsubBg = subscribeToRoomBackgroundTheme(room.id, (remoteTheme) => {
      setLiveRoomBackgroundTheme(remoteTheme || 'default');
    });

    setLiveIsLocked(Boolean(room.isLocked));
    const unsubLock = subscribeToRoomLockState(room.id, (remoteLocked) => {
      setLiveIsLocked(Boolean(remoteLocked));
    });

    setTrueRoomPublicMsgCount(null);
    const unsubRoomPublicCount = subscribeToRoomPublicMessageCount(room.id, (count) => {
      setTrueRoomPublicMsgCount(count);
    });

    return () => {
      unsubPinned();
      unsubBg();
      unsubLock();
      unsubRoomPublicCount();
    };
  }, [room.id]);

  useEffect(() => {
    if (room.backgroundTheme && room.backgroundTheme !== liveRoomBackgroundTheme) {
      setLiveRoomBackgroundTheme(room.backgroundTheme);
    }
  }, [room.backgroundTheme]);

  useEffect(() => {
    if (typeof room.isLocked === 'boolean' && room.isLocked !== liveIsLocked) {
      setLiveIsLocked(room.isLocked);
    }
  }, [room.isLocked]);

  // Scroll container & smart auto-scroll refs
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const hasInitialScrolledRef = useRef<boolean>(false);
  const loadingOlderGuardRef = useRef<boolean>(false);
  const [showScrollDownBtn, setShowScrollDownBtn] = useState<boolean>(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState<number>(0);

  useEffect(() => {
    hasInitialScrolledRef.current = false;
    isNearBottomRef.current = true;
    setShowScrollDownBtn(false);
    setUnreadBelowCount(0);
  }, [room.id]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const handleViewportResize = () => {
      if (isNearBottomRef.current) {
        requestAnimationFrame(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
        });
      }
    };
    window.visualViewport.addEventListener('resize', handleViewportResize);
    return () => {
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
    };
  }, [room.id]);

  // Sequential 1-by-1 Privileged-Rank Room Join System Notice (~4.5 seconds per user, clickable for 3 quick actions)
  const [activeJoinNotice, setActiveJoinNotice] = useState<{
    id: string;
    userId: string;
    name: string;
    avatar: string;
    role?: User['role'] | string;
    vipBadge?: string;
  } | null>(null);
  const activeJoinNoticeRef = useRef<{
    id: string;
    userId: string;
    name: string;
    avatar: string;
    role?: User['role'] | string;
    vipBadge?: string;
  } | null>(null);
  activeJoinNoticeRef.current = activeJoinNotice;
  const [isJoinActionMenuOpen, setIsJoinActionMenuOpen] = useState(false);
  const joinNoticeQueueRef = useRef<{
    id: string;
    userId: string;
    name: string;
    avatar: string;
    role?: User['role'] | string;
    vipBadge?: string;
  }[]>([]);
  const processedJoinIdsRef = useRef<Set<string>>(new Set());
  const joinNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const advanceJoinQueue = () => {
    if (joinNoticeTimerRef.current) {
      clearTimeout(joinNoticeTimerRef.current);
      joinNoticeTimerRef.current = null;
    }
    setIsJoinActionMenuOpen(false);
    const next = joinNoticeQueueRef.current.shift() || null;
    activeJoinNoticeRef.current = next;
    setActiveJoinNotice(next);
    if (next) {
      const nextMeta = getRankDisplayMeta(next.role, next.vipBadge);
      const durationMs = nextMeta.isLeadership ? 5000 : nextMeta.isPrivileged ? 4200 : 3000;
      joinNoticeTimerRef.current = setTimeout(() => {
        advanceJoinQueue();
      }, durationMs);
    }
  };

  useEffect(() => {
    joinNoticeQueueRef.current = [];
    setActiveJoinNotice(null);
    setIsJoinActionMenuOpen(false);
    if (joinNoticeTimerRef.current) {
      clearTimeout(joinNoticeTimerRef.current);
      joinNoticeTimerRef.current = null;
    }
    return () => {
      if (joinNoticeTimerRef.current) {
        clearTimeout(joinNoticeTimerRef.current);
        joinNoticeTimerRef.current = null;
      }
    };
  }, [room.id]);

  // Clear queue if user mutes join notices
  useEffect(() => {
    if (muteJoinNotices) {
      joinNoticeQueueRef.current = [];
      setActiveJoinNotice(null);
      if (joinNoticeTimerRef.current) {
        clearTimeout(joinNoticeTimerRef.current);
        joinNoticeTimerRef.current = null;
      }
    }
  }, [muteJoinNotices]);

  // Smart Gift Wallet Reminder Toast (< 50% of gift cost)
  const triggerSmartGiftWalletReminder = (giftCost: number, giftName?: string) => {
    if (isUserAdminOrOwner(currentUser)) return;
    if (currentUser.coins < giftCost / 2) {
      toast.info(
        giftName
          ? `رصيدك (${currentUser.coins.toLocaleString()} 🪙) أقل من نصف تكلفة "${giftName}"`
          : `تذكير لطيف: رصيدك (${currentUser.coins.toLocaleString()} 🪙) أقل من نصف تكلفة الهدية`,
        {
          id: 'smart_gift_wallet_reminder',
          duration: 4500,
          description: 'توجّه إلى المحفظة لشحن الكوينز وإرسال هديتك بكل سهولة!',
          action: onOpenWallet
            ? {
                label: 'شحن الكوينز 🪙',
                onClick: () => onOpenWallet(),
              }
            : undefined,
        }
      );
    }
  };

  const handleOpenGiftWithReminder = () => {
    const minGiftCost = LUXURY_GIFTS[0]?.cost || 50;
    triggerSmartGiftWalletReminder(minGiftCost);
    onOpenGiftModal();
  };

  useEffect(() => {
    const handleGiftAttempt = (e: Event) => {
      const detail = (e as CustomEvent<{ cost?: number; name?: string }>).detail;
      if (detail && typeof detail.cost === 'number') {
        triggerSmartGiftWalletReminder(detail.cost, detail.name);
      }
    };
    window.addEventListener('shatmasr:gift_attempt', handleGiftAttempt);
    return () => window.removeEventListener('shatmasr:gift_attempt', handleGiftAttempt);
  }, [currentUser.coins, currentUser.role, onOpenWallet]);

  // Subscribe to public room entry events for OTHER room occupants (rank-graded for VIP/Admins, plain notice for regular members)
  useEffect(() => {
    if (muteJoinNotices) return;
    const unsubRoomJoin = realtimeSocket.subscribeToRoomUserJoined(room.id, (joinedUser, eventId) => {
      if (!joinedUser?.id || !joinedUser?.name || joinedUser.id === currentUser.id) return;
      const dedupKey = eventId || `${room.id}_${joinedUser.id}_${Math.floor(Date.now() / 5000)}`;
      if (processedJoinIdsRef.current.has(dedupKey)) return;
      processedJoinIdsRef.current.add(dedupKey);
      if (processedJoinIdsRef.current.size > 200) {
        const oldest = processedJoinIdsRef.current.values().next().value;
        if (oldest) processedJoinIdsRef.current.delete(oldest);
      }

      joinNoticeQueueRef.current.push({
        id: dedupKey,
        userId: joinedUser.id,
        name: joinedUser.name,
        avatar: joinedUser.avatar || '',
        role: joinedUser.role,
        vipBadge: joinedUser.vipBadge,
      });

      if (!joinNoticeTimerRef.current && !activeJoinNoticeRef.current) {
        advanceJoinQueue();
      }
    });
    return () => {
      unsubRoomJoin();
    };
  }, [room.id, room.title, muteJoinNotices, currentUser.id]);

  // Close emoji picker on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target as Node)) {
        setIsEmojiPickerOpen(false);
      }
    };
    if (isEmojiPickerOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isEmojiPickerOpen]);

  const [trueRoomPublicMsgCount, setTrueRoomPublicMsgCount] = useState<number | null>(null);

  // Deduplicate messages by ID and content fingerprint + merge optimistic room image previews
  const uniqueMessages = React.useMemo(() => {
    const seen = new Set<string>();
    const combined = [...messages, ...optimisticRoomImages];
    return combined.filter((msg) => {
      const key = msg.id || `${msg.senderId}_${msg.content}_${Math.floor((msg.timestamp || 0) / 3000)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [messages, optimisticRoomImages]);

  const activeRoomPublicMsgCount = React.useMemo(() => {
    const loadedPublicCount =
      uniqueMessages.filter(
        (m) => m.type !== 'system_welcome' && m.type !== 'join' && !m.id?.startsWith('room_img_')
      ).length + optimisticRoomImages.length;
    if (trueRoomPublicMsgCount !== null) {
      return Math.max(trueRoomPublicMsgCount + optimisticRoomImages.length, loadedPublicCount);
    }
    return loadedPublicCount;
  }, [trueRoomPublicMsgCount, uniqueMessages, optimisticRoomImages.length]);

  // Filter messages by type (All, Text only, Images only, Gifts only) + Search query
  const displayedMessages = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return uniqueMessages.filter((msg) => {
      if (messageFilter === 'messages' && !(msg.type === 'text' || (!msg.type && !msg.imageUrl && !msg.gift))) {
        return false;
      }
      if (messageFilter === 'images' && !(!!msg.imageUrl || msg.type === 'image')) {
        return false;
      }
      if (messageFilter === 'gifts' && !(msg.type === 'gift' || !!msg.gift)) {
        return false;
      }
      if (q) {
        const hay = `${msg.content || ''} ${msg.text || ''} ${msg.senderName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [uniqueMessages, messageFilter, searchQuery]);

  const triggerLoadOlderMessages = useCallback(async () => {
    if (!onLoadOlderMessages || loadingOlderGuardRef.current || isLoadingOlderMessages || !hasMoreOlderMessages) return;
    const container = messagesScrollRef.current;
    const prevHeight = container?.scrollHeight || 0;
    const prevTop = container?.scrollTop || 0;
    loadingOlderGuardRef.current = true;
    try {
      const added = await onLoadOlderMessages();
      if (added > 0 && container) {
        requestAnimationFrame(() => {
          const el = messagesScrollRef.current;
          if (!el) return;
          const diff = el.scrollHeight - prevHeight;
          if (diff > 0) {
            el.scrollTop = prevTop + diff;
          }
        });
      }
    } finally {
      loadingOlderGuardRef.current = false;
    }
  }, [onLoadOlderMessages, isLoadingOlderMessages, hasMoreOlderMessages]);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 100;
    isNearBottomRef.current = nearBottom;
    setShowScrollDownBtn(!nearBottom);
    if (nearBottom) {
      setUnreadBelowCount(0);
    }
    if (el.scrollTop < 48 && hasMoreOlderMessages && !isLoadingOlderMessages && onLoadOlderMessages) {
      triggerLoadOlderMessages();
    }
  }, [hasMoreOlderMessages, isLoadingOlderMessages, onLoadOlderMessages, triggerLoadOlderMessages]);

  // Smart auto-scroll to bottom & sound + vibration notification on new incoming messages + mark incoming private messages as read
  const prevMessagesCountRef = useRef(0);
  const prevLastMsgIdRef = useRef<string | null>(null);
  useEffect(() => {
    const countIncreased = uniqueMessages.length > prevMessagesCountRef.current;
    const latestMsg = uniqueMessages[uniqueMessages.length - 1];
    const latestId = latestMsg?.id || null;
    const isNewTailMessage = Boolean(latestId && latestId !== prevLastMsgIdRef.current);

    let incomingTailCount = 0;
    if (isNewTailMessage && prevLastMsgIdRef.current) {
      const prevIdx = uniqueMessages.findIndex((m) => m.id === prevLastMsgIdRef.current);
      if (prevIdx >= 0 && prevIdx < uniqueMessages.length - 1) {
        incomingTailCount = uniqueMessages
          .slice(prevIdx + 1)
          .filter(
            (m) =>
              m.senderId !== currentUser.id &&
              m.type !== 'system_welcome' &&
              m.type !== 'join'
          ).length;
      } else if (countIncreased) {
        incomingTailCount = 1;
      }
    }

    if (countIncreased && isNewTailMessage && latestMsg) {
      const isFreshMessage =
        prevMessagesCountRef.current > 0 ||
        (typeof latestMsg.timestamp === 'number' && Date.now() - latestMsg.timestamp < 15000);

      if (latestMsg.senderId !== currentUser.id && isFreshMessage) {
        if (!isNearBottomRef.current && incomingTailCount > 0) {
          setUnreadBelowCount((prev) => prev + incomingTailCount);
        }
        setTypingUsers((prev) =>
          prev.some((u) => u.id === latestMsg.senderId)
            ? prev.filter((u) => u.id !== latestMsg.senderId)
            : prev
        );
        if (latestMsg.type !== 'system_welcome' && latestMsg.type !== 'join' && latestMsg.senderId !== 'system_bot') {
          sounds.playMessageReceived();
        }
        const isIncomingPrivate = latestMsg.type === 'private' || Boolean(latestMsg.isPrivate);
        const isIncomingGift =
          latestMsg.type === 'gift' ||
          Boolean(latestMsg.gift) ||
          (typeof latestMsg.content === 'string' &&
            (latestMsg.content.includes('🎁') || latestMsg.content.includes('هدية')));

        if (
          (isIncomingPrivate || isIncomingGift) &&
          typeof navigator !== 'undefined' &&
          typeof navigator.vibrate === 'function'
        ) {
          try {
            navigator.vibrate(isIncomingGift ? [100, 50, 100] : [80, 40, 80]);
          } catch {}
        }
      }
    }

    if (!hasInitialScrolledRef.current && uniqueMessages.length > 0) {
      hasInitialScrolledRef.current = true;
      isNearBottomRef.current = true;
      setUnreadBelowCount(0);
      requestAnimationFrame(() => {
        const el = messagesScrollRef.current;
        if (el) {
          el.scrollTop = el.scrollHeight;
        }
      });
    } else if (isNewTailMessage && (isNearBottomRef.current || latestMsg?.senderId === currentUser.id)) {
      setUnreadBelowCount(0);
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    }

    prevMessagesCountRef.current = uniqueMessages.length;
    prevLastMsgIdRef.current = latestId;

    // Update Firestore/RTDB status -> 'read' for private messages viewed by the recipient
    const hasUnreadPrivate = uniqueMessages.some(
      m =>
        (m.isPrivate || m.type === 'private') &&
        m.senderId !== currentUser.id &&
        (!m.recipientId || m.recipientId === currentUser.id) &&
        m.status !== 'read'
    );
    if (hasUnreadPrivate) {
      markRoomPrivateMessagesAsRead(room.id, currentUser.id, uniqueMessages);
    }
  }, [uniqueMessages, currentUser.id, room.id]);

  // Subscribe to room join requests if private & host
  useEffect(() => {
    if (!room.isPrivate) return;
    const unsub = subscribeToRoomJoinRequests(room.id, (reqs) => {
      setPendingJoinRequests(reqs);
    });
    return () => unsub();
  }, [room.id, room.isPrivate]);

  // Voice recording timer (auto-stops at 60 seconds)
  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    if (isRecordingVoice) {
      timer = setInterval(() => {
        setRecordingSeconds(prev => {
          const next = prev + 1;
          if (next >= 60) {
            toast.info('وصل التسجيل للحد الأقصى (60 ثانية) وتم إيقافه');
            handleStopVoiceRecordAndSend();
          }
          return next;
        });
      }, 1000);
    } else {
      setRecordingSeconds(0);
    }
    return () => clearInterval(timer);
  }, [isRecordingVoice]);

  // Send Text Message (2s anti-spam throttle + offline queue + smart @مساعد reply)
  const handleSendText = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isUserBannedNow) {
      toast.error('حسابك محظور ولا يمكنك إرسال رسائل 🚫');
      return;
    }
    if (currentUser.isMuted) {
      toast.warning('أنت مكتوم حالياً بواسطة الإدارة 🔇');
      return;
    }
    const text = inputText.trim();
    if (!text) return;

    if (text === '/صراحة' || text === 'لعبة الصراحة') {
      setActiveRoomGameMode('saraha');
      setIsRoomGamesOpen(true);
    } else if (text === '/لو خيروك' || text === 'لعبة لو خيروك') {
      setActiveRoomGameMode('would_you_rather');
      setIsRoomGamesOpen(true);
    }

    const now = Date.now();
    if (now - lastSentSpamRef.current.ts < 1000) {
      toast.warning('يرجى الانتظار ثانية واحدة بين كل رسالة وأخرى ⏳');
      return;
    }
    const prevRecent = lastSentSpamRef.current.recentTexts;
    if (prevRecent.length >= 4 && prevRecent.slice(-4).every((t) => t === text)) {
      toast.warning('لا يمكن إرسال نفس الرسالة 5 مرات متتالية 🚫');
      return;
    }
    lastSentSpamRef.current = {
      ts: now,
      recentTexts: [...prevRecent, text].slice(-4),
    };

    const tempId = `room_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const msgPayload: Partial<Message> = {
      id: tempId,
      tempId,
      clientId: tempId,
      roomId: room.id,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      badges: currentUser.badges || ['عضو نشط'],
      type: 'text',
      content: text,
      text: text,
      isHighlighted: highlightColor ? true : undefined,
      highlightColor: highlightColor || undefined,
      replyTo: replyingTo ? {
        id: replyingTo.id,
        senderName: replyingTo.senderName,
        content: replyingTo.content || replyingTo.text || '',
        type: replyingTo.type
      } : undefined,
      createdAt: now,
      timestamp: now,
      status: navigator.onLine === false ? 'pending_offline' : 'sent'
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      offlineQueue.enqueue({
        id: tempId,
        targetType: 'room',
        targetId: room.id,
        message: { ...(msgPayload as Message), id: tempId, tempId, roomId: room.id, status: 'pending_offline' },
        queuedAt: now,
      });
      toast.info('انقطع الاتصال — تم حفظ الرسالة وسيتم إرسالها تلقائياً عند العودة ⏳');
    } else {
      onSendMessage(msgPayload);
      const assistantReply = buildSmartAssistantReply(text, currentUser.name);
      if (assistantReply) {
        setTimeout(() => {
          onSendMessage({
            roomId: room.id,
            senderId: 'system_bot',
            senderName: 'المساعد الذكي 🤖',
            senderAvatar: currentUser.avatar,
            senderRole: 'admin',
            senderVipBadge: 'مساعد الغرفة',
            type: 'text',
            content: assistantReply,
            text: assistantReply,
            timestamp: Date.now(),
            status: 'delivered',
          });
        }, 350);
      }
    }

    setInputText('');
    setHighlightColor(null);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(draftStorageKey);
    }
    updateReplyingTo(null);
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    lastTypingEmitRef.current = 0;
    setRoomTyping(room.id, currentUser, false);
    setIsEmojiPickerOpen(false);
  };

  // Unrestricted Room Image Upload Handler (compressed <= 800px & < 300KB)
  const handleRoomImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (isUserBannedNow || currentUser.isMuted) {
      toast.warning('غير مسموح بإرسال صور أثناء الكتم أو الحظر');
      return;
    }
    const modCheck = await validateChatImageFile(file);
    if (!modCheck.allowed) {
      toast.error(modCheck.reason || 'تم حظر هذه الصورة لمخالفتها سياسة المحتوى اللائق 🚫');
      return;
    }

    setIsUploadingRoomImage(true);
    const now = Date.now();
    const tempId = `room_img_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const previewUrl = URL.createObjectURL(file);
    const optimisticImgMsg: Message = {
      id: tempId,
      tempId,
      clientId: tempId,
      roomId: room.id,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      badges: currentUser.badges || ['عضو نشط'],
      type: 'image',
      mediaUrl: previewUrl,
      imageUrl: previewUrl,
      mediaType: 'image',
      content: '🖼️ صورة مرفقة',
      text: '🖼️ صورة مرفقة',
      uploadProgress: 12,
      replyTo: replyingTo ? {
        id: replyingTo.id,
        senderName: replyingTo.senderName,
        content: replyingTo.content || replyingTo.text || '',
        type: replyingTo.type
      } : undefined,
      createdAt: now,
      timestamp: now,
      status: 'sent',
    };
    isNearBottomRef.current = true;
    setOptimisticRoomImages((prev) => [...prev, optimisticImgMsg]);

    try {
      const { blob } = await compressImageFileToBlob(file, {
        maxWidth: 800,
        maxBytes: 295 * 1024,
      });
      setOptimisticRoomImages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, uploadProgress: 32 } : m))
      );
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'room_photo';
      const uploadFile = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
      const { url } = await uploadPrivateChatMedia(uploadFile, `room_${room.id}`, (pct) => {
        const scaled = Math.min(98, Math.max(32, 32 + Math.round(pct * 0.66)));
        setOptimisticRoomImages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, uploadProgress: scaled } : m))
        );
      });
      sounds.playMessageSent();
      setOptimisticRoomImages((prev) => prev.filter((m) => m.id !== tempId));
      onSendMessage({
        id: tempId,
        tempId,
        clientId: tempId,
        roomId: room.id,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        senderVipBadge: currentUser.vipBadge,
        badges: currentUser.badges || ['عضو نشط'],
        type: 'image',
        mediaUrl: url,
        imageUrl: url,
        mediaType: 'image',
        content: '🖼️ صورة مرفقة',
        text: '🖼️ صورة مرفقة',
        replyTo: replyingTo ? {
          id: replyingTo.id,
          senderName: replyingTo.senderName,
          content: replyingTo.content || replyingTo.text || '',
          type: replyingTo.type
        } : undefined,
        createdAt: now,
        timestamp: now,
        status: navigator.onLine === false ? 'pending_offline' : 'sent',
      });
      updateReplyingTo(null);
      setTimeout(() => {
        try { URL.revokeObjectURL(previewUrl); } catch {}
      }, 1200);
      toast.success('تم إرسال الصورة في الغرفة بنجاح 🖼️');
    } catch (err: any) {
      setOptimisticRoomImages((prev) => prev.filter((m) => m.id !== tempId));
      try { URL.revokeObjectURL(previewUrl); } catch {}
      toast.error(err?.message || 'تعذر رفع الصورة، حاول مرة أخرى');
    } finally {
      setIsUploadingRoomImage(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const el = inputRef.current;
    if (el && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const nextVal = inputText.slice(0, start) + emoji + inputText.slice(end);
      handleInputChange(nextVal);
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + emoji.length;
        el.setSelectionRange(pos, pos);
      });
    } else {
      handleInputChange(inputText + emoji);
      inputRef.current?.focus();
    }
  };

  // Instant Welcoming Phrase Sender (الجمل الترحيبية)
  const handleSendWelcomePhrase = (phrase: string) => {
    if (isUserBannedNow || currentUser.isMuted) return;
    sounds.playMessageSent();
    const now = Date.now();
    const tempId = `room_phr_${now}_${Math.random().toString(36).slice(2, 7)}`;
    onSendMessage({
      id: tempId,
      tempId,
      clientId: tempId,
      roomId: room.id,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      badges: currentUser.badges || ['عضو نشط'],
      type: 'text',
      content: phrase,
      text: phrase,
      replyTo: replyingTo ? {
        id: replyingTo.id,
        senderName: replyingTo.senderName,
        content: replyingTo.content || replyingTo.text || '',
        type: replyingTo.type
      } : undefined,
      createdAt: now,
      timestamp: now,
      status: navigator.onLine === false ? 'pending_offline' : 'sent'
    });
    updateReplyingTo(null);
    setRoomTyping(room.id, currentUser, false);
  };

  // Toggle audio play
  const togglePlayVoice = useCallback((msgId: string, audioUrl?: string, duration?: number) => {
    if (playingVoiceId === msgId) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      setPlayingVoiceId(null);
      return;
    }

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }

    if (audioUrl) {
      const audio = new Audio(audioUrl);
      audioPlayerRef.current = audio;
      setPlayingVoiceId(msgId);
      audio.play().catch(e => {
        console.warn("Audio playback error:", e);
        sounds.playMessageReceived();
      });
      audio.onended = () => {
        setPlayingVoiceId(null);
        audioPlayerRef.current = null;
      };
    } else {
      sounds.playMessageReceived();
      setPlayingVoiceId(msgId);
      setTimeout(() => setPlayingVoiceId(null), (duration || 3) * 1000);
    }
  }, [playingVoiceId]);

  // Start voice record with cross-browser MIME detection (iOS Safari + Android Chrome)
  const handleStartVoiceRecord = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;

      let options: MediaRecorderOptions = {};
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          options = { mimeType: 'audio/webm;codecs=opus' };
        } else if (MediaRecorder.isTypeSupported('audio/webm')) {
          options = { mimeType: 'audio/webm' };
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          options = { mimeType: 'audio/mp4' };
        }
      }

      const mediaRecorder = options.mimeType ? new MediaRecorder(stream, options) : new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start();
      sounds.playMicToggle(true);
      setIsRecordingVoice(true);
    } catch (err: any) {
      console.warn('Mic access notice:', err);
      setIsRecordingVoice(false);
      setRecordingSeconds(0);
      toast.error('تعذر تشغيل الميكروفون — يرجى السماح بصلاحية المايك من إعدادات المتصفح 🎙️');
    }
  };

  // Stop voice record & send
  const handleStopVoiceRecordAndSend = () => {
    const recorder = mediaRecorderRef.current;
    const duration = recordingSeconds || 3;

    if (!recorder || recorder.state === 'inactive') {
      sounds.playMessageSent();
      onSendMessage({
        roomId: room.id,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        senderVipBadge: currentUser.vipBadge,
        badges: currentUser.badges || ['عضو نشط'],
        type: 'voice',
        content: `🎤 رسالة صوتية (0:${duration < 10 ? '0' : ''}${duration})`,
        audioDuration: duration,
        timestamp: Date.now(),
        status: navigator.onLine === false ? 'pending_offline' : 'sent'
      });
      setIsRecordingVoice(false);
      setRecordingSeconds(0);
      return;
    }

    recorder.onstop = () => {
      const recordedType = recorder.mimeType || 'audio/webm';
      const audioBlob = new Blob(audioChunksRef.current, { type: recordedType });
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach(t => t.stop());
        audioStreamRef.current = null;
      }

      if (audioBlob.size > 2 * 1024 * 1024) {
        toast.error('حجم التسجيل الصوتي يتجاوز الحد الأقصى (2 ميجابايت)');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const base64Audio = reader.result as string;
        sounds.playMessageSent();
        const cappedDuration = Math.min(60, duration);
        onSendMessage({
          roomId: room.id,
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderAvatar: currentUser.avatar,
          senderRole: currentUser.role,
          senderVipBadge: currentUser.vipBadge,
          badges: currentUser.badges || ['عضو نشط'],
          type: 'voice',
          content: `🎤 رسالة صوتية (0:${cappedDuration < 10 ? '0' : ''}${cappedDuration})`,
          audioUrl: base64Audio,
          audioDuration: cappedDuration,
          timestamp: Date.now(),
          status: navigator.onLine === false ? 'pending_offline' : 'sent'
        });
      };
      reader.readAsDataURL(audioBlob);
    };

    recorder.stop();
    sounds.playMicToggle(false);
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
  };

  const handleCancelVoiceRecord = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(t => t.stop());
      audioStreamRef.current = null;
    }
    sounds.playMicToggle(false);
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
  };

  // Join request handlers for host
  const handleAcceptJoinRequest = async (targetUserId: string) => {
    await resolveRoomJoinRequest(room.id, targetUserId, 'accepted');
    setPendingJoinRequests(prev => prev.filter(r => r.userId !== targetUserId));
    onSendMessage({
      roomId: room.id,
      senderId: currentUser.id,
      senderName: 'المضيف',
      senderAvatar: currentUser.avatar,
      senderRole: 'admin',
      senderVipBadge: 'مضيف الغرفة',
      type: 'system_welcome',
      content: `✅ وافق المضيف على انضمام عضو جديد إلى المجلس الخاص.`,
      timestamp: Date.now(),
      status: 'read'
    });
  };

  const handleRejectJoinRequest = async (targetUserId: string) => {
    await resolveRoomJoinRequest(room.id, targetUserId, 'rejected');
    setPendingJoinRequests(prev => prev.filter(r => r.userId !== targetUserId));
  };

  const handlePinExistingMessage = async (msg: Message) => {
    if (!isModerator) return;
    sounds.playMessageSent();
    const previewText =
      (msg.content || '').trim() ||
      (msg.type === 'voice'
        ? 'رسالة صوتية 🎤'
        : msg.type === 'gift'
        ? `هدية ${msg.gift?.name || 'فاخرة'} 🎁`
        : msg.type === 'image'
        ? 'صورة 📷'
        : 'رسالة');

    const pin: PinnedRoomMessage = {
      id: msg.id,
      senderId: msg.senderId,
      senderName: msg.senderName || 'عضو',
      content: previewText,
      pinnedBy: currentUser.name,
      pinnedAt: Date.now()
    };
    setPinnedMessage(pin);
    setActiveContextMenu(null);
    await setRoomPinnedMessage(room.id, pin);
    toast.success('تم تثبيت الرسالة في أعلى الغرفة للجميع 📌');
    onSendMessage({
      roomId: room.id,
      senderId: currentUser.id,
      senderName: 'المشرف',
      senderAvatar: currentUser.avatar,
      senderRole: 'admin',
      senderVipBadge: 'مشرف الغرفة',
      type: 'system_welcome',
      content: `📌 قام المشرف [${currentUser.name}] بتثبيت رسالة [${msg.senderName}]: "${previewText.slice(0, 90)}${previewText.length > 90 ? '...' : ''}"`,
      timestamp: Date.now(),
      status: 'read'
    });
  };

  const handlePinCustomMessage = async () => {
    if (!isModerator || !newPinText.trim()) return;
    sounds.playMessageSent();
    const pin: PinnedRoomMessage = {
      id: `pin_${Date.now()}`,
      senderId: currentUser.id,
      senderName: currentUser.name,
      content: newPinText.trim(),
      pinnedBy: currentUser.name,
      pinnedAt: Date.now()
    };
    setPinnedMessage(pin);
    setNewPinText('');
    setIsModeratorPanelOpen(false);
    await setRoomPinnedMessage(room.id, pin);
    toast.success('تم تثبيت الإعلان في أعلى الغرفة للجميع 📌');
    onSendMessage({
      roomId: room.id,
      senderId: currentUser.id,
      senderName: 'المشرف',
      senderAvatar: currentUser.avatar,
      senderRole: 'admin',
      senderVipBadge: 'مشرف الغرفة',
      type: 'system_welcome',
      content: `📌 قام المشرف بتثبيت رسالة في أعلى الشات: "${pin.content}"`,
      timestamp: Date.now(),
      status: 'read'
    });
  };

  const handleUnpin = async () => {
    if (!isModerator) return;
    sounds.playMicToggle(false);
    setPinnedMessage(null);
    setActiveContextMenu(null);
    await setRoomPinnedMessage(room.id, null);
    toast.info('تم إلغاء تثبيت الرسالة');
  };

  const handleMuteAllSpeakers = () => {
    if (!isModerator) return;
    sounds.playMicToggle(false);
    const updated = (room.speakers || []).map(s => ({ ...s, isMuted: true, isTalking: false }));
    onUpdateSpeakers(updated);
    setIsModeratorPanelOpen(false);
  };

  const handleKickUser = (userId: string, userName: string) => {
    if (!isModerator) return;
    sounds.playMicToggle(false);
    setBannedUserIds(prev => [...prev, userId]);
    const updated = (room.speakers || []).map(s => s.user?.id === userId ? { ...s, user: null, isMuted: true, isTalking: false } : s);
    onUpdateSpeakers(updated);
    setIsModeratorPanelOpen(false);
    onSendMessage({
      roomId: room.id,
      senderId: currentUser.id,
      senderName: 'المشرف',
      senderAvatar: currentUser.avatar,
      senderRole: 'admin',
      senderVipBadge: 'مشرف الغرفة',
      type: 'system_welcome',
      content: `🚪 قام المشرف بطرد العضو [${userName}] من الغرفة.`,
      timestamp: Date.now(),
      status: 'read'
    });
  };

  const handleTasbeehClick = () => {
    setTasbeehCount(prev => prev + 1);
  };

  const buildUserFromMsg = useCallback((msg: Message): User => {
    const isFromMe = msg.senderId === currentUser.id;
    return {
      id: msg.senderId,
      name: msg.senderName,
      username: msg.senderName.replace(/\s+/g, '_').toLowerCase(),
      avatar: msg.senderAvatar,
      bio: isFromMe ? currentUser.bio : 'عضو في شات مصر والعرب',
      country: isFromMe ? currentUser.country : 'مصر',
      countryFlag: isFromMe ? currentUser.countryFlag : '🇪🇬',
      role: msg.senderRole,
      coins: isFromMe ? currentUser.coins : 0,
      earningsEgp: 0,
      earningsUsd: 0,
      vipBadge: msg.senderVipBadge || 'عضو مميز',
      badges: msg.badges || ['عضو نشط'],
      ratingPoints: isFromMe ? currentUser.ratingPoints : 0,
      frameStyle: 'border-amber-400',
      profileWallpaper: '',
      fontPreference: 'cairo',
      isOnline: true,
      status: 'online',
      joinedAt: new Date().toISOString().split('T')[0],
      gender: 'male',
      level: isFromMe ? currentUser.level : 1,
      likesReceived: isFromMe ? currentUser.likesReceived : 0,
      giftsReceivedCount: isFromMe ? currentUser.giftsReceivedCount : 0
    };
  }, [currentUser]);

  const openUserQuickMenu = useCallback((msg: Message, _e?: React.MouseEvent | React.KeyboardEvent) => {
    if (!msg.senderId || msg.senderId === 'system_bot') return;
    onOpenUserProfile(buildUserFromMsg(msg));
  }, [buildUserFromMsg, onOpenUserProfile]);

  const registerMsgRef = useCallback((msgId: string, el: HTMLDivElement | null) => {
    messageRefs.current[msgId] = el;
  }, []);

  const handleOpenContextMenu = useCallback((msg: Message, x: number, y: number) => {
    setActiveContextMenu({ msg, x, y });
  }, []);

  const handleTogglePinRow = useCallback((msg: Message) => {
    if (pinnedMessage?.id === msg.id) {
      handleUnpin();
    } else {
      handlePinExistingMessage(msg);
    }
  }, [pinnedMessage?.id]);

  const handleOpenReactionUsers = useCallback((emoji: string, users: string[]) => {
    setReactionUsersModal({ emoji, users });
  }, []);

  const handleSelectRoomBackground = (themeId: string) => {
    const normalized = themeId && themeId !== 'default' ? themeId : 'default';
    setLiveRoomBackgroundTheme(normalized);
    if (isModerator) {
      if (onUpdateRoomBackground) {
        onUpdateRoomBackground(normalized);
      }
    } else {
      try {
        if (normalized === 'default') {
          localStorage.removeItem(`shat_masr_room_local_bg_${room.id}`);
        } else {
          localStorage.setItem(`shat_masr_room_local_bg_${room.id}`, normalized);
        }
      } catch {}
    }
    const picked = getRoomBackgroundThemeById(normalized);
    if (picked) {
      toast.success(`تم تطبيق خلفية "${picked.name}" للغرفة 🎨`);
    } else {
      toast.info('تمت إعادة خلفية الغرفة إلى الوضع الافتراضي');
    }
  };

  const handleToggleRoomLock = async () => {
    if (!isModerator) return;
    const nextLocked = !liveIsLocked;
    setLiveIsLocked(nextLocked);

    if (onUpdateRoomLock) {
      onUpdateRoomLock(nextLocked);
    } else {
      await setRoomLockState(room.id, nextLocked, currentUser.id);
    }

    if (nextLocked) {
      toast.warning('🔒 تم قفل الغرفة — لن يتمكن أي عضو جديد من الدخول');
    } else {
      toast.success('🔓 تم فتح الغرفة — يمكن للأعضاء الجدد الدخول الآن');
    }

    onSendMessage({
      roomId: room.id,
      senderId: currentUser.id,
      senderName: 'إدارة الغرفة',
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: 'إعدادات الغرفة',
      type: 'system_welcome',
      content: nextLocked
        ? `🔒 قام [${currentUser.name}] بقفل الغرفة — تم إيقاف دخول الأعضاء الجدد مؤقتاً.`
        : `🔓 قام [${currentUser.name}] بفتح الغرفة — مرحباً بدخول الجميع!`,
      timestamp: Date.now(),
      status: 'read'
    });
  };

  // Strictly text-only room unless created explicitly as voice room with active voice
  const isTextOnly = room.type === 'text' || room.roomType === 'text_only' || !room.isVoiceActive;
  const effectiveRoomBackground = liveRoomBackgroundTheme !== 'default'
    ? liveRoomBackgroundTheme
    : (room.backgroundTheme || 'default');
  const activeRoomBgThemeObj = getRoomBackgroundThemeById(effectiveRoomBackground);
  const effectiveDarkMode =
    typeof isDarkMode === 'boolean'
      ? isDarkMode
      : typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const isDarkRoomBg =
    Boolean(activeRoomBgThemeObj?.isDark) ||
    (effectiveRoomBackground === 'default' && effectiveDarkMode);

  return (
    <div style={getRoomContainerStyle(room.id, currentUser.chatWallpaper, effectiveRoomBackground, effectiveDarkMode)} className={`relative flex flex-col h-full w-full bg-[#f6f8fc] dark:bg-slate-950 overflow-hidden overscroll-none select-none transition-all duration-500 ${isDarkRoomBg ? 'text-white' : 'text-slate-900'}`}>
      
      {/* 1. COMPACT HARMONIZED PINNED PUBLIC ROOM HEADER */}
      <header className="relative border-b px-1.5 sm:px-3 py-1 pt-[calc(env(safe-area-inset-top,0px)+0.2rem)] flex items-center justify-between gap-1 shrink-0 shadow-sm z-30 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-purple-200/70 dark:border-amber-700/35 text-[#2A1747] dark:text-amber-50">
        {/* Right (RTL): Back + Room Avatar + Slightly Right-Aligned Title & Online Pill */}
        <div className="flex items-center gap-1 pr-0.5 pl-1 sm:pl-2 min-w-0 flex-1 overflow-hidden">
          <button
            type="button"
            onClick={onBack}
            className="w-7 h-7 rounded-xl bg-white/85 dark:bg-white/15 hover:bg-white border border-purple-200/70 dark:border-white/20 text-[#2A1747] dark:text-amber-50 active:scale-95 transition-all shrink-0 flex items-center justify-center cursor-pointer"
            title="الرجوع للغرف"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <span className={`w-6.5 h-6.5 sm:w-7.5 sm:h-7.5 rounded-full bg-gradient-to-br ${
            room.id === 'room_egypt'
              ? 'from-purple-600 via-rose-500 to-amber-500'
              : room.id === 'room_egypt2'
              ? 'from-indigo-600 via-purple-600 to-amber-500'
              : room.iconBg || 'from-purple-600 to-amber-600'
          } border-2 border-white shadow-sm flex items-center justify-center text-xs sm:text-sm shrink-0 text-white`}>
            {room.icon}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 min-w-0">
              <h2 className="text-[11.5px] sm:text-[13px] font-black text-[#2A1747] dark:text-amber-50 truncate leading-tight">
                {room.title}
              </h2>
              {liveIsLocked ? (
                <span
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600/90 border border-rose-200/70 text-white text-[9px] font-black shrink-0"
                  title="الغرفة مقفلة — يمنع دخول أعضاء جدد"
                >
                  <Lock className="w-2.5 h-2.5" />
                  <span className="hidden sm:inline">مقفلة</span>
                </span>
              ) : room.isPrivate ? (
                <Lock className="w-3 h-3 text-amber-600 dark:text-amber-300 shrink-0" />
              ) : null}
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            </div>

            <div className="flex items-center gap-1.5 mt-0.5">
              <button
                type="button"
                onClick={onOpenOnlineUsers}
                className="px-1.5 py-0 rounded-lg bg-white/95 dark:bg-white/15 hover:bg-white border border-emerald-300/80 dark:border-emerald-400/30 text-emerald-800 dark:text-emerald-200 text-[9px] font-black flex items-center gap-1 active:scale-95 shrink-0 tabular-nums cursor-pointer transition-colors shadow-2xs"
                title="عرض قائمة المتصلين الآن"
              >
                <Users className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-300" />
                <span>{Math.max(1, Number(room.activeUsers) || 0)} متصل</span>
              </button>

              <span
                className="hidden sm:inline-flex px-1.5 py-0.2 rounded bg-white/80 dark:bg-white/15 border border-purple-200/70 dark:border-white/20 text-[#2A1747] dark:text-amber-50 text-[9px] font-black items-center gap-0.5 shrink-0 tabular-nums"
                title="زوار المنصة"
              >
                <Eye className="w-2.5 h-2.5 text-amber-600 dark:text-amber-300" />
                <span>{room.visitorsCount ?? '0'}</span>
              </span>

              <span
                className="inline-flex px-1.5 py-0.2 rounded bg-white/95 dark:bg-white/15 border border-purple-200/70 dark:border-white/20 text-purple-900 dark:text-amber-100 text-[9px] font-black items-center gap-0.5 shrink-0 tabular-nums shadow-2xs"
                title={`رسائل ${room.title}`}
              >
                <MessageCircle className="w-2.5 h-2.5 text-purple-700 dark:text-amber-300" />
                <span>{activeRoomPublicMsgCount.toLocaleString()}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Left (RTL): Compact Toolbar Shifted Left Without Overlapping Title */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 whitespace-nowrap mr-auto">
          {/* Desktop Inline Secondary Controls */}
          <div className="hidden md:flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setIsSearchOpen(prev => !prev);
                setSearchQuery('');
              }}
              className={`h-7.5 w-7.5 rounded-xl flex items-center justify-center active:scale-95 shrink-0 transition cursor-pointer ${
                isSearchOpen
                  ? 'bg-purple-700 text-white shadow-xs'
                  : 'bg-white/85 dark:bg-white/15 hover:bg-white text-[#2A1747] dark:text-amber-50 border border-purple-200/70 dark:border-white/20'
              }`}
              title="بحث في رسائل الغرفة"
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                const nextMuted = !muteJoinNotices;
                setMuteJoinNotices(nextMuted);
                if (onUpdateUser) {
                  onUpdateUser({ ...currentUser, muteJoinNotices: nextMuted });
                }
                toast.info(nextMuted ? 'تم كتم إشعارات دخول الأعضاء 🔕' : 'تم تفعيل إشعارات دخول الأعضاء 🔔');
              }}
              className={`h-7.5 w-7.5 rounded-xl flex items-center justify-center active:scale-95 shrink-0 transition cursor-pointer ${
                muteJoinNotices
                  ? 'bg-rose-500/90 text-white border border-rose-300/70'
                  : 'bg-white/85 dark:bg-white/15 hover:bg-white text-[#2A1747] dark:text-amber-50 border border-purple-200/70 dark:border-white/20'
              }`}
              title={muteJoinNotices ? 'تفعيل إشعارات الدخول' : 'كتم إشعارات الدخول'}
            >
              {muteJoinNotices ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setWallpapersModalMode('room');
                setIsWallpapersModalOpen(true);
              }}
              className="h-7.5 px-2 rounded-xl bg-white/85 dark:bg-white/15 hover:bg-white border border-purple-200/70 dark:border-white/20 text-[#2A1747] dark:text-amber-50 text-[10.5px] font-black flex items-center justify-center gap-1 active:scale-95 shrink-0 cursor-pointer"
              title="خلفيات الغرفة"
            >
              <Palette className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
              <span>خلفيات</span>
            </button>

            {isModerator && room.isPrivate && (
              <button
                type="button"
                onClick={() => setIsJoinRequestsOpen(true)}
                className="h-8 px-2 rounded-xl bg-white/90 hover:bg-white text-teal-800 text-[10.5px] font-bold flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs"
                title="طلبات الانضمام"
              >
                <span>طلبات ({pendingJoinRequests.length})</span>
              </button>
            )}

            {isModerator && (
              <button
                type="button"
                onClick={() => setIsModeratorPanelOpen(true)}
                className={`relative h-8 px-2 rounded-xl text-[10.5px] font-black flex items-center justify-center gap-1 active:scale-95 shrink-0 cursor-pointer ${
                  liveIsLocked
                    ? 'bg-rose-600/90 text-white border border-rose-300/80'
                    : 'bg-white/15 hover:bg-white/25 text-white border border-white/25'
                }`}
                title="إعدادات الغرفة ولوحة المشرف"
              >
                <SlidersHorizontal className={`w-3.5 h-3.5 ${liveIsLocked ? 'text-white' : 'text-amber-200'}`} />
                <span className="hidden lg:inline">الإعدادات</span>
              </button>
            )}

            {onCloseRoom &&
              room.id !== 'room_egypt' &&
              room.id !== 'room_egypt2' &&
              (isStrictOwner || room.ownerId === currentUser.id || room.hostId === currentUser.id) && (
                <button
                  type="button"
                  onClick={() => setIsCloseRoomConfirmOpen(true)}
                  className="h-8 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-black flex items-center justify-center gap-1 active:scale-95 shrink-0 cursor-pointer shadow-xs border border-rose-300/60"
                  title="إغلاق الغرفة نهائياً"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>إغلاق الغرفة</span>
                </button>
              )}

            {room.category === 'religious' && (
              <button
                type="button"
                onClick={() => setShowTasbeeh(!showTasbeeh)}
                className="h-8 px-2 rounded-xl bg-white/90 hover:bg-white text-emerald-800 text-[10.5px] font-bold flex items-center gap-1 shrink-0 tabular-nums cursor-pointer shadow-2xs"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>({tasbeehCount})</span>
              </button>
            )}
          </div>

          {/* Visible Private Chats Button on ALL Viewports */}
          {onOpenMessagesDrawer && (
            <button
              type="button"
              onClick={onOpenMessagesDrawer}
              className="relative h-7.5 w-7.5 sm:h-8 sm:w-auto sm:px-2 rounded-xl bg-white/90 hover:bg-white border border-white/80 text-[#0F5AA8] text-[10.5px] font-black flex items-center justify-center gap-1 active:scale-95 shrink-0 cursor-pointer shadow-2xs"
              title="الرسائل الخاصة"
              aria-label="الرسائل الخاصة"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden md:inline">الخاص</span>
              {unreadPrivateCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center border border-white tabular-nums">
                  {unreadPrivateCount > 99 ? '99+' : unreadPrivateCount}
                </span>
              )}
            </button>
          )}

          {/* Friend Requests Button Inside Public Room */}
          {onOpenFriendRequests && (
            <button
              type="button"
              onClick={onOpenFriendRequests}
              className="relative h-7.5 w-7.5 sm:h-8 sm:w-8 rounded-xl bg-white/90 hover:bg-white border border-white/80 text-indigo-700 flex items-center justify-center active:scale-95 shrink-0 cursor-pointer shadow-2xs"
              title="طلبات الصداقة"
              aria-label="طلبات الصداقة"
            >
              <UserPlus className="w-3.5 h-3.5" />
              {pendingFriendRequestsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center border border-white tabular-nums">
                  {pendingFriendRequestsCount > 99 ? '99+' : pendingFriendRequestsCount}
                </span>
              )}
            </button>
          )}

          {/* Notifications Bell Button Inside Public Room */}
          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              className="relative h-7.5 w-7.5 sm:h-8 sm:w-8 rounded-xl bg-white/85 dark:bg-white/15 hover:bg-white border border-purple-200/70 dark:border-white/20 text-[#2A1747] dark:text-amber-50 flex items-center justify-center active:scale-95 shrink-0 cursor-pointer"
              title="الإشعارات"
              aria-label="الإشعارات"
            >
              <Bell className="w-3.5 h-3.5" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center border border-white tabular-nums">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>
          )}

          {/* Share Room Link Button (desktop/tablet inline; also inside mobile tools menu) */}
          <button
            type="button"
            onClick={handleShareRoom}
            className="hidden sm:flex h-8 px-2.5 rounded-xl bg-white/85 dark:bg-white/15 hover:bg-white border border-purple-200/70 dark:border-white/20 text-[#2A1747] dark:text-amber-50 text-[10.5px] font-black items-center justify-center gap-1 active:scale-95 shrink-0 cursor-pointer"
            title="مشاركة رابط الغرفة"
            aria-label="مشاركة رابط الغرفة"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>مشاركة رابط الغرفة</span>
          </button>

          {/* Invite Members Button (desktop/tablet inline; also inside mobile tools menu) */}
          <button
            type="button"
            onClick={() => setIsInviteModalOpen(true)}
            className="hidden sm:flex h-8 px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[10.5px] font-black items-center justify-center gap-1 active:scale-95 shrink-0 cursor-pointer"
            title="دعوة أعضاء للغرفة"
          >
            <Send className="w-3.5 h-3.5" />
            <span>دعوة</span>
          </button>

          <button
            type="button"
            onClick={() => setIsRoomGamesOpen(true)}
            className="h-7.5 w-7.5 sm:h-8 sm:w-auto sm:px-2.5 rounded-xl bg-gradient-to-br from-rose-500 via-pink-500 to-indigo-600 hover:brightness-110 border border-rose-300/80 text-white text-[10.5px] font-black flex items-center justify-center gap-1 shadow-sm active:scale-95 shrink-0 cursor-pointer"
            title="ألعاب الدردشة: الصراحة ولو خيروك"
            aria-label="ألعاب الدردشة"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-white" />
            <span className="hidden md:inline">ألعاب</span>
          </button>

          <button
            type="button"
            onClick={() => setIsMusicModalOpen(true)}
            className="h-7.5 w-7.5 sm:h-8 sm:w-auto sm:px-2.5 rounded-xl bg-gradient-to-br from-orange-500 via-rose-500 to-fuchsia-600 hover:brightness-110 border border-rose-300/80 text-white text-[10.5px] font-black flex items-center justify-center gap-1 shadow-sm active:scale-95 shrink-0 cursor-pointer"
            title="راديو FM ومكتبة الأغاني"
            aria-label="راديو FM ومكتبة الأغاني"
          >
            <Music className="w-3.5 h-3.5 text-white drop-shadow-xs" />
            <span className="hidden md:inline">FM</span>
          </button>

          <button
            type="button"
            onClick={handleOpenGiftWithReminder}
            className="hidden sm:flex h-8 px-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 text-white font-black text-[10.5px] items-center gap-1 shadow-xs active:scale-95 shrink-0 cursor-pointer"
            title="إرسال هدية فاخرة"
          >
            <Gift className="w-3.5 h-3.5" />
            <span>هدية</span>
          </button>

          {/* Compact Mobile Tools Menu */}
          <div className="relative md:hidden" ref={headerToolsRef}>
            <button
              type="button"
              onClick={() => setIsHeaderToolsOpen(prev => !prev)}
              className={`relative h-7.5 w-7.5 rounded-xl flex items-center justify-center active:scale-95 shrink-0 transition cursor-pointer ${
                isHeaderToolsOpen
                  ? 'bg-[#1E96E8] text-white'
                  : 'text-slate-700 hover:bg-sky-100/80'
              }`}
              title="أدوات الغرفة"
            >
              <MoreVertical className="w-4 h-4" />
              {(liveIsLocked || pendingJoinRequests.length > 0 || isSearchOpen) && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 border border-white" />
              )}
            </button>

            <AnimatePresence>
              {isHeaderToolsOpen && (
                <motion.div
                  dir="rtl"
                  initial={{ opacity: 0, y: -8, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className="origin-top-left absolute left-0 top-full mt-1.5 w-52 bg-white border border-slate-200 rounded-2xl shadow-2xl p-1.5 space-y-1 z-[120] text-right"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderToolsOpen(false);
                      setWallpapersModalMode('room');
                      setIsWallpapersModalOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-amber-50 text-slate-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Palette className="w-4 h-4 text-amber-600" />
                      <span>الخلفيات والألوان</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderToolsOpen(false);
                      setWallpapersModalMode('notifications');
                      setIsWallpapersModalOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-sky-50 text-slate-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-sky-600" />
                      <span>خلفيات الإشعارات (10)</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderToolsOpen(false);
                      setIsSearchOpen(prev => !prev);
                      setSearchQuery('');
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-indigo-50 text-slate-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Search className="w-4 h-4 text-indigo-600" />
                      <span>{isSearchOpen ? 'إغلاق البحث' : 'بحث في الرسائل'}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !muteJoinNotices;
                      setMuteJoinNotices(nextMuted);
                      if (onUpdateUser) {
                        onUpdateUser({ ...currentUser, muteJoinNotices: nextMuted });
                      }
                      setIsHeaderToolsOpen(false);
                      toast.info(nextMuted ? 'تم كتم إشعارات دخول الأعضاء 🔕' : 'تم تفعيل إشعارات دخول الأعضاء 🔔');
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      {muteJoinNotices ? (
                        <VolumeX className="w-4 h-4 text-rose-600" />
                      ) : (
                        <Volume2 className="w-4 h-4 text-emerald-600" />
                      )}
                      <span>{muteJoinNotices ? 'تفعيل إشعارات الدخول' : 'كتم إشعارات الدخول'}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderToolsOpen(false);
                      setIsRoomGamesOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-rose-50 text-rose-800 text-xs font-black flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Gamepad2 className="w-4 h-4 text-rose-600" />
                      <span>ألعاب: الصراحة ولو خيروك</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderToolsOpen(false);
                      handleShareRoom();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-sky-50 text-slate-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Share2 className="w-4 h-4 text-sky-600" />
                      <span>مشاركة رابط الغرفة</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderToolsOpen(false);
                      handleOpenGiftWithReminder();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-rose-50 text-rose-700 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Gift className="w-4 h-4 text-rose-500" />
                      <span>إرسال هدية فاخرة</span>
                    </span>
                  </button>

                  {room.category === 'religious' && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderToolsOpen(false);
                        setShowTasbeeh(!showTasbeeh);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-emerald-50 text-emerald-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-emerald-600" />
                        <span>المسبحة ({tasbeehCount})</span>
                      </span>
                    </button>
                  )}

                  {isModerator && room.isPrivate && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderToolsOpen(false);
                        setIsJoinRequestsOpen(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-indigo-50 text-indigo-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-indigo-600" />
                        <span>طلبات الانضمام</span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px]">
                        {pendingJoinRequests.length}
                      </span>
                    </button>
                  )}

                  {isModerator && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderToolsOpen(false);
                        setIsModeratorPanelOpen(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-amber-50/70 hover:bg-amber-100 text-amber-900 text-xs font-black flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <SlidersHorizontal className={`w-4 h-4 ${liveIsLocked ? 'text-rose-600' : 'text-amber-600'}`} />
                        <span>إعدادات الغرفة</span>
                      </span>
                      {liveIsLocked && (
                        <span className="text-[10px] text-rose-600 font-black">مقفلة</span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderToolsOpen(false);
                      setIsInviteModalOpen(true);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-indigo-50 text-indigo-800 text-xs font-black flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <UserPlus className="w-4 h-4 text-indigo-600" />
                      <span>دعوة أعضاء للغرفة</span>
                    </span>
                  </button>

                  {onCloseRoom &&
                    room.id !== 'room_egypt' &&
                    room.id !== 'room_egypt2' &&
                    (isStrictOwner || room.ownerId === currentUser.id || room.hostId === currentUser.id) && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsHeaderToolsOpen(false);
                          setIsCloseRoomConfirmOpen(true);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-black flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Trash2 className="w-4 h-4 text-rose-600" />
                          <span>إغلاق الغرفة</span>
                        </span>
                      </button>
                    )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* 3. Pinned Message Banner (Synced live for all room occupants) */}
      {pinnedMessage && (
        <div
          onClick={() => scrollToMessage(pinnedMessage.id)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') scrollToMessage(pinnedMessage.id);
          }}
          title="اضغط للانتقال إلى الرسالة المثبتة"
          className="bg-gradient-to-r from-amber-50 via-white to-indigo-50 border-b border-amber-200 px-3 py-1.5 flex items-center justify-between gap-2 text-xs shadow-xs shrink-0 cursor-pointer hover:from-amber-100/70 hover:to-indigo-100/60 transition-colors"
        >
          <div className="flex items-center gap-2 overflow-hidden flex-1 min-w-0">
            <div className="w-6 h-6 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
              <Pin className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">
                رسالة مثبتة
              </span>
              {pinnedMessage.senderName && (
                <span className="text-[10.5px] font-black text-indigo-700 shrink-0">
                  {pinnedMessage.senderName}:
                </span>
              )}
              <span className="text-[11px] text-slate-800 font-bold truncate">
                {filterInappropriateText(pinnedMessage.content)}
              </span>
            </div>
          </div>
          {isModerator && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleUnpin();
              }}
              className="text-[10px] font-bold text-slate-600 hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0 transition-colors"
              title="إلغاء تثبيت الرسالة"
            >
              ✕ إلغاء
            </button>
          )}
        </div>
      )}

      {/* 4. Electronic Tasbeeh Drawer (Light Theme) */}
      {showTasbeeh && (
        <div className="bg-emerald-50 border-b border-emerald-200 p-2 flex items-center justify-between text-xs shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-lg">📿</span>
            <div>
              <p className="text-[11px] font-bold text-emerald-900">سبحان الله وبحمده، سبحان الله العظيم</p>
              <p className="text-[10px] text-emerald-700">عدد التسبيحات: {tasbeehCount}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleTasbeehClick}
              className="px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] shadow-xs active:scale-95"
            >
              تسبيح +1
            </button>
            <button
              onClick={() => setTasbeehCount(0)}
              className="p-1 text-emerald-700 hover:text-emerald-900 text-[10px] font-bold"
            >
              تصفير
            </button>
          </div>
        </div>
      )}

      {/* 4.1. Slim Single-Row Horizontally Scrollable Filter Bar */}
      <div className="bg-[#F3F9FE]/95 dark:bg-slate-900/90 backdrop-blur-md border-b border-sky-200/70 dark:border-slate-800 px-2.5 py-1 flex items-center justify-between gap-2 shrink-0 z-10">
        <div className="hidden sm:flex items-center gap-1 text-[10.5px] text-slate-600 dark:text-slate-300 font-bold shrink-0">
          <Filter className="w-3 h-3 text-[#1E96E8]" />
          <span>تصفية العرض:</span>
        </div>
        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto scrollbar-none w-full sm:w-auto py-0.5">
          <button
            type="button"
            onClick={() => setMessageFilter('all')}
            className={`px-2.5 py-1 rounded-full text-[11px] leading-tight font-black transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
              messageFilter === 'all'
                ? 'bg-[#1E96E8] text-white shadow-2xs'
                : 'bg-white/90 hover:bg-sky-50 text-slate-700 border border-sky-200/70'
            }`}
          >
            عرض الكل
          </button>
          <button
            type="button"
            onClick={() => setMessageFilter('messages')}
            className={`px-2.5 py-1 rounded-full text-[11px] leading-tight font-black transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
              messageFilter === 'messages'
                ? 'bg-[#1E96E8] text-white shadow-2xs'
                : 'bg-white/90 hover:bg-sky-50 text-slate-700 border border-sky-200/70'
            }`}
          >
            الرسائل فقط
          </button>
          <button
            type="button"
            onClick={() => setMessageFilter('images')}
            className={`px-2.5 py-1 rounded-full text-[11px] leading-tight font-black transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
              messageFilter === 'images'
                ? 'bg-[#1E96E8] text-white shadow-2xs'
                : 'bg-white/90 hover:bg-sky-50 text-slate-700 border border-sky-200/70'
            }`}
          >
            الصور فقط
          </button>
          <button
            type="button"
            onClick={() => setMessageFilter('gifts')}
            className={`px-2.5 py-1 rounded-full text-[11px] leading-tight font-black transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
              messageFilter === 'gifts'
                ? 'bg-[#1E96E8] text-white shadow-2xs'
                : 'bg-white/90 hover:bg-sky-50 text-slate-700 border border-sky-200/70'
            }`}
          >
            الهدايا 🎁
          </button>
        </div>
      </div>

      {/* Live Room Chat Game Banner (when a Saraha or Would You Rather round is active) */}
      {roomGameState?.activeMode && (
        <div className="bg-gradient-to-l from-rose-50 via-white to-sky-50 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 border-b border-rose-200/80 dark:border-slate-800 px-3 py-1.5 flex items-center justify-between gap-2 shrink-0 z-10">
          <button
            type="button"
            onClick={() => {
              setActiveRoomGameMode(roomGameState.activeMode || 'saraha');
              setIsRoomGamesOpen(true);
            }}
            className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer"
          >
            <span className="text-sm shrink-0">
              {roomGameState.activeMode === 'saraha' ? '🎭' : '⚖️'}
            </span>
            <span className="text-[11px] font-black text-slate-900 dark:text-white truncate">
              {roomGameState.activeMode === 'saraha'
                ? `لعبة الصراحة: ${roomGameState.saraha?.questionText || 'جولة جديدة'}`
                : `لو خيروك: ${roomGameState.wouldYouRather?.optionA || ''} أم ${roomGameState.wouldYouRather?.optionB || ''}`}
            </span>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveRoomGameMode(roomGameState.activeMode || 'saraha');
                setIsRoomGamesOpen(true);
              }}
              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-black cursor-pointer transition"
            >
              شارك الآن
            </button>
            {isModerator && (
              <button
                type="button"
                onClick={() => dismissActiveRoomChatGame(roomGameScopeId)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                title="إغلاق شريط اللعبة"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Search Bar Strip inside Room */}
      {isSearchOpen && (
        <div className="bg-white/95 border-b border-slate-200 px-3 py-1.5 flex items-center gap-2 shrink-0 z-20 animate-in slide-in-from-top-1">
          <Search className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالكلمة المفتاحية أو اسم العضو..."
            autoFocus
            className="flex-1 bg-slate-100 border border-slate-200 rounded-xl px-3 py-1 text-xs text-slate-900 focus:outline-none focus:border-indigo-400"
          />
          <button
            type="button"
            onClick={() => {
              setIsSearchOpen(false);
              setSearchQuery('');
            }}
            className="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Audio Stage (Only for 'live_audio' Voice & Interactive Rooms) */}
      {isLiveAudioRoom && (
        <div className="bg-gradient-to-l from-indigo-950 via-slate-900 to-purple-950 text-white border-b border-indigo-500/40 px-3 py-2 shrink-0 z-10 space-y-1.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-black flex items-center gap-1 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                <span>LIVE 🎙️</span>
              </span>
              <span className="text-xs font-black truncate">منصة الصوت التفاعلية</span>
              {raisedHandUserIds.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold shrink-0">
                  ✋ {raisedHandUserIds.length} يطلب المايك
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {myLiveSeat ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleToggleSpeakerMute(myLiveSeat)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-1 transition cursor-pointer ${
                      myLiveSeat.isMuted
                        ? 'bg-rose-600 hover:bg-rose-500 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {myLiveSeat.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    <span>{myLiveSeat.isMuted ? 'إلغاء الكتم' : 'كتم المايك'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveSpeakerSeat}
                    className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-rose-600/80 border border-white/20 text-white text-[11px] font-black transition cursor-pointer"
                  >
                    مغادرة المايك
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const next = !isHandRaised;
                    setIsHandRaised(next);
                    realtimeSocket.sendLiveAudioRaiseHand(room.id, currentUser.id, next);
                    toast.info(next ? 'تم رفع يدك لطلب التحدث ✋' : 'تم إنزال يدك');
                  }}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-black flex items-center gap-1 transition cursor-pointer shrink-0 ${
                    isHandRaised
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  <span>{isHandRaised ? 'تم رفع اليد' : 'رفع اليد'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
            {liveSpeakers.slice(0, 6).map((seat) => {
              const isSeatOccupied = Boolean(seat.user);
              const isSeatSpeaking = Boolean(seat.user && !seat.isMuted && speakingUserIds[seat.user.id]);
              return (
                <div
                  key={seat.seatId}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border shrink-0 transition ${
                    isSeatSpeaking
                      ? 'bg-emerald-500/25 border-emerald-400 ring-2 ring-emerald-400/50'
                      : isSeatOccupied
                      ? 'bg-white/10 border-white/20'
                      : 'bg-white/5 hover:bg-white/15 border-white/15'
                  }`}
                >
                  {seat.user ? (
                    <>
                      <AvatarWithFrame user={seat.user} size="xs" />
                      <span className="text-[10.5px] font-bold max-w-[75px] truncate">{seat.user.name}</span>
                      {seat.isMuted ? (
                        <MicOff className="w-3 h-3 text-rose-400 shrink-0" />
                      ) : (
                        <Mic className={`w-3 h-3 shrink-0 ${isSeatSpeaking ? 'text-emerald-300 animate-pulse' : 'text-emerald-400'}`} />
                      )}
                      {(isModerator || seat.user.id === currentUser.id) && (
                        <button
                          type="button"
                          onClick={() => handleToggleSpeakerMute(seat)}
                          className="p-0.5 rounded bg-white/15 hover:bg-white/25 cursor-pointer text-[9px] font-bold"
                          title={seat.isMuted ? 'إلغاء كتم المتحدث' : 'كتم المتحدث'}
                        >
                          {seat.isMuted ? '🔊' : '🔇'}
                        </button>
                      )}
                      {isModerator && seat.user.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => handleKickSpeakerFromSeat(seat)}
                          className="p-0.5 rounded bg-rose-500/30 hover:bg-rose-500/60 text-white cursor-pointer"
                          title="إنزال من المايك"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleClaimSpeakerSeat(seat.seatId)}
                      className="text-[10px] text-indigo-100 hover:text-white font-bold flex items-center gap-1 cursor-pointer"
                      title="انقر للصعود والتحدث بالمايك"
                    >
                      <Mic className="w-3 h-3 text-indigo-300" />
                      <span>مايك #{seat.seatId}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sequential 1-by-1 Join Notice (Rank-graded with avatar & frame for privileged ranks; plain simple notice for regular members) */}
      {activeJoinNotice && !muteJoinNotices && (() => {
        const isPrivilegedJoin = hasPrivilegedRank(activeJoinNotice.role);
        const joinMeta = getRankDisplayMeta(activeJoinNotice.role, activeJoinNotice.vipBadge);
        const noticeRole = (activeJoinNotice.role as User['role']) || 'member';
        const resumeMs = joinMeta.isLeadership ? 5000 : joinMeta.isPrivileged ? 4200 : 3000;
        const sizeTierClass =
          joinMeta.tierKey === 'owner'
            ? 'px-3.5 py-2 text-[11.5px]'
            : joinMeta.isLeadership
            ? 'px-3 py-1.5 text-[11px]'
            : 'px-2.5 py-1.5 text-[11px]';
        return (
          <motion.div
            key={activeJoinNotice.id}
            initial={{ opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.24, ease: 'easeOut' }}
            className={`relative flex flex-col items-center py-1 px-3 shrink-0 z-20 ${isPrivilegedJoin ? 'chat-dark-bg' : ''}`}
          >
            <button
              type="button"
              onClick={() => {
                const nextOpen = !isJoinActionMenuOpen;
                setIsJoinActionMenuOpen(nextOpen);
                if (nextOpen && joinNoticeTimerRef.current) {
                  clearTimeout(joinNoticeTimerRef.current);
                  joinNoticeTimerRef.current = null;
                } else if (!nextOpen) {
                  joinNoticeTimerRef.current = setTimeout(() => {
                    advanceJoinQueue();
                  }, resumeMs);
                }
              }}
              className={
                isPrivilegedJoin
                  ? `pointer-events-auto cursor-pointer ${sizeTierClass} rounded-2xl border backdrop-blur-md font-black flex flex-col items-center justify-center text-center gap-1 max-w-[94vw] transition-transform active:scale-95 ${joinMeta.joinBannerClass}`
                  : 'pointer-events-auto cursor-pointer px-3 py-1 rounded-full bg-white/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold shadow-2xs flex items-center justify-center gap-1.5 max-w-[90vw] transition-transform active:scale-95'
              }
              title="اضغط للتفاعل مع العضو"
            >
              {isPrivilegedJoin ? (
                <>
                  <div className="flex items-center justify-center gap-1.5">
                    <AvatarWithFrame
                      user={{
                        id: activeJoinNotice.userId,
                        name: activeJoinNotice.name,
                        avatar: activeJoinNotice.avatar,
                        role: noticeRole,
                        vipBadge: activeJoinNotice.vipBadge,
                      }}
                      size="xs"
                    />
                    <span className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black border shrink-0 ${joinMeta.badgeClass}`}>
                      {joinMeta.label}
                    </span>
                  </div>
                  <span className="leading-[1.35] break-words">
                    انضم <span className={joinMeta.nameColorDarkClass}>{activeJoinNotice.name}</span> إلى {room.title}
                  </span>
                </>
              ) : (
                <span className="truncate">
                  انضم {activeJoinNotice.name} إلى {room.title}
                </span>
              )}
            </button>

            {isJoinActionMenuOpen && (
              <div
                dir="rtl"
                className="mt-1.5 w-full max-w-xs p-2 rounded-2xl bg-white/95 backdrop-blur-md border border-indigo-200 shadow-xl flex flex-col gap-1.5 text-right z-30"
              >
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                  <span className="text-[11px] font-black text-slate-900 truncate">
                    {activeJoinNotice.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => advanceJoinQueue()}
                    className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="إغلاق"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const targetPeer: User = {
                        id: activeJoinNotice.userId,
                        name: activeJoinNotice.name,
                        username: activeJoinNotice.name.replace(/\s+/g, '_').toLowerCase(),
                        avatar: activeJoinNotice.avatar || '',
                        bio: 'عضو في شات مصر',
                        country: 'مصر',
                        countryFlag: '🇪🇬',
                        role: noticeRole,
                        coins: 0,
                        earningsEgp: 0,
                        earningsUsd: 0,
                        vipBadge: activeJoinNotice.vipBadge || '',
                        frameStyle: 'border-amber-400',
                        profileWallpaper: '',
                        fontPreference: 'cairo',
                        isOnline: true,
                        status: 'online',
                        joinedAt: new Date().toISOString(),
                        gender: 'male',
                        level: 1,
                        likesReceived: 0,
                        giftsReceivedCount: 0,
                        badges: []
                      };
                      advanceJoinQueue();
                      onOpenPrivateChatWith?.(targetPeer);
                    }}
                    className="flex-1 py-1.5 px-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10.5px] font-black text-center cursor-pointer"
                  >
                    💬 رسالة خاصة
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const targetId = activeJoinNotice.userId;
                      const targetName = activeJoinNotice.name;
                      const ok = await sendFriendRequest(currentUser, targetId);
                      if (ok) {
                        toast.success(`تم إرسال طلب صداقة إلى ${targetName} 🤝`);
                      } else {
                        toast.error('تعذر إرسال طلب الصداقة حالياً');
                      }
                      advanceJoinQueue();
                    }}
                    className="flex-1 py-1.5 px-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10.5px] font-black text-center cursor-pointer"
                  >
                    🤝 طلب صداقة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetPeer: User = {
                        id: activeJoinNotice.userId,
                        name: activeJoinNotice.name,
                        username: activeJoinNotice.name.replace(/\s+/g, '_').toLowerCase(),
                        avatar: activeJoinNotice.avatar || '',
                        bio: 'عضو في شات مصر',
                        country: 'مصر',
                        countryFlag: '🇪🇬',
                        role: noticeRole,
                        coins: 0,
                        earningsEgp: 0,
                        earningsUsd: 0,
                        vipBadge: activeJoinNotice.vipBadge || '',
                        frameStyle: 'border-amber-400',
                        profileWallpaper: '',
                        fontPreference: 'cairo',
                        isOnline: true,
                        status: 'online',
                        joinedAt: new Date().toISOString(),
                        gender: 'male',
                        level: 1,
                        likesReceived: 0,
                        giftsReceivedCount: 0,
                        badges: []
                      };
                      advanceJoinQueue();
                      onOpenUserProfile(targetPeer);
                    }}
                    className="flex-1 py-1.5 px-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10.5px] font-black text-center cursor-pointer"
                  >
                    👤 الملف الشخصي
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        );
      })()}

      {/* 6. Chat Wallpaper & Feed Scroll Area (Locked Inner Scrolling) */}
      <div className="relative flex-1 min-h-0 overflow-hidden flex flex-col">
        {/* Temporary Local 2-Stage Welcome -> Conduct Notice Pill (Centered Pastel/Tinted Bubble with Shimmer) */}
        {welcomeBannerStage !== null && (
          <div className="pointer-events-none px-3 pt-2 pb-1 flex justify-center shrink-0 z-10 animate-in fade-in">
            <div
              data-preserve-light={!notifBgPreset.isDark ? 'true' : undefined}
              style={
                {
                  background: notifBgPreset.background,
                  borderColor: notifBgPreset.borderColor,
                  color: notifBgPreset.textColor,
                  '--notif-shimmer-color': notifBgPreset.shimmerColor,
                } as React.CSSProperties
              }
              className="pointer-events-auto notif-bubble-shimmer inline-flex items-center justify-between gap-2 max-w-[94%] sm:max-w-lg px-3 py-1.5 rounded-2xl sm:rounded-full border shadow-sm"
            >
              <span aria-hidden="true" className="notif-bubble-shimmer-glaze" />
              <div className="relative z-10 flex items-center gap-2 min-w-0">
                <span
                  className="w-5 h-5 rounded-full bg-white/75 border border-black/10 flex items-center justify-center shrink-0"
                  style={{ color: notifBgPreset.dotColor }}
                >
                  <Sparkles className="w-3 h-3" />
                </span>
                <p className="text-[10.5px] sm:text-[11.5px] font-black leading-[1.45] whitespace-normal break-words">
                  {welcomeBannerStage === 'welcome'
                    ? `أهلاً بك في ${room.title}`
                    : 'يرجى احترام قوانين الغرفة وعدم الإساءة للآخرين'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWelcomeBannerStage(null)}
                style={{ color: notifBgPreset.textColor }}
                className="relative z-10 p-0.5 rounded-full opacity-75 hover:opacity-100 hover:bg-black/10 transition shrink-0 cursor-pointer"
                title="إخفاء التنبيه"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Messages Feed */}
        <div
          ref={messagesScrollRef}
          onScroll={handleMessagesScroll}
          className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain pr-1.5 pl-2.5 sm:pr-2 sm:pl-3.5 py-2 text-right"
        >
        {hasMoreOlderMessages && onLoadOlderMessages && (
          <div className="flex justify-center py-1">
            <button
              type="button"
              onClick={triggerLoadOlderMessages}
              disabled={isLoadingOlderMessages}
              className="px-3 py-1 rounded-full bg-white/90 hover:bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-60"
            >
              {isLoadingOlderMessages ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>جاري تحميل رسائل أقدم...</span>
                </>
              ) : (
                <span>تحميل رسائل أقدم ↑ ({displayedMessages.length} رسالة)</span>
              )}
            </button>
          </div>
        )}
        {displayedMessages.map((msg, idx) => {
          const isMe = msg.senderId === currentUser.id;
          const isPrivateMsg = msg.type === 'private' || msg.isPrivate;
          const prevMsg = idx > 0 ? displayedMessages[idx - 1] : null;
          const isSamePrevSender = Boolean(
            prevMsg &&
            prevMsg.senderId === msg.senderId &&
            prevMsg.type !== 'system_welcome' &&
            prevMsg.type !== 'join' &&
            prevMsg.type !== 'gift' &&
            msg.type !== 'system_welcome' &&
            msg.type !== 'join' &&
            msg.type !== 'gift'
          );
          const uniqueKey = msg.id || `msg_${idx}_${msg.senderId || 'u'}_${msg.timestamp || 0}`;

          // Automated System Conduct Notice Banner (Auto-hides after 5 seconds)
          if (msg.type === 'system_welcome' && msg.senderId === 'system_bot') {
            if (dismissedSystemMsgIds.includes(msg.id)) return null;
            return (
              <div
                key={uniqueKey}
                className="px-3 py-1.5 my-1 rounded-2xl bg-amber-50/95 border border-amber-200 text-amber-950 flex items-center justify-between gap-2 shadow-2xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <p className="text-[11px] sm:text-xs font-bold text-amber-950 line-clamp-2">
                    {filterInappropriateText(msg.content)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedSystemMsgIds(prev => [...prev, msg.id])}
                  className="p-0.5 rounded-md text-amber-700 hover:text-amber-950 hover:bg-amber-200/60 transition-colors shrink-0 cursor-pointer"
                  title="إخفاء التنبيه"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          }

          // System Welcome / Join Pills
          if (msg.type === 'system_welcome') {
            if (msg.content?.includes('انضم') && msg.senderId !== 'system_bot' && muteJoinNotices) {
              return null;
            }
            if (dismissedSystemMsgIds.includes(msg.id)) return null;
            return (
              <div 
                key={uniqueKey} 
                className="flex justify-center my-1"
              >
                <div className="max-w-[90%] px-3 py-1 rounded-full bg-slate-200/85 border border-slate-300/80 text-slate-700 text-[10px] sm:text-[11px] font-bold flex items-center gap-1.5 shadow-xs truncate">
                  <span className="truncate">{filterInappropriateText(msg.content)}</span>
                </div>
              </div>
            );
          }

          // Public Room Join Notice — rank-graded welcome banner for privileged ranks, plain undecorated notice for regular visitors/members
          if (msg.type === 'join') {
            if (dismissedJoinMsgIds.includes(msg.id) || (muteJoinNotices && msg.senderId !== currentUser.id)) return null;
            const isPrivilegedJoin = hasPrivilegedRank(msg.senderRole);
            if (!isPrivilegedJoin) {
              return (
                <div
                  key={uniqueKey}
                  className="flex justify-center my-1 px-2"
                >
                  <div
                    dir="rtl"
                    className="max-w-[90%] px-3 py-1 rounded-full bg-white/85 dark:bg-slate-800/85 border border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold text-center"
                  >
                    انضم {msg.senderName || 'عضو'} إلى الشات
                  </div>
                </div>
              );
            }
            const joinMeta = getRankDisplayMeta(msg.senderRole, msg.senderVipBadge);
            const inlineRankScale =
              joinMeta.tierKey === 'owner'
                ? 'px-3.5 py-2 text-xs'
                : joinMeta.isLeadership
                ? 'px-3 py-1.5 text-[11.5px]'
                : 'px-3 py-1.5 text-[11px]';
            return (
              <div
                key={uniqueKey}
                className="flex justify-center my-1.5 px-2 chat-dark-bg"
              >
                <div
                  dir="rtl"
                  className={`max-w-[94%] sm:max-w-lg ${inlineRankScale} rounded-2xl border font-black leading-[1.4] flex flex-col items-center justify-center text-center gap-1 ${joinMeta.joinBannerClass}`}
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <AvatarWithFrame
                      user={{
                        id: msg.senderId,
                        name: msg.senderName || 'عضو',
                        avatar: msg.senderAvatar,
                        role: msg.senderRole,
                        vipBadge: msg.senderVipBadge,
                      }}
                      size="xs"
                    />
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: joinMeta.joinDotColor }}
                    />
                    <span className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black border shrink-0 ${joinMeta.badgeClass}`}>
                      {joinMeta.label}
                    </span>
                  </div>
                  <span className="whitespace-normal break-words text-center">
                    انضم <span className={`${joinMeta.nameFontClass} ${joinMeta.nameColorDarkClass}`}>{msg.senderName || 'عضو'}</span> إلى الشات
                  </span>
                </div>
              </div>
            );
          }

          // Luxury Virtual Gift Message (Compact Soft-Corner Pearl/Gold Card)
          if (msg.type === 'gift' && msg.gift) {
            const recipientDisplay = msg.gift.recipientName?.trim() || room.title || 'الجميع';
            const matchedCatalogGift = LUXURY_GIFTS.find((g) => g.id === msg.gift?.giftId || g.name === msg.gift?.name);
            const giftPayload: GiftItem = matchedCatalogGift || {
              id: msg.gift.giftId || `gift_${msg.id}`,
              name: msg.gift.name,
              icon: msg.gift.icon || '🎁',
              cost: msg.gift.cost || 0,
              animation: 'crown',
              bannerText: `أهدى ${msg.senderName} ${msg.gift.name} إلى ${recipientDisplay}`,
            };

            return (
              <div
                key={uniqueKey}
                className="flex justify-center my-1.5 px-1"
              >
                <div
                  dir="rtl"
                  data-preserve-light="true"
                  className="gift-card-shine-pingpong relative rounded-2xl bg-gradient-to-l from-amber-500 via-rose-500 to-purple-600 border border-amber-200/80 px-2.5 py-2 max-w-[92%] sm:max-w-[380px] w-full shadow-md text-white"
                >
                  <div className="relative z-10 flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs border border-white/35 flex items-center justify-center text-xl shadow-xs shrink-0 select-none">
                      {msg.gift.icon || '🎁'}
                    </div>

                    <div className="flex-1 min-w-0 text-right space-y-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="inline-flex items-center gap-1 text-[10px] font-black text-amber-100 min-w-0">
                          <Gift className="w-3 h-3 text-amber-200 shrink-0" />
                          <span className="truncate">هدية فاخرة: {msg.gift.name}</span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded-full bg-black/25 border border-white/25 text-amber-200 text-[9.5px] font-black tabular-nums shrink-0">
                          🪙 {msg.gift.cost.toLocaleString()}
                        </span>
                      </div>

                      <p className="text-[11.5px] sm:text-xs text-white font-bold leading-snug break-words">
                        <span>أهدى </span>
                        <span className="text-amber-200 font-black">{msg.senderName}</span>
                        <span> {msg.gift.name} إلى </span>
                        <span className="text-yellow-200 font-black">{recipientDisplay}</span>
                      </p>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            sounds.playGiftFanfare();
                            if (onTriggerGiftCelebration) {
                              onTriggerGiftCelebration(
                                giftPayload,
                                msg.senderName,
                                recipientDisplay
                              );
                            } else {
                              confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
                            }
                          }}
                          className="px-2 py-0.5 rounded-full bg-white/20 hover:bg-white/30 border border-white/35 text-white text-[10px] font-black inline-flex items-center gap-1 active:scale-95 transition-transform cursor-pointer shrink-0"
                          title="إعادة تشغيل مؤثرات الاحتفال"
                        >
                          <Sparkles className="w-2.5 h-2.5 text-amber-200 shrink-0" />
                          <span>إعادة الاحتفال</span>
                        </button>

                        <span className="text-[9.5px] font-bold text-white/80 tabular-nums shrink-0">
                          {formatCompactArabicDateTime(msg.createdAt || msg.timestamp)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <RoomPublicMessageRow
              key={uniqueKey}
              msg={msg}
              isMe={isMe}
              isPrivateMsg={Boolean(isPrivateMsg)}
              isSamePrevSender={isSamePrevSender}
              isDarkRoomBg={isDarkRoomBg}
              isHighlightedTarget={highlightedMsgId === msg.id}
              isPinnedMsg={pinnedMessage?.id === msg.id}
              isModerator={isModerator}
              currentUserId={currentUser.id}
              currentUserName={currentUser.name}
              roomId={room.id}
              playingVoiceId={playingVoiceId}
              onRegisterRef={registerMsgRef}
              onOpenUserProfile={openUserQuickMenu}
              onDoubleTap={handleMessageDoubleTap}
              onOpenContextMenu={handleOpenContextMenu}
              onReplyTo={updateReplyingTo}
              onScrollToMessage={scrollToMessage}
              onOpenLightbox={setLightboxImageUrl}
              onTogglePlayVoice={togglePlayVoice}
              onTogglePin={handleTogglePinRow}
              onOpenReactionUsers={handleOpenReactionUsers}
            />
          );
        })}
        <div ref={messagesEndRef} />
        </div>

        {/* Smart Scroll-to-Bottom Pill with Live Counter when reading older messages */}
        {showScrollDownBtn && (
          <button
            type="button"
            onClick={() => {
              isNearBottomRef.current = true;
              setShowScrollDownBtn(false);
              setUnreadBelowCount(0);
              messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="absolute bottom-3 left-3 z-20 px-2.5 py-1.5 rounded-full bg-[#1E96E8] hover:bg-[#1982CC] text-white text-[11px] font-black shadow-lg flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
            title="الانتقال إلى أحدث الرسائل"
          >
            <ChevronDown className="w-3.5 h-3.5" />
            <span>الأحدث</span>
            {unreadBelowCount > 0 ? (
              <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-600 text-white text-[9.5px] font-black flex items-center justify-center border border-white/80 tabular-nums">
                +{unreadBelowCount > 99 ? '99+' : unreadBelowCount}
              </span>
            ) : (
              <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-white/20 text-white text-[9.5px] font-black flex items-center justify-center border border-white/40 tabular-nums">
                {displayedMessages.length}
              </span>
            )}
          </button>
        )}

        {/* 6.5. Realtime Typing Indicator ("جاري الكتابة...") directly beneath the messages feed */}
        <AnimatePresence>
          {typingUsers.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18 }}
              aria-live="polite"
              className="relative z-20 bg-white/95 backdrop-blur-md border-t border-indigo-200/80 px-3 py-1.5 flex items-center justify-start gap-2 text-indigo-700 shadow-[0_-2px_10px_rgba(79,70,229,0.06)] shrink-0"
            >
              <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-indigo-50 border border-indigo-200/90 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-purple-500 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
              <span className="font-bold text-[11px] sm:text-xs text-slate-700 truncate">
                {typingUsers.length === 1
                  ? `${typingUsers[0].name} يكتب الآن ف العام...`
                  : typingUsers.length === 2
                  ? `${typingUsers[0].name} و ${typingUsers[1].name} يكتبان الآن ف العام...`
                  : `${typingUsers[0].name} و ${typingUsers.length - 1} آخرين يكتبون الآن ف العام...`}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 7. Replying To Banner Preview */}
      {replyingTo && (
        <div className="bg-indigo-50 border-t border-indigo-200 px-3 py-1 flex items-center justify-between text-xs animate-in slide-in-from-bottom-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-hidden">
            <Reply className="w-3 h-3 text-indigo-600 shrink-0" />
            <span className="text-[11px] font-bold text-indigo-800">الرد على {replyingTo.senderName}:</span>
            <span className="text-[11px] text-slate-600 truncate max-w-[220px]">{filterInappropriateText(replyingTo.content)}</span>
          </div>
          <button onClick={() => updateReplyingTo(null)} className="p-0.5 text-slate-500 hover:text-slate-900">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 8. Voice Recording Live Banner (60s Cap + Soundwave) */}
      {isRecordingVoice && (
        <div className="bg-red-50 border-t border-red-200 px-3 py-1.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 text-red-700 text-xs font-bold">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping"></span>
            <div className="flex items-center gap-0.5 h-3.5">
              <span className="w-0.5 h-2 rounded-full bg-red-500 animate-soundwave-1" />
              <span className="w-0.5 h-3.5 rounded-full bg-red-500 animate-soundwave-2" />
              <span className="w-0.5 h-2 rounded-full bg-red-500 animate-soundwave-3" />
              <span className="w-0.5 h-3 rounded-full bg-red-500 animate-soundwave-4" />
            </div>
            <span>جاري التسجيل الصوتي... 0:{recordingSeconds < 10 ? '0' : ''}{recordingSeconds} / 01:00</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleCancelVoiceRecord}
              className="px-2 py-0.5 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold"
            >
              إلغاء
            </button>
            <button
              onClick={handleStopVoiceRecordAndSend}
              className="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1"
            >
              <Send className="w-3 h-3" />
              <span>إرسال</span>
            </button>
          </div>
        </div>
      )}

      {/* 8.5. Single Compact Combined Quick-Phrases & Ready-Replies Bar */}
      <div className={`backdrop-blur-md border-t px-2 py-1 flex items-center gap-1 overflow-x-auto scrollbar-none shrink-0 z-20 ${
        isDarkRoomBg
          ? 'bg-slate-900/78 border-white/15'
          : 'bg-gradient-to-l from-sky-50/85 via-white/85 to-amber-50/85 border-sky-200/65'
      }`}>
        <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-indigo-600 to-sky-600 text-white text-[9.5px] font-black shrink-0 whitespace-nowrap shadow-2xs">
          <span>⚡</span>
          <span>عبارات سريعة:</span>
        </div>

        {[
          'وعليكم السلام 🌹',
          'شكراً جزيلاً ✨',
          'منور الشات يا غالي 👋',
          'أهلاً وسهلاً 🌸',
          'تسلم يا ذوق 💫',
          'صح لسانك 👏',
          'جزاك الله خيراً 🤲',
          'مساء/صباح الورد 🌺',
          'بالتوفيق إن شاء الله 🎯'
        ].map((phrase, idx) => (
          <button
            key={`quick_${idx}`}
            type="button"
            disabled={currentUser.isBanned || currentUser.isMuted}
            onClick={() => handleSendWelcomePhrase(phrase)}
            title="إرسال فوري بضغطة واحدة"
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap active:scale-95 transition-all shrink-0 cursor-pointer disabled:opacity-40 border ${
              isDarkRoomBg
                ? 'bg-sky-500/20 hover:bg-sky-500/35 border-sky-400/30 text-sky-100'
                : 'bg-sky-50/95 hover:bg-sky-100 border-sky-200/85 text-slate-900 hover:text-indigo-800'
            }`}
          >
            {phrase}
          </button>
        ))}

        {WELCOME_PHRASES.map((phrase, idx) => (
          <button
            key={`welcome_${idx}`}
            type="button"
            disabled={currentUser.isBanned || currentUser.isMuted}
            onClick={() => handleSendWelcomePhrase(phrase)}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap transition-all duration-150 active:scale-95 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed border ${
              isDarkRoomBg
                ? 'bg-white/15 hover:bg-white/25 border-white/20 text-white hover:text-amber-200'
                : 'bg-amber-50/95 hover:bg-amber-100 border-amber-200/85 text-amber-950 hover:text-rose-900'
            }`}
            title="اضغط لإرسال الترحيب فوراً"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* 9. BOTTOM INPUT BAR (Pinned, Comfortable Composer + Dynamic Mic/Send) */}
      <div className="relative bg-white/95 dark:bg-slate-900/95 border-t border-sky-200/75 dark:border-slate-800 p-1.5 sm:p-2 pb-[calc(env(safe-area-inset-bottom,0px)+0.4rem)] flex items-center gap-1.5 sm:gap-2 shrink-0 z-20">
        <input
          ref={roomImageInputRef}
          type="file"
          accept="image/*"
          onChange={handleRoomImageSelected}
          className="hidden"
        />

        {/* Luxury Gift Button Shortcut */}
        <button
          type="button"
          onClick={handleOpenGiftWithReminder}
          className="p-2 rounded-xl bg-gradient-to-tr from-pink-500 to-rose-500 text-white hover:scale-105 active:scale-95 transition-transform shrink-0 shadow-sm min-h-[42px] min-w-[40px] flex items-center justify-center"
          title="إرسال هدية فاخرة"
        >
          <Gift className="w-4 h-4" />
        </button>

        {/* Unrestricted Room Image Upload Button */}
        <button
          type="button"
          onClick={() => roomImageInputRef.current?.click()}
          disabled={isUploadingRoomImage || isUserBannedNow || currentUser.isMuted}
          className="p-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#1E96E8] active:scale-95 transition-all shrink-0 min-h-[42px] min-w-[40px] flex items-center justify-center disabled:opacity-45 cursor-pointer"
          title="رفع وإرسال صورة"
        >
          {isUploadingRoomImage ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ImageIcon className="w-4 h-4" />
          )}
        </button>

        {/* Text Composer Pill with Integrated Emoji Picker Button Inside the Message Box */}
        <div
          ref={emojiPickerRef}
          className={`flex-1 min-w-0 relative flex items-end bg-slate-100 hover:bg-slate-100 focus-within:bg-white border border-slate-200 focus-within:border-[#1E96E8] rounded-2xl transition-colors shadow-inner ${
            isUserBannedNow || currentUser.isMuted ? 'opacity-50 bg-slate-200' : ''
          }`}
        >
          <textarea
            ref={inputRef}
            rows={1}
            name="room_composer_text"
            id="room_composer_text"
            inputMode="text"
            enterKeyHint="send"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-autocomplete="none"
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            data-form-type="other"
            value={inputText}
            disabled={isUserBannedNow || currentUser.isMuted}
            onChange={(e) => handleInputChange(e.target.value)}
            onFocus={() => {
              if (isNearBottomRef.current) {
                setTimeout(() => {
                  messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
                }, 140);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSendText();
              }
            }}
            placeholder={
              isUserBannedNow
                ? "عفواً، حسابك محظور من الإدارة 🚫"
                : currentUser.isMuted
                ? "أنت مكتوم حالياً بواسطة الإدارة 🔇"
                : "اكتب رسالتك في المجلس..."
            }
            className={`w-full min-w-0 bg-transparent pr-3.5 pl-1.5 py-2.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none min-h-[42px] max-h-24 leading-[1.45] resize-none overflow-y-auto ${
              isUserBannedNow || currentUser.isMuted ? 'cursor-not-allowed' : ''
            }`}
          />

          {/* Emoji Trigger Cleanly Inside Input Pill */}
          <button
            type="button"
            onClick={() => setIsEmojiPickerOpen(!isEmojiPickerOpen)}
            disabled={isUserBannedNow || currentUser.isMuted}
            className="p-2 ml-1 mb-0.5 rounded-xl hover:bg-slate-200/80 text-amber-600 active:scale-95 transition-all shrink-0 h-[36px] w-[36px] flex items-center justify-center cursor-pointer"
            title="إيموجيات وتعبيرات"
          >
            <span className="text-base leading-none">😊</span>
          </button>

          {/* Compact WhatsApp-Style Emotes Picker Modal Anchored Directly Over Input Pill */}
          {isEmojiPickerOpen && (
            <div className="absolute bottom-12 left-0 z-[100] w-72 sm:w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2.5 space-y-2 animate-in slide-in-from-bottom-2">
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-[10.5px] font-bold">
                <button
                  type="button"
                  onClick={() => setActiveEmojiTab('faces')}
                  className={`py-1 rounded-lg transition-all cursor-pointer ${
                    activeEmojiTab === 'faces' ? 'bg-[#1E96E8] text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  وجوه 😊
                </button>
                <button
                  type="button"
                  onClick={() => setActiveEmojiTab('hearts')}
                  className={`py-1 rounded-lg transition-all cursor-pointer ${
                    activeEmojiTab === 'hearts' ? 'bg-[#1E96E8] text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  مشاعر ❤️
                </button>
                <button
                  type="button"
                  onClick={() => setActiveEmojiTab('fun')}
                  className={`py-1 rounded-lg transition-all cursor-pointer ${
                    activeEmojiTab === 'fun' ? 'bg-[#1E96E8] text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  تفاعل 🔥
                </button>
                <button
                  type="button"
                  onClick={() => setActiveEmojiTab('flags')}
                  className={`py-1 rounded-lg transition-all cursor-pointer ${
                    activeEmojiTab === 'flags' ? 'bg-[#1E96E8] text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  أعلام 🇪🇬
                </button>
              </div>

              <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 max-h-48 overflow-y-auto p-1 scrollbar-none">
                {EMOJI_CATEGORIES[activeEmojiTab].map((emoji, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleInsertEmoji(emoji)}
                    className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-lg hover:scale-115 active:scale-95 transition-transform cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Dynamic Mic <-> Send Toggle Button */}
        {inputText.trim() ? (
          <button
            type="button"
            onClick={() => handleSendText()}
            disabled={currentUser.isBanned || currentUser.isMuted}
            className="p-2 rounded-xl bg-[#1E96E8] hover:bg-[#1982CC] text-white shadow-sm active:scale-95 transition-transform shrink-0 disabled:opacity-40 min-h-[38px] min-w-[38px] flex items-center justify-center cursor-pointer"
            title="إرسال"
          >
            <Send className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={isRecordingVoice ? handleStopVoiceRecordAndSend : handleStartVoiceRecord}
            disabled={currentUser.isBanned || currentUser.isMuted}
            className={`p-2 rounded-xl transition-all shrink-0 disabled:opacity-40 min-h-[38px] min-w-[38px] flex items-center justify-center cursor-pointer ${
              isRecordingVoice 
                ? 'bg-red-600 text-white animate-pulse' 
                : 'bg-slate-100 text-slate-700 hover:text-[#1E96E8] hover:bg-sky-50 border border-slate-200'
            }`}
            title="تسجيل رسالة صوتية"
          >
            <Mic className="w-4 h-4" />
          </button>
        )}

      </div>

      {/* Arabic Music Player Modal */}
      <ArabicMusicPlayerModal
        isOpen={isMusicModalOpen}
        onClose={() => setIsMusicModalOpen(false)}
        roomTitle={room.title}
        isHost={isModerator}
      />

      {/* Room Settings & Moderator Control Modal (Light Theme with Framer Motion) */}
      <AnimatePresence>
        {isModeratorPanelOpen && isModerator && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/45 backdrop-blur-sm p-4"
            onClick={() => setIsModeratorPanelOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className="w-full max-w-sm bg-white border border-amber-300 rounded-2xl shadow-2xl p-4 space-y-3 text-slate-900 max-h-[88vh] overflow-y-auto"
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <SlidersHorizontal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black text-slate-900">إعدادات الغرفة والمشرفين</h3>
                  <p className="text-[10px] text-slate-500 truncate max-w-[200px]">{room.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsModeratorPanelOpen(false)}
                className="text-slate-400 hover:text-slate-800 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Room Lock Setting (Managers Only) */}
            <div className={`p-3 rounded-xl border transition-colors space-y-2 ${
              liveIsLocked
                ? 'bg-rose-50/90 border-rose-200'
                : 'bg-emerald-50/60 border-emerald-200'
            }`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    liveIsLocked ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                  }`}>
                    {liveIsLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 text-right">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-black text-slate-900">قفل الغرفة</span>
                      <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-black ${
                        liveIsLocked
                          ? 'bg-rose-600 text-white'
                          : 'bg-emerald-600 text-white'
                      }`}>
                        {liveIsLocked ? 'مقفلة' : 'مفتوحة'}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-slate-600 leading-snug mt-0.5">
                      {liveIsLocked
                        ? 'الغرفة مقفلة حالياً — يمنع دخول أي عضو جديد.'
                        : 'الغرفة مفتوحة — يمكن للأعضاء الجدد الدخول الآن.'}
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleRoomLock}
                className={`w-full py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer shadow-xs ${
                  liveIsLocked
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
              >
                {liveIsLocked ? (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    <span>فتح الغرفة للأعضاء</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>قفل الغرفة ومنع الدخول</span>
                  </>
                )}
              </button>
            </div>

            {/* Pinned Message */}
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <label className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
                <Pin className="w-3.5 h-3.5" />
                <span>تثبيت رسالة في أعلى الشات:</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newPinText}
                  onChange={(e) => setNewPinText(e.target.value)}
                  placeholder="اكتب الإعلان..."
                  className="flex-1 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
                <button
                  onClick={handlePinCustomMessage}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs"
                >
                  تثبيت
                </button>
              </div>
            </div>

            {/* Mute Speakers (Voice rooms) */}
            {!isTextOnly && (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <label className="text-[11px] font-bold text-amber-700 flex items-center gap-1.5">
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>كتم المايكات للمتحدثين:</span>
                </label>
                <button
                  onClick={handleMuteAllSpeakers}
                  className="w-full py-1.5 px-2 rounded-lg bg-amber-100 border border-amber-300 text-amber-800 hover:bg-amber-200 text-xs font-bold flex items-center justify-center gap-1"
                >
                  <VolumeX className="w-3 h-3" />
                  <span>كتم جميع المايكات</span>
                </button>
              </div>
            )}

            {/* Room Background Theme Customization (Room Managers) */}
            <div className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-indigo-800 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5" />
                  <span>خلفية الغرفة المخصصة:</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIsModeratorPanelOpen(false);
                    setIsWallpapersModalOpen(true);
                  }}
                  className="text-[10.5px] font-black text-indigo-700 hover:text-indigo-900 bg-white px-2 py-0.5 rounded-lg border border-indigo-200 shadow-2xs"
                >
                  عرض الكل 🎨
                </button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ROOM_BACKGROUND_THEMES.slice(0, 7).map((theme) => {
                  const isSelected = effectiveRoomBackground === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => handleSelectRoomBackground(theme.id)}
                      title={theme.name}
                      style={
                        theme.id === 'default'
                          ? { background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)' }
                          : theme.style
                      }
                      className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-all active:scale-95 ${
                        isSelected
                          ? 'border-indigo-600 ring-2 ring-indigo-300 scale-110'
                          : 'border-white shadow-xs hover:scale-105'
                      }`}
                    >
                      {isSelected && (
                        <Check className={`w-3.5 h-3.5 ${theme.isDark ? 'text-white' : 'text-indigo-700'}`} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Kick user */}
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="text-[11px] font-bold text-red-700 flex items-center gap-1.5">
                <X className="w-3.5 h-3.5" />
                <span>طرد مستخدم من الغرفة:</span>
              </label>
              <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                {Array.from(
                  uniqueMessages
                    .filter(
                      (m) =>
                        m.senderId &&
                        m.senderId !== currentUser.id &&
                        m.senderId !== 'system_bot' &&
                        !bannedUserIds.includes(m.senderId)
                    )
                    .reduce((acc, m) => {
                      if (!acc.has(m.senderId)) acc.set(m.senderId, m);
                      return acc;
                    }, new Map<string, Message>())
                    .values()
                )
                  .slice(0, 5)
                  .map((m) => (
                    <div key={`kick_${m.senderId}`} className="flex items-center justify-between p-1.5 rounded-lg bg-white border border-slate-200 text-xs">
                      <span className="text-slate-900 font-bold truncate max-w-[180px]">{m.senderName}</span>
                      <button
                        onClick={() => handleKickUser(m.senderId, m.senderName)}
                        className="px-2 py-0.5 rounded bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold"
                      >
                        طرد 🚪
                      </button>
                    </div>
                  ))}
              </div>
            </div>

            {/* Purge Room Messages (God Mode / Moderator Clear) */}
            <button
              type="button"
              onClick={async () => {
                sounds.playMicToggle(false);
                await purgeRoomMessages(room.id);
                setIsModeratorPanelOpen(false);
                toast.success('تم تفريغ جميع رسائل الغرفة بنجاح 🧹');
              }}
              className="w-full py-2 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>تفريغ رسائل الغرفة 🧹</span>
            </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unified ChatWallpapersModal handles both personal wallpapers & room backgrounds */}

      {/* Join Requests Manager Modal */}
      <JoinRequestsManagerModal
        isOpen={isJoinRequestsOpen}
        onClose={() => setIsJoinRequestsOpen(false)}
        requests={pendingJoinRequests}
        onAccept={handleAcceptJoinRequest}
        onReject={handleRejectJoinRequest}
        roomTitle={room.title}
      />

      {/* Floating Heart Animations on Double-Tap */}
      {floatingHearts.map((h) => (
        <motion.div
          key={h.id}
          initial={{ scale: 0.4, opacity: 1, y: 0 }}
          animate={{ scale: [0.4, 1.8, 1.4], opacity: [1, 1, 0], y: -90 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          style={{ left: Math.max(10, h.x - 20), top: Math.max(10, h.y - 40) }}
          className="fixed z-50 pointer-events-none text-4xl select-none filter drop-shadow-[0_0_12px_rgba(244,63,94,0.8)]"
        >
          ❤️
        </motion.div>
      ))}

      {/* Invite Members Copied Toast */}
      {inviteToastOpen && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[300] bg-emerald-600 text-white text-xs font-bold px-4 py-2 rounded-2xl shadow-2xl flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4" />
          <span>تم نسخ رابط دعوة الغرفة! شاركه مع أصدقائك 👥</span>
        </div>
      )}

      {/* Reaction Users Details Modal (Light Theme) */}
      {reactionUsersModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-sm animate-fade-in" dir="rtl">
          <div className="w-full max-w-xs bg-white border border-slate-200 rounded-3xl p-4 shadow-2xl text-right space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="flex items-center gap-2">
                <span className="text-xl">{reactionUsersModal.emoji}</span>
                <h4 className="text-xs font-black text-slate-900">المتفاعلون ({reactionUsersModal.users.length})</h4>
              </div>
              <button onClick={() => setReactionUsersModal(null)} className="p-1 rounded-full bg-slate-100 text-slate-500 hover:text-slate-900">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {reactionUsersModal.users.map((uname, i) => (
                <div key={i} className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-900">
                  <span className="text-emerald-500">●</span>
                  <span className="font-bold">{uname}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Floating Message Action Context Menu (High-Contrast Light & Dark Mode) */}
      {activeContextMenu && (
        <div 
          className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in"
          onClick={() => setActiveContextMenu(null)}
        >
          <div 
            data-preserve-light="true"
            className="w-full max-w-xs bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xl space-y-2 text-right text-slate-900 animate-in zoom-in-95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div className="min-w-0 flex-1">
                <span className="text-xs font-black text-slate-900 block">خيارات الرسالة</span>
                {(activeContextMenu.msg.content || activeContextMenu.msg.text) && (
                  <p className="text-[11px] font-bold text-slate-600 truncate mt-0.5">
                    {activeContextMenu.msg.senderName}: {filterInappropriateText(activeContextMenu.msg.content || activeContextMenu.msg.text || '')}
                  </p>
                )}
              </div>
              <button onClick={() => setActiveContextMenu(null)} className="text-slate-500 hover:text-slate-900 p-1 shrink-0 cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Quick Reactions (Strictly 4 options) */}
            <div className="flex items-center justify-around py-1.5 bg-slate-50 rounded-xl border border-slate-200">
              {PUBLIC_REACTION_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    toggleMessageReaction(
                      room.id,
                      activeContextMenu.msg.id,
                      em,
                      currentUser.id,
                      currentUser.name,
                      activeContextMenu.msg
                    );
                    setActiveContextMenu(null);
                  }}
                  className="text-xl hover:scale-125 active:scale-95 transition-transform p-1"
                >
                  {em}
                </button>
              ))}
            </div>

            {/* Reply Option */}
            <button
              onClick={() => {
                updateReplyingTo(activeContextMenu.msg);
                setActiveContextMenu(null);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold flex items-center gap-2 transition"
            >
              <Reply className="w-4 h-4 text-amber-500" />
              <span>رد على هذه الرسالة</span>
            </button>

            {/* Copy Text Option */}
            {activeContextMenu.msg.content && (
              <button
                onClick={() => {
                  navigator.clipboard.writeText(activeContextMenu.msg.content);
                  sounds.playMessageReceived();
                  setActiveContextMenu(null);
                  toast.success('تم نسخ نص الرسالة 📋');
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold flex items-center gap-2 transition"
              >
                <Copy className="w-4 h-4 text-indigo-600" />
                <span>نسخ نص الرسالة</span>
              </button>
            )}

            {/* Pin / Unpin Message Option (Room Moderators only) */}
            {isModerator && (
              <button
                type="button"
                onClick={() => {
                  if (pinnedMessage?.id === activeContextMenu.msg.id) {
                    handleUnpin();
                  } else {
                    handlePinExistingMessage(activeContextMenu.msg);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-2 transition"
              >
                <Pin className="w-4 h-4 text-amber-600" />
                <span>
                  {pinnedMessage?.id === activeContextMenu.msg.id
                    ? 'إلغاء تثبيت الرسالة 📌'
                    : 'تثبيت الرسالة في أعلى الغرفة 📌'}
                </span>
              </button>
            )}

            {/* Delete Message Option */}
            {(activeContextMenu.msg.senderId === currentUser.id || isUserAdminOrOwner(currentUser)) && (
              <button
                onClick={() => handleDeleteMessage(activeContextMenu.msg.id)}
                className="w-full px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2 transition"
              >
                <Trash2 className="w-4 h-4 text-red-600" />
                <span>حذف الرسالة نهائياً (للجميع) 🗑️</span>
              </button>
            )}

            {/* Quick Report Button */}
            {activeContextMenu.msg.senderId !== currentUser.id && activeContextMenu.msg.senderId !== 'system_bot' && (
              <button
                type="button"
                onClick={async () => {
                  const target = activeContextMenu.msg;
                  setActiveContextMenu(null);
                  const res = await submitUserReport({
                    reporterId: currentUser.id,
                    reporterName: currentUser.name,
                    reportedUserId: target.senderId,
                    reportedUserName: target.senderName,
                    reason: 'مخالفة في الغرفة العامة',
                    details: (target.content || target.text || '').slice(0, 120),
                    contextType: 'room',
                    contextId: room.id,
                    timestamp: Date.now(),
                  });
                  toast.success(
                    res.autoMuted
                      ? 'تم إرسال البلاغ وتطبيق الكتم الوقائي تلقائياً 🛡️'
                      : 'تم إرسال البلاغ للإدارة بنجاح 🚩'
                  );
                }}
                className="w-full px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2 transition cursor-pointer"
              >
                <Flag className="w-4 h-4 text-rose-600" />
                <span>إبلاغ عن الرسالة / العضو 🚩</span>
              </button>
            )}

            {/* Quick Moderator Actions: Mute / Kick / Ban */}
            {isModerator && activeContextMenu.msg.senderId !== currentUser.id && activeContextMenu.msg.senderId !== 'system_bot' && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    const target = activeContextMenu.msg;
                    setActiveContextMenu(null);
                    await adminUpdateUser(target.senderId, { isMuted: true });
                    toast.warning(`تم كتم ${target.senderName} 🔇`);
                  }}
                  className="py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
                >
                  <VolumeX className="w-3 h-3" />
                  <span>كتم</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = activeContextMenu.msg;
                    setActiveContextMenu(null);
                    handleKickUser(target.senderId, target.senderName);
                  }}
                  className="py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ShieldAlert className="w-3 h-3" />
                  <span>طرد</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = activeContextMenu.msg;
                    setActiveContextMenu(null);
                    await adminUpdateUser(target.senderId, { isBanned: true });
                    handleKickUser(target.senderId, target.senderName);
                    toast.security(`تم حظر ${target.senderName} نهائياً 🚫`);
                  }}
                  className="py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Ban className="w-3 h-3" />
                  <span>حظر</span>
                </button>
              </div>
            )}

            <button
              onClick={() => setActiveContextMenu(null)}
              className="w-full py-1.5 text-center text-[11px] text-slate-500 hover:text-slate-800 font-bold"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Unified UserProfileModal handles all member quick interactions via App */}

      {/* Room Image Lightbox Modal */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 z-[220] bg-slate-900/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            className="absolute top-4 left-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="معاينة الصورة"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl shadow-2xl object-contain"
          />
        </div>
      )}

      {/* Unified Chat Wallpaper, Notifications Background & Room Background Modal */}
      <ChatWallpapersModal
        isOpen={isWallpapersModalOpen}
        onClose={() => setIsWallpapersModalOpen(false)}
        currentUser={currentUser}
        onUpdateUser={onUpdateUser}
        onOpenWallet={isStrictOwner ? undefined : onOpenWallet}
        isModerator={isModerator}
        roomTitle={room.title}
        activeRoomBackground={effectiveRoomBackground}
        onSelectRoomBackground={handleSelectRoomBackground}
        initialMode={wallpapersModalMode}
      />

      {/* In-Room Invite Members Modal */}
      {isInviteModalOpen && (
        <div
          dir="rtl"
          onClick={() => setIsInviteModalOpen(false)}
          className="fixed inset-0 z-[220] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh] text-right"
          >
            <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/70 dark:border-amber-700/35 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-purple-700 dark:text-amber-300" />
                <div>
                  <h3 className="text-sm font-black">دعوة أعضاء إلى الغرفة</h3>
                  <p className="text-[11px] text-purple-900/75 dark:text-amber-100/75 truncate max-w-[220px]">{room.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/80 dark:bg-white/15 hover:bg-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={inviteSearch}
                  onChange={(e) => setInviteSearch(e.target.value)}
                  placeholder="ابحث عن عضو متصل لدعوته..."
                  className="flex-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={handleInviteMembers}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ الرابط</span>
                </button>
              </div>
            </div>

            <div className="p-3 overflow-y-auto flex-1 space-y-2 bg-slate-50/70 dark:bg-slate-950/60">
              {onlineUsersList
                .filter((u) => u.id !== currentUser.id && (!inviteSearch.trim() || u.name.toLowerCase().includes(inviteSearch.trim().toLowerCase())))
                .map((u) => {
                  const alreadyInvited = Boolean(invitedUserIds[u.id]);
                  return (
                    <div
                      key={u.id}
                      className="p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarWithFrame user={u} size="sm" showOnlineDot />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-slate-900 dark:text-white truncate">{u.name}</div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">{u.countryFlag || '🇪🇬'} متصل الآن</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={alreadyInvited}
                        onClick={async () => {
                          setInvitedUserIds((prev) => ({ ...prev, [u.id]: true }));
                          await sendRoomInvitation({
                            roomId: room.id,
                            roomTitle: room.title,
                            isPrivate: Boolean(room.isPrivate),
                            fromUser: currentUser,
                            targetUserId: u.id,
                          });
                          toast.success(`تم إرسال دعوة الغرفة إلى ${u.name} ✉️`);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black shrink-0 transition cursor-pointer ${
                          alreadyInvited
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                        }`}
                      >
                        {alreadyInvited ? 'تمت الدعوة ✓' : 'دعوة'}
                      </button>
                    </div>
                  );
                })}
              {onlineUsersList.filter((u) => u.id !== currentUser.id).length === 0 && (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا يوجد أعضاء آخرون متصلون الآن — يمكنك نسخ رابط الغرفة ومشاركته.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Close Room Confirmation Modal */}
      {isCloseRoomConfirmOpen && onCloseRoom && (
        <div
          dir="rtl"
          onClick={() => setIsCloseRoomConfirmOpen(false)}
          className="fixed inset-0 z-[230] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-3xl p-5 shadow-2xl space-y-4 text-right"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">تأكيد إغلاق الغرفة</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">{room.title}</p>
              </div>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              هل أنت متأكد من إغلاق هذه الغرفة نهائياً؟ سيتم إخراج جميع المتواجدين وإزالتها من القائمة.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsCloseRoomConfirmOpen(false);
                  onCloseRoom(room.id);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition cursor-pointer"
              >
                نعم، إغلاق الغرفة
              </button>
              <button
                type="button"
                onClick={() => setIsCloseRoomConfirmOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-Room Chat Games Modal (Saraha & Would You Rather) */}
      {isRoomGamesOpen && (
        <div
          dir="rtl"
          onClick={() => setIsRoomGamesOpen(false)}
          className="fixed inset-0 z-[225] bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh] text-right"
          >
            <div className="p-3.5 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/70 dark:border-amber-700/35 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Gamepad2 className="w-4 h-4 text-purple-700 dark:text-amber-300 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-black truncate">ألعاب الغرفة التفاعلية</h3>
                  <p className="text-[10.5px] text-purple-900/75 dark:text-amber-100/75 truncate">{room.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRoomGamesOpen(false)}
                className="w-8 h-8 rounded-full bg-white/80 dark:bg-white/15 hover:bg-white flex items-center justify-center cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-1.5 bg-slate-50 dark:bg-slate-950 shrink-0">
              <button
                type="button"
                onClick={() => setActiveRoomGameMode('saraha')}
                className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  activeRoomGameMode === 'saraha'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <MessageSquareHeart className="w-3.5 h-3.5" />
                <span>لعبة الصراحة</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveRoomGameMode('would_you_rather')}
                className={`py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  activeRoomGameMode === 'would_you_rather'
                    ? 'bg-[#1E96E8] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Scale className="w-3.5 h-3.5" />
                <span>لو خيروك</span>
              </button>
            </div>

            <div className="p-3 overflow-y-auto flex-1">
              <ChatGamesPanel
                scopeId={roomGameScopeId}
                mode={activeRoomGameMode}
                currentUser={currentUser}
                externalState={roomGameState}
                onPostToRoomChat={(text) => {
                  onSendMessage({
                    roomId: room.id,
                    senderId: currentUser.id,
                    senderName: currentUser.name,
                    senderAvatar: currentUser.avatar,
                    senderRole: currentUser.role,
                    senderVipBadge: currentUser.vipBadge,
                    badges: currentUser.badges || ['عضو نشط'],
                    type: 'text',
                    content: text,
                    text,
                    timestamp: Date.now(),
                    status: 'sent',
                  });
                  toast.success('تمت مشاركة تحدي اللعبة في الشات 📢');
                }}
              />
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
