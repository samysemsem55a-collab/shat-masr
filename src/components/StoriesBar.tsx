import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Plus,
  X,
  Eye,
  Image as ImageIcon,
  Type,
  ChevronLeft,
  ChevronRight,
  Send,
  Sparkles,
  Heart,
  Share2,
  Trash2,
  MessageCircle,
  Music,
  Volume2,
  VolumeX,
  Play,
  Pause,
} from 'lucide-react';
import { StoryItem, StoryComment, User } from '../types/chat';
import {
  subscribeToActiveStories,
  createStory,
  markStoryViewed,
  toggleStoryLike,
  subscribeToStoryComments,
  addStoryComment,
  deleteStory,
  getStoryById,
} from '../services/firebase';
import { STORY_MUSIC_TRACKS, getStoryMusicById } from '../data/storyMusic';
import { compressImageFile } from '../utils/imageCompression';
import { validateChatImageFile } from '../utils/imageModeration';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { getRankDisplayMeta } from '../utils/userRanks';
import { AvatarWithFrame } from './AvatarWithFrame';
import { realtimeSocket } from '../services/realtimeSocket';
import { toast } from '../utils/appToast';
import { formatRelativeArabicTime, formatCompactArabicDateTime } from '../utils/dateFormat';

interface StoriesBarProps {
  currentUser: User;
  onlineUsers?: User[];
  onOpenUserProfile?: (user: User) => void;
  unreadStoryNotifsCount?: number;
  onOpenNotifications?: () => void;
  pendingStoryJump?: { storyId: string; openSection: 'likes' | 'comments'; seq: number } | null;
  onConsumeStoryJump?: () => void;
}

const STORY_GRADIENTS = [
  'from-indigo-600 via-purple-600 to-fuchsia-600',
  'from-amber-500 via-orange-600 to-rose-600',
  'from-emerald-500 via-teal-600 to-cyan-700',
  'from-sky-500 via-blue-600 to-indigo-700',
  'from-rose-500 via-pink-600 to-purple-700',
  'from-slate-800 via-slate-900 to-indigo-950',
];

interface UserStoryGroup {
  userId: string;
  userName: string;
  userAvatar: string;
  userRole?: User['role'];
  userVipBadge?: string;
  userVerified?: boolean;
  latestCreatedAt: number;
  stories: StoryItem[];
}

export const StoriesBar: React.FC<StoriesBarProps> = ({
  currentUser,
  onlineUsers = [],
  onOpenUserProfile,
  unreadStoryNotifsCount = 0,
  onOpenNotifications,
  pendingStoryJump = null,
  onConsumeStoryJump,
}) => {
  const [stories, setStories] = useState<StoryItem[]>([]);
  // Isolated single-user story viewer state (NEVER advances across different users)
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [activeItemIndex, setActiveItemIndex] = useState<number>(0);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [showViewersModal, setShowViewersModal] = useState(false);
  const [showCommentsSheet, setShowCommentsSheet] = useState(false);
  const [showLikesSheet, setShowLikesSheet] = useState(false);
  const [storyComments, setStoryComments] = useState<StoryComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [isCommentInputFocused, setIsCommentInputFocused] = useState(false);
  const [confirmDeleteStoryId, setConfirmDeleteStoryId] = useState<string | null>(null);

  // Story creator modal
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);
  const [creatorType, setCreatorType] = useState<'text' | 'image'>('text');
  const [caption, setCaption] = useState('');
  const [selectedGradient, setSelectedGradient] = useState(STORY_GRADIENTS[0]);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedMusicTrackId, setSelectedMusicTrackId] = useState<string>('');
  const [previewMusicTrackId, setPreviewMusicTrackId] = useState<string | null>(null);
  const [isViewerMuted, setIsViewerMuted] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [socketState, setSocketState] = useState<'connected' | 'reconnecting' | 'disconnected'>(() =>
    realtimeSocket.getConnectionState()
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const viewerAudioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      previewAudioRef.current = null;
    }
    setPreviewMusicTrackId(null);
  };

  const stopViewerAudio = () => {
    if (viewerAudioRef.current) {
      viewerAudioRef.current.pause();
      viewerAudioRef.current.currentTime = 0;
      viewerAudioRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopPreviewAudio();
      stopViewerAudio();
    };
  }, []);

  useEffect(() => {
    const unsubConn = realtimeSocket.subscribeToConnectionState(setSocketState);
    const unsubStories = subscribeToActiveStories((list) => {
      setStories(list);
    });
    return () => {
      unsubConn();
      unsubStories();
    };
  }, [currentUser.id]);

  // Group stories strictly by userId so each person gets their own separate circle
  const storyGroups = useMemo<UserStoryGroup[]>(() => {
    const map = new Map<string, UserStoryGroup>();
    for (const story of stories) {
      if (!story?.userId) continue;
      const existing = map.get(story.userId);
      if (!existing) {
        map.set(story.userId, {
          userId: story.userId,
          userName: story.userName,
          userAvatar: story.userAvatar,
          userRole: story.userRole,
          userVipBadge: story.userVipBadge,
          userVerified: story.userVerified,
          latestCreatedAt: story.createdAt || 0,
          stories: [story],
        });
      } else {
        existing.stories.push(story);
        if (!existing.userRole && story.userRole) existing.userRole = story.userRole;
        if (!existing.userVipBadge && story.userVipBadge) existing.userVipBadge = story.userVipBadge;
        if ((story.createdAt || 0) > existing.latestCreatedAt) {
          existing.latestCreatedAt = story.createdAt || 0;
          existing.userName = story.userName;
          existing.userAvatar = story.userAvatar;
          if (story.userRole) existing.userRole = story.userRole;
          if (story.userVipBadge) existing.userVipBadge = story.userVipBadge;
        }
      }
    }

    const groups = Array.from(map.values()).map((g) => ({
      ...g,
      // Chronological within the SAME user's story sequence (part 1 -> part 2)
      stories: [...g.stories].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)),
    }));

    return groups.sort((a, b) => {
      if (a.userId === currentUser.id && b.userId !== currentUser.id) return -1;
      if (b.userId === currentUser.id && a.userId !== currentUser.id) return 1;
      return b.latestCreatedAt - a.latestCreatedAt;
    });
  }, [stories, currentUser.id]);

  // Stories belonging strictly to the currently opened user ONLY
  const selectedUserStories = useMemo<StoryItem[]>(() => {
    if (!selectedUserId) return [];
    return storyGroups.find((g) => g.userId === selectedUserId)?.stories || [];
  }, [storyGroups, selectedUserId]);

  const activeStory =
    selectedUserId && selectedUserStories[activeItemIndex]
      ? selectedUserStories[activeItemIndex]
      : null;

  useEffect(() => {
    if (!pendingStoryJump?.storyId) return;
    let cancelled = false;
    for (const group of storyGroups) {
      const idx = group.stories.findIndex((s) => s.id === pendingStoryJump.storyId);
      if (idx >= 0) {
        setSelectedUserId(group.userId);
        setActiveItemIndex(idx);
        setShowViewersModal(false);
        setShowLikesSheet(pendingStoryJump.openSection === 'likes');
        setShowCommentsSheet(pendingStoryJump.openSection === 'comments');
        onConsumeStoryJump?.();
        return;
      }
    }

    getStoryById(pendingStoryJump.storyId)
      .then((directStory) => {
        if (cancelled) return;
        const isExpired =
          !directStory ||
          (typeof directStory.expiresAt === 'number' && directStory.expiresAt <= Date.now());
        if (isExpired || !directStory) {
          toast.error('اتمسح — هذه القصة انتهت أو تم حذفها');
          onConsumeStoryJump?.();
          return;
        }
        setStories((prev) =>
          prev.some((s) => s.id === directStory.id) ? prev : [directStory, ...prev]
        );
        setSelectedUserId(directStory.userId);
        setActiveItemIndex(0);
        setShowViewersModal(false);
        setShowLikesSheet(pendingStoryJump.openSection === 'likes');
        setShowCommentsSheet(pendingStoryJump.openSection === 'comments');
        onConsumeStoryJump?.();
      })
      .catch(() => {
        if (!cancelled) {
          toast.error('اتمسح — هذه القصة انتهت أو تم حذفها');
          onConsumeStoryJump?.();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pendingStoryJump?.seq, pendingStoryJump?.storyId, pendingStoryJump?.openSection, storyGroups, onConsumeStoryJump]);

  // Close viewer automatically if the selected user has no remaining stories (e.g. after deletion)
  useEffect(() => {
    if (!selectedUserId) return;
    if (selectedUserStories.length === 0) {
      setSelectedUserId(null);
      setActiveItemIndex(0);
      setShowViewersModal(false);
    } else if (activeItemIndex >= selectedUserStories.length) {
      setActiveItemIndex(selectedUserStories.length - 1);
    }
  }, [selectedUserId, selectedUserStories.length, activeItemIndex]);

  // Mark individual story viewed once per unique viewer
  useEffect(() => {
    if (!activeStory) return;
    if (activeStory.userId !== currentUser.id) {
      markStoryViewed(activeStory.id, currentUser).catch(() => {});
    }
  }, [activeStory?.id, activeStory?.userId, currentUser]);

  // Subscribe to real-time comments for the currently open story
  useEffect(() => {
    if (!activeStory?.id) {
      setStoryComments([]);
      return;
    }
    setStoryComments([]);
    return subscribeToStoryComments(activeStory.id, setStoryComments);
  }, [activeStory?.id]);

  // 6-second auto-advance timer STRICTLY inside the same user's stories; closes when done
  useEffect(() => {
    if (
      !selectedUserId ||
      !activeStory ||
      isPaused ||
      showViewersModal ||
      showCommentsSheet ||
      showLikesSheet ||
      isCommentInputFocused ||
      confirmDeleteStoryId
    ) {
      return;
    }
    setProgress(0);
    const start = Date.now();
    const duration = 6000;
    const interval = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, (elapsed / duration) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(interval);
        setActiveItemIndex((prev) => {
          if (prev + 1 < selectedUserStories.length) {
            return prev + 1;
          }
          // End of this user's stories: close viewer & return to Home (never spill into another user)
          setSelectedUserId(null);
          setShowViewersModal(false);
          setShowCommentsSheet(false);
          setShowLikesSheet(false);
          return 0;
        });
      }
    }, 60);
    return () => window.clearInterval(interval);
  }, [
    selectedUserId,
    activeStory?.id,
    isPaused,
    showViewersModal,
    showCommentsSheet,
    showLikesSheet,
    isCommentInputFocused,
    confirmDeleteStoryId,
    selectedUserStories.length,
  ]);

  // Play / stop story music strictly synced to activeStory & viewer state
  useEffect(() => {
    stopViewerAudio();
    const resolvedUrl =
      activeStory?.musicUrl ||
      getStoryMusicById(activeStory?.musicTrackId)?.url ||
      '';
    if (!selectedUserId || !activeStory || !resolvedUrl) return;
    const audio = new Audio(resolvedUrl);
    audio.loop = true;
    audio.muted = isViewerMuted;
    audio.volume = 0.55;
    viewerAudioRef.current = audio;
    if (!isPaused) {
      audio.play().catch(() => {});
    }
    return () => {
      audio.pause();
      audio.currentTime = 0;
      if (viewerAudioRef.current === audio) {
        viewerAudioRef.current = null;
      }
    };
  }, [selectedUserId, activeStory?.id, activeStory?.musicUrl, activeStory?.musicTrackId]);

  useEffect(() => {
    const audio = viewerAudioRef.current;
    if (!audio) return;
    audio.muted = isViewerMuted;
    if (isPaused) {
      audio.pause();
    } else if (selectedUserId && activeStory) {
      audio.play().catch(() => {});
    }
  }, [isPaused, isViewerMuted, selectedUserId, activeStory?.id]);

  const closeViewer = () => {
    stopViewerAudio();
    setSelectedUserId(null);
    setActiveItemIndex(0);
    setShowViewersModal(false);
    setShowCommentsSheet(false);
    setShowLikesSheet(false);
    setCommentText('');
    setConfirmDeleteStoryId(null);
  };

  const goToNextStoryOfSameUser = () => {
    if (activeItemIndex + 1 < selectedUserStories.length) {
      setActiveItemIndex((prev) => prev + 1);
      setShowViewersModal(false);
      setShowCommentsSheet(false);
      setShowLikesSheet(false);
    } else {
      closeViewer();
    }
  };

  const goToPrevStoryOfSameUser = () => {
    if (activeItemIndex > 0) {
      setActiveItemIndex((prev) => prev - 1);
      setShowViewersModal(false);
      setShowCommentsSheet(false);
      setShowLikesSheet(false);
    } else {
      setProgress(0);
    }
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const modCheck = await validateChatImageFile(file);
    if (!modCheck.allowed) {
      e.target.value = '';
      toast.error(modCheck.reason || 'تم حظر هذه الصورة لمخالفتها سياسة المحتوى اللائق 🚫');
      return;
    }
    try {
      const compressed = await compressImageFile(file, { maxWidth: 800, maxBytes: 195 * 1024 });
      setImagePreview(compressed);
      setCreatorType('image');
    } catch {
      toast.error('تعذر معالجة الصورة المختارة');
    } finally {
      e.target.value = '';
    }
  };

  const handlePublishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatorType === 'text' && !caption.trim()) {
      toast.error('اكتب نص القصة أولاً');
      return;
    }
    if (creatorType === 'image' && !imagePreview) {
      toast.error('اختر صورة للقصة أولاً');
      return;
    }
    const finalCaption = caption.trim() || 'لحظة جديدة على شات مصر ✨';
    const finalImage = creatorType === 'image' ? imagePreview || undefined : undefined;
    const optimisticId = `opt_story_${Date.now()}`;
    const now = Date.now();

    const selectedTrack = getStoryMusicById(selectedMusicTrackId);
    stopPreviewAudio();
    const optimisticStory: StoryItem = {
      id: optimisticId,
      userId: currentUser.id,
      userName: currentUser.name,
      userAvatar: currentUser.avatar,
      userRole: currentUser.role,
      userVerified: currentUser.verified,
      mediaType: creatorType,
      imageUrl: finalImage,
      caption: finalCaption,
      bgGradient: selectedGradient,
      ...(selectedTrack ? {
        musicTrackId: selectedTrack.id,
        musicUrl: selectedTrack.url,
        musicTitle: selectedTrack.title,
      } : {}),
      createdAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
      viewsCount: 0,
      likesCount: 0,
      likedBy: [],
      viewers: {},
    };

    // Immediate Optimistic UI update while syncing in background
    setStories((prev) => [optimisticStory, ...prev]);
    setCaption('');
    setImagePreview(null);
    setSelectedMusicTrackId('');
    setIsCreatorOpen(false);
    toast.success('تم نشر قصتك بنجاح لمدة 24 ساعة ✨');

    setIsSubmitting(true);
    try {
      const saved = await createStory(currentUser, {
        mediaType: creatorType,
        imageUrl: finalImage,
        caption: finalCaption,
        bgGradient: selectedGradient,
        ...(selectedTrack ? {
          musicTrackId: selectedTrack.id,
          musicUrl: selectedTrack.url,
          musicTitle: selectedTrack.title,
        } : {}),
      });
      setStories((prev) =>
        prev.map((s) => (s.id === optimisticId ? saved : s))
      );
    } catch {
      setStories((prev) => prev.filter((s) => s.id !== optimisticId));
      toast.error('تعذر نشر القصة حالياً');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLikeActiveStory = async () => {
    if (!activeStory) return;
    const targetId = activeStory.id;
    const targetOwnerId = activeStory.userId || (activeStory as any).ownerId || '';
    const wasLiked = Boolean(activeStory.likedBy?.includes(currentUser.id));
    setStories((prev) =>
      prev.map((s) => {
        if (s.id !== targetId) return s;
        const likedSet = new Set(s.likedBy || []);
        if (likedSet.has(currentUser.id)) {
          likedSet.delete(currentUser.id);
        } else {
          likedSet.add(currentUser.id);
        }
        const likedBy = Array.from(likedSet);
        return { ...s, likedBy, likesCount: likedBy.length };
      })
    );
    try {
      await toggleStoryLike(targetId, currentUser, targetOwnerId, wasLiked);
    } catch {}
  };

  const handleSendStoryComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !commentText.trim() || isSendingComment) return;
    const trimmed = commentText.trim();
    const targetOwnerId = activeStory.userId || (activeStory as any).ownerId || '';
    setIsSendingComment(true);
    try {
      const saved = await addStoryComment(activeStory.id, currentUser, trimmed, targetOwnerId);
      setCommentText('');
      if (saved) {
        setStoryComments((prev) => (prev.some((c) => c.id === saved.id) ? prev : [...prev, saved]));
        setStories((prev) =>
          prev.map((s) =>
            s.id === activeStory.id
              ? { ...s, commentsCount: Math.max((s.commentsCount || 0) + 1, storyComments.length + 1) }
              : s
          )
        );
      }
    } finally {
      setIsSendingComment(false);
    }
  };

  const handleShareActiveStory = async () => {
    if (!activeStory) return;
    const shareText = `قصة ${activeStory.userName} على شات مصر: ${activeStory.caption || 'شاهد القصة الآن ✨'}`;
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `قصة ${activeStory.userName} - شات مصر`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      toast.success('تم نسخ القصة للمشاركة 🔗');
    } catch {
      toast.success('جاهز لمشاركة القصة 🔗');
    }
  };

  const handleConfirmDeleteStory = async (storyId: string) => {
    await deleteStory(storyId);
    setConfirmDeleteStoryId(null);
    toast.success('تم حذف القصة وسجل المشاهدات 🗑️');
  };

  const isStoryOwner = Boolean(activeStory && activeStory.userId === currentUser.id);
  const viewersList = activeStory?.viewers
    ? Object.values(activeStory.viewers).sort((a, b) => (b.viewedAt || 0) - (a.viewedAt || 0))
    : [];
  const realViewsCount = activeStory
    ? Math.max(activeStory.viewsCount || 0, viewersList.length)
    : 0;
  const isStoryLikedByMe = Boolean(activeStory?.likedBy?.includes(currentUser.id));
  const realLikesCount = activeStory
    ? Math.max(activeStory.likesCount || 0, activeStory.likedBy?.length || 0)
    : 0;
  const resolvedStoryLikers = useMemo(() => {
    if (!activeStory) return [];
    const likedIds = Array.from(new Set(activeStory.likedBy || []));
    return likedIds.map((uid) => {
      const stored = activeStory.likedUsers?.[uid];
      const selfMatch = uid === currentUser.id ? currentUser : null;
      const base = stored || selfMatch;
      return {
        id: uid,
        name: base?.name || 'عضو شات مصر',
        avatar: base?.avatar || '',
        countryFlag: (base as any)?.countryFlag || '🇪🇬',
        role: (base?.role || 'member') as User['role'],
        vipBadge: base?.vipBadge || '',
        gender: (base?.gender || 'male') as 'male' | 'female',
      };
    });
  }, [activeStory, currentUser]);
  const realCommentsCount = activeStory
    ? Math.max(activeStory.commentsCount || 0, storyComments.length)
    : 0;

  return (
    <div dir="rtl" className="mb-1">
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-purple-200/70 dark:border-purple-900/50 rounded-2xl p-2 sm:p-2.5 shadow-xs">
        <div className="flex items-center justify-between mb-1.5 px-2.5 py-1.5 rounded-xl bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border border-purple-200/60 dark:border-amber-700/35 shadow-2xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
            <span className="text-[10.5px] sm:text-[11.5px] font-black text-[#2A1747] dark:text-amber-50 truncate">قصص الأعضاء (24 ساعة)</span>
            {unreadStoryNotifsCount > 0 && (
              <button
                type="button"
                onClick={() => onOpenNotifications?.()}
                className="px-1.5 py-0.5 rounded-full bg-white dark:bg-white/15 text-purple-900 dark:text-amber-100 hover:bg-purple-50 border border-purple-200/80 dark:border-white/20 text-[9.5px] font-black flex items-center gap-0.5 shadow-2xs tabular-nums cursor-pointer transition shrink-0"
                title="عرض إشعارات القصص غير المقروءة"
              >
                <span>🔔</span>
                <span>{unreadStoryNotifsCount > 99 ? '99+' : unreadStoryNotifsCount}</span>
              </button>
            )}
            {typeof navigator !== 'undefined' && navigator.onLine === false && socketState !== 'connected' && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100/80 dark:bg-white/15 border border-amber-300/60 dark:border-white/25 text-[#2A1747] dark:text-amber-100 text-[9.5px] font-bold shrink-0 animate-pulse">
                جاري التحديث...
              </span>
            )}
          </div>
          <span className="text-[9.5px] font-black text-[#2A1747] dark:text-amber-50 bg-white/80 dark:bg-white/15 border border-purple-200/70 dark:border-white/20 px-2 py-0.5 rounded-full shrink-0">
            {storyGroups.length > 0 ? `${storyGroups.length} عضو نشط` : 'شارك يومك الآن'}
          </span>
        </div>

        <div className="flex items-stretch gap-2.5 overflow-x-auto scrollbar-none pt-2 pb-1 px-0.5">
          {/* Add Story Facebook-Style Card */}
          <button
            type="button"
            onClick={() => setIsCreatorOpen(true)}
            className="relative flex flex-col w-[90px] sm:w-[98px] h-[126px] sm:h-[134px] rounded-2xl overflow-hidden shrink-0 border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs hover:shadow-md transition-all group cursor-pointer"
          >
            <div className="relative h-[68%] w-full bg-gradient-to-br from-sky-100 via-indigo-50 to-emerald-50 dark:from-slate-700 dark:to-slate-800 overflow-hidden flex items-center justify-center">
              {currentUser.avatar ? (
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="text-2xl font-black text-indigo-600 dark:text-indigo-300">
                  {(currentUser.name || 'أ').charAt(0)}
                </span>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent" />
            </div>
            <div className="relative flex-1 w-full bg-white dark:bg-slate-800 flex items-end justify-center pb-2 px-1.5">
              <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-[#1E96E8] text-white flex items-center justify-center border-[2.5px] border-white dark:border-slate-800 shadow-sm group-hover:scale-110 transition-transform">
                <Plus className="w-3.5 h-3.5 stroke-[3]" />
              </span>
              <span className="text-[10.5px] font-black text-slate-800 dark:text-slate-100 truncate">
                قصتك
              </span>
            </div>
          </button>

          {/* Facebook-Style Vertical Story Cards with Author Name Inside Bottom Scrim */}
          {storyGroups.map((group) => {
            const allViewed = group.stories.every(
              (s) => s.userId === currentUser.id || Boolean(s.viewers && s.viewers[currentUser.id])
            );
            const coverStory = group.stories[group.stories.length - 1];
            const storyPhotoCover =
              coverStory?.mediaType === 'image' && coverStory?.imageUrl ? coverStory.imageUrl : '';
            const circlePhoto = group.userAvatar || storyPhotoCover || '';
            const livePeer = onlineUsers.find((u) => u.id === group.userId);
            const resolvedRole = livePeer?.role || group.userRole || 'member';
            const resolvedVipBadge = livePeer?.vipBadge || group.userVipBadge || '';
            const resolvedVerified = Boolean(livePeer?.verified || group.userVerified || resolvedRole === 'owner');
            const groupRankMeta = getRankDisplayMeta(resolvedRole, resolvedVipBadge);

            return (
              <button
                key={group.userId}
                type="button"
                onClick={() => {
                  setShowViewersModal(false);
                  setConfirmDeleteStoryId(null);
                  setSelectedUserId(group.userId);
                  setActiveItemIndex(0);
                }}
                className={`relative w-[90px] sm:w-[98px] h-[126px] sm:h-[134px] rounded-2xl overflow-hidden shrink-0 shadow-xs hover:shadow-md transition-all group cursor-pointer text-right border-2 ${
                  allViewed
                    ? 'border-slate-200/90 dark:border-slate-700'
                    : 'border-[#1E96E8] dark:border-sky-400'
                }`}
              >
                {/* Story Card Background Cover (Full Uncropped Display) */}
                {storyPhotoCover ? (
                  <img
                    src={storyPhotoCover}
                    alt={group.userName}
                    className="absolute inset-0 w-full h-full object-contain bg-slate-950 group-hover:scale-105 transition-transform duration-300"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div
                    className={`absolute inset-0 bg-gradient-to-br ${
                      coverStory?.bgGradient || 'from-indigo-600 via-sky-600 to-teal-500'
                    } flex items-center justify-center p-2`}
                  >
                    {coverStory?.caption ? (
                      <p className="text-[10px] leading-snug font-black text-white/95 text-center line-clamp-3 drop-shadow">
                        {coverStory.caption}
                      </p>
                    ) : circlePhoto ? (
                      <img
                        src={circlePhoto}
                        alt={group.userName}
                        className="w-full h-full object-contain bg-slate-950 opacity-90 group-hover:scale-105 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />
                    ) : null}
                  </div>
                )}

                {/* Dark Scrim for High-Contrast Inside Name Readability */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/15 pointer-events-none" />

                {/* Top-Right Compact Snug Framed Avatar Badge */}
                <div
                  className={`absolute top-2 right-2 z-10 rounded-full p-[1.5px] ring-1 inline-flex items-center justify-center ${
                    allViewed ? 'bg-white/85 ring-white/80' : 'bg-[#1E96E8] ring-sky-300 shadow-sm'
                  }`}
                >
                  <AvatarWithFrame
                    user={{
                      id: group.userId,
                      name: group.userName,
                      avatar: circlePhoto,
                      role: resolvedRole,
                      vipBadge: resolvedVipBadge,
                    }}
                    size="xs"
                  />
                </div>

                {/* Top-Left Story Count or New Dot */}
                <div className="absolute top-2 left-2 z-10 flex items-center gap-1">
                  {group.stories.length > 1 && (
                    <span className="min-w-[18px] h-4.5 px-1 rounded-full bg-black/55 backdrop-blur-xs text-white text-[9px] font-black flex items-center justify-center border border-white/30">
                      {group.stories.length}
                    </span>
                  )}
                  {!allViewed && group.stories.length <= 1 && (
                    <span
                      title="قصة جديدة"
                      className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-white shadow-xs"
                    />
                  )}
                </div>

                {/* Author Name + Verified Badge Cleanly Inside Bottom of Card */}
                <div className="absolute inset-x-0 bottom-0 z-10 px-2 pb-2 pt-4 flex items-center gap-1 min-w-0">
                  <span
                    className={`text-[10.5px] leading-tight font-black line-clamp-2 break-words drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${
                      groupRankMeta.isPrivileged ? 'text-amber-200' : 'text-white'
                    }`}
                  >
                    {group.userName}
                  </span>
                  {resolvedVerified && (
                    <span className="shrink-0">
                      <VerifiedBadge verified={resolvedVerified} role={resolvedRole} size="xs" />
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePickImage}
      />

      {/* Story Creator Modal */}
      {isCreatorOpen && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4 animate-in fade-in"
          onClick={() => {
            stopPreviewAudio();
            setIsCreatorOpen(false);
          }}
        >
          <form
            onSubmit={handlePublishStory}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/70 dark:border-amber-700/35">
              <h3 className="text-sm font-black flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-300" />
                <span>إضافة قصة جديدة (تختفي خلال 24 ساعة)</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  stopPreviewAudio();
                  setIsCreatorOpen(false);
                }}
                className="p-1.5 rounded-full bg-white/80 dark:bg-white/15 text-[#2A1747] dark:text-amber-50 hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 max-h-[82vh] overflow-y-auto">

            {/* Type Toggle */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setCreatorType('text')}
                className={`py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  creatorType === 'text'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                <span>قصة نصية ملونة</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreatorType('image');
                  if (!imagePreview) fileInputRef.current?.click();
                }}
                className={`py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  creatorType === 'image'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>صورة من الاستوديو</span>
              </button>
            </div>

            {/* Preview Box */}
            {creatorType === 'image' ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2 text-center space-y-2">
                {imagePreview ? (
                  <img
                    src={imagePreview}
                    alt="Story preview"
                    className="max-h-52 mx-auto rounded-xl object-contain"
                  />
                ) : (
                  <div className="py-8 text-xs text-slate-500">لم يتم اختيار صورة بعد</div>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-black cursor-pointer"
                >
                  {imagePreview ? 'تغيير الصورة' : 'اختيار صورة من الجهاز'}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div
                  data-preserve-light="true"
                  className={`h-36 rounded-2xl bg-gradient-to-br ${selectedGradient} text-white flex items-center justify-center p-4 text-center shadow-inner`}
                >
                  <p className="text-sm font-black leading-relaxed break-words max-w-full">
                    {caption.trim() || 'اكتب كلمتك الجميلة هنا لتظهر لجميع أصدقائك...'}
                  </p>
                </div>
                <div className="flex items-center gap-2 justify-center">
                  {STORY_GRADIENTS.map((grad) => (
                    <button
                      key={grad}
                      type="button"
                      onClick={() => setSelectedGradient(grad)}
                      className={`w-7 h-7 rounded-full bg-gradient-to-br ${grad} border-2 transition-transform cursor-pointer ${
                        selectedGradient === grad
                          ? 'border-indigo-600 scale-115 shadow'
                          : 'border-white'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={180}
              placeholder={creatorType === 'image' ? 'تعليق اختياري على الصورة...' : 'اكتب نص القصة هنا...'}
              className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 resize-none"
            />

            {/* Story Background Music Picker */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-purple-900 dark:text-amber-200 flex items-center gap-1">
                  <Music className="w-3.5 h-3.5 text-amber-600" />
                  <span>موسيقى مصاحبة للقصة (اختياري)</span>
                </span>
                {selectedMusicTrackId && (
                  <button
                    type="button"
                    onClick={() => {
                      stopPreviewAudio();
                      setSelectedMusicTrackId('');
                    }}
                    className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    بدون موسيقى
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {STORY_MUSIC_TRACKS.map((track) => {
                  const isPicked = selectedMusicTrackId === track.id;
                  const isPreviewing = previewMusicTrackId === track.id;
                  return (
                    <div
                      key={track.id}
                      className={`shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[10.5px] font-bold transition ${
                        isPicked
                          ? 'bg-purple-100 dark:bg-purple-950/70 border-purple-500 text-purple-950 dark:text-amber-100 shadow-2xs'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedMusicTrackId(isPicked ? '' : track.id)}
                        className="flex items-center gap-1 cursor-pointer"
                      >
                        <span>{track.emoji}</span>
                        <span>{track.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (isPreviewing) {
                            stopPreviewAudio();
                          } else {
                            stopPreviewAudio();
                            const audio = new Audio(track.url);
                            audio.volume = 0.55;
                            audio.onended = () => stopPreviewAudio();
                            previewAudioRef.current = audio;
                            setPreviewMusicTrackId(track.id);
                            setSelectedMusicTrackId(track.id);
                            audio.play().catch(() => stopPreviewAudio());
                          }
                        }}
                        className="w-5 h-5 rounded-full bg-purple-600 text-white flex items-center justify-center hover:bg-purple-500 cursor-pointer"
                        title={isPreviewing ? 'إيقاف المعاينة' : 'استماع'}
                      >
                        {isPreviewing ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'جاري النشر...' : 'نشر القصة الآن ✨'}</span>
            </button>
            </div>
          </form>
        </div>
      )}

      {/* Full-Screen Single-User Isolated Story Viewer */}
      {activeStory && selectedUserId && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[200] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-0 sm:p-4 animate-in fade-in"
          onMouseDown={() => setIsPaused(true)}
          onMouseUp={() => setIsPaused(false)}
          onTouchStart={() => setIsPaused(true)}
          onTouchEnd={() => setIsPaused(false)}
        >
          <div
            data-preserve-light="true"
            className={`relative w-full h-full sm:h-[85vh] sm:max-w-md sm:rounded-3xl overflow-hidden flex flex-col justify-between bg-gradient-to-br ${
              activeStory.mediaType === 'text'
                ? activeStory.bgGradient || STORY_GRADIENTS[0]
                : 'from-slate-900 to-black'
            } text-white shadow-2xl`}
          >
            {/* Top Progress Bars (Strictly ONE bar per story of THIS user ONLY) + User Header */}
            <div className="p-3 pt-4 bg-gradient-to-b from-black/75 to-transparent z-20 space-y-2.5">
              <div className="flex items-center gap-1">
                {selectedUserStories.map((st, idx) => (
                  <div
                    key={st.id}
                    className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden"
                  >
                    <div
                      className="h-full bg-white transition-[width] duration-75"
                      style={{
                        width:
                          idx < activeItemIndex
                            ? '100%'
                            : idx === activeItemIndex
                            ? `${progress}%`
                            : '0%',
                      }}
                    />
                  </div>
                ))}
              </div>

              {(() => {
                const liveAuthor = onlineUsers.find((u) => u.id === activeStory.userId);
                const resolvedStoryRole = liveAuthor?.role || activeStory.userRole || 'member';
                const resolvedStoryVipBadge = liveAuthor?.vipBadge || activeStory.userVipBadge || '';
                const storyRankMeta = getRankDisplayMeta(resolvedStoryRole, resolvedStoryVipBadge);
                return (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenUserProfile) {
                      closeViewer();
                      onOpenUserProfile({
                        id: activeStory.userId,
                        name: activeStory.userName,
                        username: activeStory.userName,
                        avatar: activeStory.userAvatar,
                        bio: '',
                        country: 'مصر',
                        countryFlag: '🇪🇬',
                        role: resolvedStoryRole,
                        coins: 0,
                        earningsEgp: 0,
                        earningsUsd: 0,
                        vipBadge: resolvedStoryVipBadge,
                        frameStyle: 'default',
                        profileWallpaper: 'default',
                        fontPreference: 'cairo',
                        isOnline: true,
                        status: 'online',
                        joinedAt: '',
                        gender: 'male',
                        level: 1,
                        likesReceived: 0,
                        giftsReceivedCount: 0,
                        verified: activeStory.userVerified,
                      });
                    }
                  }}
                  className="flex items-center gap-2 text-right cursor-pointer min-w-0 chat-dark-bg"
                >
                  <AvatarWithFrame
                    user={{
                      id: activeStory.userId,
                      name: activeStory.userName,
                      avatar: activeStory.userAvatar,
                      role: resolvedStoryRole,
                      vipBadge: resolvedStoryVipBadge,
                    }}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-xs font-black text-white">
                      <span className={`truncate py-[1px] ${storyRankMeta.isPrivileged ? storyRankMeta.nameColorDarkClass : 'text-white font-black'}`}>
                        {activeStory.userName || 'عضو'}
                      </span>
                      <VerifiedBadge
                        verified={activeStory.userVerified}
                        role={resolvedStoryRole}
                        size="xs"
                      />
                    </div>
                    <span className="text-[10px] text-white/75 block">
                      {formatRelativeArabicTime(activeStory.createdAt)} • {formatCompactArabicDateTime(activeStory.createdAt, '')}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(activeStory.musicUrl || activeStory.musicTrackId) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsViewerMuted((prev) => !prev);
                      }}
                      title={isViewerMuted ? 'تشغيل صوت القصة' : 'كتم صوت القصة'}
                      className="px-2 py-1.5 rounded-full bg-black/45 hover:bg-black/65 border border-white/25 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      {isViewerMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-300" /> : <Volume2 className="w-3.5 h-3.5 text-amber-300" />}
                      <span className="max-w-[78px] truncate">
                        {activeStory.musicTitle || getStoryMusicById(activeStory.musicTrackId)?.title || 'موسيقى'}
                      </span>
                    </button>
                  )}
                  {isStoryOwner && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteStoryId(activeStory.id);
                      }}
                      title="حذف القصة"
                      aria-label="حذف القصة"
                      className="p-2 rounded-full bg-rose-600/80 hover:bg-rose-600 text-white cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeViewer}
                    aria-label="إغلاق القصة"
                    className="p-2 rounded-full bg-black/45 hover:bg-black/65 text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
                );
              })()}
            </div>

            {/* Inline Delete Confirmation (Story Owner) */}
            {confirmDeleteStoryId === activeStory.id && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="mx-4 z-30 p-3 rounded-2xl bg-slate-900/95 border border-rose-400/50 text-white flex items-center justify-between gap-2 text-xs shadow-xl"
              >
                <span className="font-bold">حذف هذه القصة وسجل مشاهداتها نهائياً؟</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleConfirmDeleteStory(activeStory.id)}
                    className="px-3 py-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black cursor-pointer"
                  >
                    حذف
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteStoryId(null)}
                    className="px-3 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {/* Story Body + Tap Left/Right Navigation strictly within SAME user's stories */}
            <div className="relative flex-1 flex items-center justify-center px-5 text-center overflow-hidden">
              {activeStory.mediaType === 'image' && activeStory.imageUrl ? (
                <img
                  src={activeStory.imageUrl}
                  alt={activeStory.caption}
                  className="max-h-full max-w-full object-contain rounded-xl"
                />
              ) : (
                <p className="text-lg sm:text-xl font-black leading-relaxed drop-shadow">
                  {activeStory.caption}
                </p>
              )}

              {/* Tap Right = Previous Story of SAME user */}
              <button
                type="button"
                aria-label="القصة السابقة"
                onClick={(e) => {
                  e.stopPropagation();
                  goToPrevStoryOfSameUser();
                }}
                className="absolute right-0 top-0 bottom-0 w-1/3 flex items-center justify-start pr-2 opacity-0 hover:opacity-100 transition cursor-pointer"
              >
                <span className="p-1.5 rounded-full bg-black/40 text-white">
                  <ChevronRight className="w-5 h-5" />
                </span>
              </button>

              {/* Tap Left = Next Story of SAME user (closes at end) */}
              <button
                type="button"
                aria-label="القصة التالية"
                onClick={(e) => {
                  e.stopPropagation();
                  goToNextStoryOfSameUser();
                }}
                className="absolute left-0 top-0 bottom-0 w-1/3 flex items-center justify-end pl-2 opacity-0 hover:opacity-100 transition cursor-pointer"
              >
                <span className="p-1.5 rounded-full bg-black/40 text-white">
                  <ChevronLeft className="w-5 h-5" />
                </span>
              </button>
            </div>

            {/* Bottom Caption + Working Action Buttons (Like, Share, View Counter) */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="p-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent z-20 space-y-2.5"
            >
              {activeStory.mediaType === 'image' && activeStory.caption && (
                <p className="text-xs font-bold text-white/95 text-center">
                  {activeStory.caption}
                </p>
              )}

              <div className="flex items-center justify-between gap-2">
                {/* Left/Start Group: Real View Counter (Clickable ONLY for Story Owner) */}
                {isStoryOwner ? (
                  <button
                    type="button"
                    onClick={() => setShowViewersModal((p) => !p)}
                    className="px-3.5 py-2 rounded-full bg-white/18 hover:bg-white/28 border border-white/30 text-white text-xs font-black flex items-center gap-1.5 backdrop-blur-md cursor-pointer transition"
                    title="عرض قائمة المشاهدين"
                  >
                    <Eye className="w-4 h-4" />
                    <span>شافها {realViewsCount}</span>
                  </button>
                ) : (
                  <div className="px-3.5 py-2 rounded-full bg-white/12 border border-white/20 text-white/90 text-xs font-black flex items-center gap-1.5 backdrop-blur-md">
                    <Eye className="w-4 h-4" />
                    <span className="tabular-nums">{realViewsCount}</span>
                  </div>
                )}

                {/* Right/End Group: Working Like (Heart) + Likers Detail, Comment & Share Buttons */}
                <div className="flex items-center gap-1.5">
                  <div
                    className={`inline-flex items-center rounded-full border text-xs font-black backdrop-blur-md overflow-hidden ${
                      isStoryLikedByMe
                        ? 'bg-rose-500/90 border-rose-300 text-white shadow'
                        : 'bg-white/15 border-white/25 text-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={handleLikeActiveStory}
                      className="px-2.5 py-2 hover:bg-white/15 active:scale-95 transition flex items-center gap-1 cursor-pointer"
                      title={isStoryLikedByMe ? 'إلغاء الإعجاب' : 'أعجبني'}
                    >
                      <Heart className={`w-4 h-4 ${isStoryLikedByMe ? 'fill-white text-white' : ''}`} />
                      <span>{realLikesCount === 0 ? 'إعجاب' : ''}</span>
                    </button>
                    {realLikesCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowViewersModal(false);
                          setShowCommentsSheet(false);
                          setShowLikesSheet((p) => !p);
                        }}
                        className="pr-2 pl-2.5 py-2 border-r border-white/25 hover:bg-white/20 active:scale-95 transition flex items-center gap-1 cursor-pointer tabular-nums"
                        title="عرض قائمة المعجبين بالقصة"
                      >
                        <span>{realLikesCount}</span>
                        <span className="text-[10px] opacity-90">معجب</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowViewersModal(false);
                      setShowLikesSheet(false);
                      setShowCommentsSheet((p) => !p);
                    }}
                    className={`px-3 py-2 rounded-full border text-xs font-black flex items-center gap-1.5 backdrop-blur-md cursor-pointer transition active:scale-95 ${
                      showCommentsSheet
                        ? 'bg-indigo-600/90 border-indigo-300 text-white shadow'
                        : 'bg-white/15 hover:bg-white/25 border-white/25 text-white'
                    }`}
                    title="التعليقات على القصة"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span className="tabular-nums">{realCommentsCount > 0 ? realCommentsCount : 'تعليق'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShareActiveStory}
                    className="px-3 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-black flex items-center gap-1.5 backdrop-blur-md cursor-pointer transition active:scale-95"
                    title="مشاركة القصة"
                  >
                    <Share2 className="w-4 h-4" />
                    <span className="hidden sm:inline">مشاركة</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Story Likes Sheet ("المعجبون بالقصة") */}
            {showLikesSheet && (
              <div
                className="absolute inset-x-0 bottom-0 z-30 bg-white text-slate-900 rounded-t-3xl p-4 max-h-[64%] flex flex-col shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2 shrink-0">
                  <h4 className="text-xs font-black flex items-center gap-1.5">
                    <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                    <span>المعجبون بالقصة ({realLikesCount})</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowLikesSheet(false)}
                    className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer"
                    aria-label="إغلاق المعجبين"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Target Story Preview Banner */}
                <div className="mb-2.5 px-3 py-2 rounded-xl bg-rose-50/80 border border-rose-200/80 flex items-center gap-2.5 shrink-0">
                  {activeStory.mediaType === 'image' && activeStory.imageUrl ? (
                    <img
                      src={activeStory.imageUrl}
                      alt=""
                      className="w-9 h-9 rounded-lg object-cover border border-rose-200 shrink-0"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-lg bg-gradient-to-br from-rose-500 to-indigo-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                      📸
                    </span>
                  )}
                  <div className="min-w-0 text-right">
                    <div className="text-[10px] font-black text-rose-700">قصة {activeStory.userName}</div>
                    <p className="text-[11px] text-slate-700 font-bold truncate">
                      {activeStory.caption || 'قصة مصورة'}
                    </p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto flex flex-col gap-2 mb-3">
                  {resolvedStoryLikers.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 py-6">
                      كن أول من يعجب بهذه القصة ❤️
                    </p>
                  ) : (
                    resolvedStoryLikers.map((liker) => {
                      const liveLiker = onlineUsers.find((u) => u.id === liker.id);
                      const likerRole = liveLiker?.role || liker.role || 'member';
                      const likerVipBadge = liveLiker?.vipBadge || liker.vipBadge || '';
                      const rankMeta = getRankDisplayMeta(likerRole, likerVipBadge);
                      return (
                        <button
                          key={liker.id}
                          type="button"
                          onClick={() => {
                            if (onOpenUserProfile) {
                              closeViewer();
                              onOpenUserProfile({
                                id: liker.id,
                                name: liker.name,
                                username: liker.name,
                                avatar: liker.avatar,
                                bio: '',
                                country: 'مصر',
                                countryFlag: liker.countryFlag || '🇪🇬',
                                role: likerRole,
                                coins: 0,
                                earningsEgp: 0,
                                earningsUsd: 0,
                                vipBadge: likerVipBadge,
                                frameStyle: 'default',
                                profileWallpaper: 'default',
                                fontPreference: 'cairo',
                                isOnline: true,
                                status: 'online',
                                joinedAt: '',
                                gender: liker.gender,
                                level: 1,
                                likesReceived: 0,
                                giftsReceivedCount: 0,
                              });
                            }
                          }}
                          className="w-full flex items-center justify-between p-2.5 rounded-2xl bg-slate-50 hover:bg-rose-50 border border-slate-200 text-xs cursor-pointer transition text-right"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AvatarWithFrame
                              user={{
                                id: liker.id,
                                name: liker.name,
                                avatar: liker.avatar,
                                role: likerRole,
                                vipBadge: likerVipBadge,
                              }}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="font-black text-slate-900 truncate flex items-center gap-1 flex-wrap">
                                <span className={rankMeta.isPrivileged ? rankMeta.nameColorClass : 'font-black text-slate-900'}>
                                  {liker.name}
                                </span>
                                <span>{liker.countryFlag}</span>
                                {rankMeta.isPrivileged && (
                                  <span className={`inline-flex items-center px-1.5 py-0.2 rounded-md border text-[9px] font-black ${rankMeta.badgeClass}`}>
                                    {rankMeta.label}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-rose-600 font-bold mt-0.5">
                                تفاعل بـ ❤️ على قصتك
                              </div>
                            </div>
                          </div>
                          <Heart className="w-4 h-4 text-rose-500 fill-rose-500 shrink-0" />
                        </button>
                      );
                    })
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleLikeActiveStory}
                  className={`w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    isStoryLikedByMe
                      ? 'bg-rose-50 border border-rose-200 text-rose-700'
                      : 'bg-rose-600 hover:bg-rose-500 text-white shadow'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${isStoryLikedByMe ? 'fill-rose-500 text-rose-500' : 'fill-white text-white'}`} />
                  <span>{isStoryLikedByMe ? 'إلغاء إعجابي' : 'أعجبني'}</span>
                </button>
              </div>
            )}

            {/* Story Comments Sheet */}
            {showCommentsSheet && (
              <div
                className="absolute inset-x-0 bottom-0 z-30 bg-white text-slate-900 rounded-t-3xl p-4 max-h-[68%] flex flex-col shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2 shrink-0">
                  <h4 className="text-xs font-black flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 text-indigo-600" />
                    <span>التعليقات ({realCommentsCount})</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowCommentsSheet(false)}
                    className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer"
                    aria-label="إغلاق التعليقات"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Target Story Preview Banner */}
                <div className="mb-2.5 px-3 py-2 rounded-xl bg-indigo-50/80 border border-indigo-200/80 flex items-center gap-2.5 shrink-0">
                  {activeStory.mediaType === 'image' && activeStory.imageUrl ? (
                    <img
                      src={activeStory.imageUrl}
                      alt=""
                      className="w-9 h-9 rounded-lg object-cover border border-indigo-200 shrink-0"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-lg bg-gradient-to-br from-indigo-600 to-purple-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                      💬
                    </span>
                  )}
                  <div className="min-w-0 text-right">
                    <div className="text-[10px] font-black text-indigo-700">قصة {activeStory.userName}</div>
                    <p className="text-[11px] text-slate-700 font-bold truncate">
                      {activeStory.caption || 'قصة مصورة'}
                    </p>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto flex flex-col gap-2 mb-3">
                  {storyComments.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 py-6">
                      لا توجد تعليقات حتى الآن. كن أول من يعلّق!
                    </p>
                  ) : (
                    storyComments.map((c) => {
                      const fullDt = formatCompactArabicDateTime(c.createdAt, '');
                      const relDt = formatRelativeArabicTime(c.createdAt);
                      const liveAuthor = onlineUsers.find((u) => u.id === c.authorId);
                      const cRole = liveAuthor?.role || c.authorRole || 'member';
                      const cVipBadge = liveAuthor?.vipBadge || c.authorVipBadge || '';
                      const cRankMeta = getRankDisplayMeta(cRole, cVipBadge);
                      return (
                        <div
                          key={c.id}
                          className="w-full flex items-start gap-2.5 p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs"
                        >
                          <div className="shrink-0">
                            <AvatarWithFrame
                              user={{
                                id: c.authorId,
                                name: c.authorName,
                                avatar: c.authorAvatar || '',
                                role: cRole,
                                vipBadge: cVipBadge,
                              }}
                              size="sm"
                              onClick={() => {
                                if (onOpenUserProfile) {
                                  closeViewer();
                                  onOpenUserProfile({
                                    id: c.authorId,
                                    name: c.authorName,
                                    username: c.authorName,
                                    avatar: c.authorAvatar || '',
                                    bio: '',
                                    country: 'مصر',
                                    countryFlag: '🇪🇬',
                                    role: cRole,
                                    coins: 0,
                                    earningsEgp: 0,
                                    earningsUsd: 0,
                                    vipBadge: cVipBadge,
                                    frameStyle: 'default',
                                    profileWallpaper: 'default',
                                    fontPreference: 'cairo',
                                    isOnline: true,
                                    status: 'online',
                                    joinedAt: '',
                                    gender: 'male',
                                    level: 1,
                                    likesReceived: 0,
                                    giftsReceivedCount: 0,
                                    verified: c.authorVerified,
                                  });
                                }
                              }}
                            />
                          </div>
                          <div className="flex-1 min-w-0 text-right">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="truncate inline-flex items-center gap-1">
                                <span className={cRankMeta.isPrivileged ? cRankMeta.nameColorClass : 'font-black text-slate-900'}>
                                  {c.authorName}
                                </span>
                                {c.authorVerified && <VerifiedBadge verified role={cRole} size="xs" />}
                              </span>
                              <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">
                                {fullDt ? `${relDt} • ${fullDt}` : relDt}
                              </span>
                            </div>
                            <p className="text-slate-700 leading-relaxed mt-1 break-words">{c.text}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSendStoryComment} className="flex items-center gap-2 shrink-0 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onFocus={() => setIsCommentInputFocused(true)}
                    onBlur={() => setIsCommentInputFocused(false)}
                    maxLength={200}
                    placeholder="اكتب تعليقاً جميلاً..."
                    className="flex-1 bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={!commentText.trim() || isSendingComment}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1 cursor-pointer transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>إرسال</span>
                  </button>
                </form>
              </div>
            )}

            {/* Owner-Only Viewers List Sheet */}
            {showViewersModal && isStoryOwner && (
              <div
                className="absolute inset-x-0 bottom-0 z-30 bg-white text-slate-900 rounded-t-3xl p-4 max-h-[58%] flex flex-col shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2">
                  <h4 className="text-xs font-black flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-indigo-600" />
                    <span>المشاهدون ({realViewsCount})</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setShowViewersModal(false)}
                    className="p-1.5 rounded-full bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto space-y-1.5">
                  {viewersList.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 py-6">
                      لا توجد مشاهدات مسجلة حتى الآن
                    </p>
                  ) : (
                    viewersList.map((v) => {
                      const liveViewer = onlineUsers.find((u) => u.id === (v.userId || v.id));
                      const vRole = liveViewer?.role || 'member';
                      const vVipBadge = liveViewer?.vipBadge || '';
                      const vRankMeta = getRankDisplayMeta(vRole, vVipBadge);
                      return (
                        <div
                          key={v.id}
                          onClick={() => {
                            if (onOpenUserProfile) {
                              closeViewer();
                              onOpenUserProfile(
                                liveViewer || {
                                  id: v.userId || v.id,
                                  name: v.name,
                                  username: v.name,
                                  avatar: v.avatar || '',
                                  bio: '',
                                  country: 'مصر',
                                  countryFlag: '🇪🇬',
                                  role: vRole,
                                  coins: 0,
                                  earningsEgp: 0,
                                  earningsUsd: 0,
                                  vipBadge: vVipBadge,
                                  frameStyle: 'default',
                                  profileWallpaper: 'default',
                                  fontPreference: 'cairo',
                                  isOnline: true,
                                  status: 'online',
                                  joinedAt: '',
                                  gender: 'male',
                                  level: 1,
                                  likesReceived: 0,
                                  giftsReceivedCount: 0,
                                }
                              );
                            }
                          }}
                          className="flex items-center justify-between p-2 rounded-xl bg-slate-50 hover:bg-indigo-50/70 border border-slate-200 text-xs cursor-pointer transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AvatarWithFrame
                              user={{
                                id: v.userId || v.id,
                                name: v.name,
                                avatar: v.avatar || '',
                                role: vRole,
                                vipBadge: vVipBadge,
                              }}
                              size="sm"
                            />
                            <span className={`truncate ${vRankMeta.isPrivileged ? vRankMeta.nameColorClass : 'font-bold text-slate-900'}`}>
                              {v.name}
                            </span>
                          </div>
                          <span className="text-[10.5px] font-semibold text-slate-500 shrink-0">
                            {formatRelativeArabicTime(v.viewedAt)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
