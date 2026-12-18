import React, { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { 
  X, 
  Bell, 
  Trash2
} from 'lucide-react';

import { RealtimeUserNotification } from '../services/firebase';
import { getNotificationBgPresetById } from '../data/wallpapers';
import { formatCompactArabicDateTime, formatRelativeArabicTime } from '../utils/dateFormat';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenWallet: () => void;
  realtimeNotifications?: RealtimeUserNotification[];
  onMarkAsRead?: (notificationId: string) => void;
  onMarkAllAsRead?: () => void;
  onDeleteNotification?: (notificationId: string) => void;
  onClearAllNotifications?: () => void;
  unreadCount?: number;
  highlightedUnreadIds?: string[];
  notificationBgPresetId?: string;
  onNotificationClick?: (notification: RealtimeUserNotification) => void;
}

function getCategoryMeta(kind: RealtimeUserNotification['kind']) {
  if (kind === 'forum_post' || kind === 'forum_like' || kind === 'forum_comment' || kind === 'forum_mention') {
    return {
      icon: kind === 'forum_post' ? '📝' : kind === 'forum_like' ? '🌸' : kind === 'forum_mention' ? '@' : '💬',
      catLabel: 'المنتدى',
      title:
        kind === 'forum_post'
          ? 'منشور جديد في المنتدى'
          : kind === 'forum_like'
          ? 'إعجاب في المنتدى'
          : kind === 'forum_mention'
          ? 'إشارة لك في المنتدى'
          : 'تعليق في المنتدى',
      badgeClass: 'bg-pink-100 text-pink-800 border-pink-300 dark:bg-pink-950/70 dark:text-pink-200 dark:border-pink-800',
      accentBorderClass: 'border-r-4 border-r-pink-500',
      iconBgClass: 'bg-pink-100/90 dark:bg-pink-950/60 border-pink-200 dark:border-pink-800',
    };
  }
  if (kind === 'story' || kind === 'story_like' || kind === 'story_comment' || kind === 'story_view' || kind === 'story_follow') {
    return {
      icon: kind === 'story' ? '✨' : kind === 'story_like' ? '📸' : '💜',
      catLabel: 'القصص',
      title:
        kind === 'story'
          ? 'قصة جديدة من صديق'
          : kind === 'story_like'
          ? 'إعجاب بقصتك'
          : kind === 'story_view'
          ? 'مشاهدة لقصتك'
          : 'تعليق على قصتك',
      badgeClass: 'bg-violet-100 text-violet-800 border-violet-300 dark:bg-violet-950/70 dark:text-violet-200 dark:border-violet-800',
      accentBorderClass: 'border-r-4 border-r-violet-500',
      iconBgClass: 'bg-violet-100/90 dark:bg-violet-950/60 border-violet-200 dark:border-violet-800',
    };
  }
  if (kind === 'room_created' || kind === 'room_reply') {
    return {
      icon: kind === 'room_reply' ? '💬' : '🎙️',
      catLabel: 'الغرف',
      title: kind === 'room_reply' ? 'رد أو منشن في الغرفة' : 'غرفة جديدة من صديق',
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800',
      accentBorderClass: 'border-r-4 border-r-amber-500',
      iconBgClass: 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
    };
  }
  if (kind === 'friend_request' || kind === 'friend_accept' || kind === 'friend_reject') {
    return {
      icon: '🤝',
      catLabel: 'الصداقة',
      title: kind === 'friend_accept' ? 'تم قبول طلب صداقتك' : kind === 'friend_reject' ? 'تم رفض طلب صداقتك' : 'طلب صداقة جديد',
      badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-800',
      accentBorderClass: 'border-r-4 border-r-emerald-500',
      iconBgClass: 'bg-emerald-100/90 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800',
    };
  }
  if (kind === 'ludo_invite') {
    return {
      icon: '🎲',
      catLabel: 'اللودو',
      title: 'دعوة لطاولة اللودو',
      badgeClass: 'bg-cyan-100 text-cyan-900 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-200 dark:border-cyan-800',
      accentBorderClass: 'border-r-4 border-r-cyan-500',
      iconBgClass: 'bg-cyan-100/90 dark:bg-cyan-950/60 border-cyan-200 dark:border-cyan-800',
    };
  }
  if (kind === 'promotion') {
    return {
      icon: '👑',
      catLabel: 'ترقية',
      title: 'ترقية رتبة جديدة',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
      accentBorderClass: 'border-r-4 border-r-amber-500',
      iconBgClass: 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700',
    };
  }
  if (kind === 'broadcast') {
    return {
      icon: '📢',
      catLabel: 'إعلان إداري',
      title: 'تعميم عام من الإدارة',
      badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-200 dark:border-indigo-700',
      accentBorderClass: 'border-r-4 border-r-indigo-500',
      iconBgClass: 'bg-indigo-100/90 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700',
    };
  }
  if (kind === 'admin_coins') {
    return {
      icon: '🪙',
      catLabel: 'الكوينز',
      title: 'تحديث رصيد الكوينز',
      badgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-300 dark:bg-yellow-950/70 dark:text-yellow-200 dark:border-yellow-700',
      accentBorderClass: 'border-r-4 border-r-yellow-500',
      iconBgClass: 'bg-yellow-100/90 dark:bg-yellow-950/60 border-yellow-300 dark:border-yellow-700',
    };
  }
  if (kind === 'admin_kick' || kind === 'admin_mute' || kind === 'admin_ban' || kind === 'admin_notice') {
    return {
      icon: kind === 'admin_mute' ? '🔇' : kind === 'admin_ban' ? '🚫' : kind === 'admin_kick' ? '🚪' : '🛡️',
      catLabel: 'إداري',
      title:
        kind === 'admin_kick'
          ? 'طرد من الغرفة'
          : kind === 'admin_mute'
          ? 'تحديث حالة الكتم'
          : kind === 'admin_ban'
          ? 'تقييد الحساب'
          : 'تنبيه إداري',
      badgeClass: 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-800',
      accentBorderClass: 'border-r-4 border-r-rose-500',
      iconBgClass: 'bg-rose-100/90 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800',
    };
  }
  if (kind === 'app_update') {
    return {
      icon: '🚀',
      catLabel: 'تحديث',
      title: 'تحديث جديد للتطبيق',
      badgeClass: 'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/70 dark:text-sky-200 dark:border-sky-800',
      accentBorderClass: 'border-r-4 border-r-sky-500',
      iconBgClass: 'bg-sky-100/90 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800',
    };
  }
  return {
    icon: '🔔',
    catLabel: 'النظام',
    title: 'إشعار عام',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-800',
    accentBorderClass: 'border-r-4 border-r-amber-500',
    iconBgClass: 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800',
  };
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  realtimeNotifications = [],
  onMarkAsRead,
  onMarkAllAsRead,
  onDeleteNotification,
  onClearAllNotifications,
  unreadCount = 0,
  highlightedUnreadIds = [],
  notificationBgPresetId,
  onNotificationClick,
}) => {
  const clickLockRef = useRef<number>(0);
  const allowedKinds = new Set([
    'forum_post',
    'forum_like',
    'forum_comment',
    'forum_mention',
    'story',
    'story_like',
    'story_comment',
    'story_view',
    'story_follow',
    'room_created',
    'room_reply',
    'friend_request',
    'friend_accept',
    'friend_reject',
    'ludo_invite',
    'promotion',
    'broadcast',
    'admin_notice',
    'admin_mute',
    'admin_ban',
    'admin_kick',
    'admin_coins',
  ]);
  const highlightedSet = new Set(highlightedUnreadIds);
  const activePreset = getNotificationBgPresetById(notificationBgPresetId);

  const notifications = realtimeNotifications
    .filter((n) => n && allowedKinds.has(n.kind))
    .map((n) => {
      const meta = getCategoryMeta(n.kind);
      const actor = n.actorName?.trim();
      const computedTitle =
        actor && n.kind !== 'app_update'
          ? `${meta.title} • ${actor}`
          : meta.title;
      return {
        id: n.id,
        raw: n,
        icon: meta.icon,
        catLabel: meta.catLabel,
        badgeClass: meta.badgeClass,
        accentBorderClass: meta.accentBorderClass,
        iconBgClass: meta.iconBgClass,
        title: computedTitle,
        desc: n.message,
        time: `${formatRelativeArabicTime(n.createdAt)} • ${formatCompactArabicDateTime(n.createdAt, '')}`,
        isNew: !n.isRead || highlightedSet.has(n.id),
        isDbUnread: !n.isRead,
      };
    });
  const hasUnread = notifications.some((n) => n.isDbUnread);
  const badgeCount = Math.max(
    unreadCount,
    notifications.filter((n) => n.isNew).length
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[80vh]"
          >
        
        {/* Header */}
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/80 dark:border-amber-400/25 text-[#2A1747] dark:text-amber-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/80 dark:bg-white/15 text-purple-700 dark:text-amber-300 flex items-center justify-center border border-purple-200/80 dark:border-white/25 shrink-0 backdrop-blur-xs">
              <Bell className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-black text-[#2A1747] dark:text-amber-50 truncate">إشعارات المنتدى والقصص والغرف</h3>
            {badgeCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 border border-white/60 text-white text-[10px] font-black tabular-nums shrink-0">
                {badgeCount > 99 ? '99+' : badgeCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {hasUnread && onMarkAllAsRead && (
              <button
                type="button"
                onClick={onMarkAllAsRead}
                className="px-2.5 py-1 rounded-full bg-white/95 hover:bg-white text-indigo-800 text-[11px] font-bold transition cursor-pointer shadow-2xs"
              >
                قراءة الكل
              </button>
            )}
            {notifications.length > 0 && onClearAllNotifications && (
              <button
                type="button"
                onClick={onClearAllNotifications}
                className="px-2.5 py-1 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-300/60 text-[11px] font-bold transition cursor-pointer shadow-2xs"
              >
                مسح الكل
              </button>
            )}
            <button onClick={onClose} className="p-1.5 rounded-full text-[#2A1747] dark:text-amber-50 bg-white/80 hover:bg-white dark:bg-white/15 dark:hover:bg-white/25 border border-purple-200/80 dark:border-white/25 transition cursor-pointer backdrop-blur-xs">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* List */}
        <div className="p-3 space-y-2 overflow-y-auto bg-slate-50/70 dark:bg-slate-950/70">
          {notifications.length === 0 ? (
            <div className="py-10 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
              لا توجد إشعارات جديدة للمنتدى أو القصص حالياً.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const now = Date.now();
                  if (now - clickLockRef.current < 480) return;
                  clickLockRef.current = now;
                  if (n.isDbUnread && onMarkAsRead) onMarkAsRead(n.id);
                  if (onNotificationClick) {
                    onNotificationClick(n.raw);
                  }
                  onClose();
                }}
                data-preserve-light={n.isNew && !activePreset.isDark ? 'true' : undefined}
                style={
                  n.isNew
                    ? ({
                        background: activePreset.background,
                        borderColor: activePreset.borderColor,
                        color: activePreset.textColor,
                        '--notif-shimmer-color': activePreset.shimmerColor,
                      } as React.CSSProperties)
                    : undefined
                }
                className={`p-3 rounded-2xl border flex items-start gap-3 transition-colors shadow-sm cursor-pointer ${n.accentBorderClass} ${
                  n.isNew
                    ? 'notif-bubble-shimmer'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                }`}
              >
                {n.isNew && (
                  <span aria-hidden="true" className="notif-bubble-shimmer-glaze" />
                )}
                <div className={`relative z-10 w-9 h-9 rounded-xl border flex items-center justify-center text-lg shrink-0 mt-0.5 ${n.iconBgClass}`}>
                  <span>{n.icon}</span>
                </div>
                <div className="relative z-10 flex-1 space-y-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h4
                      className={`text-xs font-black flex flex-wrap items-center gap-1.5 min-w-0 ${
                        n.isNew ? '' : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      <span className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black border shrink-0 ${n.badgeClass}`}>
                        {n.catLabel}
                      </span>
                      <span className="break-words whitespace-normal leading-snug">{n.title}</span>
                      {n.isNew && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: activePreset.dotColor }}
                        />
                      )}
                    </h4>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] shrink-0 ${
                          n.isNew ? 'opacity-80 font-bold' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {n.time}
                      </span>
                      {onDeleteNotification && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteNotification(n.id);
                          }}
                          title="حذف الإشعار"
                          aria-label="حذف الإشعار"
                          className="p-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p
                    className={`text-xs leading-relaxed break-words whitespace-normal ${
                      n.isNew ? 'font-bold opacity-95' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {n.desc}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>

          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

