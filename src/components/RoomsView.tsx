import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Users,
  Eye,
  ArrowLeft,
  Heart,
  MessageCircle,
  Send,
  Mail,
  Sparkles,
  Target,
  Crown,
  Coins,
  Trash2,
  CheckCircle2,
  Gift,
  Flame,
  MessageSquare,
  Lock,
  Pin,
  Image as ImageIcon,
  X,
  Trophy,
  MoreVertical,
  Share2,
  Radio,
  Mic,
  RefreshCw,
  Check,
  Flag,
  UserPlus,
  Search
} from 'lucide-react';
import { Room, User, ForumPost, ForumComment, SharedRoomMission, Friend } from '../types/chat';
import {
  subscribeToForumPosts,
  createForumPost,
  toggleForumPostLike,
  toggleForumPostPin,
  subscribeToForumComments,
  addForumComment,
  deleteForumPost,
  subscribeToSharedRoomMissions,
  contributeToSharedRoomMission,
  claimSharedMissionReward,
  recordForumPostView,
  subscribeToFriendsList,
  sendDirectMessage,
  subscribeToAllRoomsTypingFromRTDB,
  subscribeToAllRoomLastMessages,
  getForumPostById,
  submitUserReport,
  sendRoomInvitation,
  OwnerBroadcastPayload
} from '../services/firebase';
import { isUserAdminOrOwner } from '../data/seedData';
import { getRankDisplayMeta } from '../utils/userRanks';
import { AvatarWithFrame } from './AvatarWithFrame';
import { compressImageFile } from '../utils/imageCompression';
import { validateChatImageFile } from '../utils/imageModeration';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { sounds } from '../utils/soundEffects';
import { realtimeSocket, AllRoomsTypingMap } from '../services/realtimeSocket';
import { formatRelativeArabicTime, formatCompactArabicDateTime } from '../utils/dateFormat';
import { toast } from '../utils/appToast';
import { suggestForumImagesForText, ForumSuggestedImage } from '../data/forumImageSuggestions';

interface RoomsViewProps {
  rooms: Room[];
  ludoPanel?: React.ReactNode;
  currentUser: User;
  onlineUsers: User[];
  onSelectRoom: (room: Room) => void;
  onOpenPrivateChatWith: (user: User) => void;
  onShareForumPost?: (post: ForumPost) => void;
  onOpenWallet: () => void;
  onOpenVip: () => void;
  onOpenLeaderboard?: () => void;
  onOpenMissions?: () => void;
  onClaimSharedRewardCoins?: (coins: number, label?: string) => void;
  totalActiveUsersCount?: number;
  registeredUsersCount?: number;
  cumulativeVisitorsCount?: number;
  onOpenOnlineUsers?: () => void;
  onOpenAllMembers?: () => void;
  onOpenUserProfile?: (user: User) => void;
  unreadForumNotifsCount?: number;
  unreadStoryNotifsCount?: number;
  onOpenNotifications?: () => void;
  onOpenCreateTextRoom?: () => void;
  onOpenCreateVoiceRoom?: () => void;
  onRequestJoinRoom?: (room: Room) => void;
  onCloseRoom?: (roomId: string) => void;
  onOpenRadio?: () => void;
  isRadioPlaying?: boolean;
  roomUnreadCounts?: Record<string, number>;
  unreadGeneralMessagesCount?: number;
  pendingForumJump?: { postId: string; openSection: 'likes' | 'comments'; seq: number } | null;
  onConsumeForumJump?: () => void;
  pendingStoryJump?: { storyId: string; openSection: 'likes' | 'comments'; seq: number } | null;
  onConsumeStoryJump?: () => void;
  allUsers?: User[];
  friendsList?: Friend[];
  reconcileEpoch?: number;
  activeOwnerBroadcast?: OwnerBroadcastPayload | null;
  onDismissOwnerBroadcast?: () => void;
}


const ForumCommentsModal: React.FC<{
  post: ForumPost | null;
  currentUser: User;
  onlineUsers: User[];
  onClose: () => void;
  onOpenUserProfile?: (user: User) => void;
}> = ({ post, currentUser, onlineUsers, onClose, onOpenUserProfile }) => {
  const [comments, setComments] = useState<ForumComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (!post?.id) return;
    setComments([]);
    return subscribeToForumComments(post.id, setComments);
  }, [post?.id]);

  if (!post) return null;

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || isSending) return;
    setIsSending(true);
    try {
      await addForumComment(post.id, currentUser, commentText, post.authorId);
      setCommentText('');
      contributeToSharedRoomMission('forum', currentUser.id, 1);
      toast.success('تم إضافة تعليقك بنجاح 💬');
    } catch {
      toast.error('تعذر إرسال التعليق، حاول مجدداً');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] text-[#1E293B] dark:text-slate-100"
      >
        {/* Header */}
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/80 dark:border-amber-400/25 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-white/75 dark:bg-white/10 border border-purple-200/80 dark:border-amber-300/30 text-purple-700 dark:text-amber-300 flex items-center justify-center">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#2A1747] dark:text-amber-100">التعليقات على منشور {post.authorName}</h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/85 font-semibold">{comments.length} تعليق</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 border border-purple-200/70 dark:border-white/15 text-[#2A1747] dark:text-amber-50 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Original Post Snippet */}
        <div className="px-4 py-2.5 bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-200/70 dark:border-rose-900/50 shrink-0">
          <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2 leading-relaxed">{post.text}</p>
        </div>

        {/* Comments List (Vertically Stacked Rows) */}
        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-2 bg-slate-50/80 dark:bg-slate-950/80">
          {comments.length > 0 ? (
            comments.map((c) => {
              const matchedOnline = onlineUsers.find((u) => u.id === c.authorId);
              const resolvedRole = matchedOnline?.role || c.authorRole || 'member';
              const resolvedVipBadge = matchedOnline?.vipBadge || c.authorVipBadge || '';
              const commentRankMeta = getRankDisplayMeta(resolvedRole, resolvedVipBadge);
              const commentAuthorUser: User = matchedOnline || {
                id: c.authorId || `comment_${c.id}`,
                name: c.authorName || 'عضو شات مصر',
                username: (c.authorName || 'member').toLowerCase().replace(/\s+/g, '_'),
                avatar: c.authorAvatar || '',
                bio: 'عضو في منتدى شات مصر',
                country: 'مصر',
                countryFlag: '🇪🇬',
                role: resolvedRole,
                coins: 0,
                earningsEgp: 0,
                earningsUsd: 0,
                vipBadge: resolvedVipBadge,
                frameStyle: 'border-slate-300',
                profileWallpaper: '',
                fontPreference: 'cairo',
                isOnline: Boolean(matchedOnline),
                status: matchedOnline ? 'online' : 'offline',
                joinedAt: '',
                gender: 'male',
                level: 1,
                likesReceived: 0,
                giftsReceivedCount: 0,
                verified: c.authorVerified,
              };
              const fullDt = formatCompactArabicDateTime(c.createdAt, '');
              const relDt = formatRelativeArabicTime(c.createdAt);
              return (
                <div key={c.id} className="w-full flex items-start gap-2.5 bg-white dark:bg-slate-900 rounded-2xl p-3 border border-rose-100 dark:border-rose-900/40 shadow-2xs">
                  <AvatarWithFrame
                    user={commentAuthorUser}
                    size="sm"
                    onClick={() => {
                      if (onOpenUserProfile) {
                        onClose();
                        onOpenUserProfile(commentAuthorUser);
                      }
                    }}
                    title="عرض الملف الشخصي"
                  />
                  <div className="flex-1 min-w-0 text-right">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (onOpenUserProfile) {
                            onClose();
                            onOpenUserProfile(commentAuthorUser);
                          }
                        }}
                        className="text-xs hover:underline truncate cursor-pointer text-right inline-flex items-center gap-1"
                      >
                        <span className={`${commentRankMeta.nameFontClass} ${commentRankMeta.isPrivileged ? commentRankMeta.nameColorClass : 'font-black text-slate-900 dark:text-white'}`}>
                          {c.authorName}
                        </span>
                        {(c.authorVerified || resolvedRole === 'owner') && (
                          <VerifiedBadge verified={Boolean(c.authorVerified || resolvedRole === 'owner')} role={resolvedRole} size="xs" />
                        )}
                      </button>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                        {fullDt ? `${relDt} • ${fullDt}` : relDt}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed mt-1 break-words">{c.text}</p>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-8 space-y-1.5">
              <div className="text-2xl">💬</div>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">لا توجد تعليقات حتى الآن</p>
              <p className="text-[11px] text-slate-400 dark:text-slate-500">كن أول من يضيف تعليقاً راقياً على هذا المنشور!</p>
            </div>
          )}
        </div>

        {/* Add Comment Input */}
        <form onSubmit={handleAddComment} className="p-3 bg-white dark:bg-slate-900 border-t border-rose-100 dark:border-rose-900/50 flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="اكتب تعليقك هنا..."
            autoFocus
            className="flex-1 bg-slate-50 dark:bg-slate-800 border border-rose-200 dark:border-rose-900/60 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
          />
          <button
            type="submit"
            disabled={!commentText.trim() || isSending}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#be185d] to-[#db2777] hover:from-[#9d174d] hover:to-[#be185d] disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isSending ? 'جاري الإرسال...' : 'إرسال'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};

const ForumLikesModal: React.FC<{
  post: ForumPost | null;
  currentUser: User;
  onlineUsers: User[];
  onClose: () => void;
  onToggleLike: (post: ForumPost) => void;
  onOpenPrivateChatWith: (user: User) => void;
  onOpenUserProfile?: (user: User) => void;
}> = ({ post, currentUser, onlineUsers, onClose, onToggleLike, onOpenPrivateChatWith, onOpenUserProfile }) => {
  if (!post) return null;

  const likedIds = Array.from(new Set(post.likedBy || []));
  const isLikedByMe = likedIds.includes(currentUser.id);

  const resolvedLikers = likedIds.map((uid) => {
    const stored = post.likedUsers?.[uid];
    const online = onlineUsers.find((u) => u.id === uid);
    const selfMatch = uid === currentUser.id ? currentUser : null;
    const base = stored || online || selfMatch;

    return {
      id: uid,
      name: base?.name || 'عضو شات مصر',
      avatar: base?.avatar || '',
      countryFlag: (base as any)?.countryFlag || '🇪🇬',
      role: (base?.role || 'member') as User['role'],
      vipBadge: base?.vipBadge || '',
      gender: (base?.gender || 'male') as 'male' | 'female',
      fullUser: online || selfMatch || null,
    };
  });

  return (
    <div
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh] text-[#1E293B] dark:text-slate-100"
      >
        {/* Header */}
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/80 dark:border-amber-400/25 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-white/75 dark:bg-white/10 border border-purple-200/80 dark:border-amber-300/30 text-rose-600 dark:text-rose-300 flex items-center justify-center">
              <Heart className="w-4 h-4 fill-current" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#2A1747] dark:text-amber-100">المعجبون بالمنشور</h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/85 font-semibold">{Math.max(likedIds.length, post.likesCount || 0)} إعجاب</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 border border-purple-200/70 dark:border-white/15 text-[#2A1747] dark:text-amber-50 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Original Post Snippet Banner */}
        <div className="px-4 py-2.5 bg-rose-50/70 dark:bg-rose-950/30 border-b border-rose-200/70 dark:border-rose-900/50 shrink-0">
          <div className="text-[10.5px] font-black text-rose-800 dark:text-rose-300 mb-0.5">
            منشور {post.authorName}
          </div>
          <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2 leading-relaxed">
            {post.text || '📸 مشاركة صورة'}
          </p>
        </div>

        {/* Likers List (Vertically Stacked Rows) */}
        <div className="p-3 overflow-y-auto flex-1 flex flex-col gap-2 bg-slate-50/80 dark:bg-slate-950/80">
          {resolvedLikers.length > 0 ? (
            resolvedLikers.map((liker) => {
              const rankMeta = getRankDisplayMeta(liker.role, liker.vipBadge);
              const isMe = liker.id === currentUser.id;
              const storedMeta = post.likedUsers?.[liker.id] as { likedAt?: number; timestamp?: number } | undefined;
              const likeTs = storedMeta?.likedAt || storedMeta?.timestamp || post.createdAt;
              const likeTimeStr = likeTs ? formatCompactArabicDateTime(likeTs, '') : '';
              const likerUserObj: User = liker.fullUser || {
                id: liker.id,
                name: liker.name,
                username: liker.name.toLowerCase().replace(/\s+/g, '_'),
                avatar: liker.avatar,
                bio: 'عضو في منتدى شات مصر',
                country: 'مصر',
                countryFlag: liker.countryFlag || '🇪🇬',
                role: liker.role,
                coins: 0,
                earningsEgp: 0,
                earningsUsd: 0,
                vipBadge: liker.vipBadge || '',
                frameStyle: 'border-slate-300',
                profileWallpaper: '',
                fontPreference: 'cairo',
                isOnline: true,
                status: 'online',
                joinedAt: '',
                gender: liker.gender,
                level: 1,
                likesReceived: 0,
                giftsReceivedCount: 0,
              };
              return (
                <div
                  key={liker.id}
                  className="w-full p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-rose-100 dark:border-rose-900/40 flex items-center justify-between gap-2 shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenUserProfile) {
                        onClose();
                        onOpenUserProfile(likerUserObj);
                      }
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-right cursor-pointer group"
                  >
                    <AvatarWithFrame
                      user={{
                        id: liker.id,
                        name: liker.name,
                        avatar: liker.avatar,
                        role: liker.role,
                        vipBadge: liker.vipBadge,
                      }}
                      size="sm"
                    />
                    <div className="min-w-0 text-right">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-xs font-black truncate group-hover:underline ${rankMeta.nameColorClass}`}>
                          {liker.name}
                        </span>
                        <span className="text-xs">{liker.countryFlag}</span>
                        {rankMeta.isPrivileged && (
                          <span className={`inline-block text-[9.5px] px-1.5 py-0.2 rounded border font-black ${rankMeta.badgeClass}`}>
                            {rankMeta.label}
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-rose-600 dark:text-rose-400 font-bold mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>أعجب بالمنشور ❤️</span>
                        {likeTimeStr && (
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium tabular-nums">
                            • {likeTimeStr}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {!isMe ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPrivateChatWith(
                          liker.fullUser || {
                            id: liker.id,
                            name: liker.name,
                            username: liker.name.toLowerCase().replace(/\s+/g, '_'),
                            avatar: liker.avatar,
                            bio: 'عضو في منتدى شات مصر',
                            country: 'مصر',
                            countryFlag: liker.countryFlag || '🇪🇬',
                            role: liker.role,
                            coins: 0,
                            earningsEgp: 0,
                            earningsUsd: 0,
                            vipBadge: liker.vipBadge || '',
                            frameStyle: 'border-slate-300',
                            profileWallpaper: '',
                            fontPreference: 'cairo',
                            isOnline: true,
                            status: 'online',
                            joinedAt: '',
                            gender: liker.gender,
                            level: 1,
                            likesReceived: 0,
                            giftsReceivedCount: 0,
                          }
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-600 text-emerald-700 dark:text-emerald-300 hover:text-white border border-emerald-200 dark:border-emerald-800 text-[11px] font-black transition cursor-pointer shrink-0"
                    >
                      مراسلة ✉️
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                      أنت
                    </span>
                  )}
                </div>
              );
            })
          ) : (
            <div className="text-center py-8 space-y-2">
              <div className="text-2xl">❤️</div>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">لا توجد إعجابات على هذا المنشور بعد</p>
              <button
                type="button"
                onClick={() => onToggleLike(post)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer"
              >
                كن أول المعجبين ❤️
              </button>
            </div>
          )}
        </div>

        {/* Footer quick toggle like */}
        <div className="p-3 bg-white dark:bg-slate-900 border-t border-rose-100 dark:border-rose-900/50 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleLike(post)}
            className={`flex-1 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
              isLikedByMe
                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                : 'bg-gradient-to-r from-[#be185d] to-[#db2777] hover:from-[#9d174d] hover:to-[#be185d] text-white'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isLikedByMe ? 'fill-rose-500 text-rose-500' : 'text-white'}`} />
            <span>{isLikedByMe ? 'إلغاء إعجابي' : 'إعجاب بالمنشور'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const ForumViewersModal: React.FC<{
  post: ForumPost | null;
  currentUser: User;
  onlineUsers: User[];
  onClose: () => void;
  onOpenUserProfile?: (user: User) => void;
}> = ({ post, currentUser, onlineUsers, onClose, onOpenUserProfile }) => {
  if (!post || post.authorId !== currentUser.id) return null;

  const rawViewers = post.viewers ? Object.values(post.viewers) : [];
  const viewersMap = new Map<string, { id: string; userId?: string; name: string; avatar?: string; viewedAt: number }>();
  rawViewers.forEach((v) => {
    if (v?.id) viewersMap.set(v.id, v);
  });
  (post.viewedBy || []).forEach((uid) => {
    if (!uid || uid === post.authorId || viewersMap.has(uid)) return;
    const online = onlineUsers.find((u) => u.id === uid);
    viewersMap.set(uid, {
      id: uid,
      userId: uid,
      name: online?.name || 'عضو شات مصر',
      avatar: online?.avatar || '',
      viewedAt: post.createdAt || Date.now(),
    });
  });

  const viewersList = Array.from(viewersMap.values()).sort(
    (a, b) => (b.viewedAt || 0) - (a.viewedAt || 0)
  );
  const totalViews = Math.max(post.viewsCount || 0, viewersList.length, post.viewedBy?.length || 0);

  return (
    <div
      dir="rtl"
      onClick={onClose}
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh] text-[#1E293B] dark:text-slate-100"
      >
        <div className="p-4 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/80 dark:border-amber-400/25 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-white/75 dark:bg-white/10 border border-purple-200/80 dark:border-amber-300/30 text-purple-700 dark:text-amber-300 flex items-center justify-center">
              <Eye className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#2A1747] dark:text-amber-100">المشاهدون للمنشور</h3>
              <p className="text-[11px] text-purple-800/80 dark:text-amber-200/85 font-semibold">شافه {totalViews} عضو</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-white/75 dark:bg-white/15 hover:bg-white dark:hover:bg-white/25 border border-purple-200/70 dark:border-white/15 text-[#2A1747] dark:text-amber-50 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 space-y-2 bg-slate-50/80 dark:bg-slate-950/80">
          {viewersList.length === 0 ? (
            <div className="text-center py-8 space-y-1.5">
              <div className="text-2xl">👁️</div>
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">لا توجد مشاهدات مسجلة حتى الآن</p>
            </div>
          ) : (
            viewersList.map((viewer) => {
              const matchedOnline = onlineUsers.find((u) => u.id === (viewer.userId || viewer.id));
              const profileTarget: User = matchedOnline || {
                id: viewer.userId || viewer.id,
                name: viewer.name || 'عضو شات مصر',
                username: (viewer.name || 'member').toLowerCase().replace(/\s+/g, '_'),
                avatar: viewer.avatar || '',
                bio: 'عضو في منتدى شات مصر',
                country: 'مصر',
                countryFlag: '🇪🇬',
                role: 'member',
                coins: 0,
                earningsEgp: 0,
                earningsUsd: 0,
                vipBadge: '',
                frameStyle: 'border-slate-300',
                profileWallpaper: '',
                fontPreference: 'cairo',
                isOnline: Boolean(matchedOnline),
                status: matchedOnline ? 'online' : 'offline',
                joinedAt: '',
                gender: 'male',
                level: 1,
                likesReceived: 0,
                giftsReceivedCount: 0,
              };
              const viewerRankMeta = getRankDisplayMeta(profileTarget.role, profileTarget.vipBadge);

              return (
                <button
                  key={viewer.id}
                  type="button"
                  onClick={() => {
                    if (onOpenUserProfile) {
                      onClose();
                      onOpenUserProfile(profileTarget);
                    }
                  }}
                  className="w-full flex items-center justify-between gap-2.5 bg-white dark:bg-slate-900 hover:bg-rose-50/70 dark:hover:bg-rose-950/30 rounded-2xl p-2.5 border border-rose-100 dark:border-rose-900/40 shadow-2xs text-right cursor-pointer transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarWithFrame user={profileTarget} size="sm" />
                    <span className={`text-xs truncate ${viewerRankMeta.isPrivileged ? viewerRankMeta.nameColorClass : 'font-black text-slate-900 dark:text-white'}`}>
                      {viewer.name}
                    </span>
                  </div>
                  <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                    {formatRelativeArabicTime(viewer.viewedAt)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

function areForumPostsEqual(a: ForumPost[], b: ForumPost[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const p1 = a[i];
    const p2 = b[i];
    if (
      p1.id !== p2.id ||
      p1.createdAt !== p2.createdAt ||
      p1.text !== p2.text ||
      p1.likesCount !== p2.likesCount ||
      p1.commentsCount !== p2.commentsCount ||
      (p1.viewsCount || 0) !== (p2.viewsCount || 0) ||
      (p1.viewedBy || []).length !== (p2.viewedBy || []).length ||
      Object.keys(p1.viewers || {}).length !== Object.keys(p2.viewers || {}).length ||
      (p1.likedBy || []).length !== (p2.likedBy || []).length ||
      Object.keys(p1.likedUsers || {}).length !== Object.keys(p2.likedUsers || {}).length ||
      p1.authorName !== p2.authorName ||
      p1.authorAvatar !== p2.authorAvatar ||
      Boolean(p1.isPinned) !== Boolean(p2.isPinned) ||
      p1.imageUrl !== p2.imageUrl
    ) {
      return false;
    }
  }
  return true;
}

function areSharedMissionsEqual(a: SharedRoomMission[], b: SharedRoomMission[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const m1 = a[i];
    const m2 = b[i];
    if (
      m1.id !== m2.id ||
      m1.currentProgress !== m2.currentProgress ||
      m1.targetProgress !== m2.targetProgress ||
      (m1.contributors || []).length !== (m2.contributors || []).length ||
      (m1.claimedBy || []).length !== (m2.claimedBy || []).length
    ) {
      return false;
    }
  }
  return true;
}

export const RoomsView: React.FC<RoomsViewProps> = React.memo(({
  rooms,
  ludoPanel,
  currentUser,
  onlineUsers,
  onSelectRoom,
  onOpenPrivateChatWith,
  onShareForumPost,
  onOpenWallet,
  onOpenVip,
  onOpenLeaderboard,
  onOpenMissions,
  onClaimSharedRewardCoins,
  totalActiveUsersCount = 0,
  registeredUsersCount = 0,
  cumulativeVisitorsCount = 0,
  onOpenOnlineUsers,
  onOpenAllMembers,
  onOpenUserProfile,
  unreadForumNotifsCount = 0,
  unreadStoryNotifsCount = 0,
  onOpenNotifications,
  onOpenCreateTextRoom,
  onOpenCreateVoiceRoom,
  onRequestJoinRoom,
  onCloseRoom,
  onOpenRadio,
  isRadioPlaying = false,
  roomUnreadCounts = {},
  unreadGeneralMessagesCount = 0,
  pendingForumJump = null,
  onConsumeForumJump,
  pendingStoryJump = null,
  onConsumeStoryJump,
  allUsers = [],
  friendsList: propFriendsList,
  reconcileEpoch = 0,
  activeOwnerBroadcast = null,
  onDismissOwnerBroadcast,
}) => {
  const [forumPosts, setForumPosts] = useState<ForumPost[]>([]);
  const [forumLimit, setForumLimit] = useState<number>(80);
  const [claimingMissionIds, setClaimingMissionIds] = useState<Record<string, boolean>>({});
  const [localClaimedMissionIds, setLocalClaimedMissionIds] = useState<Record<string, boolean>>({});
  const [isComposerExpanded, setIsComposerExpanded] = useState(false);
  const [postText, setPostText] = useState('');
  const [postImageUrl, setPostImageUrl] = useState<string>('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [forumFilter, setForumFilter] = useState<'all' | 'trend' | 'male' | 'female' | 'online'>('all');
  const [commentsModalPostId, setCommentsModalPostId] = useState<string | null>(null);
  const [likesModalPostId, setLikesModalPostId] = useState<string | null>(null);
  const [viewersModalPostId, setViewersModalPostId] = useState<string | null>(null);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [sharedMissions, setSharedMissions] = useState<SharedRoomMission[]>([]);
  const [showMobileMissions, setShowMobileMissions] = useState(false);
  const [expandedPostIds, setExpandedPostIds] = useState<Record<string, boolean>>({});
  const [openPostMenuId, setOpenPostMenuId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [confirmCloseRoom, setConfirmCloseRoom] = useState<Room | null>(null);
  const [sharePostModal, setSharePostModal] = useState<ForumPost | null>(null);
  const [friendsList, setFriendsList] = useState<Friend[]>([]);
  const [suggestVariantSeed, setSuggestVariantSeed] = useState(0);
  const [previewSuggestedImage, setPreviewSuggestedImage] = useState<ForumSuggestedImage | null>(null);
  const [reportForumPostModal, setReportForumPostModal] = useState<ForumPost | null>(null);
  const [isSubmittingForumReport, setIsSubmittingForumReport] = useState(false);
  const [inviteRoomModal, setInviteRoomModal] = useState<Room | null>(null);
  const [inviteSearch, setInviteSearch] = useState('');
  const [sentInviteUserIds, setSentInviteUserIds] = useState<Record<string, boolean>>({});
  const [pendingRoomRequestIds, setPendingRoomRequestIds] = useState<Record<string, boolean>>({});
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(() => {
    try {
      const p = new URLSearchParams(window.location.search).get('post');
      return p || null;
    } catch {
      return null;
    }
  });
  const [socketState, setSocketState] = useState<'connected' | 'reconnecting' | 'disconnected'>(() =>
    realtimeSocket.getConnectionState()
  );
  const forumImageInputRef = React.useRef<HTMLInputElement>(null);
  const isStrictOwner = isUserAdminOrOwner(currentUser);
  const effectiveFriendsList = propFriendsList && propFriendsList.length > 0 ? propFriendsList : friendsList;

  const activeCommentsPost = useMemo(
    () => forumPosts.find((p) => p.id === commentsModalPostId) || null,
    [forumPosts, commentsModalPostId]
  );
  const activeLikesPost = useMemo(
    () => forumPosts.find((p) => p.id === likesModalPostId) || null,
    [forumPosts, likesModalPostId]
  );
  const activeViewersPost = useMemo(
    () => forumPosts.find((p) => p.id === viewersModalPostId) || null,
    [forumPosts, viewersModalPostId]
  );

  // Official rooms (Egypt 1 & 2) separated cleanly from Under General ("تحت العام") user voice/text rooms
  const officialRooms = useMemo(
    () => rooms.filter((r) => r.id === 'room_egypt'),
    [rooms]
  );

  const underGeneralRooms = useMemo(
    () =>
      rooms.filter(
        (r) => r.id !== 'room_egypt' && r.id !== 'room_egypt2' && !r.isClosed
      ),
    [rooms]
  );

  const inviteCandidates = useMemo(() => {
    const map = new Map<string, User>();
    const onlineSet = new Set(onlineUsers.map((u) => u.id));
    allUsers.forEach((u) => {
      if (u?.id && u.id !== currentUser.id) map.set(u.id, u);
    });
    onlineUsers.forEach((u) => {
      if (u?.id && u.id !== currentUser.id) map.set(u.id, { ...map.get(u.id), ...u });
    });
    effectiveFriendsList.forEach((f) => {
      const fid = f.friendId || f.id;
      if (!fid || fid === currentUser.id || map.has(fid)) return;
      map.set(fid, {
        id: fid,
        name: f.name,
        username: f.name,
        avatar: f.avatar || '',
        countryFlag: f.countryFlag || '🇪🇬',
        role: (f.role as User['role']) || 'member',
        vipBadge: f.vipBadge || '',
        coins: 0,
        earningsEgp: 0,
        status: onlineSet.has(fid) ? 'online' : 'offline',
      } as User);
    });
    const q = inviteSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((u) => !q || `${u.name || ''} ${u.username || ''}`.toLowerCase().includes(q))
      .sort((a, b) => Number(onlineSet.has(b.id)) - Number(onlineSet.has(a.id)))
      .slice(0, 50);
  }, [allUsers, onlineUsers, effectiveFriendsList, currentUser.id, inviteSearch]);

  const onlineUserIds = useMemo(() => new Set(onlineUsers.map(u => u.id)), [onlineUsers]);
  const isOwner = isUserAdminOrOwner(currentUser) || currentUser.role === 'admin';

  useEffect(() => {
    const unsubForum = subscribeToForumPosts((nextPosts) => {
      setForumPosts(prev => (areForumPostsEqual(prev, nextPosts) ? prev : nextPosts));
    }, forumLimit);
    return () => unsubForum();
  }, [forumLimit, reconcileEpoch]);

  useEffect(() => {
    const unsubMissions = subscribeToSharedRoomMissions((nextMissions) => {
      setSharedMissions(prev => (areSharedMissionsEqual(prev, nextMissions) ? prev : nextMissions));
    });
    return () => unsubMissions();
  }, [reconcileEpoch]);

  useEffect(() => {
    if (!currentUser?.id) return;
    return subscribeToFriendsList(currentUser.id, setFriendsList);
  }, [currentUser?.id, reconcileEpoch]);

  useEffect(() => {
    return realtimeSocket.subscribeToConnectionState(setSocketState);
  }, []);

  // Public room unread counts now come strictly from Firestore read cursors (`roomUnreadCounts`).

  // Real-time WebSocket + Firebase RTDB typing indicator across all public rooms
  const [typingByRoom, setTypingByRoom] = useState<AllRoomsTypingMap>({});
  useEffect(() => {
    let wsMap: AllRoomsTypingMap = {};
    let rtdbMap: AllRoomsTypingMap = {};

    const emitMerged = () => {
      const next: AllRoomsTypingMap = {};
      const allRoomIds = new Set([...Object.keys(wsMap), ...Object.keys(rtdbMap)]);
      allRoomIds.forEach((roomId) => {
        const dedup = new Map<string, { id: string; name: string }>();
        (wsMap[roomId] || []).forEach((u) => {
          if (u?.id) dedup.set(u.id, u);
        });
        (rtdbMap[roomId] || []).forEach((u) => {
          if (u?.id) dedup.set(u.id, u);
        });
        if (dedup.size > 0) {
          next[roomId] = Array.from(dedup.values());
        }
      });
      setTypingByRoom(next);
    };

    const unsubTyping = realtimeSocket.subscribeToAllRoomsTyping((nextMap) => {
      wsMap = nextMap || {};
      emitMerged();
    });
    const unsubRtdbTyping = subscribeToAllRoomsTypingFromRTDB((nextMap) => {
      rtdbMap = nextMap || {};
      emitMerged();
    });
    return () => {
      unsubTyping();
      unsubRtdbTyping();
    };
  }, []);

  useEffect(() => {
    if (!highlightedPostId || forumPosts.length === 0) return;
    const el = document.getElementById(`forum-post-${highlightedPostId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const timer = setTimeout(() => setHighlightedPostId(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [highlightedPostId, forumPosts]);

  useEffect(() => {
    if (!pendingForumJump?.postId) return;
    let cancelled = false;
    setForumFilter('all');
    const found = forumPosts.some((p) => p.id === pendingForumJump.postId);
    if (found) {
      setHighlightedPostId(pendingForumJump.postId);
      if (pendingForumJump.openSection === 'likes') {
        setCommentsModalPostId(null);
        setLikesModalPostId(pendingForumJump.postId);
      } else {
        setLikesModalPostId(null);
        setCommentsModalPostId(pendingForumJump.postId);
      }
      onConsumeForumJump?.();
      return;
    }

    getForumPostById(pendingForumJump.postId)
      .then((directPost) => {
        if (cancelled) return;
        if (!directPost) {
          toast.error('اتمسح — هذا المنشور لم يعد متاحاً');
          onConsumeForumJump?.();
          return;
        }
        setForumPosts((prev) =>
          prev.some((p) => p.id === directPost.id) ? prev : [directPost, ...prev]
        );
        setHighlightedPostId(directPost.id);
        if (pendingForumJump.openSection === 'likes') {
          setCommentsModalPostId(null);
          setLikesModalPostId(directPost.id);
        } else {
          setLikesModalPostId(null);
          setCommentsModalPostId(directPost.id);
        }
        onConsumeForumJump?.();
      })
      .catch(() => {
        if (!cancelled) {
          toast.error('اتمسح — هذا المنشور لم يعد متاحاً');
          onConsumeForumJump?.();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pendingForumJump?.seq, pendingForumJump?.postId, pendingForumJump?.openSection, forumPosts, onConsumeForumJump]);

  // Record real unique views ONLY when a post actually enters the user's viewport (strictly once per viewer)
  useEffect(() => {
    if (!currentUser?.id || forumPosts.length === 0) return;
    if (typeof IntersectionObserver === 'undefined') {
      forumPosts.forEach((post) => {
        if (post.id && post.authorId !== currentUser.id) {
          recordForumPostView(post.id, currentUser).catch(() => {});
        }
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const postId = entry.target.getAttribute('data-post-id');
            if (postId) {
              recordForumPostView(postId, currentUser).catch(() => {});
              observer.unobserve(entry.target);
            }
          }
        });
      },
      { threshold: 0.4 }
    );

    forumPosts.forEach((post) => {
      if (!post.id || post.authorId === currentUser.id) return;
      const alreadyViewed = Boolean(
        post.viewers?.[currentUser.id] || (post.viewedBy || []).includes(currentUser.id)
      );
      if (alreadyViewed) return;
      const el = document.getElementById(`forum-post-${post.id}`);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [forumPosts, currentUser]);

  // @username mention autocomplete match in composer
  const mentionSuggestions = useMemo(() => {
    const match = postText.match(/@([^\s@]*)$/);
    if (!match) return [];
    const term = match[1].toLowerCase();
    return onlineUsers
      .filter((u) => u.id !== currentUser.id && (!term || u.name.toLowerCase().includes(term) || (u.username || '').toLowerCase().includes(term)))
      .slice(0, 5);
  }, [postText, onlineUsers, currentUser.id]);

  const handleInsertMention = (mentionName: string) => {
    const safeTag = mentionName.replace(/\s+/g, '_');
    setPostText((prev) => prev.replace(/@([^\s@]*)$/, `@${safeTag} `));
  };

  const handleSelectForumImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const modCheck = await validateChatImageFile(file);
    if (!modCheck.allowed) {
      toast.error(modCheck.reason || 'تم حظر هذه الصورة لمخالفتها سياسة المحتوى اللائق 🚫');
      return;
    }
    try {
      const compressed = await compressImageFile(file, { maxWidth: 800, maxBytes: 195 * 1024 });
      setPostImageUrl(compressed);
      setIsComposerExpanded(true);
    } catch {
      toast.error('تعذر ضغط ومعالجة الصورة المختارة');
    }
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!postText.trim() && !postImageUrl) || isPublishing) return;
    if (currentUser.isBanned || currentUser.isMuted) {
      toast.error('حسابك مقيد حالياً من النشر');
      return;
    }
    setIsPublishing(true);
    try {
      await createForumPost(currentUser, postText.trim() || '📸 مشاركة صورة', postImageUrl || undefined);
      setPostText('');
      setPostImageUrl('');
      setIsComposerExpanded(false);
      contributeToSharedRoomMission('forum', currentUser.id, 1);
      toast.success('تم نشر مشاركتك في منتدى التعارف بنجاح ✨');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleTogglePin = async (post: ForumPost) => {
    if (!isOwner) return;
    const nextPinned = !post.isPinned;
    await toggleForumPostPin(post.id, nextPinned, currentUser.name);
    toast.success(nextPinned ? 'تم تثبيت المنشور في أعلى المنتدى 📌' : 'تم إلغاء تثبيت المنشور');
  };

  const handleToggleLike = async (post: ForumPost) => {
    const liked = (post.likedBy || []).includes(currentUser.id);
    await toggleForumPostLike(post.id, currentUser.id, liked, currentUser, post.authorId);
    if (!liked) {
      contributeToSharedRoomMission('likes', currentUser.id, 1);
    }
  };

  const handleClaimShared = async (mission: SharedRoomMission) => {
    if (mission.currentProgress < mission.targetProgress) return;
    if (
      (mission.claimedBy || []).includes(currentUser.id) ||
      localClaimedMissionIds[mission.id] ||
      claimingMissionIds[mission.id]
    ) {
      return;
    }
    setClaimingMissionIds((prev) => ({ ...prev, [mission.id]: true }));
    setLocalClaimedMissionIds((prev) => ({ ...prev, [mission.id]: true }));
    try {
      await claimSharedMissionReward(mission.id, currentUser.id);
      sounds.playGiftFanfare();
      if (onClaimSharedRewardCoins) {
        onClaimSharedRewardCoins(mission.rewardCoins, mission.rewardVipLabel);
      }
      toast.success(`مبروك! تم استلام جائزة المهمة الجماعية (+${mission.rewardCoins} كوينز) 🎉`);
    } finally {
      setClaimingMissionIds((prev) => {
        const next = { ...prev };
        delete next[mission.id];
        return next;
      });
    }
  };

  const handleSharePostToFriend = async (friend: Friend, post: ForumPost) => {
    const targetId = friend.friendId || friend.id;
    const snippet = (post.text || '').slice(0, 120);
    try {
      await sendDirectMessage(currentUser.id, targetId, {
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        senderVipBadge: currentUser.vipBadge,
        recipientId: targetId,
        recipientName: friend.name,
        recipientAvatar: friend.avatar,
        type: 'private',
        content: `📌 مشاركة منشور من "${post.authorName || 'عضو'}":\n${snippet}${(post.text || '').length > 120 ? '...' : ''}`,
        timestamp: Date.now(),
        status: 'sent',
      });
      setSharePostModal(null);
      toast.success(`تمت مشاركة المنشور مع ${friend.name} في الخاص ✉️`);
    } catch {
      toast.error('تعذر مشاركة المنشور في الخاص، تأكد من الاتصال');
    }
  };

  const filteredPosts = useMemo(() => {
    const now = Date.now();
    const friendIds = new Set(effectiveFriendsList.map((f) => f.friendId || f.id).filter(Boolean));
    const base = forumPosts.filter((post) => {
      if (post.authorId !== currentUser.id && !friendIds.has(post.authorId)) return false;
      if (forumFilter === 'male') return post.authorGender === 'male';
      if (forumFilter === 'female') return post.authorGender === 'female';
      if (forumFilter === 'online') return onlineUserIds.has(post.authorId) || post.authorId === currentUser.id;
      return true;
    });

    return [...base].sort((a, b) => {
      if (forumFilter === 'trend') {
        const aIs24h = now - (a.createdAt || 0) <= 86400000 ? 1 : 0;
        const bIs24h = now - (b.createdAt || 0) <= 86400000 ? 1 : 0;
        if (bIs24h !== aIs24h) return bIs24h - aIs24h;
        const aScore = (a.likesCount || 0) * 2 + (a.commentsCount || 0) * 3 + (a.viewsCount || 0);
        const bScore = (b.likesCount || 0) * 2 + (b.commentsCount || 0) * 3 + (b.viewsCount || 0);
        if (bScore !== aScore) return bScore - aScore;
      }
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [forumPosts, forumFilter, onlineUserIds, currentUser.id, effectiveFriendsList]);

  return (
    <div className="pb-24 pt-1.5 sm:pt-2 px-2 sm:px-4 max-w-6xl mx-auto space-y-1.5 sm:space-y-2" dir="rtl">
      {/* 1. Compact Live Stats Strip */}
      <div className="grid grid-cols-2 gap-1.5 sm:gap-2 w-full">
        {/* Live Online Users Count Only */}
        <div
          onClick={onOpenOnlineUsers}
          className="w-full min-w-0 min-h-[52px] sm:min-h-[60px] px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-xl bg-gradient-to-br from-teal-100 via-emerald-100 to-cyan-100 border border-teal-300/90 text-teal-950 shadow-xs flex items-center justify-between gap-1 cursor-pointer hover:brightness-[0.98] active:scale-[0.98] transition-all"
        >
          <div className="text-right min-w-0">
            <div className="flex items-center gap-1 text-[9.5px] sm:text-[10px] font-black text-teal-800">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse shrink-0"></span>
              <span className="truncate">المتصلون الآن</span>
              {typeof navigator !== 'undefined' && navigator.onLine === false && socketState !== 'connected' && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-[9px] font-bold shrink-0">
                  جاري التحديث...
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 leading-tight">
              <span className="text-xs sm:text-sm font-black text-teal-950 tabular-nums">
                {Math.max(0, totalActiveUsersCount).toLocaleString()}
              </span>
              <span className="text-[9.5px] sm:text-[10px] font-bold text-emerald-800 whitespace-nowrap">
                متصل الآن
              </span>
            </div>
          </div>
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shrink-0">
            <Users strokeWidth={2} className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-100 saturate-110 brightness-105" />
          </div>
        </div>

        {/* Live Members & Unified Visitors Counter — Clickable to open full Members directory */}
        <div
          onClick={onOpenAllMembers}
          role={onOpenAllMembers ? 'button' : undefined}
          tabIndex={onOpenAllMembers ? 0 : undefined}
          onKeyDown={onOpenAllMembers ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenAllMembers(); } } : undefined}
          className={`w-full min-w-0 min-h-[52px] sm:min-h-[60px] px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-xl bg-gradient-to-br from-amber-100 via-rose-100 to-orange-100 border border-amber-300/90 text-amber-950 shadow-xs flex items-center justify-between gap-1.5 ${
            onOpenAllMembers ? 'cursor-pointer hover:brightness-[0.98] active:scale-[0.98] transition-all' : ''
          }`}
        >
          <div className="text-right min-w-0">
            <div className="flex items-center gap-1 text-[9.5px] sm:text-[10px] font-black text-rose-800">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse shrink-0"></span>
              <span className="truncate">الأعضاء والزوار</span>
              {onOpenAllMembers && (
                <span className="text-[8.5px] font-black text-amber-900 bg-white/75 border border-amber-300/80 px-1.5 py-[1px] rounded-md shrink-0">
                  كل الأعضاء
                </span>
              )}
            </div>
            <div className="flex items-baseline gap-1.5 leading-tight mt-0.5 flex-wrap">
              <span className="text-xs sm:text-sm font-black text-amber-950 tabular-nums">
                {Math.max(0, registeredUsersCount || 0).toLocaleString()}
                <span className="text-[9px] sm:text-[9.5px] font-bold text-rose-800 mr-0.5">عضو</span>
              </span>
              <span className="text-[9.5px] font-bold text-amber-900/90 tabular-nums">
                • {Math.max(0, cumulativeVisitorsCount || 0).toLocaleString()} زائر
              </span>
            </div>
          </div>
          <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-gradient-to-br from-amber-500 to-rose-500 flex items-center justify-center text-white shrink-0">
            <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
          </div>
        </div>
      </div>

      {/* Live Owner Global Broadcast Banner */}
      {activeOwnerBroadcast?.active && activeOwnerBroadcast.message && (
        <div
          dir="rtl"
          className="px-3 py-2 rounded-2xl bg-gradient-to-l from-amber-500/95 via-yellow-400/95 to-amber-500/95 border border-amber-300 shadow-sm flex items-center justify-between gap-2 text-slate-950"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-xl bg-amber-950/15 flex items-center justify-center shrink-0 text-sm">
              📢
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-black text-amber-950/80 flex items-center gap-1">
                <span>تعميم عام من الإدارة</span>
                <span>•</span>
                <span className="truncate">{activeOwnerBroadcast.senderName || 'الإدارة'}</span>
              </div>
              <p className="text-xs sm:text-[13px] font-extrabold text-slate-950 leading-snug break-words">
                {activeOwnerBroadcast.message}
              </p>
            </div>
          </div>
          {onDismissOwnerBroadcast && (
            <button
              type="button"
              onClick={onDismissOwnerBroadcast}
              aria-label="إغلاق التعميم"
              className="w-6 h-6 rounded-lg bg-amber-950/10 hover:bg-amber-950/20 flex items-center justify-center text-amber-950 shrink-0 cursor-pointer transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Top Horizontal Quick Pills Row — 4 calm pastel flat pills in one row, zero scroll, zero neon/shadow */}
      <div
        dir="rtl"
        className="flex flex-nowrap gap-1.5 sm:gap-2 w-full px-1 sm:px-[10px] overflow-hidden"
      >
        {!isStrictOwner && (
          <button
            type="button"
            onClick={onOpenWallet}
            className="flex-1 basis-0 min-w-0 h-[33px] sm:h-[38px] rounded-[18px] sm:rounded-[20px] px-1 bg-[#FFF1E0] text-[#9A4A00] border border-[#FFE0B8] text-[11.5px] sm:text-[12.5px] font-semibold whitespace-nowrap overflow-hidden flex items-center justify-center gap-1 sm:gap-[5px] active:scale-95 transition-transform cursor-pointer"
          >
            <span className="text-[13.5px] sm:text-[15px] leading-none shrink-0 opacity-100 saturate-110 brightness-105" aria-hidden="true">🪙</span>
            <span className="truncate">شحن الكوينز</span>
          </button>
        )}

        {onOpenLeaderboard && (
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="flex-1 basis-0 min-w-0 h-[33px] sm:h-[38px] rounded-[18px] sm:rounded-[20px] px-1 bg-[#F0EBFF] text-[#4C2A9E] border border-[#DDD0FF] text-[11.5px] sm:text-[12.5px] font-semibold whitespace-nowrap overflow-hidden flex items-center justify-center gap-1 sm:gap-[5px] active:scale-95 transition-transform cursor-pointer"
            title="قائمة الكبار - التوب 10"
          >
            <span className="text-[13.5px] sm:text-[15px] leading-none shrink-0 opacity-100 saturate-110 brightness-105" aria-hidden="true">🏆</span>
            <span className="truncate">الكبار</span>
          </button>
        )}

        {!isStrictOwner && (
          <button
            type="button"
            onClick={onOpenVip}
            className="flex-1 basis-0 min-w-0 h-[33px] sm:h-[38px] rounded-[18px] sm:rounded-[20px] px-1 bg-[#FFF8D6] text-[#7A5A00] border border-[#F0E3A0] text-[11.5px] sm:text-[12.5px] font-semibold whitespace-nowrap overflow-hidden flex items-center justify-center gap-1 sm:gap-[5px] active:scale-95 transition-transform cursor-pointer"
          >
            <span className="text-[13.5px] sm:text-[15px] leading-none shrink-0 opacity-100 saturate-110 brightness-105" aria-hidden="true">👑</span>
            <span className="truncate">VIP</span>
          </button>
        )}

        {!isStrictOwner && onOpenMissions && (
          <button
            type="button"
            onClick={onOpenMissions}
            className="flex-1 basis-0 min-w-0 h-[33px] sm:h-[38px] rounded-[18px] sm:rounded-[20px] px-1 bg-[#E6F4EA] text-[#1A6B3C] border border-[#C8E6D2] text-[11.5px] sm:text-[12.5px] font-semibold whitespace-nowrap overflow-hidden flex items-center justify-center gap-1 sm:gap-[5px] active:scale-95 transition-transform cursor-pointer"
          >
            <span className="text-[13.5px] sm:text-[15px] leading-none shrink-0 opacity-100 saturate-110 brightness-105" aria-hidden="true">✅</span>
            <span className="truncate">مهامي</span>
          </button>
        )}
      </div>

      {/* 2. Top Compact Rooms Strip: Egypt 1 + Newly Created Member/Voice Rooms */}
      <div id="home-rooms-section" className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl mt-1 p-2 sm:p-2.5 shadow-sm">

        {/* Primary Official Room Grid (Egypt 1) */}
        <div className="grid grid-cols-1 gap-2.5">
          {officialRooms.map((room) => {
            const isEgypt1 = room.id === 'room_egypt';
            const gradientTheme = isEgypt1
              ? 'from-[#881337]/95 via-[#be123c]/90 to-[#d97706]/95 border-amber-300/65'
              : 'from-[#0c4a6e]/95 via-[#1d4ed8]/90 to-[#0f766e]/95 border-sky-300/50';
            const coverBgImage = isEgypt1
              ? "url('/assets/wallpapers/nature_nile_sunset.jpg')"
              : "url('/assets/wallpapers/nature_starry_oasis.jpg')";
            const ctaColor = isEgypt1 ? 'text-[#9f1239]' : 'text-[#1e40af]';
            const canManageThisRoom =
              isOwner ||
              room.ownerId === currentUser.id ||
              room.hostId === currentUser.id ||
              (room.moderators || []).includes(currentUser.id);

            const newMsgCount = Math.max(0, Number(roomUnreadCounts[room.id]) || 0);
            const isRoomPulsing = newMsgCount > 0;
            const formattedNewMsgCount = newMsgCount > 99 ? '99+' : String(newMsgCount);

            const roomTypingUsers = (typingByRoom[room.id] || []).filter(
              (u) => u.id && u.id !== currentUser.id
            );
            const roomTypingText =
              roomTypingUsers.length === 1
                ? `${roomTypingUsers[0].name} يكتب الآن...`
                : roomTypingUsers.length === 2
                ? `${roomTypingUsers[0].name} و ${roomTypingUsers[1].name} يكتبان الآن...`
                : roomTypingUsers.length > 2
                ? `${roomTypingUsers[0].name} و ${roomTypingUsers[1].name} و+${roomTypingUsers.length - 2} يكتبون...`
                : '';

            return (
              <div
                key={room.id}
                onClick={() => {
                  onSelectRoom(room);
                }}
                className={`group relative cursor-pointer overflow-hidden rounded-2xl bg-gradient-to-br ${gradientTheme} border p-3 min-h-[124px] text-white shadow-sm hover:shadow-lg hover:brightness-105 active:scale-[0.99] transition-all flex flex-col justify-between gap-1.5 ${
                  isRoomPulsing ? 'ring-2 ring-amber-300/75 shadow-[0_6px_22px_rgba(251,191,36,0.28)]' : ''
                }`}
              >
                <div
                  aria-hidden="true"
                  style={{
                    backgroundImage: coverBgImage,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center'
                  }}
                  className="absolute inset-0 opacity-25 group-hover:scale-105 transition-transform duration-500 pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/15 to-transparent pointer-events-none"
                />
                {isEgypt1 && (
                  <motion.div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 z-[1] w-[38%] -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"
                    animate={{ x: ['-160%', '420%'] }}
                    transition={{ duration: 3.2, repeat: Infinity, repeatDelay: 1.1, ease: 'easeInOut' }}
                  />
                )}

                <div className="relative z-10 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isRoomPulsing && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9.5px] font-black shrink-0 shadow-xs motion-safe:animate-pulse tabular-nums">
                          <span>{newMsgCount > 1 ? `نشط +${formattedNewMsgCount} 🔥` : 'نشط الآن 🔥'}</span>
                        </span>
                      )}
                      {room.isLocked && (
                        <span
                          className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-rose-500/40 border border-rose-200/80 text-amber-100 shrink-0"
                          title="الغرفة مقفلة حالياً"
                        >
                          <Lock className="w-3 h-3" />
                        </span>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/35 backdrop-blur-xs border border-white/25 text-[10.5px] font-black shrink-0 tabular-nums">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          (room.activeUsers || 0) > 0 ? 'bg-emerald-300 animate-pulse' : 'bg-slate-300/70'
                        }`}
                      ></span>
                      <span>{Math.max(0, room.activeUsers || 0)} متصل</span>
                    </span>
                  </div>

                  {/* Centered Enlarged & Raised Room Title + Live Typing */}
                  <div className="text-center px-1 pt-0 pb-1 -mt-1 sm:-mt-1.5 space-y-0.5">
                    <h3 className="text-[30px] sm:text-[34px] md:text-[38px] font-black leading-tight tracking-tight text-white drop-shadow-[0_3px_14px_rgba(0,0,0,0.75)] whitespace-nowrap">
                      روم مصر
                    </h3>
                    <AnimatePresence mode="wait" initial={false}>
                      {roomTypingUsers.length > 0 ? (
                        <motion.div
                          key={`typing-${room.id}-${roomTypingUsers.map((u) => u.id).join(',')}`}
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18 }}
                          aria-live="polite"
                          className="inline-flex items-center justify-center gap-1.5 max-w-full px-2.5 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-200/55 text-emerald-50 text-[10px] font-black shadow-2xs mx-auto"
                        >
                          <span className="truncate">{roomTypingText}</span>
                        </motion.div>
                      ) : (
                        <motion.p
                          key={`desc-${room.id}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.15 }}
                          className="text-[11px] text-white/90 font-semibold truncate"
                        >
                          {room.isLocked ? '🔒 مقفلة مؤقتاً من الإدارة' : room.description}
                        </motion.p>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {room.lastMessage?.content ? (
                  <div className="relative z-10 flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/30 backdrop-blur-xs border border-white/20 text-[10.5px] text-white/95 truncate shadow-2xs">
                    <span className="font-black text-amber-300 shrink-0">{room.lastMessage.senderName}:</span>
                    <span className="truncate opacity-95">{room.lastMessage.content}</span>
                  </div>
                ) : (
                  <div className="relative z-10 flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/20 backdrop-blur-xs border border-white/10 text-[10px] text-white/80 truncate">
                    <span>💬 لا توجد رسائل بعد — كن أول من يبدأ الدردشة</span>
                  </div>
                )}

                <div className="relative z-10 pt-1 border-t border-white/15">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectRoom(room);
                    }}
                    className={`w-full py-2 px-4 rounded-xl font-black text-xs sm:text-[13px] flex items-center justify-center gap-1.5 shadow-sm transition-transform group-hover:scale-[1.01] cursor-pointer ${
                      room.isLocked && !canManageThisRoom
                        ? 'bg-white/95 text-rose-700'
                        : `bg-white ${ctaColor}`
                    }`}
                  >
                    {room.isLocked && !canManageThisRoom ? (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>مقفلة</span>
                      </>
                    ) : (
                      <>
                        <span>دخول الغرفة</span>
                        {room.isLocked ? <Lock className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dedicated "تحت العام" (Under General) Section for Member Text & Voice Rooms */}
        {underGeneralRooms.length > 0 && (
          <div dir="rtl" className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-purple-600 animate-pulse" />
                <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  تحت العام — غرف الأعضاء الصوتية والدردشة
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-200 text-[10px] font-black tabular-nums">
                  {underGeneralRooms.length}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {underGeneralRooms.map((room) => {
                const isLiveAudio = room.roomType === 'live_audio' || room.category === 'live_audio';
                const canManageThisRoom =
                  isOwner ||
                  room.ownerId === currentUser.id ||
                  room.hostId === currentUser.id ||
                  (room.moderators || []).includes(currentUser.id);
                const isAllowed =
                  !room.isPrivate ||
                  canManageThisRoom ||
                  (room.allowedUserIds || []).includes(currentUser.id);
                const alreadyRequested = Boolean(
                  pendingRoomRequestIds[room.id] ||
                    (room.joinRequests || []).some((r) => r.userId === currentUser.id)
                );

                return (
                  <div
                    key={room.id}
                    className={`rounded-2xl p-2.5 border shadow-xs flex flex-col justify-between gap-2 text-white ${
                      isLiveAudio
                        ? 'bg-gradient-to-br from-[#4c1d95] via-[#6d28d9] to-[#be185d] border-purple-300/40'
                        : 'bg-gradient-to-br from-slate-800 via-indigo-900 to-slate-900 border-indigo-400/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-black shrink-0 ${
                            isLiveAudio ? 'bg-rose-500 text-white' : 'bg-indigo-500/80 text-white'
                          }`}
                        >
                          {isLiveAudio ? <Radio className="w-2.5 h-2.5" /> : <MessageSquare className="w-2.5 h-2.5" />}
                          <span>{isLiveAudio ? 'غرفة صوتية 🎙️' : 'غرفة دردشة 💬'}</span>
                        </span>
                        {room.isPrivate && (
                          <span className="px-1.5 py-0.5 rounded-full bg-black/35 border border-white/25 text-[9.5px] font-black shrink-0">
                            🔒 خاصة
                          </span>
                        )}
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-black/35 text-[10px] font-black shrink-0 tabular-nums">
                        {Math.max(0, room.activeUsers || 0)} متصل
                      </span>
                    </div>

                    <div className="text-center px-1 -mt-1 pb-0.5">
                      <h4 className="text-lg sm:text-xl font-black leading-snug text-white drop-shadow-[0_3px_10px_rgba(0,0,0,0.55)] truncate">{room.title}</h4>
                      <p className="text-[10.5px] text-white/85 truncate">{room.description}</p>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1 border-t border-white/15">
                      {!isAllowed && onRequestJoinRoom ? (
                        <button
                          type="button"
                          disabled={alreadyRequested}
                          onClick={() => {
                            setPendingRoomRequestIds((prev) => ({ ...prev, [room.id]: true }));
                            onRequestJoinRoom(room);
                          }}
                          className="flex-1 py-1.5 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-white/25 disabled:text-white text-slate-950 font-black text-[11px] transition cursor-pointer"
                        >
                          {alreadyRequested ? 'تم إرسال الطلب ⏳' : 'طلب انضمام'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectRoom(room)}
                          className="flex-1 py-1.5 px-3 rounded-xl bg-white text-slate-900 hover:bg-slate-100 font-black text-[11px] flex items-center justify-center gap-1 transition cursor-pointer"
                        >
                          <span>دخول الغرفة</span>
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                      )}

                      {canManageThisRoom && (
                        <button
                          type="button"
                          onClick={() => {
                            setInviteRoomModal(room);
                            setInviteSearch('');
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 border border-white/25 text-white font-black text-[11px] flex items-center gap-1 shrink-0 transition cursor-pointer"
                          title="دعوة أصدقاء للغرفة"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>دعوة</span>
                        </button>
                      )}

                      {onCloseRoom && (isOwner || room.ownerId === currentUser.id || room.hostId === currentUser.id) && (
                        <button
                          type="button"
                          onClick={() => setConfirmCloseRoom(room)}
                          className="p-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-700 text-white shrink-0 transition cursor-pointer"
                          title="إغلاق الغرفة نهائياً"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Royal Ludo game sits directly below all room cards on the home page. */}
      {ludoPanel && <div className="mt-3" dir="rtl">{ludoPanel}</div>}

      {/* Collapsible Mobile Shared Daily Missions Panel */}
      {!isStrictOwner && showMobileMissions && (
        <div className="lg:hidden bg-white border border-amber-200 rounded-2xl p-3 space-y-2.5 shadow-sm animate-in fade-in">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-amber-500" />
              <span>مهام الغرف اليومية المشتركة 🤝</span>
            </h3>
            <span className="text-[10px] text-amber-700 font-bold">هدف جماعي</span>
          </div>
          <div className="space-y-2">
            {sharedMissions.map((m) => {
              const pct = Math.min(100, Math.round(((m.currentProgress || 0) / Math.max(1, m.targetProgress)) * 100));
              const isCompleted = (m.currentProgress || 0) >= m.targetProgress;
              const isClaimed = Boolean((m.claimedBy || []).includes(currentUser.id) || localClaimedMissionIds[m.id]);
              const isClaiming = Boolean(claimingMissionIds[m.id]);
              return (
                <div key={m.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-900 dark:text-white">{m.title}</span>
                    <span className="text-[10px] font-black text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 rounded">+{m.rewardCoins} 🪙</span>
                  </div>
                  <p className="text-[10.5px] text-slate-600 dark:text-slate-300">{m.description}</p>
                  <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold text-slate-600 dark:text-slate-300">{m.currentProgress} / {m.targetProgress} ({pct}%)</span>
                    {isCompleted && !isClaimed ? (
                      <button disabled={isClaiming} onClick={() => handleClaimShared(m)} className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black cursor-pointer">
                        {isClaiming ? 'جاري الاستلام...' : 'استلام الجائزة 🎁'}
                      </button>
                    ) : isClaimed ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-black flex items-center gap-0.5"><CheckCircle2 className="w-3 h-3" /> تم الاستلام</span>
                    ) : (
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold">{m.rewardVipLabel}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Close Room Confirmation Modal (z-[210]) */}
      {confirmCloseRoom && onCloseRoom && (
        <div
          dir="rtl"
          onClick={() => setConfirmCloseRoom(null)}
          className="fixed inset-0 z-[210] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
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
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                  {confirmCloseRoom.title}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
              هل أنت متأكد من إغلاق هذه الغرفة نهائياً؟ سيتم إخراج جميع المتواجدين وإزالتها من القائمة.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const targetId = confirmCloseRoom.id;
                  setConfirmCloseRoom(null);
                  onCloseRoom(targetId);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition cursor-pointer"
              >
                نعم، إغلاق الغرفة
              </button>
              <button
                type="button"
                onClick={() => setConfirmCloseRoom(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Forum Post Report Reason Modal (z-[215]) */}
      {reportForumPostModal && (
        <div
          dir="rtl"
          onClick={() => !isSubmittingForumReport && setReportForumPostModal(null)}
          className="fixed inset-0 z-[215] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-3xl p-4 shadow-2xl space-y-3 text-right"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-600" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">إبلاغ عن منشور {reportForumPostModal.authorName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setReportForumPostModal(null)}
                className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">اختر سبب البلاغ ليصل مباشرة إلى لوحة الإدارة:</p>
            <div className="space-y-1.5">
              {(['شتيمة', 'مضايقة', 'محتوى غير لائق', 'حساب وهمي'] as const).map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={isSubmittingForumReport}
                  onClick={async () => {
                    setIsSubmittingForumReport(true);
                    try {
                      const res = await submitUserReport({
                        reporterId: currentUser.id,
                        reporterName: currentUser.name,
                        reportedUserId: reportForumPostModal.authorId,
                        reportedUserName: reportForumPostModal.authorName,
                        reason,
                        details: (reportForumPostModal.text || 'منشور في المنتدى').slice(0, 140),
                        contextType: 'forum',
                        contextId: reportForumPostModal.id,
                        timestamp: Date.now(),
                      });
                      setReportForumPostModal(null);
                      toast.success(res.autoMuted ? 'تم استلام البلاغ وتطبيق الكتم الوقائي 🛡️' : 'تم إرسال البلاغ للإدارة بنجاح 🚩');
                    } finally {
                      setIsSubmittingForumReport(false);
                    }
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100 text-xs font-black text-right flex items-center justify-between cursor-pointer disabled:opacity-50"
                >
                  <span>{reason}</span>
                  <span>🚩</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Room Invitation Modal (for hosts/creators of Under General rooms) */}
      {inviteRoomModal && (
        <div
          dir="rtl"
          onClick={() => setInviteRoomModal(null)}
          className="fixed inset-0 z-[218] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900/60 rounded-3xl p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="flex items-center gap-2 min-w-0">
                <UserPlus className="w-4 h-4 text-purple-600 shrink-0" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                  دعوة إلى: {inviteRoomModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInviteRoomModal(null)}
                className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inviteSearch}
                onChange={(e) => setInviteSearch(e.target.value)}
                placeholder="ابحث عن صديق أو عضو لدعوته..."
                className="w-full pr-8 pl-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {inviteCandidates.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">لا يوجد أعضاء متاحون للدعوة حالياً</p>
              ) : (
                inviteCandidates.map((target) => {
                  const invKey = `${inviteRoomModal.id}_${target.id}`;
                  const alreadySent = Boolean(sentInviteUserIds[invKey]);
                  return (
                    <div
                      key={target.id}
                      className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarWithFrame user={target} size="xs" showOnlineDot />
                        <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                          {target.name}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={alreadySent}
                        onClick={async () => {
                          setSentInviteUserIds((prev) => ({ ...prev, [invKey]: true }));
                          await sendRoomInvitation({
                            roomId: inviteRoomModal.id,
                            roomTitle: inviteRoomModal.title,
                            isPrivate: inviteRoomModal.isPrivate,
                            fromUser: currentUser,
                            targetUserId: target.id,
                          });
                          toast.success(`تم إرسال الدعوة إلى ${target.name} ✉️`);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:bg-emerald-600 text-white text-[11px] font-black shrink-0 cursor-pointer transition"
                      >
                        {alreadySent ? 'تمت الدعوة ✓' : 'إرسال دعوة'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
