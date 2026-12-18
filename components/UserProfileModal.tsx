import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  MessageCircle,
  Gift,
  Star,
  UserPlus,
  Check,
  Pencil,
  Flag,
  AlertTriangle,
  Loader2,
  Users,
  Calendar,
  MapPin,
  ArrowRight,
  Shield,
  Ban,
  VolumeX,
  Volume2,
  Coins,
  BadgeCheck,
  Crown,
  Gamepad2,
} from 'lucide-react';
import { User, Friend } from '../types/chat';
import { getRankDisplayMeta, getUsernameOrnaments, hasPrivilegedRank, isPaidMembershipRole, resolveBannerStyle } from '../utils/userRanks';
import { AvatarWithFrame } from './AvatarWithFrame';
import { AvatarCropModal } from './AvatarCropModal';
import {
  auth,
  sendFriendRequest,
  submitUserRating,
  submitUserReport,
  recordProfileVisit,
  subscribeToFriendsList,
  subscribeToOutgoingFriendRequests,
  blockUserInDB,
  unblockUserInDB,
  callOwnerModerationApi,
  OwnerModerationActionType,
} from '../services/firebase';
import { isUserAdminOrOwner, isVerifiedPrimaryOwner } from '../data/seedData';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { formatLastSeenArabic, isUserTrulyOnline } from '../utils/presenceStatus';
import { formatArabicDate, getVipDurationInfo } from '../utils/dateFormat';
import { toast } from '../utils/appToast';
import { realtimeSocket } from '../services/realtimeSocket';

interface UserProfileModalProps {
  user: User | null;
  currentUser: User;
  onlineUsers?: User[];
  allRegisteredUsers?: User[];
  onClose: () => void;
  onOpenPrivateChatWith: (user: User) => void;
  onSendGiftToUser: (user: User) => void;
  onInviteToLudo?: (user: User) => void;
  onAvatarChanged?: (url: string) => void;
  onUpdateUser?: (updated: Partial<User>) => void;
  onOpenVip?: () => void;
}

const ROOM_NAME_MAP: Record<string, string> = {
  room_egypt: 'غرفة شات مصر 1',
  room_egypt2: 'غرفة شات مصر 2',
  room_alex: 'إسكندرية عروس البحر',
  room_saudi: 'غرفة السعودية والخليج',
  room_religious: 'الركن الديني والتآخي',
};

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  user,
  currentUser,
  onlineUsers = [],
  allRegisteredUsers = [],
  onClose,
  onOpenPrivateChatWith,
  onSendGiftToUser,
  onInviteToLudo,
  onAvatarChanged,
  onUpdateUser,
  onOpenVip,
}) => {
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [isAlreadyFriend, setIsAlreadyFriend] = useState(false);
  const [showFriendsSection, setShowFriendsSection] = useState(false);
  const [friendsList, setFriendsList] = useState<Friend[]>([]);
  const [hasRated, setHasRated] = useState(false);
  const [userRating, setUserRating] = useState(user?.ratingPoints || 0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [avatarCropSrc, setAvatarCropSrc] = useState<string | null>(null);
  const [isBlockedByMe, setIsBlockedByMe] = useState<boolean>(false);
  const [isTogglingBlock, setIsTogglingBlock] = useState<boolean>(false);

  // Report User State
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('شتيمة');
  const [reportNotes, setReportNotes] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportSentSuccess, setReportSentSuccess] = useState(false);

  // Exclusive Verified Owner Moderation Controls State
  const [isOwnerPanelOpen, setIsOwnerPanelOpen] = useState(false);
  const [isOwnerActionPending, setIsOwnerActionPending] = useState(false);
  const [customCoinsDelta, setCustomCoinsDelta] = useState('500');
  const [modOverrides, setModOverrides] = useState<Partial<User>>({});

  useEffect(() => {
    if (!user) return;
    setFriendRequestSent(false);
    setHasRated(false);
    setUserRating(user.ratingPoints || 0);
    setShowFriendsSection(false);
    setIsReportOpen(false);
    setReportSentSuccess(false);
    setIsOwnerPanelOpen(false);
    setModOverrides({});
    const localBlocked = (() => {
      try {
        const raw = localStorage.getItem(`shat_masr_blocked_users_${currentUser.id}`);
        return raw ? (JSON.parse(raw) as string[]) : [];
      } catch {
        return [];
      }
    })();
    setIsBlockedByMe(
      Boolean(currentUser.blockedUsers?.includes(user.id) || localBlocked.includes(user.id))
    );

    const targetUid = user.id;
    const unsubFriends = subscribeToFriendsList(targetUid, (loaded) => {
      setFriendsList(loaded || []);
    });

    const unsubMyFriends =
      currentUser?.id && targetUid !== currentUser.id
        ? subscribeToFriendsList(currentUser.id, (myLoaded) => {
            const found = Array.isArray(myLoaded)
              ? myLoaded.some((f) => f?.friendId === targetUid || f?.id === targetUid)
              : false;
            setIsAlreadyFriend(found);
          })
        : () => {};

    const unsubOutgoing =
      currentUser?.id && targetUid !== currentUser.id
        ? subscribeToOutgoingFriendRequests(currentUser.id, (pendingTargetIds) => {
            setFriendRequestSent(pendingTargetIds.has(targetUid));
          })
        : () => {};

    try {
      const friendsRaw = localStorage.getItem(`user_friends_${currentUser.id}`);
      if (friendsRaw) {
        const list = JSON.parse(friendsRaw);
        const found =
          Array.isArray(list) &&
          list.some((f: any) => f?.friendId === user.id || f?.id === user.id);
        setIsAlreadyFriend(Boolean(found));
      } else {
        setIsAlreadyFriend(false);
      }
    } catch {
      setIsAlreadyFriend(false);
    }

    const unsubSocketFriendEvents =
      currentUser?.id && targetUid !== currentUser.id
        ? realtimeSocket.subscribeToFriendEvents((ev) => {
            if (
              ev.type === 'FRIEND_REMOVED' &&
              ((ev.userId === currentUser.id && ev.friendId === targetUid) ||
                (ev.userId === targetUid && ev.friendId === currentUser.id))
            ) {
              setIsAlreadyFriend(false);
              setFriendRequestSent(false);
            } else if (
              ev.type === 'FRIENDS_LIST_UPDATED' &&
              ev.userId === currentUser.id &&
              Array.isArray(ev.friends)
            ) {
              setIsAlreadyFriend(ev.friends.some((f: any) => f?.friendId === targetUid || f?.id === targetUid));
              if (ev.friendId === targetUid) {
                setFriendRequestSent(false);
              }
            }
          })
        : () => {};

    if (user.id && currentUser?.id && user.id !== currentUser.id) {
      recordProfileVisit(user.id, currentUser).catch(() => {});
    }

    return () => {
      unsubFriends();
      unsubMyFriends();
      unsubOutgoing();
      unsubSocketFriendEvents();
    };
  }, [user?.id, user?.ratingPoints, currentUser.id]);

  if (!user) return null;

  const isMe = user.id === currentUser.id;
  const liveOnlineRecord = onlineUsers.find((u) => u.id === user.id);
  const regRecord = allRegisteredUsers.find((u) => u.id === user.id);
  const mergedUser: User = {
    ...regRecord,
    ...user,
    ...liveOnlineRecord,
    ...modOverrides,
  };
  const rankMeta = getRankDisplayMeta(mergedUser.role, mergedUser.vipBadge);
  const mergedRankMeta = rankMeta;
  const isPrivileged = hasPrivilegedRank(mergedUser.role);
  const canHaveCustomCover = isPaidMembershipRole(mergedUser.role);
  const ornaments = getUsernameOrnaments(mergedUser.role);
  const effectiveCover = canHaveCustomCover && mergedUser.profileBanner
    ? mergedUser.profileBanner
    : mergedUser.profileWallpaper;
  const bannerStyle = resolveBannerStyle(effectiveCover);
  const customWallpaperStyle = canHaveCustomCover && mergedUser.profileWallpaper
    ? resolveBannerStyle(mergedUser.profileWallpaper)
    : undefined;
  const canUseOwnerControls = !isMe && isVerifiedPrimaryOwner(currentUser, auth?.currentUser);

  const runOwnerModeration = async (
    action: OwnerModerationActionType,
    payload: Record<string, unknown>,
    successMsg: string,
    optimisticPatch: Partial<User>
  ) => {
    if (!canUseOwnerControls || isOwnerActionPending) return;
    setIsOwnerActionPending(true);
    try {
      const res = await callOwnerModerationApi({
        targetUserId: mergedUser.id,
        action,
        payload,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر تنفيذ إجراء المالك، تحقق من صلاحية الجلسة والاتصال');
        return;
      }
      const serverCoins =
        res.updates && typeof res.updates.coins === 'number' ? res.updates.coins : undefined;
      setModOverrides((prev) => ({
        ...prev,
        ...optimisticPatch,
        ...(typeof serverCoins === 'number' ? { coins: serverCoins } : {}),
      }));
      toast.success(successMsg);
    } catch (err: any) {
      toast.error(err?.message || 'تعذر تنفيذ إجراء المالك، تحقق من صلاحية الجلسة والاتصال');
    } finally {
      setIsOwnerActionPending(false);
    }
  };

  const isAvailable = isMe
    ? currentUser.status !== 'offline'
    : Boolean(liveOnlineRecord && isUserTrulyOnline(liveOnlineRecord)) || isUserTrulyOnline(user);

  const effectiveStatus = isMe
    ? currentUser.status
    : isAvailable
    ? liveOnlineRecord?.status || user.status || 'online'
    : 'offline';

  const effectiveLastSeen = regRecord?.lastSeen ?? liveOnlineRecord?.lastSeen ?? user.lastSeen;
  const currentRoomId = isMe ? currentUser.currentRoom : liveOnlineRecord?.currentRoom ?? user.currentRoom;
  const currentRoomLabel = currentRoomId
    ? ROOM_NAME_MAP[currentRoomId] || 'متواجد في غرفة عامة'
    : isAvailable
    ? 'في الصفحة الرئيسية'
    : 'غير متواجد في غرفة';

  const statusLabel = !isAvailable
    ? formatLastSeenArabic(effectiveLastSeen)
    : effectiveStatus === 'busy'
    ? 'مشغول'
    : effectiveStatus === 'dnd'
    ? 'لا تزعجني'
    : effectiveStatus === 'in_mic'
    ? 'في مجلس صوتي'
    : 'متصل الآن';

  const joinedLabel = mergedUser.joinedAt
    ? formatArabicDate(mergedUser.joinedAt, 'عضو حديث')
    : 'عضو في شات مصر';
  const vipInfo = getVipDurationInfo(mergedUser);

  const handleSendFriendReq = async () => {
    if (isMe || friendRequestSent || isAlreadyFriend) return;
    if (isBlockedByMe) {
      toast.warning('لا يمكنك إرسال طلب صداقة لمستخدم محظور — قم بإلغاء الحظر أولاً');
      return;
    }
    setFriendRequestSent(true);
    try {
      const ok = await sendFriendRequest(currentUser, user.id, user.name);
      if (ok) {
        toast.social('تم إرسال طلب الصداقة', { description: `إلى ${user.name} 🤝` });
      } else {
        setFriendRequestSent(false);
        toast.error('تعذر إرسال طلب الصداقة حالياً');
      }
    } catch (err: any) {
      setFriendRequestSent(false);
      if (err?.message === 'FRIEND_COOLDOWN_24H') {
        toast.warning('استنى شوية قبل ما تبعت تاني ⏳');
      } else if (err?.message === 'BLOCKED_USER') {
        toast.error('لا يمكن إرسال طلب صداقة بسبب الحظر 🚫');
      } else if (err?.message === 'FRIEND_REQUEST_SAVE_FAILED') {
        toast.error('لم يتم حفظ طلب الصداقة على الخادم. تحقق من الاتصال وحاول مرة أخرى.');
      } else {
        toast.error('تعذر إرسال طلب الصداقة حالياً');
      }
    }
  };

  const handleToggleBlock = async () => {
    if (isMe || isTogglingBlock) return;
    setIsTogglingBlock(true);
    try {
      const nextBlocked = isBlockedByMe
        ? await unblockUserInDB(currentUser.id, user.id)
        : await blockUserInDB(currentUser.id, user.id);
      setIsBlockedByMe(!isBlockedByMe);
      onUpdateUser?.({ blockedUsers: nextBlocked });
      toast.info(
        !isBlockedByMe
          ? `تم حظر ${user.name} — لن يستطيع مراسلتك أو إرسال طلبات صداقة 🚫`
          : `تم إلغاء حظر ${user.name} ✅`
      );
    } finally {
      setIsTogglingBlock(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingReport) return;
    setIsSubmittingReport(true);
    try {
      await submitUserReport({
        reporterId: currentUser.id,
        reporterName: currentUser.name,
        reportedUserId: user.id,
        reportedUserName: user.name,
        reason: reportReason,
        details: reportNotes.trim(),
        timestamp: Date.now(),
      });

      setReportSentSuccess(true);
      setReportNotes('');
      toast.security('تم إرسال البلاغ للإدارة للمراجعة الفورية 🛡️');
      setTimeout(() => {
        setReportSentSuccess(false);
        setIsReportOpen(false);
      }, 1800);
    } catch {
      toast.error('تعذر إرسال البلاغ حالياً، حاول مرة أخرى.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  const handleGiveRating = async () => {
    if (isMe || hasRated) return;
    setHasRated(true);
    setUserRating((prev) => prev + 10);
    toast.success(`تم منح ${user.name} +10 نقاط تقييم ⭐`);
    try {
      const updated = await submitUserRating(currentUser.id, user.id, 10);
      if (typeof updated === 'number') setUserRating(updated);
    } catch {}
  };

  const canUploadFromPhone = isPaidMembershipRole(currentUser.role) || isUserAdminOrOwner(currentUser);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!canUploadFromPhone) {
      toast.warning('تغيير الصورة من الهاتف متاح للأعضاء المُرقّين فقط — يرجى ترقية العضوية أولاً 👑');
      if (onOpenVip) {
        onClose();
        onOpenVip();
      }
      return;
    }
    if (!file || !onAvatarChanged) return;
    if (!file.type.startsWith('image/')) {
      toast.error('يرجى اختيار ملف صورة صالح');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarCropSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      dir="rtl"
      style={customWallpaperStyle}
      className={`fixed inset-0 z-[220] w-full h-[100dvh] ${
        customWallpaperStyle ? 'bg-slate-900' : 'bg-slate-50 dark:bg-slate-950'
      } flex flex-col overflow-hidden animate-in fade-in`}
    >
      {/* Hidden Avatar Uploader */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Pinned Top Colored Profile Header (Rank-Distinct Theme) */}
      <header className={`w-full px-3 sm:px-5 py-2.5 pt-[calc(env(safe-area-inset-top,0px)+0.6rem)] bg-gradient-to-l ${mergedRankMeta.profileHeaderClass} border-b shadow-sm flex items-center justify-between gap-2 shrink-0`}>
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-3 rounded-xl bg-white/20 hover:bg-white/30 border border-white/25 text-white text-xs font-black flex items-center gap-1.5 active:scale-95 transition cursor-pointer backdrop-blur-xs shadow-2xs"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع</span>
        </button>

        <h2 className="text-sm sm:text-base font-black text-white truncate" style={{ fontFamily: "'Cairo', sans-serif" }}>
          الملف الشخصي
        </h2>

        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق"
          className="w-9 h-9 rounded-xl bg-white/20 hover:bg-white/30 border border-white/25 text-white flex items-center justify-center active:scale-95 transition cursor-pointer backdrop-blur-xs shadow-2xs"
        >
          <X className="w-4 h-4" />
        </button>
      </header>

      {/* Scrollable Body */}
      <div
        className={`flex-1 overflow-y-auto overscroll-contain ${customWallpaperStyle ? 'bg-white/82 dark:bg-slate-950/82' : ''}`}
        style={{ fontFamily: "'Cairo', sans-serif" }}
      >
        <div className="max-w-xl mx-auto pb-8">
          {/* Top Banner */}
          <div
            className={`h-32 sm:h-40 relative overflow-hidden ${
              bannerStyle ? 'bg-slate-900' : 'bg-gradient-to-l from-indigo-200 via-sky-100 to-slate-200 dark:from-slate-800 dark:via-indigo-950/60 dark:to-slate-900'
            }`}
            style={bannerStyle}
          />

          {/* Main Profile Card Content: Centered Avatar slightly lower over cover edge */}
          <div className="px-4 pt-2 space-y-3.5 text-center flex flex-col items-center">
            <div className="flex flex-col items-center justify-center -mt-10 relative z-10 w-full gap-1.5">
              <div className="relative inline-flex items-center justify-center mx-auto">
                <div className="rounded-full shadow-lg">
                  <AvatarWithFrame
                    user={{ ...mergedUser, isOnline: isAvailable, status: effectiveStatus }}
                    size="lg"
                    showOnlineDot={isAvailable}
                  />
                </div>
              </div>
              {isMe && onAvatarChanged && (
                <button
                  type="button"
                  onClick={() => {
                    if (!canUploadFromPhone) {
                      toast.warning('تغيير الصورة من الهاتف متاح للأعضاء المُرقّين فقط — يرجى ترقية العضوية أولاً 👑');
                      if (onOpenVip) {
                        onClose();
                        onOpenVip();
                      }
                      return;
                    }
                    fileInputRef.current?.click();
                  }}
                  title="تغيير الصورة الشخصية"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1E96E8] hover:bg-[#1982CC] text-white text-[10.5px] font-black shadow border border-white/80 active:scale-95 transition cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>تعديل الصورة</span>
                </button>
              )}
            </div>

            {/* Centered Name + Ornaments + Rank Badge + Status + Bio */}
            <div className="w-full max-w-md mx-auto flex flex-col items-center text-center space-y-2">
              <div className="flex items-center justify-center gap-1.5 flex-wrap w-full">
                <h3
                  className="text-lg sm:text-xl font-black inline-flex items-center justify-center gap-1 text-center"
                  style={{ fontFamily: "'Cairo', sans-serif" }}
                >
                  <span className={`${mergedRankMeta.nameColorClass} ${ornaments.wrapperClass}`}>
                    {ornaments.prefix}{mergedUser.name}{ornaments.suffix}
                  </span>
                </h3>
                <VerifiedBadge verified={mergedUser.verified} role={mergedUser.role} size="sm" />
                <span className="text-lg shrink-0">{mergedUser.countryFlag || '🇪🇬'}</span>
              </div>

              <div className="flex items-center justify-center gap-2 flex-wrap w-full">
                {mergedRankMeta.isPrivileged ? (
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-black border inline-flex items-center justify-center ${mergedRankMeta.badgeClass}`}>
                    {mergedRankMeta.label}
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200">
                    {mergedRankMeta.label || rankMeta.label}
                  </span>
                )}

                <span
                  className={`text-xs font-bold inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border ${
                    isAvailable
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isAvailable && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />}
                  <span>{statusLabel}</span>
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 font-semibold leading-relaxed max-w-md mx-auto px-2 pt-0.5 text-center">
                {mergedUser.bio?.trim() || 'عضو في مجتمع شات مصر'}
              </p>
            </div>

            {/* Primary Call-To-Action Buttons (Instant Response) */}
            <div className="flex flex-wrap items-center justify-center gap-2 w-full">
              {!isMe && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPrivateChatWith(mergedUser);
                  }}
                  className="flex-1 min-w-[140px] py-3 px-4 rounded-2xl bg-[#1E96E8] hover:bg-[#1982CC] text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm active:scale-95 transition cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>فتح الخاص</span>
                </button>
              )}

              {!isMe && (
                <button
                  type="button"
                  onClick={handleSendFriendReq}
                  disabled={friendRequestSent || isAlreadyFriend}
                  className={`py-3 px-4 rounded-2xl font-black text-xs flex items-center justify-center gap-1.5 border transition active:scale-95 cursor-pointer ${
                    isAlreadyFriend || friendRequestSent
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-slate-800 border-sky-200 dark:border-slate-700 text-sky-800 dark:text-sky-300'
                  }`}
                >
                  {isAlreadyFriend ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>أصدقاء</span>
                    </>
                  ) : friendRequestSent ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>تم الإرسال</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 text-[#1E96E8]" />
                      <span>إضافة صديق</span>
                    </>
                  )}
                </button>
              )}

              {!isMe && onInviteToLudo && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onInviteToLudo(mergedUser);
                  }}
                  className="py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>لعب لودو 🎲</span>
                </button>
              )}

              {canUseOwnerControls && (
                <button
                  type="button"
                  onClick={() => setIsOwnerPanelOpen((prev) => !prev)}
                  className={`py-3 px-4 rounded-2xl font-black text-xs flex items-center justify-center gap-1.5 border transition active:scale-95 cursor-pointer ${
                    isOwnerPanelOpen
                      ? 'bg-amber-600 text-white border-amber-700 shadow-sm'
                      : 'bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <Crown className="w-4 h-4" />
                  <span>إدارة المالك</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="py-3 px-4 rounded-2xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black text-xs active:scale-95 transition cursor-pointer"
              >
                إغلاق
              </button>
            </div>

            {/* Exclusive Server-Verified Primary Owner Control Panel */}
            {canUseOwnerControls && isOwnerPanelOpen && (
              <div className="p-3.5 rounded-2xl bg-amber-50/90 dark:bg-slate-900 border-2 border-amber-300/90 dark:border-amber-700/70 text-right space-y-3 shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 dark:border-slate-800 pb-2">
                  <div className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200 font-black text-xs">
                    <Shield className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>تحكم المالك المباشر (موثق بالسيرفر)</span>
                  </div>
                  {isOwnerActionPending && <Loader2 className="w-4 h-4 animate-spin text-amber-600 shrink-0" />}
                </div>

                {/* Role / VIP Promotion */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-black text-slate-700 dark:text-slate-300">
                    تغيير الرتبة / VIP:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'member', label: 'عضو عادي' },
                        { id: 'vip_bronze', label: 'برونزي VIP' },
                        { id: 'vip_silver', label: 'فضي VIP' },
                        { id: 'vip_gold', label: 'ذهبي VIP' },
                        { id: 'vip_diamond', label: 'ماسي VIP' },
                        { id: 'admin', label: 'مشرف عام' },
                      ] as const
                    ).map((r) => {
                      const active = mergedUser.role === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          disabled={isOwnerActionPending}
                          onClick={() =>
                            runOwnerModeration(
                              'set_role',
                              { role: r.id },
                              `تم تحديث رتبة ${mergedUser.name} إلى ${r.label} ✅`,
                              { role: r.id }
                            )
                          }
                          className={`px-2.5 py-1 rounded-xl text-[10.5px] font-black border transition cursor-pointer disabled:opacity-50 ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-700'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                          }`}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ban / Mute / Verified Quick Toggles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={isOwnerActionPending}
                    onClick={() => {
                      const nextBanned = !mergedUser.isBanned;
                      runOwnerModeration(
                        'set_ban',
                        { isBanned: nextBanned, durationHours: nextBanned ? 24 : 0 },
                        nextBanned ? `تم حظر ${mergedUser.name} لمدة 24 ساعة 🚫` : `تم فك الحظر عن ${mergedUser.name} ✅`,
                        { isBanned: nextBanned }
                      );
                    }}
                    className={`py-2 px-2 rounded-xl text-[10.5px] font-black border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                      mergedUser.isBanned
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-rose-600 text-white border-rose-700'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>{mergedUser.isBanned ? 'فك الحظر' : 'حظر 24 س'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isOwnerActionPending}
                    onClick={() => {
                      const nextMuted = !mergedUser.isMuted;
                      runOwnerModeration(
                        'set_mute',
                        { isMuted: nextMuted },
                        nextMuted ? `تم كتم ${mergedUser.name} 🔇` : `تم فك كتم ${mergedUser.name} 🔊`,
                        { isMuted: nextMuted }
                      );
                    }}
                    className={`py-2 px-2 rounded-xl text-[10.5px] font-black border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                      mergedUser.isMuted
                        ? 'bg-emerald-600 text-white border-emerald-700'
                        : 'bg-amber-600 text-white border-amber-700'
                    }`}
                  >
                    {mergedUser.isMuted ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>{mergedUser.isMuted ? 'فك الكتم' : 'كتم'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isOwnerActionPending}
                    onClick={() => {
                      const nextVerified = !mergedUser.verified;
                      runOwnerModeration(
                        'set_verified',
                        { verified: nextVerified },
                        nextVerified ? `تم توثيق حساب ${mergedUser.name} ✓` : `تم إزالة التوثيق عن ${mergedUser.name}`,
                        { verified: nextVerified }
                      );
                    }}
                    className={`py-2 px-2 rounded-xl text-[10.5px] font-black border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                      mergedUser.verified
                        ? 'bg-sky-600 text-white border-sky-700'
                        : 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700'
                    }`}
                  >
                    <BadgeCheck className="w-3.5 h-3.5" />
                    <span>{mergedUser.verified ? 'موثق ✓' : 'توثيق'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isOwnerActionPending}
                    onClick={() => {
                      const amt = Math.max(1, parseInt(customCoinsDelta || '500', 10) || 500);
                      runOwnerModeration(
                        'adjust_coins',
                        { amount: amt, mode: 'add', delta: amt },
                        `تم شحن +${amt} كوينز لحساب ${mergedUser.name} 🪙`,
                        { coins: (mergedUser.coins || 0) + amt }
                      );
                    }}
                    className="py-2 px-2 rounded-xl text-[10.5px] font-black bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-700 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>+{customCoinsDelta || '500'} 🪙</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={customCoinsDelta}
                    onChange={(e) => setCustomCoinsDelta(e.target.value)}
                    placeholder="عدد الكوينز..."
                    className="w-28 bg-white dark:bg-slate-800 border border-amber-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-white outline-none"
                  />
                  <button
                    type="button"
                    disabled={isOwnerActionPending}
                    onClick={() => {
                      const amt = Math.max(1, parseInt(customCoinsDelta || '500', 10) || 500);
                      runOwnerModeration(
                        'adjust_coins',
                        { amount: amt, mode: 'deduct', delta: -amt },
                        `تم خصم ${amt} كوينز من حساب ${mergedUser.name}`,
                        { coins: Math.max(0, (mergedUser.coins || 0) - amt) }
                      );
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10.5px] font-black cursor-pointer disabled:opacity-50"
                  >
                    خصم {customCoinsDelta || '500'}
                  </button>
                  <span className="text-[10.5px] font-bold text-slate-500 mr-auto tabular-nums">
                    الرصيد: {(mergedUser.coins || 0).toLocaleString()} 🪙
                  </span>
                </div>
              </div>
            )}

            {/* Structured Organized Info Rows */}
            <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl divide-y divide-sky-100/80 dark:divide-slate-800 text-right shadow-2xs overflow-hidden">
              <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 font-bold flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#1E96E8]" />
                  <span>النوع / الجنس</span>
                </span>
                <span className="font-black text-slate-900 dark:text-white">
                  {mergedUser.gender === 'female' ? 'أنثى 👩' : 'ذكر 👨'}
                  {typeof mergedUser.age === 'number' ? ` • ${mergedUser.age} سنة` : ''}
                </span>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-bold flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#1E96E8]" />
                  <span>تاريخ الانضمام</span>
                </span>
                <span className="font-black text-slate-900 dark:text-white">{joinedLabel}</span>
              </div>

              {vipInfo.isVipTier && (
                <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs bg-amber-50/50 dark:bg-amber-950/25">
                  <span className="text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1.5">
                    <span>👑</span>
                    <span>صلاحية VIP</span>
                  </span>
                  <span className="font-black text-amber-800 dark:text-amber-200">
                    {vipInfo.isExpired
                      ? 'منتهية'
                      : `${vipInfo.remainingLabel}${vipInfo.expiresAt ? ` (${formatArabicDate(vipInfo.expiresAt)})` : ''}`}
                  </span>
                </div>
              )}

              <div className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400 font-bold flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#1E96E8]" />
                  <span>الحالة / الغرفة الحالية</span>
                </span>
                <span className="font-black text-slate-900 dark:text-white truncate max-w-[60%]">
                  {statusLabel} • {currentRoomLabel}
                </span>
              </div>
            </div>

            {/* Quick Friends List Toggle (If Friends Exist) */}
            {friendsList.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800 rounded-2xl overflow-hidden text-right shadow-2xs">
                <button
                  type="button"
                  onClick={() => setShowFriendsSection((prev) => !prev)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-black text-slate-900 dark:text-white hover:bg-sky-50/70 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#1E96E8]" />
                    <span>قائمة الأصدقاء ({friendsList.length})</span>
                  </span>
                  <span className="text-[11px] text-[#1E96E8]">
                    {showFriendsSection ? 'إخفاء ▲' : 'عرض سريع ▼'}
                  </span>
                </button>

                {showFriendsSection && (
                  <div className="px-3 pb-3 pt-1 max-h-52 overflow-y-auto space-y-1.5 border-t border-sky-100">
                    {friendsList.map((f) => {
                      const fId = f.friendId || f.id;
                      return (
                        <div
                          key={fId}
                          className="flex items-center justify-between gap-2 p-2 rounded-xl bg-sky-50/60 border border-sky-100 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <AvatarWithFrame
                              user={{ id: fId, name: f.name, avatar: f.avatar, isOnline: f.isOnline }}
                              size="xs"
                              showOnlineDot={Boolean(f.isOnline)}
                            />
                            <span className="font-bold text-slate-900 truncate">{f.name}</span>
                          </div>
                          {fId !== currentUser.id && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onOpenPrivateChatWith({
                                  id: fId,
                                  name: f.name,
                                  username: f.name.toLowerCase().replace(/\s+/g, '_'),
                                  avatar: f.avatar || '',
                                  bio: f.bio || '',
                                  country: 'مصر',
                                  countryFlag: f.countryFlag || '🇪🇬',
                                  role: (f.role as any) || 'member',
                                  coins: 0,
                                  earningsEgp: 0,
                                  earningsUsd: 0,
                                  vipBadge: f.vipBadge || '',
                                  frameStyle: 'border-slate-300',
                                  profileWallpaper: '',
                                  fontPreference: 'cairo',
                                  isOnline: Boolean(f.isOnline),
                                  status: f.status || (f.isOnline ? 'online' : 'offline'),
                                  joinedAt: '',
                                  gender: 'male',
                                  level: 1,
                                  likesReceived: 0,
                                  giftsReceivedCount: 0,
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#1E96E8] text-white text-[10.5px] font-black shrink-0 cursor-pointer"
                            >
                              خاص
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Quick Stats + Secondary Actions */}
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">التقييم ⭐</span>
                <span className="font-black text-amber-600 dark:text-amber-400 tabular-nums">{userRating}</span>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الهدايا 🎁</span>
                <span className="font-black text-pink-600 dark:text-pink-400 tabular-nums">{mergedUser.giftsReceivedCount || 0}</span>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الإعجابات ❤️</span>
                <span className="font-black text-rose-600 dark:text-rose-400 tabular-nums">{mergedUser.likesReceived || 0}</span>
              </div>
              <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-sky-100 dark:border-slate-800">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">الزيارات 👁️</span>
                <span className="font-black text-[#1E96E8] tabular-nums">{mergedUser.profileVisitsCount || 0}</span>
              </div>
            </div>

            {!isMe && (
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSendGiftToUser(mergedUser);
                  }}
                  className="py-2.5 px-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-pink-50 dark:hover:bg-pink-950/40 border border-pink-200 dark:border-pink-800 text-pink-700 dark:text-pink-300 font-black text-xs flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>هدية</span>
                </button>

                <button
                  type="button"
                  onClick={handleGiveRating}
                  disabled={hasRated}
                  className={`py-2.5 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1 border active:scale-95 transition cursor-pointer ${
                    hasRated
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                      : 'bg-white dark:bg-slate-900 hover:bg-amber-50 dark:hover:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                  <span>{hasRated ? 'تم (+10)' : 'تقييم'}</span>
                </button>

                <button
                  type="button"
                  disabled={isTogglingBlock}
                  onClick={handleToggleBlock}
                  className={`py-2.5 px-2 rounded-xl font-black text-xs flex items-center justify-center gap-1 border active:scale-95 transition cursor-pointer ${
                    isBlockedByMe
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-slate-900 hover:bg-slate-100 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>{isBlockedByMe ? 'فك حظر' : 'حظر'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsReportOpen(true)}
                  className="py-2.5 px-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-black text-xs flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>إبلاغ</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Report User Modal Overlay */}
      {isReportOpen && (
        <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-[230] p-4 flex items-center justify-center animate-in fade-in">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-4 shadow-2xl text-right space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
              <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                <h4 className="font-black text-sm text-slate-900 dark:text-white">إبلاغ عن مخالفة</h4>
              </div>
              <button
                type="button"
                onClick={() => setIsReportOpen(false)}
                className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reportSentSuccess ? (
              <div className="py-8 text-center space-y-2 animate-in zoom-in-95">
                <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-600 flex items-center justify-center mx-auto">
                  <Check className="w-6 h-6" />
                </div>
                <h5 className="text-sm font-black text-slate-900">تم استلام بلاغك بنجاح!</h5>
                <p className="text-xs text-slate-600">
                  تم إرسال إشعار فوري إلى لوحة تحكم الإدارة لاتخاذ الإجراء المناسب.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="space-y-3">
                <div className="text-xs text-slate-600">
                  المستخدم: <span className="font-bold text-slate-900">{user.name}</span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    سبب البلاغ:
                  </label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-rose-400"
                  >
                    <option value="شتيمة">شتيمة 🚫</option>
                    <option value="مضايقة">مضايقة 📩</option>
                    <option value="محتوى غير لائق">محتوى غير لائق ⚠️</option>
                    <option value="حساب وهمي">حساب وهمي 👤</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    تفاصيل إضافية (اختياري):
                  </label>
                  <textarea
                    rows={2}
                    value={reportNotes}
                    onChange={(e) => setReportNotes(e.target.value)}
                    placeholder="اذكر تفاصيل ما حدث باختصار..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-slate-900 outline-none focus:border-rose-400 placeholder:text-slate-400 resize-none"
                  />
                </div>

                <div className="flex items-center gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={isSubmittingReport}
                    className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {isSubmittingReport ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>جارٍ إرسال البلاغ...</span>
                      </>
                    ) : (
                      <>
                        <Flag className="w-3.5 h-3.5" />
                        <span>إرسال البلاغ للإدارة</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsReportOpen(false)}
                    className="px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <AvatarCropModal
        isOpen={Boolean(avatarCropSrc)}
        imageSrc={avatarCropSrc || ''}
        onCancel={() => setAvatarCropSrc(null)}
        onConfirm={({ dataUrl }) => {
          onAvatarChanged?.(dataUrl);
          setAvatarCropSrc(null);
          toast.success('تم قص وتحديث الصورة الشخصية بنجاح 📸');
        }}
      />
    </div>
  );
};
