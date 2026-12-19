import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { 
  MessageCircle, 
  Search, 
  Send, 
  Mic, 
  ArrowRight, 
  ArrowUp,
  CheckCheck, 
  Play, 
  Pause, 
  Lock,
  Phone,
  Video,
  Trash2,
  Copy,
  X,
  Users,
  Radio,
  Clock,
  Sparkles,
  Gift,
  Palette,
  Crown,
  Coins,
  Image as ImageIcon,
  Smile,
  Loader2,
  Maximize2,
  MoreVertical,
  Flag,
  Reply,
  Download,
  ChevronDown,
  Camera,
  MapPin,
  Share2,
  Check
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { User, Message, Friend, GiftItem, UnreadSenderSummary } from '../types/chat';
import { LUXURY_GIFTS } from '../data/seedData';
import { sounds } from '../utils/soundEffects';
import { formatCompactArabicDateTime } from '../utils/dateFormat';
import { 
  subscribeToDirectMessages, 
  getConversationId,
  sendDirectMessage, 
  sendFirestoreMessage,
  deleteDirectMessage,
  hideDirectMessageForUser,
  toggleDirectMessageReaction,
  subscribeToFriendsList,
  subscribeToUserRecentDirectChats,
  markDirectMessagesAsRead,
  resetDirectChatUnreadInDB,
  uploadPrivateChatMedia,
  setPrivateTyping,
  subscribeToPrivateTyping,
  submitUserReport,
  distributeGiftCoinsAtomic,
  getLocalActiveCall,
  subscribeToUserProfile
} from '../services/firebase';
import { FriendsList } from './FriendsList';
import { LuxuryGiftModal } from './LuxuryGiftModal';
import { CallModal } from './CallModal';
import { CoinsTransferModal } from './CoinsTransferModal';
import { ChatWallpapersModal } from './ChatWallpapersModal';
import { CURATED_EMOJIS } from '../data/stickers';
import { toast } from '../utils/appToast';
import { getWallpaperStyleById, DEFAULT_CHAT_WALLPAPER_ID } from '../data/wallpapers';
import { AvatarWithFrame } from './AvatarWithFrame';
import { MessageStatusIcon } from './MessageStatusIcon';
import { BlurredChatImage } from './BlurredChatImage';
import { getRankDisplayMeta } from '../utils/userRanks';
import { InlineRichText } from './InlineRichText';
import { VerifiedBadge } from '../utils/verifiedBadge';
import { compressImageFileToBlob } from '../utils/imageCompression';
import { validateChatImageFile } from '../utils/imageModeration';
import { downloadImageToDevice } from '../utils/downloadImage';
import { offlineQueue } from '../services/offlineQueue';
import { globalRadioPlayer } from '../services/radioPlayer';
import { realtimeSocket } from '../services/realtimeSocket';
import { formatLastSeenArabic, isUserTrulyOnline } from '../utils/presenceStatus';

interface PrivateChatViewProps {
  currentUser: User;
  onOpenWallet: () => void;
  targetUser?: User | null;
  onClearTargetUser?: () => void;
  globalOnlineUsers?: User[];
  allRegisteredUsers?: User[];
  onUpdateUser?: (user: User) => void;
  onChatActiveChange?: (isActive: boolean) => void;
  onActiveContactIdChange?: (peerId: string | null) => void;
  onPromptRegister?: () => void;
  unreadBySender?: Record<string, number>;
  unreadMessagesBySender?: UnreadSenderSummary[];
  onMarkSenderRead?: (senderId: string) => void;
  onClearAllUnreadMessages?: () => void;
  onOpenUserProfile?: (user: User) => void;
  isDrawer?: boolean;
  onCloseDrawer?: () => void;
  prefilledDraft?: string | null;
  onClearPrefilledDraft?: () => void;
  reconcileEpoch?: number;
  onTriggerGiftCelebration?: (gift: GiftItem, senderName: string, recipientName: string) => void;
}

interface ChatContact {
  id: string;
  name: string;
  countryFlag: string;
  avatar: string;
  role: string;
  vipBadge?: string;
  status: 'online' | 'offline';
  lastMessage: string;
  lastMessageTime: string;
  unreadCount: number;
}

export const PrivateChatView: React.FC<PrivateChatViewProps> = ({
  currentUser,
  targetUser,
  onClearTargetUser,
  globalOnlineUsers = [],
  allRegisteredUsers = [],
  onOpenWallet,
  onUpdateUser,
  onChatActiveChange,
  onActiveContactIdChange,
  onPromptRegister,
  unreadBySender = {},
  unreadMessagesBySender = [],
  onMarkSenderRead,
  onClearAllUnreadMessages,
  onOpenUserProfile,
  isDrawer = false,
  onCloseDrawer,
  prefilledDraft = null,
  onClearPrefilledDraft,
  reconcileEpoch = 0,
  onTriggerGiftCelebration
}) => {
  // Navigation tabs when in list view
  const [activeTab, setActiveTab] = useState<'chats' | 'friends' | 'online'>('chats');
  
  // Contacts and recent chats state (strictly from database, zero mock data)
  const [recentChats, setRecentChats] = useState<any[]>([]);
  const [friendsList, setFriendsList] = useState<Friend[]>([]);
  const [activeContact, setActiveContact] = useState<ChatContact | null>(null);
  const [peerProfileOverride, setPeerProfileOverride] = useState<Partial<User> | null>(null);
  const activeContactIdRef = useRef<string | null>(null);
  activeContactIdRef.current = activeContact?.id || null;
  const onMarkSenderReadRef = useRef(onMarkSenderRead);
  onMarkSenderReadRef.current = onMarkSenderRead;
  const lastMarkedBatchRef = useRef<string>('');

  useEffect(() => {
    setPeerProfileOverride(null);
    if (!activeContact?.id) return;
    const unsubPeer = subscribeToUserProfile(activeContact.id, (profile) => {
      if (profile && profile.id === activeContact.id) {
        setPeerProfileOverride(profile);
      }
    });
    return () => unsubPeer();
  }, [activeContact?.id]);

  useEffect(() => {
    onChatActiveChange?.(Boolean(activeContact));
    onActiveContactIdChange?.(activeContact?.id || null);
  }, [activeContact, onChatActiveChange, onActiveContactIdChange]);

  // Modals: Calls, Coins Transfer, Wallpapers & Luxury Virtual Gifts
  const [isGiftModalOpen, setIsGiftModalOpen] = useState(false);
  const [isWallpapersModalOpen, setIsWallpapersModalOpen] = useState(false);
  const [callModalState, setCallModalState] = useState<{
    isOpen: boolean;
    callType: 'audio' | 'video';
    peer: ChatContact | null;
  }>({
    isOpen: false,
    callType: 'audio',
    peer: null,
  });
  const [isCoinsTransferOpen, setIsCoinsTransferOpen] = useState(false);

  // Emoji Picker + Media Upload + Lightbox + Swipe-to-Reply States
  const [isEmojiStickerOpen, setIsEmojiStickerOpen] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [isActionsMenuOpen, setIsActionsMenuOpen] = useState(false);
  const [isMessageSearchOpen, setIsMessageSearchOpen] = useState(false);
  const [messageSearchQuery, setMessageSearchQuery] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [swipeState, setSwipeState] = useState<{ msgId: string; offsetX: number } | null>(null);
  const swipeStartRef = useRef<{ msgId: string; startX: number; startY: number } | null>(null);
  const swipeMovedRef = useRef(false);
  const messageRefs = useRef<{ [msgId: string]: HTMLDivElement | null }>({});
  const mediaFileInputRef = useRef<HTMLInputElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);
  const emojiStickerPanelRef = useRef<HTMLDivElement>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const hasInitialScrolledRef = useRef<boolean>(false);
  const prevLastDmIdRef = useRef<string | null>(null);
  const scrollBaselineMsgIdRef = useRef<string | null>(null);
  const [showScrollDownBtn, setShowScrollDownBtn] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [unreadDividerBeforeMsgId, setUnreadDividerBeforeMsgId] = useState<string | null>(null);
  const unreadDividerCapturedConvRef = useRef<string | null>(null);
  const initialUnreadCountOnOpenRef = useRef<number>(0);

  const scrollToMessage = (msgId?: string) => {
    if (!msgId) return;
    const el = messageRefs.current[msgId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(msgId);
      setTimeout(() => setHighlightedMsgId(null), 2200);
    }
  };

  const triggerReplyTo = (msg: Message) => {
    sounds.playMessageSent();
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(25);
      }
    } catch {}
    setReplyingTo(msg);
    requestAnimationFrame(() => chatInputRef.current?.focus());
  };

  // Real Voice Recording States & Refs
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<any>(null);
  const recordingSecondsRef = useRef<number>(0);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  // Close actions menu on outside click & reset search/reply/scroll tracking when switching contact
  useEffect(() => {
    setIsActionsMenuOpen(false);
    setIsMessageSearchOpen(false);
    setMessageSearchQuery('');
    setReplyingTo(null);
    setSwipeState(null);
    isNearBottomRef.current = true;
    hasInitialScrolledRef.current = false;
    prevLastDmIdRef.current = null;
    scrollBaselineMsgIdRef.current = null;
  }, [activeContact?.id]);

  useEffect(() => {
    if (!isActionsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setIsActionsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isActionsMenuOpen]);

  // Memory safety & active state reset on component unmount
  useEffect(() => {
    return () => {
      onChatActiveChange?.(false);
      onActiveContactIdChange?.(null);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch {}
      }
    };
  }, []);

  const getActivePeerSessionId = () => {
    if (!activeContact) return undefined;
    return globalOnlineUsers.find(u => u.id === activeContact.id)?.sessionId;
  };

  // Send Direct Virtual Gift Handler
  const handleSendDirectGift = (gift: GiftItem) => {
    if (!activeContact) return;
    const isOwner = currentUser.role === 'owner' || currentUser.role === 'admin';
    if (!isOwner && currentUser.coins < gift.cost) {
      toast.warning(`عفواً، رصيد الكوينز غير كافٍ! تحتاج إلى ${gift.cost} كوينز لإرسال هذه الهدية.`);
      onOpenWallet();
      return;
    }

    const newCoins = isOwner ? currentUser.coins : Math.max(0, currentUser.coins - gift.cost);
    const updatedUser: User = {
      ...currentUser,
      coins: newCoins,
      totalGiftsSent: (currentUser.totalGiftsSent || 0) + 1,
    };
    if (onUpdateUser) onUpdateUser(updatedUser);

    sounds.playGiftFanfare();
    onTriggerGiftCelebration?.(gift, currentUser.name, activeContact.name);
    toast.gift(`تم إرسال هدية ${gift.name} إلى ${activeContact.name} بنجاح! ${gift.icon}`, {
      description: `خصم ${isOwner ? 0 : gift.cost} كوينز من رصيدك`
    });

    const giftNow = Date.now();
    const giftTempId = `dm_gift_${giftNow}_${Math.random().toString(36).slice(2, 7)}`;
    const giftMsg: Partial<Message> & { recipientName?: string; recipientAvatar?: string; recipientSessionId?: string; receiverId?: string; isRead?: boolean } = {
      id: giftTempId,
      tempId: giftTempId,
      clientId: giftTempId,
      roomId: getConversationId(currentUser.id, activeContact.id),
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      recipientId: activeContact.id,
      receiverId: activeContact.id,
      recipientName: activeContact.name,
      recipientAvatar: activeContact.avatar,
      recipientSessionId: getActivePeerSessionId(),
      type: 'gift',
      content: `أرسل هدية ${gift.name} بقيمة ${gift.cost} كوينز!`,
      text: `أرسل هدية ${gift.name} بقيمة ${gift.cost} كوينز!`,
      gift: {
        giftId: gift.id,
        name: gift.name,
        icon: gift.icon,
        cost: gift.cost,
        recipientName: activeContact.name,
      },
      createdAt: giftNow,
      timestamp: giftNow,
      isRead: false,
      status: 'sent',
    };
    isNearBottomRef.current = true;
    setMessages(prev => [...prev, giftMsg as Message]);

    sendDirectMessage(currentUser.id, activeContact.id, giftMsg).catch((err) => {
      console.warn('Direct gift send error:', err);
      setMessages(prev => prev.map(m => (m.id === giftTempId || m.tempId === giftTempId ? { ...m, status: 'failed' } : m)));
      toast.error('تعذر إرسال الهدية في المحادثة الخاصة');
    });

    distributeGiftCoinsAtomic({
      senderId: currentUser.id,
      senderName: currentUser.name,
      recipientId: activeContact.id,
      recipientName: activeContact.name,
      giftCost: gift.cost,
      giftName: gift.name,
      isFreeTrialOrOwner: isOwner,
    }).catch(() => {});
  };

  // 1. Subscribe to Real-Time Recent Chats from DB (pure onSnapshot)
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsub = subscribeToUserRecentDirectChats(currentUser.id, (loaded) => {
      setRecentChats(loaded || []);
    });
    return () => unsub();
  }, [currentUser?.id, reconcileEpoch]);

  // 2. Subscribe to Real-Time Friends from Firestore /users/{uid}/friends
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsub = subscribeToFriendsList(currentUser.id, (loaded) => {
      setFriendsList(loaded || []);
    });
    return () => unsub();
  }, [currentUser?.id, reconcileEpoch]);

  const mergedChatsList = React.useMemo(() => {
    const mergedChatsMap = new Map<string, any>();
    const isValidPeer = (pid?: string | null) => {
      const clean = String(pid || '').trim();
      return Boolean(clean && clean !== 'null' && clean !== 'undefined' && clean !== 'usr' && clean !== currentUser.id);
    };

    recentChats.forEach((c) => {
      if (!c || !isValidPeer(c.peerId)) return;
      const peerId = String(c.peerId).trim();
      const canonChatId = getConversationId(currentUser.id, peerId);
      const existing = mergedChatsMap.get(peerId);
      if (!existing || (c.lastTimestamp || 0) >= (existing.lastTimestamp || 0)) {
        mergedChatsMap.set(peerId, {
          ...existing,
          ...c,
          chatId: canonChatId,
          peerId,
          unreadCount: Math.max(Number(existing?.unreadCount) || 0, Number(c.unreadCount) || 0),
        });
      }
    });

    unreadMessagesBySender.forEach((u) => {
      if (!u || !isValidPeer(u.senderId)) return;
      const peerId = String(u.senderId).trim();
      const canonChatId = getConversationId(currentUser.id, peerId);
      const existing = mergedChatsMap.get(peerId);
      const existingTs = existing?.lastTimestamp || 0;
      if (!existing) {
        mergedChatsMap.set(peerId, {
          chatId: canonChatId,
          peerId,
          peerName: u.senderName,
          peerAvatar: u.senderAvatar,
          lastMessage: u.lastMessage,
          lastTimestamp: u.lastTimestamp,
          lastSenderId: peerId,
          unreadCount: u.count,
        });
      } else if ((u.lastTimestamp || 0) >= existingTs) {
        mergedChatsMap.set(peerId, {
          ...existing,
          chatId: canonChatId,
          lastMessage: u.lastMessage || existing.lastMessage,
          lastTimestamp: Math.max(u.lastTimestamp || 0, existingTs),
          unreadCount: Math.max(Number(existing.unreadCount) || 0, u.count || 0),
        });
      }
    });

    return Array.from(mergedChatsMap.values()).sort(
      (a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0)
    );
  }, [recentChats, unreadMessagesBySender, currentUser.id]);

  // 3. Handle External Navigation & Reconciliation from UserProfileModal / OnlineUsersModal / App
  useEffect(() => {
    if (targetUser && targetUser.id && targetUser.id !== currentUser.id) {
      onMarkSenderReadRef.current?.(targetUser.id);
      const isOnline = globalOnlineUsers.some(u => u.id === targetUser.id) || targetUser.isOnline;
      const targetContact: ChatContact = {
        id: targetUser.id,
        name: targetUser.name,
        countryFlag: targetUser.countryFlag || '🌍',
        avatar: targetUser.avatar || '',
        role: targetUser.role || 'member',
        vipBadge: targetUser.vipBadge || '',
        status: isOnline ? 'online' : 'offline',
        lastMessage: 'محادثة خاصة جديدة...',
        lastMessageTime: 'الآن',
        unreadCount: 0
      };
      setActiveContact((prev) => {
        if (
          prev &&
          prev.id === targetContact.id &&
          prev.name === targetContact.name &&
          prev.avatar === targetContact.avatar &&
          prev.role === targetContact.role &&
          prev.vipBadge === targetContact.vipBadge
        ) {
          return prev;
        }
        return targetContact;
      });
    }
  }, [targetUser?.id, targetUser?.name, targetUser?.avatar, currentUser.id]);

  // 4. Real-time Messages for Active 1-on-1 Chat (pure onSnapshot, expanding limit for older history without getDocs)
  const [liveMessages, setLiveMessages] = useState<Message[]>([]);
  const [dmLimit, setDmLimit] = useState<number>(100);
  const [hasMoreOlderDm, setHasMoreOlderDm] = useState<boolean>(false);
  const [isLoadingOlderDm, setIsLoadingOlderDm] = useState<boolean>(false);
  const loadingOlderDmGuardRef = useRef<boolean>(false);
  const noMoreOlderDmRef = useRef<boolean>(false);
  const prevDmConvKeyRef = useRef<string | null>(null);
  const pendingScrollRestoreRef = useRef<{ prevHeight: number; prevTop: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!activeContact?.id || !currentUser?.id) {
      prevDmConvKeyRef.current = null;
      pendingScrollRestoreRef.current = null;
      loadingOlderDmGuardRef.current = false;
      noMoreOlderDmRef.current = false;
      setLiveMessages([]);
      setDmLimit(100);
      setHasMoreOlderDm(false);
      setIsLoadingOlderDm(false);
      return;
    }

    const convId = getConversationId(currentUser.id, activeContact.id);
    const isNewConv = prevDmConvKeyRef.current !== convId;
    if (isNewConv) {
      prevDmConvKeyRef.current = convId;
      pendingScrollRestoreRef.current = null;
      loadingOlderDmGuardRef.current = false;
      noMoreOlderDmRef.current = false;
      unreadDividerCapturedConvRef.current = null;
      initialUnreadCountOnOpenRef.current = unreadBySender[activeContact.id] || 0;
      setUnreadDividerBeforeMsgId(null);
      setLiveMessages([]);
      setHasMoreOlderDm(false);
      setIsLoadingOlderDm(false);
      if (dmLimit !== 100) {
        setDmLimit(100);
        return;
      }
    }

    const subscribedPeerId = activeContact.id;
    const activeLimit = dmLimit;
    const lastReadStorageKey = `shat_masr_dm_last_read_${currentUser.id}_${subscribedPeerId}`;
    let savedLastReadMs = 0;
    try {
      savedLastReadMs = Number(localStorage.getItem(lastReadStorageKey) || '0') || 0;
    } catch {}
    const unsub = subscribeToDirectMessages(
      currentUser.id,
      subscribedPeerId,
      (loadedMsgs, meta) => {
        if (activeContactIdRef.current !== subscribedPeerId) return;
        const next = loadedMsgs || [];
        if (unreadDividerCapturedConvRef.current !== convId && next.length > 0) {
          unreadDividerCapturedConvRef.current = convId;
          const firstUnreadIncoming = next.find((m) => {
            if (m.senderId === currentUser.id) return false;
            if (m.status === 'seen' || m.status === 'read') return false;
            const msgMs = Number(m.createdAt || m.timestamp || 0) || 0;
            if (savedLastReadMs > 0 && msgMs > 0 && msgMs <= savedLastReadMs) return false;
            return true;
          });
          if (firstUnreadIncoming?.id) {
            setUnreadDividerBeforeMsgId(firstUnreadIncoming.id);
          } else if (initialUnreadCountOnOpenRef.current > 0) {
            const incomingOnly = next.filter((m) => {
              if (m.senderId === currentUser.id) return false;
              const msgMs = Number(m.createdAt || m.timestamp || 0) || 0;
              return !(savedLastReadMs > 0 && msgMs > 0 && msgMs <= savedLastReadMs);
            });
            const startIdx = Math.max(0, incomingOnly.length - initialUnreadCountOnOpenRef.current);
            if (incomingOnly[startIdx]?.id) {
              setUnreadDividerBeforeMsgId(incomingOnly[startIdx].id);
            }
          }
        }
        setLiveMessages((prev) => {
          const prevLastIncomingId = [...prev].reverse().find((m) => m.senderId !== currentUser.id)?.id;
          const nextLastIncoming = [...next].reverse().find((m) => m.senderId !== currentUser.id);
          if (
            prev.length > 0 &&
            nextLastIncoming?.id &&
            nextLastIncoming.id !== prevLastIncomingId &&
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            Math.abs(Date.now() - Number(nextLastIncoming.createdAt || nextLastIncoming.timestamp || Date.now())) < 15000
          ) {
            sounds.playPrivateMessageReceived();
          }
          const matchedKeys = new Set<string>();
          next.forEach((m) => {
            if (m.id) matchedKeys.add(m.id);
            if (m.tempId) matchedKeys.add(m.tempId);
            if (m.clientId) matchedKeys.add(m.clientId);
          });
          const nowMs = Date.now();
          const retainedOptimistic = prev.filter((m) => {
            const keys = [m.id, m.tempId, m.clientId].filter(Boolean) as string[];
            if (keys.some((k) => matchedKeys.has(k))) return false;
            const msgTs = Number(m.createdAt || m.timestamp || 0);
            const hasActiveLocalUpload =
              m.uploadProgress !== undefined &&
              (!m.mediaUrl || m.mediaUrl.startsWith('blob:') || m.mediaUrl.startsWith('data:')) &&
              msgTs > 0 &&
              nowMs - msgTs < 25000;
            if (hasActiveLocalUpload || m.status === 'pending_offline' || m.status === 'failed') {
              return true;
            }
            return m.senderId === currentUser.id && msgTs > 0 && nowMs - msgTs < 25000;
          });
          if (retainedOptimistic.length === 0) return next;
          return [...next, ...retainedOptimistic].sort(
            (a, b) => Number(a.createdAt || a.timestamp || 0) - Number(b.createdAt || b.timestamp || 0)
          );
        });

        if (meta?.fromFirestore && !meta.fromCache) {
          if (next.length < activeLimit) {
            noMoreOlderDmRef.current = true;
            setHasMoreOlderDm(false);
          } else if (!noMoreOlderDmRef.current) {
            setHasMoreOlderDm(true);
          }

          if (pendingScrollRestoreRef.current) {
            const { prevHeight, prevTop } = pendingScrollRestoreRef.current;
            pendingScrollRestoreRef.current = null;
            requestAnimationFrame(() => {
              const el = messagesScrollRef.current;
              if (!el) return;
              const diff = el.scrollHeight - prevHeight;
              if (diff > 0) el.scrollTop = prevTop + diff;
            });
          }
          setIsLoadingOlderDm(false);
          loadingOlderDmGuardRef.current = false;
        }
      },
      activeLimit
    );
    return () => unsub();
  }, [activeContact?.id, currentUser.id, dmLimit, reconcileEpoch]);

  const setMessages: React.Dispatch<React.SetStateAction<Message[]>> = setLiveMessages;
  const messages = liveMessages;

  const triggerLoadOlderDm = () => {
    if (!activeContact?.id || loadingOlderDmGuardRef.current || isLoadingOlderDm || !hasMoreOlderDm) return;
    const container = messagesScrollRef.current;
    pendingScrollRestoreRef.current = {
      prevHeight: container?.scrollHeight || 0,
      prevTop: container?.scrollTop || 0,
    };
    loadingOlderDmGuardRef.current = true;
    setIsLoadingOlderDm(true);
    setDmLimit((prev) => prev + 50);
  };

  // Mark incoming messages as 'seen' in Firestore + WebSocket when viewing conversation
  const activeUnreadCount = activeContact?.id ? (unreadBySender[activeContact.id] || 0) : 0;
  useEffect(() => {
    if (!activeContact?.id || !currentUser?.id) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    resetDirectChatUnreadInDB(currentUser.id, activeContact.id).catch(() => {});
    if (activeUnreadCount > 0) {
      onMarkSenderReadRef.current?.(activeContact.id);
    }
    if (messages.length === 0) return;
    try {
      const latestMsgMs = messages.reduce((max, m) => {
        const ts = Number(m.createdAt || m.timestamp || 0) || 0;
        return ts > max ? ts : max;
      }, 0);
      if (latestMsgMs > 0) {
        const key = `shat_masr_dm_last_read_${currentUser.id}_${activeContact.id}`;
        const prevSaved = Number(localStorage.getItem(key) || '0') || 0;
        if (latestMsgMs > prevSaved) {
          localStorage.setItem(key, String(latestMsgMs));
        }
      }
    } catch {}
    const unreadIds = messages
      .filter((m) => m.senderId !== currentUser.id && m.status !== 'seen' && m.status !== 'read')
      .map((m) => m.id);
    if (unreadIds.length === 0) return;
    const batchKey = `${activeContact.id}::${unreadIds.join(',')}`;
    if (lastMarkedBatchRef.current === batchKey) return;
    lastMarkedBatchRef.current = batchKey;
    markDirectMessagesAsRead(currentUser.id, activeContact.id, messages);
  }, [activeContact?.id, currentUser?.id, messages, activeUnreadCount, reconcileEpoch]);

  const [inputText, setInputText] = useState('');
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefilledDraft && activeContact) {
      setInputText(prefilledDraft);
    }
  }, [prefilledDraft, activeContact?.id]);

  // Live Typing Indicator via WebSocket + Database-Backed Firestore + RTDB
  const [isPeerTyping, setIsPeerTyping] = useState<boolean>(false);
  const [typingPeersMap, setTypingPeersMap] = useState<Record<string, number>>({});
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPrivateTypingEmitRef = useRef<number>(0);
  const peerTypingSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const privateSpamRef = useRef<{ ts: number; recentTexts: string[] }>({ ts: 0, recentTexts: [] });

  // Global WebSocket typing listener for Contacts & Online lists
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsubAll = realtimeSocket.subscribeToAllPrivateTyping((senderId, _senderName, isTyping) => {
      if (!senderId || senderId === currentUser.id) return;
      setTypingPeersMap(prev => {
        if (isTyping) {
          return { ...prev, [senderId]: Date.now() };
        }
        if (!(senderId in prev)) return prev;
        const next = { ...prev };
        delete next[senderId];
        return next;
      });
    });

    const pruneInterval = setInterval(() => {
      const now = Date.now();
      setTypingPeersMap(prev => {
        const keys = Object.keys(prev);
        if (keys.length === 0) return prev;
        let changed = false;
        const next: Record<string, number> = {};
        for (const k of keys) {
          if (now - prev[k] < 6000) {
            next[k] = prev[k];
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 2000);

    return () => {
      unsubAll();
      clearInterval(pruneInterval);
    };
  }, [currentUser?.id]);

  useEffect(() => {
    if (!activeContact || !currentUser?.id) {
      setIsPeerTyping(false);
      return;
    }

    const handleTypingSignal = (isTyping: boolean) => {
      if (peerTypingSafetyTimerRef.current) {
        clearTimeout(peerTypingSafetyTimerRef.current);
        peerTypingSafetyTimerRef.current = null;
      }
      setIsPeerTyping(isTyping);
      if (isTyping) {
        peerTypingSafetyTimerRef.current = setTimeout(() => {
          setIsPeerTyping(false);
        }, 6000);
        if (isNearBottomRef.current) {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
      }
    };

    const unsubSocketDirect = realtimeSocket.subscribeToPrivateTyping(activeContact.id, (isTyping) => {
      handleTypingSignal(isTyping);
    });
    const unsub = subscribeToPrivateTyping(currentUser.id, activeContact.id, (isTyping) => {
      handleTypingSignal(isTyping);
    });

    return () => {
      unsubSocketDirect();
      unsub();
      if (peerTypingSafetyTimerRef.current) {
        clearTimeout(peerTypingSafetyTimerRef.current);
        peerTypingSafetyTimerRef.current = null;
      }
      setIsPeerTyping(false);
    };
  }, [activeContact?.id, currentUser?.id, reconcileEpoch]);

  // Clear peer typing immediately when a fresh message from the active peer arrives
  useEffect(() => {
    if (!activeContact || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest && latest.senderId === activeContact.id && Date.now() - (latest.timestamp || 0) < 10000) {
      if (peerTypingSafetyTimerRef.current) {
        clearTimeout(peerTypingSafetyTimerRef.current);
        peerTypingSafetyTimerRef.current = null;
      }
      setIsPeerTyping(false);
      setTypingPeersMap(prev => {
        if (!(activeContact.id in prev)) return prev;
        const next = { ...prev };
        delete next[activeContact.id];
        return next;
      });
    }
  }, [messages, activeContact?.id]);

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      lastPrivateTypingEmitRef.current = 0;
      if (activeContact) {
        setPrivateTyping(
          currentUser.id,
          activeContact.id,
          currentUser.name,
          false,
          getActivePeerSessionId()
        );
      }
    };
  }, [activeContact?.id, currentUser.id]);

  const stopPrivateTypingNow = () => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (lastPrivateTypingEmitRef.current !== 0 && activeContact) {
      lastPrivateTypingEmitRef.current = 0;
      setPrivateTyping(
        currentUser.id,
        activeContact.id,
        currentUser.name,
        false,
        getActivePeerSessionId()
      );
    }
  };

  const handleInputChange = (val: string) => {
    setInputText(val);
    if (!activeContact) return;

    const peerSessionId = getActivePeerSessionId();
    if (val.trim().length > 0) {
      const now = Date.now();
      if (now - lastPrivateTypingEmitRef.current >= 2000) {
        lastPrivateTypingEmitRef.current = now;
        setPrivateTyping(currentUser.id, activeContact.id, currentUser.name, true, peerSessionId);
      }

      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        lastPrivateTypingEmitRef.current = 0;
        setPrivateTyping(currentUser.id, activeContact.id, currentUser.name, false, peerSessionId);
      }, 3000);
    } else {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      lastPrivateTypingEmitRef.current = 0;
      setPrivateTyping(currentUser.id, activeContact.id, currentUser.name, false, peerSessionId);
    }
  };

  // Filter out legacy placeholder welcome messages & per-user hidden messages
  const visibleMessages = React.useMemo(() => {
    return messages.filter((m) => {
      if (m.hiddenFor && m.hiddenFor[currentUser.id]) return false;
      const body = (m.content || m.text || '').trim();
      if (m.type === 'system_welcome' && body === 'يمكنكما التواصل الآن') return false;
      return true;
    });
  }, [messages, currentUser.id]);

  // Message deletion & WhatsApp-style Long-Press Action Sheet States
  const [activeContextMenu, setActiveContextMenu] = useState<{ msg: Message; x: number; y: number } | null>(null);
  const [showExtendedReactions, setShowExtendedReactions] = useState(false);
  const [selectTextModalMsg, setSelectTextModalMsg] = useState<Message | null>(null);
  const [forwardModalMsg, setForwardModalMsg] = useState<Message | null>(null);
  const [forwardSearch, setForwardSearch] = useState('');
  const [isForwarding, setIsForwarding] = useState(false);
  const [reportDmModalMsg, setReportDmModalMsg] = useState<Message | null>(null);
  const [isReportingDm, setIsReportingDm] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const forwardTargetUsers = React.useMemo(() => {
    const map = new Map<string, { id: string; name: string; avatar: string; role?: User['role'] }>();
    const addCandidate = (u?: Partial<User> | null) => {
      if (!u?.id || u.id === currentUser.id) return;
      if (!map.has(u.id)) {
        map.set(u.id, {
          id: u.id,
          name: u.name || u.username || 'عضو شات مصر',
          avatar: u.avatar || '',
          role: u.role || 'member',
        });
      }
    };
    recentChats.forEach((c: any) =>
      addCandidate({ id: c.peerId || c.id, name: c.peerName || c.name, avatar: c.peerAvatar || c.avatar })
    );
    friendsList.forEach((f) =>
      addCandidate({
        id: f.friendId || f.id,
        name: f.name,
        avatar: f.avatar,
        role: (f.role as User['role']) || 'member',
      })
    );
    globalOnlineUsers.forEach((u) => addCandidate(u));
    allRegisteredUsers.forEach((u) => addCandidate(u));

    const q = forwardSearch.trim().toLowerCase();
    return Array.from(map.values())
      .filter((u) => !q || u.name.toLowerCase().includes(q))
      .slice(0, 40);
  }, [recentChats, friendsList, globalOnlineUsers, allRegisteredUsers, currentUser.id, forwardSearch]);

  const handleDeleteMessage = async (msgId: string) => {
    if (!activeContact) return;
    setActiveContextMenu(null);
    setShowExtendedReactions(false);
    setMessages(prev => prev.filter(m => m.id !== msgId));
    await deleteDirectMessage(currentUser.id, activeContact.id, msgId);
    toast.success('تم حذف الرسالة للجميع 🗑️');
  };

  const handleHideMessageForMe = async (msgId: string) => {
    if (!activeContact) return;
    setActiveContextMenu(null);
    setShowExtendedReactions(false);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId ? { ...m, hiddenFor: { ...(m.hiddenFor || {}), [currentUser.id]: true } } : m
      )
    );
    await hideDirectMessageForUser(currentUser.id, activeContact.id, msgId, currentUser.id);
    toast.success('تم حذف الرسالة لديك فقط 🗑️');
  };

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom <= 100;
    const wasNearBottom = isNearBottomRef.current;
    isNearBottomRef.current = nearBottom;
    setShowScrollDownBtn(!nearBottom);
    if (nearBottom) {
      scrollBaselineMsgIdRef.current = visibleMessages[visibleMessages.length - 1]?.id || null;
      setUnreadBelowCount(0);
    } else if (wasNearBottom) {
      scrollBaselineMsgIdRef.current = visibleMessages[visibleMessages.length - 1]?.id || null;
    }
    if (el.scrollTop < 48 && hasMoreOlderDm && !isLoadingOlderDm) {
      triggerLoadOlderDm();
    }
  };

  useEffect(() => {
    setShowScrollDownBtn(false);
    setUnreadBelowCount(0);
    scrollBaselineMsgIdRef.current = null;
  }, [activeContact?.id]);

  useEffect(() => {
    if (!activeContact || typeof window === 'undefined' || !window.visualViewport) return;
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
  }, [activeContact?.id]);

  useEffect(() => {
    if (!activeContact || visibleMessages.length === 0) return;
    const lastMsg = visibleMessages[visibleMessages.length - 1];
    const lastId = lastMsg?.id || null;
    const isOwnLastMsg = lastMsg?.senderId === currentUser.id;
    if (!hasInitialScrolledRef.current) {
      hasInitialScrolledRef.current = true;
      prevLastDmIdRef.current = lastId;
      scrollBaselineMsgIdRef.current = lastId;
      isNearBottomRef.current = true;
      setUnreadBelowCount(0);
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      });
      return;
    }
    const hasNewLastMsg = Boolean(lastId && lastId !== prevLastDmIdRef.current);
    if (isNearBottomRef.current || isOwnLastMsg) {
      prevLastDmIdRef.current = lastId;
      scrollBaselineMsgIdRef.current = lastId;
      setUnreadBelowCount(0);
      if (hasNewLastMsg || isOwnLastMsg) {
        requestAnimationFrame(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        });
      }
    } else {
      const baseId = scrollBaselineMsgIdRef.current;
      const baseIdx = baseId ? visibleMessages.findIndex((m) => m.id === baseId) : -1;
      const deltaUnread =
        baseIdx >= 0
          ? visibleMessages.slice(baseIdx + 1).filter((m) => m.senderId !== currentUser.id).length
          : 0;
      setUnreadBelowCount(deltaUnread);
      prevLastDmIdRef.current = lastId;
    }
  }, [visibleMessages, activeContact?.id, currentUser.id]);

  // Close Emoji/Sticker drawer when clicking outside
  useEffect(() => {
    if (!isEmojiStickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (emojiStickerPanelRef.current && !emojiStickerPanelRef.current.contains(e.target as Node)) {
        setIsEmojiStickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isEmojiStickerOpen]);

  // Cursor-aware Emoji Insertion
  const handleInsertEmojiAtCursor = (emoji: string) => {
    const input = chatInputRef.current;
    if (input) {
      const start = input.selectionStart ?? inputText.length;
      const end = input.selectionEnd ?? inputText.length;
      const updated = inputText.slice(0, start) + emoji + inputText.slice(end);
      handleInputChange(updated);
      requestAnimationFrame(() => {
        input.focus();
        const nextPos = start + emoji.length;
        try {
          input.setSelectionRange(nextPos, nextPos);
        } catch {}
      });
    } else {
      handleInputChange(inputText + emoji);
    }
  };

  // Direct Audio / Video Call Launcher for all entered users
  const handleRequestCall = (callType: 'audio' | 'video') => {
    if (!activeContact) return;
    if (getLocalActiveCall() || callModalState.isOpen) {
      toast.error('أنت بالفعل في مكالمة نشطة حالياً');
      return;
    }
    globalRadioPlayer.pauseForCall();
    setCallModalState({ isOpen: true, callType, peer: activeContact });
  };

  // WhatsApp-style Media file picker: 0ms blob preview + fast client compression + live progress
  const handleMediaFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeContact) return;
    if (currentUser.isMuted || currentUser.isBanned || (typeof currentUser.bannedUntil === 'number' && currentUser.bannedUntil > Date.now())) {
      toast.warning('لا يمكنك إرسال وسائط أثناء الكتم أو الحظر');
      return;
    }

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isImage && !isVideo) {
      toast.error('يرجى اختيار صورة أو مقطع فيديو صالح.');
      return;
    }
    if (isImage) {
      const modCheck = await validateChatImageFile(file);
      if (!modCheck.allowed) {
        toast.error(modCheck.reason || 'تم حظر هذه الصورة لمخالفتها سياسة المحتوى اللائق 🚫');
        return;
      }
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('حجم الملف كبير جداً! الحد الأقصى المسموح هو 15 ميجابايت.');
      return;
    }

    const convId = getConversationId(currentUser.id, activeContact.id);
    setIsUploadingMedia(true);
    setUploadProgress(5);
    const tempId = `dm_media_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const rawPreviewUrl = URL.createObjectURL(file);
    const optimisticType: 'image' | 'video' = isVideo ? 'video' : 'image';
    const now = Date.now();

    const optimisticMsg: Message = {
      id: tempId,
      tempId,
      clientId: tempId,
      roomId: convId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      recipientId: activeContact.id,
      type: optimisticType,
      mediaUrl: rawPreviewUrl,
      mediaType: optimisticType,
      imageUrl: optimisticType === 'image' ? rawPreviewUrl : undefined,
      content: optimisticType === 'video' ? '🎥 مقطع فيديو' : '🖼️ صورة مرفقة',
      text: optimisticType === 'video' ? '🎥 مقطع فيديو' : '🖼️ صورة مرفقة',
      uploadProgress: 5,
      createdAt: now,
      timestamp: now,
      status: 'sent'
    };
    isNearBottomRef.current = true;
    setMessages(prev => [...prev, optimisticMsg]);

    try {
      let uploadFile: File = file;
      if (isImage) {
        const { blob: compressedBlob } = await compressImageFileToBlob(file, {
          maxWidth: 1080,
          maxHeight: 1080,
          maxBytes: 220 * 1024,
          initialQuality: 0.8,
        });
        const cleanBase = file.name.replace(/\.[^.]+$/, '') || 'photo';
        uploadFile = new File([compressedBlob], `${cleanBase}.jpg`, { type: 'image/jpeg' });
        setUploadProgress(20);
        setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? { ...m, uploadProgress: 20 } : m));
      }

      const { url, mediaType } = await uploadPrivateChatMedia(uploadFile, convId, (pct) => {
        const scaled = isImage
          ? Math.min(98, Math.max(20, 20 + Math.round(pct * 0.78)))
          : Math.min(98, Math.max(5, pct));
        setUploadProgress(scaled);
        setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? { ...m, uploadProgress: scaled } : m));
      });
      sounds.playMessageSent();
      const sendNow = Date.now();
      const newMsg: Partial<Message> & { recipientName?: string; recipientAvatar?: string; recipientSessionId?: string; receiverId?: string; isRead?: boolean } = {
        id: tempId,
        tempId,
        clientId: tempId,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar,
        senderRole: currentUser.role,
        senderVipBadge: currentUser.vipBadge,
        recipientId: activeContact.id,
        receiverId: activeContact.id,
        recipientName: activeContact.name,
        recipientAvatar: activeContact.avatar,
        recipientSessionId: getActivePeerSessionId(),
        type: mediaType,
        mediaUrl: url,
        mediaType,
        imageUrl: mediaType === 'image' ? url : undefined,
        content: mediaType === 'video' ? '🎥 مقطع فيديو' : '🖼️ صورة مرفقة',
        text: mediaType === 'video' ? '🎥 مقطع فيديو' : '🖼️ صورة مرفقة',
        createdAt: now,
        timestamp: sendNow,
        isRead: false,
        status: 'sent'
      };
      const sent = await sendDirectMessage(currentUser.id, activeContact.id, newMsg);
      setIsUploadingMedia(false);
      setUploadProgress(0);
      setMessages(prev => prev.map(m => {
        if (m.id === tempId || m.tempId === tempId) {
          const rank: Record<string, number> = { failed: 0, pending_offline: 1, sent: 2, delivered: 3, seen: 4, read: 5 };
          const keepStatus = (rank[m.status || 'sent'] || 0) > (rank[sent.status || 'sent'] || 0);
          return keepStatus ? { ...sent, status: m.status, uploadProgress: undefined } : { ...sent, uploadProgress: undefined };
        }
        return m;
      }));
      setTimeout(() => {
        try { URL.revokeObjectURL(rawPreviewUrl); } catch {}
      }, 1500);
      toast.success(mediaType === 'video' ? 'تم إرسال الفيديو بنجاح 🎬' : 'تم إرسال الصورة بنجاح 🖼️');
    } catch (err: any) {
      setIsUploadingMedia(false);
      setUploadProgress(0);
      setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId) ? { ...m, status: 'failed', uploadProgress: undefined } : m));
      toast.error(err?.message || 'حدث خطأ أثناء رفع الوسائط.');
    } finally {
      setIsUploadingMedia(false);
      setUploadProgress(0);
    }
  };

  const [isMediaSheetOpen, setIsMediaSheetOpen] = useState(false);
  const [isLocatingGeo, setIsLocatingGeo] = useState(false);
  const cameraFileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);

  const handleSendCurrentLocation = () => {
    if (!activeContact) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('المتصفح لا يدعم تحديد الموقع الجغرافي');
      return;
    }
    setIsLocatingGeo(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setIsLocatingGeo(false);
        setIsMediaSheetOpen(false);
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const locText = `📍 موقعي الحالي على الخريطة\nhttps://maps.google.com/?q=${lat},${lng}`;
        const now = Date.now();
        const tempId = `dm_loc_${now}_${Math.random().toString(36).slice(2, 7)}`;
        const newMsg: Partial<Message> & { recipientName?: string; recipientAvatar?: string; recipientSessionId?: string; receiverId?: string; isRead?: boolean } = {
          id: tempId,
          tempId,
          clientId: tempId,
          roomId: getConversationId(currentUser.id, activeContact.id),
          senderId: currentUser.id,
          senderName: currentUser.name,
          senderAvatar: currentUser.avatar,
          senderRole: currentUser.role,
          senderVipBadge: currentUser.vipBadge,
          recipientId: activeContact.id,
          receiverId: activeContact.id,
          recipientName: activeContact.name,
          recipientAvatar: activeContact.avatar,
          recipientSessionId: getActivePeerSessionId(),
          type: 'text',
          content: locText,
          text: locText,
          createdAt: now,
          timestamp: now,
          isRead: false,
          status: 'sent',
        };
        isNearBottomRef.current = true;
        setMessages((prev) => [...prev, newMsg as Message]);
        sounds.playMessageSent();
        try {
          await sendDirectMessage(currentUser.id, activeContact.id, newMsg);
          toast.success('تم إرسال موقعك الحالي بنجاح 📍');
        } catch {
          setMessages((prev) => prev.map((m) => (m.id === tempId || m.tempId === tempId ? { ...m, status: 'failed' } : m)));
          toast.error('تعذر إرسال الموقع');
        }
      },
      () => {
        setIsLocatingGeo(false);
        toast.error('يرجى السماح بصلاحية الموقع لإرسال موقعك الحالي 📍');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleRetryFailedMessage = async (failedMsg: Message) => {
    if (!activeContact) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.warning('لا يزال الاتصال منقطعاً — سيتم الإرسال عند توفر الإنترنت');
      return;
    }
    const retryTempId = failedMsg.tempId || failedMsg.id;
    setMessages((prev) =>
      prev.map((m) => (m.id === failedMsg.id ? { ...m, status: 'sent' } : m))
    );
    try {
      const sent = await sendDirectMessage(currentUser.id, activeContact.id, {
        ...failedMsg,
        id: retryTempId,
        tempId: retryTempId,
        clientId: retryTempId,
        recipientName: activeContact.name,
        recipientAvatar: activeContact.avatar,
        recipientSessionId: getActivePeerSessionId(),
        status: 'sent'
      });
      setMessages((prev) => prev.map((m) => {
        if (m.id === failedMsg.id || m.id === retryTempId || m.tempId === retryTempId) {
          const rank: Record<string, number> = { failed: 0, pending_offline: 1, sent: 2, delivered: 3, seen: 4, read: 5 };
          const keepStatus = (rank[m.status || 'sent'] || 0) > (rank[sent.status || 'sent'] || 0);
          return keepStatus ? { ...sent, status: m.status } : sent;
        }
        return m;
      }));
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === failedMsg.id ? { ...m, status: 'failed' } : m))
      );
      toast.error('تعذر إعادة الإرسال، تأكد من الاتصال');
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (currentUser.isBanned || (typeof currentUser.bannedUntil === 'number' && currentUser.bannedUntil > Date.now())) {
      toast.error('تم حظر حسابك من إرسال الرسائل 🚫');
      return;
    }
    if (currentUser.isMuted) {
      toast.warning('تم كتمك بواسطة الإدارة ولا يمكنك إرسال رسائل خاصة حالياً 🔇');
      return;
    }
    if (!inputText.trim() || !activeContact) return;
    const text = inputText.trim();
    const now = Date.now();
    if (now - privateSpamRef.current.ts < 1000) {
      toast.warning('يرجى الانتظار ثانية واحدة بين كل رسالة وأخرى ⏳');
      return;
    }
    const prevRecent = privateSpamRef.current.recentTexts;
    if (prevRecent.length >= 4 && prevRecent.slice(-4).every((t) => t === text)) {
      toast.warning('لا يمكن إرسال نفس الرسالة 5 مرات متتالية 🚫');
      return;
    }
    privateSpamRef.current = {
      ts: now,
      recentTexts: [...prevRecent, text].slice(-4),
    };

    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    lastPrivateTypingEmitRef.current = 0;
    setPrivateTyping(currentUser.id, activeContact.id, currentUser.name, false, getActivePeerSessionId());

    const activeReply = replyingTo
      ? {
          id: replyingTo.id,
          senderName: replyingTo.senderName,
          content: replyingTo.content || replyingTo.text || (replyingTo.type === 'image' ? '🖼️ صورة' : 'رسالة'),
          type: replyingTo.type,
        }
      : undefined;

    sounds.playMessageSent();
    const content = inputText.trim();
    setInputText('');
    setReplyingTo(null);
    if (prefilledDraft) {
      onClearPrefilledDraft?.();
    }

    const tempId = `dm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const sentAt = Date.now();
    const newMsg: Partial<Message> & { recipientName?: string; recipientAvatar?: string; recipientSessionId?: string; receiverId?: string; isRead?: boolean } = {
      id: tempId,
      tempId,
      clientId: tempId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      recipientId: activeContact.id,
      receiverId: activeContact.id,
      recipientName: activeContact.name,
      recipientAvatar: activeContact.avatar,
      recipientSessionId: getActivePeerSessionId(),
      type: 'private',
      content: content,
      text: content,
      replyTo: activeReply,
      createdAt: sentAt,
      timestamp: sentAt,
      isRead: false,
      status: 'sent'
    };

    const convId = getConversationId(currentUser.id, activeContact.id);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineMsg: Message = {
        ...(newMsg as Message),
        id: tempId,
        tempId,
        roomId: convId,
        status: 'pending_offline',
      };
      setMessages(prev => [...prev, offlineMsg]);
      offlineQueue.enqueue({
        id: tempId,
        targetType: 'dm',
        targetId: convId,
        recipientId: activeContact.id,
        recipientSessionId: getActivePeerSessionId(),
        message: offlineMsg,
        queuedAt: Date.now(),
      });
      toast.info('انقطع الاتصال — تم حفظ الرسالة وسيتم إرسالها تلقائياً عند العودة ⏳');
      return;
    }

    const optimisticMsg: Message = {
      ...(newMsg as Message),
      id: tempId,
      tempId,
      roomId: convId,
      status: 'sent',
    };
    isNearBottomRef.current = true;
    setMessages(prev => [...prev, optimisticMsg]);

    try {
      const sent = await sendDirectMessage(currentUser.id, activeContact.id, newMsg);
      setMessages(prev => prev.map(m => {
        if (m.id === tempId || m.tempId === tempId) {
          const rank: Record<string, number> = { failed: 0, pending_offline: 1, sent: 2, delivered: 3, seen: 4, read: 5 };
          const keepStatus = (rank[m.status || 'sent'] || 0) > (rank[sent.status || 'sent'] || 0);
          return keepStatus ? { ...sent, status: m.status } : sent;
        }
        return m;
      }));
    } catch (err) {
      console.warn('Direct message send failed:', err);
      toast.error('تعذر حفظ وإرسال الرسالة — اضغط على 🌍❌ لإعادة المحاولة');
      setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId ? { ...m, status: 'failed' } : m)));
    }
  };

  const startVoiceRecording = async () => {
    if (!activeContact) return;
    if (currentUser.isMuted || currentUser.isBanned || (typeof currentUser.bannedUntil === 'number' && currentUser.bannedUntil > Date.now())) {
      toast.warning('لا يمكنك تسجيل أو إرسال صوت أثناء الكتم أو الحظر');
      return;
    }
    try {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('المتصفح لا يدعم تسجيل الصوت المباشر');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      setRecordingSeconds(0);
      recordingSecondsRef.current = 0;
      setIsRecordingVoice(true);

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        const totalDuration = Math.min(60, recordingSecondsRef.current || 2);
        if (audioChunksRef.current.length > 0) {
          const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          if (audioBlob.size > 2 * 1024 * 1024) {
            toast.error('حجم التسجيل الصوتي يتجاوز الحد الأقصى (2 ميجابايت)');
            setIsRecordingVoice(false);
            setRecordingSeconds(0);
            recordingSecondsRef.current = 0;
            return;
          }
          const reader = new FileReader();
          reader.onloadend = async () => {
            const base64Audio = reader.result as string;
            await sendVoiceMessagePayload(base64Audio, totalDuration);
          };
          reader.readAsDataURL(audioBlob);
        }
        setIsRecordingVoice(false);
        setRecordingSeconds(0);
        recordingSecondsRef.current = 0;
      };

      mediaRecorder.start();
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds(prev => {
          const next = prev + 1;
          recordingSecondsRef.current = next;
          if (next >= 60) {
            toast.info('وصل التسجيل للحد الأقصى (60 ثانية) وتم الإيقاف تلقائياً');
            stopVoiceRecording();
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      console.warn("Media recorder fallback:", err);
      handleSendVoiceFallback();
    }
  };

  const stopVoiceRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const cancelVoiceRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      audioChunksRef.current = [];
      mediaRecorderRef.current.stop();
    }
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
  };

  const sendVoiceMessagePayload = async (audioDataUrl: string, durationSec: number) => {
    if (!activeContact) return;
    if (currentUser.isMuted || currentUser.isBanned || (typeof currentUser.bannedUntil === 'number' && currentUser.bannedUntil > Date.now())) {
      toast.warning('تم منع إرسال الرسالة الصوتية بسبب الكتم أو الحظر');
      return;
    }
    sounds.playMessageSent();
    const now = Date.now();
    const tempId = `dm_voice_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const convId = getConversationId(currentUser.id, activeContact.id);
    const newMsg: Partial<Message> & { recipientName?: string; recipientAvatar?: string; recipientSessionId?: string; receiverId?: string; isRead?: boolean } = {
      id: tempId,
      tempId,
      clientId: tempId,
      roomId: convId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      recipientId: activeContact.id,
      receiverId: activeContact.id,
      recipientName: activeContact.name,
      recipientAvatar: activeContact.avatar,
      recipientSessionId: getActivePeerSessionId(),
      type: 'voice',
      voiceUrl: audioDataUrl,
      audioDuration: durationSec,
      content: `تسجيل صوتي (${durationSec} ثانية) 🎙️`,
      text: `تسجيل صوتي (${durationSec} ثانية) 🎙️`,
      createdAt: now,
      timestamp: now,
      isRead: false,
      status: 'sent'
    };

    isNearBottomRef.current = true;
    setMessages(prev => [...prev, newMsg as Message]);

    try {
      const sent = await sendDirectMessage(currentUser.id, activeContact.id, newMsg);
      setMessages(prev => prev.map(m => {
        if (m.id === tempId || m.tempId === tempId) {
          const rank: Record<string, number> = { failed: 0, pending_offline: 1, sent: 2, delivered: 3, seen: 4, read: 5 };
          const keepStatus = (rank[m.status || 'sent'] || 0) > (rank[sent.status || 'sent'] || 0);
          return keepStatus ? { ...sent, status: m.status } : sent;
        }
        return m;
      }));
    } catch (err) {
      console.warn("Direct voice send error:", err);
      setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId ? { ...m, status: 'failed' } : m)));
      toast.error('تعذر إرسال الرسالة الصوتية — يرجى التحقق من الاتصال');
    }
  };

  const handleSendVoiceFallback = async () => {
    if (!activeContact) return;
    if (currentUser.isMuted || currentUser.isBanned || (typeof currentUser.bannedUntil === 'number' && currentUser.bannedUntil > Date.now())) {
      toast.warning('تم منع إرسال الرسالة الصوتية بسبب الكتم أو الحظر');
      return;
    }
    sounds.playMessageSent();
    const now = Date.now();
    const tempId = `dm_voice_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const convId = getConversationId(currentUser.id, activeContact.id);
    const newMsg: Partial<Message> & { recipientName?: string; recipientAvatar?: string; recipientSessionId?: string; receiverId?: string; isRead?: boolean } = {
      id: tempId,
      tempId,
      clientId: tempId,
      roomId: convId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      senderRole: currentUser.role,
      senderVipBadge: currentUser.vipBadge,
      recipientId: activeContact.id,
      receiverId: activeContact.id,
      recipientName: activeContact.name,
      recipientAvatar: activeContact.avatar,
      recipientSessionId: getActivePeerSessionId(),
      type: 'voice',
      content: 'رسالة صوتية خاصة 🎙️',
      text: 'رسالة صوتية خاصة 🎙️',
      audioDuration: 4,
      createdAt: now,
      timestamp: now,
      isRead: false,
      status: 'sent'
    };

    isNearBottomRef.current = true;
    setMessages(prev => [...prev, newMsg as Message]);

    try {
      const sent = await sendDirectMessage(currentUser.id, activeContact.id, newMsg);
      setMessages(prev => prev.map(m => {
        if (m.id === tempId || m.tempId === tempId) {
          const rank: Record<string, number> = { failed: 0, pending_offline: 1, sent: 2, delivered: 3, seen: 4, read: 5 };
          const keepStatus = (rank[m.status || 'sent'] || 0) > (rank[sent.status || 'sent'] || 0);
          return keepStatus ? { ...sent, status: m.status } : sent;
        }
        return m;
      }));
    } catch (err) {
      console.warn('Direct voice fallback error:', err);
      setMessages(prev => prev.map(m => (m.id === tempId || m.tempId === tempId ? { ...m, status: 'failed' } : m)));
      toast.error('تعذر إرسال الرسالة الصوتية — يرجى التحقق من الاتصال');
    }
  };

  const handleSelectFriendForChat = (friend: Friend) => {
    const fId = friend.friendId || friend.id;
    onMarkSenderRead?.(fId);
    if (prefilledDraft) {
      setInputText(prefilledDraft);
    }
    setActiveContact({
      id: fId,
      name: friend.name,
      countryFlag: friend.countryFlag || '🇪🇬',
      avatar: friend.avatar || '',
      role: friend.vipBadge || friend.role || 'صديق',
      status: friend.isOnline ? 'online' : 'offline',
      lastMessage: 'محادثة خاصة مع الصديق...',
      lastMessageTime: 'الآن',
      unreadCount: 0
    });
  };

  const handleSelectOnlineUserForChat = (user: User) => {
    onMarkSenderRead?.(user.id);
    if (prefilledDraft) {
      setInputText(prefilledDraft);
    }
    setActiveContact({
      id: user.id,
      name: user.name,
      countryFlag: user.countryFlag || '🌍',
      avatar: user.avatar || '',
      role: user.vipBadge || user.role || 'عضو',
      status: 'online',
      lastMessage: 'محادثة خاصة...',
      lastMessageTime: 'الآن',
      unreadCount: 0
    });
  };

  return (
    <div className={isDrawer ? "h-full w-full max-w-full flex flex-col bg-white overflow-x-hidden overflow-y-hidden overscroll-none" : "w-full sm:px-3 max-w-4xl mx-auto h-full flex flex-col overflow-hidden overscroll-none"}>

      {/* If No Contact Selected: Show Inbox & Friends Navigation (Calm Sky-Blue Theme) */}
      {!activeContact ? (
        <div className={isDrawer ? "flex-1 flex flex-col overflow-hidden" : "space-y-3 flex-1 flex flex-col overflow-hidden pt-2 px-2.5 sm:px-0"}>
          
          {/* Header */}
          {isDrawer ? (
            <div className="p-3.5 pt-[calc(env(safe-area-inset-top,0px)+0.875rem)] bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border-b border-purple-200/70 dark:border-amber-700/35 flex items-center justify-between gap-2 shrink-0 shadow-sm">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-white/80 dark:bg-white/15 border border-purple-200/70 dark:border-white/20 text-[#2A1747] dark:text-amber-100 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-black text-[#2A1747] dark:text-amber-50 truncate">الرسائل الخاصة والأصدقاء</h2>
                  <p className="text-[10px] text-purple-900/80 dark:text-amber-100/80 flex items-center gap-1 truncate font-semibold">
                    <Lock className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-300 shrink-0" />
                    <span>مشفرة وآمنة بين الطرفين</span>
                  </p>
                </div>
              </div>
              {onCloseDrawer && (
                <button
                  type="button"
                  onClick={onCloseDrawer}
                  className="p-1.5 rounded-full text-[#2A1747] dark:text-amber-50 bg-white/80 dark:bg-white/15 hover:bg-white border border-purple-200/70 dark:border-white/20 transition shrink-0 cursor-pointer"
                  title="إغلاق القائمة الجانبية"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 flex-wrap shrink-0 px-3.5 py-2.5 rounded-2xl bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] text-[#2A1747] dark:text-amber-50 border border-purple-200/70 dark:border-amber-700/35 shadow-sm">
              <h1 className="text-base sm:text-xl font-black text-[#2A1747] dark:text-amber-50 flex items-center gap-2 min-w-0 truncate">
                <MessageCircle className="w-5 h-5 text-purple-700 dark:text-amber-300 shrink-0" />
                <span className="truncate">الرسائل الخاصة والأصدقاء</span>
              </h1>
              <span className="text-[10.5px] sm:text-[11px] text-emerald-900 dark:text-emerald-200 font-bold bg-white/90 dark:bg-white/15 border border-emerald-200 dark:border-white/20 px-2.5 py-1 rounded-full flex items-center gap-1 shrink-0 whitespace-nowrap shadow-2xs">
                <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-300 shrink-0" />
                <span>مشفرة وآمنة</span>
              </span>
            </div>
          )}

          <div className={isDrawer ? "flex-1 flex flex-col overflow-hidden p-2.5 space-y-2.5" : "flex-1 flex flex-col overflow-hidden space-y-3"}>
          {/* Prefilled Forum Share Draft Banner */}
          {prefilledDraft && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0 text-right">
                <p className="text-[11px] font-black text-amber-900 truncate">
                  📌 رسالة مشاركة المنشور جاهزة — اختر صديقاً أو عضواً لإرسالها
                </p>
              </div>
              {onClearPrefilledDraft && (
                <button
                  type="button"
                  onClick={onClearPrefilledDraft}
                  className="p-1 rounded-full text-amber-700 hover:bg-amber-200/60 shrink-0 cursor-pointer"
                  title="إلغاء المشاركة"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Incoming Unread Messages Per-Sender Highlight Strip */}
          {unreadMessagesBySender.length > 0 && (
            <div className="rounded-xl bg-[#EAF5FD]/95 border border-sky-200 p-2 space-y-1.5 shrink-0">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-black text-[#1565C0] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                  <span>رسائل واردة جديدة ({unreadMessagesBySender.reduce((s, item) => s + item.count, 0)})</span>
                </span>
                {onClearAllUnreadMessages && (
                  <button
                    type="button"
                    onClick={onClearAllUnreadMessages}
                    className="text-[10px] font-bold text-[#1E96E8] hover:text-[#1565C0] flex items-center gap-0.5 cursor-pointer"
                  >
                    <CheckCheck className="w-3 h-3" />
                    <span>قراءة الكل</span>
                  </button>
                )}
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {unreadMessagesBySender.map((sender) => (
                  <button
                    key={sender.senderId}
                    type="button"
                    onClick={() => {
                      onMarkSenderRead?.(sender.senderId);
                      const matchedPeer =
                        globalOnlineUsers.find(u => u.id === sender.senderId) ||
                        allRegisteredUsers.find(u => u.id === sender.senderId);
                      const peerOnline = Boolean(matchedPeer && isUserTrulyOnline(matchedPeer));
                      setActiveContact({
                        id: sender.senderId,
                        name: matchedPeer?.name || sender.senderName,
                        countryFlag: matchedPeer?.countryFlag || '🇪🇬',
                        avatar: matchedPeer?.avatar || sender.senderAvatar,
                        role: matchedPeer?.role || 'member',
                        vipBadge: matchedPeer?.vipBadge || '',
                        status: peerOnline ? 'online' : 'offline',
                        lastMessage: sender.lastMessage,
                        lastMessageTime: formatCompactArabicDateTime(sender.lastTimestamp, 'الآن'),
                        unreadCount: 0
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white hover:bg-sky-50 border border-sky-100 flex items-center justify-between gap-2 text-right transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <AvatarWithFrame
                        user={{ id: sender.senderId, name: sender.senderName, avatar: sender.senderAvatar }}
                        size="xs"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-black text-slate-900 truncate">{sender.senderName}</div>
                        <div className="text-[10px] text-slate-500 truncate">{sender.lastMessage}</div>
                      </div>
                    </div>
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                      {sender.count}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sub-Tabs: Recent Chats / Friends List / Online Users */}
          <div className="grid grid-cols-3 p-1 bg-slate-100 border border-slate-200 rounded-2xl text-[11px] sm:text-xs font-bold shrink-0 shadow-xs gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('chats')}
              className={`py-2 px-1.5 rounded-xl transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
                activeTab === 'chats'
                  ? 'bg-[#1E96E8] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>المحادثات ({mergedChatsList.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('friends')}
              className={`py-2 px-1.5 rounded-xl transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
                activeTab === 'friends'
                  ? 'bg-[#1E96E8] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>الأصدقاء ({friendsList.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('online')}
              className={`py-2 px-1.5 rounded-xl transition-all flex items-center justify-center gap-1 whitespace-nowrap ${
                activeTab === 'online'
                  ? 'bg-[#1E96E8] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="sm:hidden">المتصلون ({globalOnlineUsers.filter(u => u.id !== currentUser.id).length})</span>
              <span className="hidden sm:inline">المتصلون الآن ({globalOnlineUsers.filter(u => u.id !== currentUser.id).length})</span>
            </button>
          </div>

          {/* Tab 1: Recent Active Direct Chats (DB + live unread WS/RTDB fallback) */}
          {activeTab === 'chats' && (
            <div className={`space-y-2 flex-1 overflow-y-auto overscroll-contain ${isDrawer ? 'pb-4' : 'pb-[calc(64px+env(safe-area-inset-bottom,0px))]'}`}>
              {mergedChatsList.length === 0 ? (
                <div className="p-8 text-center rounded-3xl bg-white border border-slate-200/90 space-y-3 mt-4 shadow-sm">
                  <div className="w-14 h-14 rounded-full bg-sky-50 border border-sky-200 text-[#1E96E8] flex items-center justify-center mx-auto text-2xl shadow-inner">
                    💬
                  </div>
                  <h4 className="text-sm font-black text-slate-900">لا توجد محادثات نشطة حالياً</h4>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                    ابدأ بالتحدث مع أصدقائك أو اختر أي عضو من تبويب <span className="text-[#1E96E8] font-bold">"الأصدقاء"</span> أو <span className="text-emerald-600 font-bold">"المتصلون الآن"</span> لبدء محادثة خاصة مشفرة!
                  </p>
                  <div className="pt-2 flex justify-center gap-2">
                    <button
                      onClick={() => setActiveTab('online')}
                      className="px-4 py-2 rounded-xl bg-[#1E96E8] hover:bg-[#1982CC] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>تصفح المتصلين الآن</span>
                    </button>
                    <button
                      onClick={() => setActiveTab('friends')}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>قائمة الأصدقاء</span>
                    </button>
                  </div>
                </div>
              ) : (
                mergedChatsList.map((chat) => {
                  const livePeer = globalOnlineUsers.find(u => u.id === chat.peerId);
                  const regPeer = allRegisteredUsers.find(u => u.id === chat.peerId);
                  const peerOnline = Boolean(livePeer && isUserTrulyOnline(livePeer));
                  const resolvedPeer = livePeer || regPeer;
                  const peerChatRankMeta = getRankDisplayMeta(
                    resolvedPeer?.role || chat.peerRole,
                    resolvedPeer?.vipBadge || chat.peerVipBadge
                  );
                  const peerPresenceLabel = peerOnline ? 'متصل الآن' : 'غير متصل';
                  const dbUnread = chat.lastSenderId !== currentUser.id ? (Number(chat.unreadCount) || 0) : 0;
                  const unreadCount = Math.max(unreadBySender[chat.peerId] || 0, dbUnread);
                  return (
                    <div
                      key={chat.chatId}
                      onClick={() => {
                        onMarkSenderRead?.(chat.peerId);
                        if (prefilledDraft) {
                          setInputText(prefilledDraft);
                        }
                        setActiveContact({
                          id: chat.peerId,
                          name: livePeer?.name || regPeer?.name || chat.peerName || 'عضو شات مصر',
                          countryFlag: livePeer?.countryFlag || regPeer?.countryFlag || chat.peerCountryFlag || '🌍',
                          avatar: livePeer?.avatar || regPeer?.avatar || chat.peerAvatar || '',
                          role: livePeer?.role || regPeer?.role || chat.peerRole || 'member',
                          vipBadge: livePeer?.vipBadge || regPeer?.vipBadge || chat.peerVipBadge || '',
                          status: peerOnline ? 'online' : 'offline',
                          lastMessage: chat.lastMessage || '',
                          lastMessageTime: chat.lastTimestamp ? formatCompactArabicDateTime(chat.lastTimestamp, 'مؤخراً') : 'مؤخراً',
                          unreadCount: 0
                        });
                      }}
                      className={`p-3 rounded-2xl border cursor-pointer flex items-center justify-between transition-colors hover:shadow-md shadow-xs ${
                        unreadCount > 0
                          ? 'bg-[#EAF5FD]/80 border-sky-300 hover:border-[#1E96E8]'
                          : 'bg-white border-slate-200/90 hover:border-sky-300'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarWithFrame
                          user={
                            livePeer || regPeer || {
                              id: chat.peerId,
                              name: chat.peerName || 'عضو شات مصر',
                              avatar: chat.peerAvatar || '',
                              role: (chat.peerRole as any) || 'member',
                              isOnline: peerOnline,
                              status: peerOnline ? 'online' : 'offline',
                            }
                          }
                          size="md"
                          showOnlineDot={peerOnline}
                        />

                        <div className="min-w-0">
                          <h4 className="text-sm font-black text-slate-900 dark:text-white truncate flex items-center gap-1">
                            <span className={`truncate ${peerChatRankMeta.nameFontClass}`}>{livePeer?.name || regPeer?.name || chat.peerName || 'عضو شات مصر'}</span>
                            <VerifiedBadge verified={(livePeer || regPeer)?.verified} role={(livePeer || regPeer)?.role} size="xs" />
                          </h4>
                          <div className="mt-0.5 flex items-center gap-1">
                            <span
                              className={`text-[10px] font-bold inline-flex items-center gap-1 ${
                                peerOnline
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {peerOnline && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
                              <span className="truncate">{peerPresenceLabel}</span>
                            </span>
                          </div>
                          {typingPeersMap[chat.peerId] ? (
                            <p className="text-xs truncate max-w-[190px] sm:max-w-xs mt-0.5 text-[#1E96E8] font-bold flex items-center gap-1.5">
                              <span>جاري الكتابة...</span>
                              <span className="inline-flex items-center gap-0.5 shrink-0">
                                <span className="w-1 h-1 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '0ms' }}></span>
                                <span className="w-1 h-1 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '150ms' }}></span>
                                <span className="w-1 h-1 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '300ms' }}></span>
                              </span>
                            </p>
                          ) : (
                            <p className={`text-xs truncate max-w-[190px] sm:max-w-xs mt-0.5 ${unreadCount > 0 ? 'text-slate-900 font-bold' : 'text-slate-600'}`}>
                              {chat.lastMessage || 'بدء المحادثة...'}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="text-left text-xs space-y-1 flex flex-col items-end shrink-0">
                        <span className="text-[10px] text-slate-500 block">
                          {chat.lastTimestamp ? formatCompactArabicDateTime(chat.lastTimestamp, '') : ''}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {unreadCount > 0 && (
                            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-black shadow-xs tabular-nums">
                              {unreadCount}
                            </span>
                          )}
                          <span className="text-[10px] text-[#1E96E8] font-bold">فتح الدردشة ←</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 2: Friends List (Connected to Firestore /users/{uid}/friends with onSnapshot) */}
          {activeTab === 'friends' && (
            <div className={`flex-1 overflow-y-auto overscroll-contain ${isDrawer ? 'pb-4' : 'pb-[calc(64px+env(safe-area-inset-bottom,0px))]'}`}>
              <FriendsList
                currentUser={currentUser}
                onStartPrivateChat={handleSelectFriendForChat}
              />
            </div>
          )}

          {/* Tab 3: Online Users Available to Message */}
          {activeTab === 'online' && (
            <div className={`space-y-2 flex-1 overflow-y-auto overscroll-contain ${isDrawer ? 'pb-4' : 'pb-[calc(64px+env(safe-area-inset-bottom,0px))]'}`}>
              {globalOnlineUsers.filter(u => u.id !== currentUser.id && isUserTrulyOnline(u)).length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-white border border-slate-200 space-y-2 shadow-xs">
                  <p className="text-xs text-slate-600">لا يوجد متصلون آخرون في هذه اللحظة.</p>
                </div>
              ) : (
                globalOnlineUsers
                  .filter(u => u.id !== currentUser.id && isUserTrulyOnline(u))
                  .map((user) => (
                    <div
                      key={user.id}
                      onClick={() => handleSelectOnlineUserForChat(user)}
                      className="p-3 rounded-2xl bg-white border border-slate-200/90 hover:border-sky-300 flex items-center justify-between cursor-pointer transition-all hover:shadow-md shadow-xs"
                    >
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectOnlineUserForChat(user);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#1E96E8] hover:bg-[#1982CC] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>محادثة</span>
                      </button>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="flex items-center gap-1.5 justify-end">
                            <span className="text-sm font-black text-slate-900 flex items-center gap-1">
                              <span>{user.name}</span>
                              <VerifiedBadge verified={user.verified} size="xs" />
                            </span>
                            <span>{user.countryFlag || '🌍'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 justify-end text-[10px] text-slate-500">
                            {(() => {
                              const rMeta = getRankDisplayMeta(user.role, user.vipBadge);
                              return rMeta.isPrivileged ? (
                                <span className={`px-1.5 py-0.5 rounded-full border text-[9px] font-black ${rMeta.badgeClass}`}>
                                  {rMeta.label}
                                </span>
                              ) : null;
                            })()}
                            {typingPeersMap[user.id] ? (
                              <span className="text-amber-600 font-bold flex items-center gap-1">
                                <span>جاري الكتابة...</span>
                                <span className="inline-flex items-center gap-0.5">
                                  <span className="w-1 h-1 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: '0ms' }}></span>
                                  <span className="w-1 h-1 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: '150ms' }}></span>
                                  <span className="w-1 h-1 rounded-full bg-amber-500 animate-bounce" style={{ animationDelay: '300ms' }}></span>
                                </span>
                              </span>
                            ) : (
                              <span className="text-emerald-600 font-bold flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                                متصل الآن
                              </span>
                            )}
                          </div>
                        </div>

                        <AvatarWithFrame user={user} size="md" showOnlineDot />
                      </div>
                    </div>
                  ))
              )}
            </div>
          )}

          </div>
        </div>
      ) : (
        /* If Contact Selected: Full-bleed edge-to-edge 1-on-1 Chat on Mobile + Natural/Custom Wallpaper Support */
        <div 
          style={getWallpaperStyleById(currentUser.chatWallpaper || DEFAULT_CHAT_WALLPAPER_ID)}
          className={isDrawer
            ? "h-full w-full max-w-full flex flex-col bg-[#F3F9FE] overflow-x-hidden overflow-y-hidden overscroll-none"
            : "fixed inset-x-0 top-0 z-[60] w-screen max-w-full h-[var(--app-height,100dvh)] sm:relative sm:inset-auto sm:z-auto sm:w-full sm:h-full flex flex-col bg-[#F3F9FE] border-0 sm:border border-sky-200/80 rounded-none sm:rounded-3xl overflow-x-hidden overflow-y-hidden overscroll-none shadow-2xl"
          }
        >
          {/* Hidden Media File Inputs (Images, Camera, Videos) */}
          <input
            ref={mediaFileInputRef}
            type="file"
            accept="image/*"
            onChange={handleMediaFileSelected}
            className="hidden"
          />
          <input
            ref={cameraFileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleMediaFileSelected}
            className="hidden"
          />
          <input
            ref={videoFileInputRef}
            type="file"
            accept="video/*"
            onChange={handleMediaFileSelected}
            className="hidden"
          />

          {/* 1. Simplified 3-Zone Header: Back+User | Audio & Video Call | Actions Dropdown */}
          {(() => {
            const liveOnlinePeer = globalOnlineUsers.find(u => u.id === activeContact.id);
            const registeredPeer = allRegisteredUsers.find(u => u.id === activeContact.id);
            const isPeerTrulyOnline = Boolean(liveOnlinePeer && isUserTrulyOnline(liveOnlinePeer));
            const effectiveLastSeen =
              liveOnlinePeer?.lastSeen ??
              registeredPeer?.lastSeen ??
              peerProfileOverride?.lastSeen;
            const basePeer: User = liveOnlinePeer
              ? { ...liveOnlinePeer, isOnline: isPeerTrulyOnline, lastSeen: effectiveLastSeen }
              : registeredPeer
              ? { ...registeredPeer, isOnline: false, status: 'offline', lastSeen: effectiveLastSeen }
              : {
                  id: activeContact.id,
                  name: activeContact.name,
                  username: activeContact.name.toLowerCase().replace(/\s+/g, '_'),
                  avatar: activeContact.avatar,
                  bio: 'عضو في شات مصر',
                  country: 'مصر',
                  countryFlag: activeContact.countryFlag || '🇪🇬',
                  role: (activeContact.role as User['role']) || 'member',
                  coins: 0,
                  earningsEgp: 0,
                  earningsUsd: 0,
                  vipBadge: activeContact.vipBadge || '',
                  frameStyle: 'border-slate-300',
                  profileWallpaper: '',
                  fontPreference: 'cairo',
                  isOnline: false,
                  status: 'offline',
                  lastSeen: effectiveLastSeen,
                  joinedAt: '',
                  gender: 'male',
                  level: 1,
                  likesReceived: 0,
                  giftsReceivedCount: 0,
                };
            const resolvedPeerUser: User = peerProfileOverride
              ? {
                  ...basePeer,
                  ...peerProfileOverride,
                  isOnline: isPeerTrulyOnline,
                  status: isPeerTrulyOnline ? basePeer.status : 'offline',
                  lastSeen: effectiveLastSeen ?? peerProfileOverride.lastSeen,
                }
              : basePeer;
            const peerRankMeta = getRankDisplayMeta(resolvedPeerUser.role, resolvedPeerUser.vipBadge);

            return (
              <div className="relative z-20 w-full px-2 sm:px-3.5 py-1.5 pt-[calc(env(safe-area-inset-top,0px)+0.4rem)] bg-gradient-to-l from-[#EDE3FF] via-[#F7F0FF] to-[#FEF0CE] dark:from-[#261B3F] dark:via-[#2E204A] dark:to-[#3A2B1D] border-b border-purple-200/70 dark:border-amber-700/35 shadow-sm flex items-center justify-between gap-1.5 shrink-0 text-[#2A1747] dark:text-amber-50">
                {/* Zone 1: Back + Peer Avatar & Status */}
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveContact(null);
                      if (onClearTargetUser) onClearTargetUser();
                    }}
                    className="w-8 h-8 rounded-xl bg-white/85 dark:bg-white/15 hover:bg-white text-[#2A1747] dark:text-amber-50 flex items-center justify-center shrink-0 active:scale-95 border border-purple-200/70 dark:border-white/20 transition cursor-pointer"
                    title="الرجوع إلى القائمة"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenUserProfile?.(resolvedPeerUser)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-right cursor-pointer group bg-white/95 dark:bg-slate-800/95 hover:bg-white border border-purple-200/60 dark:border-slate-700 rounded-2xl px-2 py-1 shadow-xs transition"
                    title="عرض الملف الشخصي"
                  >
                    <AvatarWithFrame
                      user={resolvedPeerUser}
                      size="md"
                      showOnlineDot={isPeerTrulyOnline}
                    />

                    <div className="min-w-0 flex-1 text-right">
                      <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1 min-w-0 transition-colors">
                        <span className={`truncate py-0.5 ${peerRankMeta.nameFontClass} ${peerRankMeta.isPrivileged ? peerRankMeta.nameColorClass : 'group-hover:text-[#1E96E8]'}`}>
                          {resolvedPeerUser.name || activeContact.name}
                        </span>
                        <VerifiedBadge verified={resolvedPeerUser.verified} role={resolvedPeerUser.role} size="xs" />
                        <span className="shrink-0">{resolvedPeerUser.countryFlag || activeContact.countryFlag}</span>
                      </h3>
                      {isPeerTyping ? (
                        <span className="text-[10px] sm:text-[11px] text-[#1E96E8] font-bold flex items-center gap-1.5 truncate">
                          <span>جاري الكتابة...</span>
                          <span className="flex items-center gap-0.5 shrink-0">
                            <span className="w-1 h-1 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '0ms' }}></span>
                            <span className="w-1 h-1 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '150ms' }}></span>
                            <span className="w-1 h-1 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '300ms' }}></span>
                          </span>
                        </span>
                      ) : isPeerTrulyOnline ? (
                        <span className="text-[9.5px] sm:text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1 truncate">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0"></span>
                          <span className="truncate">متصل الآن • خاص مشفر</span>
                        </span>
                      ) : (
                        <span className="text-[9.5px] sm:text-[10px] text-slate-600 dark:text-slate-300 font-medium block truncate">
                          {formatLastSeenArabic(effectiveLastSeen)} • خاص مشفر
                        </span>
                      )}
                    </div>
                  </button>
                </div>

                {/* Zone 2 & 3: Audio Call + Direct Video Call + Actions Menu Dropdown */}
                <div className="flex items-center gap-1.5 shrink-0" ref={actionsMenuRef}>
                  <button 
                    type="button"
                    onClick={() => handleRequestCall('audio')}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/95 hover:bg-white text-[#1E96E8] border border-white/80 flex items-center justify-center transition active:scale-95 shrink-0 cursor-pointer shadow-xs"
                    title="بدء مكالمة صوتية"
                  >
                    <Phone className="w-4 h-4" />
                  </button>

                  <button 
                    type="button"
                    onClick={() => handleRequestCall('video')}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white border border-emerald-300/80 flex items-center justify-center transition active:scale-95 shrink-0 cursor-pointer shadow-xs"
                    title="بدء مكالمة فيديو"
                  >
                    <Video className="w-4 h-4" />
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsActionsMenuOpen(prev => !prev)}
                      className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/85 dark:bg-white/15 hover:bg-white text-[#2A1747] dark:text-amber-50 border border-purple-200/70 dark:border-white/20 flex items-center justify-center active:scale-95 transition cursor-pointer"
                      title="المزيد من الخيارات"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    <AnimatePresence>
                      {isActionsMenuOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: -8, scale: 0.94 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -6, scale: 0.95 }}
                          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                          className="origin-top-left absolute left-0 top-full mt-1.5 w-52 bg-white border border-slate-200 rounded-2xl shadow-2xl py-1.5 z-[100] text-right"
                        >
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsMenuOpen(false);
                            setIsGiftModalOpen(true);
                          }}
                          className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-rose-50 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <Gift className="w-4 h-4 text-rose-500 shrink-0" />
                          <span>إرسال هدية فاخرة 🎁</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsMenuOpen(false);
                            setIsCoinsTransferOpen(true);
                          }}
                          className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-amber-50 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <Coins className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>تحويل كوينز 🪙</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsMenuOpen(false);
                            setIsWallpapersModalOpen(true);
                          }}
                          className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-sky-50 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <Palette className="w-4 h-4 text-[#1E96E8] shrink-0" />
                          <span>تخصيص الخلفية 🎨</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsMenuOpen(false);
                            setIsMessageSearchOpen(prev => !prev);
                            setMessageSearchQuery('');
                          }}
                          className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-sky-50 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <Search className="w-4 h-4 text-[#1E96E8] shrink-0" />
                          <span>بحث في الرسائل 🔍</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsActionsMenuOpen(false);
                            onOpenUserProfile?.(resolvedPeerUser);
                          }}
                          className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <Users className="w-4 h-4 text-slate-600 shrink-0" />
                          <span>عرض الملف الشخصي 👤</span>
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={async () => {
                            setIsActionsMenuOpen(false);
                            const res = await submitUserReport({
                              reporterId: currentUser.id,
                              reporterName: currentUser.name,
                              reportedUserId: activeContact.id,
                              reportedUserName: activeContact.name,
                              reason: 'إبلاغ من المحادثة الخاصة',
                              contextType: 'dm',
                              contextId: getConversationId(currentUser.id, activeContact.id),
                              timestamp: Date.now(),
                              createdAt: Date.now(),
                            });
                            toast.success(
                              res.autoMuted
                                ? 'تم إرسال البلاغ وتطبيق إجراء الكتم الوقائي تلقائياً 🛡️'
                                : 'تم إرسال البلاغ للإدارة للمراجعة الفورية ✅'
                            );
                          }}
                          className="w-full px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 transition cursor-pointer"
                        >
                          <Flag className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>إبلاغ عن إساءة 🚩</span>
                        </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Toggleable Message Search Strip */}
          {isMessageSearchOpen && (
            <div className="px-3 py-2 bg-[#EAF5FD]/95 border-b border-sky-200 flex items-center gap-2 shrink-0 animate-in slide-in-from-top-1">
              <Search className="w-4 h-4 text-[#1E96E8] shrink-0" />
              <input
                type="text"
                value={messageSearchQuery}
                onChange={(e) => setMessageSearchQuery(e.target.value)}
                placeholder="ابحث داخل هذه المحادثة..."
                autoFocus
                className="flex-1 bg-white border border-sky-200 rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-[#1E96E8]"
              />
              <button
                type="button"
                onClick={() => {
                  setIsMessageSearchOpen(false);
                  setMessageSearchQuery('');
                }}
                className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Messages Feed Wrapper with Scroll-to-Latest Badge */}
          <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
          <div
            ref={messagesScrollRef}
            onScroll={handleMessagesScroll}
            className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-3 [&>*]:[content-visibility:auto] [&>*]:[contain-intrinsic-size:auto_72px]"
          >
            {hasMoreOlderDm && (
              <div className="flex justify-center py-1">
                <button
                  type="button"
                  onClick={triggerLoadOlderDm}
                  disabled={isLoadingOlderDm}
                  className="px-3 py-1 rounded-full bg-white/90 hover:bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-60"
                >
                  {isLoadingOlderDm ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>جاري تحميل رسائل أقدم...</span>
                    </>
                  ) : (
                    <span>تحميل رسائل أقدم ↑</span>
                  )}
                </button>
              </div>
            )}
            {(() => {
              const filteredMessages = messageSearchQuery.trim()
                ? visibleMessages.filter(m =>
                    (m.content || m.text || '').toLowerCase().includes(messageSearchQuery.trim().toLowerCase()) ||
                    (m.senderName || '').toLowerCase().includes(messageSearchQuery.trim().toLowerCase())
                  )
                : visibleMessages;

              if (filteredMessages.length === 0) {
                return (
              <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-2.5">
                <div className="w-16 h-16 rounded-full bg-white border-2 border-amber-300 flex items-center justify-center text-2xl shadow-md">
                  💬
                </div>
                <h4 className="text-xs sm:text-sm font-black text-slate-900 bg-white/85 px-3 py-1 rounded-full border border-slate-200">
                  {messageSearchQuery.trim() ? 'لا توجد رسائل مطابقة للبحث' : 'يمكنكما التواصل الآن'}
                </h4>
                <p className="text-[11px] text-slate-600 max-w-xs leading-relaxed bg-white/85 px-3 py-2 rounded-2xl border border-slate-200/80 shadow-xs">
                  {messageSearchQuery.trim()
                    ? 'جرّب كلمة مفتاحية أخرى.'
                    : (<>أهلاً بك! محادثتك مع <span className="text-slate-900 font-black">{activeContact.name}</span> مشفرة بالكامل بين الطرفين. أرسل رسالة للبدء! 👋</>)}
                </p>
              </div>
                );
              }

              return filteredMessages.map((msg, idx) => {
                const isMe = msg.senderId === currentUser.id;
                const prevMsg = idx > 0 ? filteredMessages[idx - 1] : null;
                const isSamePrevSender = Boolean(
                  prevMsg &&
                  prevMsg.senderId === msg.senderId &&
                  prevMsg.type !== 'gift' &&
                  prevMsg.type !== 'system_welcome' &&
                  msg.type !== 'gift' &&
                  msg.type !== 'system_welcome'
                );
                const rowSpacingClass = idx === 0 ? '' : isSamePrevSender ? 'mt-[3px]' : 'mt-[6px]';

                if (msg.type === 'system_welcome') {
                  return (
                    <div key={`${msg.id || 'pm_sys'}_${idx}`} className={`flex justify-center ${idx === 0 ? 'my-1' : 'mt-1.5 mb-1'} px-2`}>
                      <span className="px-3 py-1 rounded-full bg-purple-100/90 dark:bg-purple-950/70 border border-purple-200 dark:border-purple-800/70 text-[#2A1747] dark:text-amber-100 text-[11px] font-bold shadow-2xs">
                        {msg.content || msg.text || 'يمكنكما التواصل الآن'}
                      </span>
                    </div>
                  );
                }

                // Virtual Gift Message Rendering in Private Chat (Compact Soft-Corner Card)
                if (msg.type === 'gift' && msg.gift) {
                  const recipientDisplay = msg.gift.recipientName || (isMe ? activeContact.name : currentUser.name);
                  const matchedGift = LUXURY_GIFTS.find((g) => g.id === msg.gift?.giftId || g.name === msg.gift?.name);
                  const giftPayload: GiftItem = matchedGift || {
                    id: msg.gift.giftId || `pm_gift_${msg.id}`,
                    name: msg.gift.name,
                    icon: msg.gift.icon || '🎁',
                    cost: msg.gift.cost || 0,
                    animation: 'crown',
                    bannerText: `أهدى ${msg.senderName} ${msg.gift.name} إلى ${recipientDisplay}`,
                  };

                  return (
                    <div key={`${msg.id || 'pm_gift'}_${idx}`} className="flex justify-center my-1.5 px-1">
                      <div
                        dir="rtl"
                        data-preserve-light="true"
                        className="gift-card-shine-pingpong relative rounded-2xl bg-gradient-to-l from-amber-500 via-rose-500 to-purple-600 border border-amber-200/80 px-2.5 py-2 max-w-[92%] sm:max-w-[360px] w-full shadow-md text-white"
                      >
                        <div className="relative z-10 flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-xs border border-white/35 flex items-center justify-center text-xl shadow-xs shrink-0 select-none">
                            {msg.gift.icon || '🎁'}
                          </div>

                          <div className="flex-1 min-w-0 text-right space-y-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-100 min-w-0">
                                <Crown className="w-3 h-3 text-amber-200 shrink-0" />
                                <span className="truncate">هدية فاخرة: {msg.gift.name}</span>
                              </span>
                              <span className="px-1.5 py-0.5 rounded-full bg-black/25 border border-white/25 text-amber-200 text-[9.5px] font-black tabular-nums shrink-0">
                                🪙 {msg.gift.cost.toLocaleString()}
                              </span>
                            </div>

                            <p className="text-[11.5px] text-white font-bold leading-snug break-words">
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
                                    onTriggerGiftCelebration(giftPayload, msg.senderName, recipientDisplay);
                                  } else {
                                    confetti({ particleCount: 55, spread: 70, origin: { y: 0.6 } });
                                  }
                                }}
                                className="px-2 py-0.5 rounded-full bg-white/20 hover:bg-white/30 border border-white/35 text-white text-[10px] font-black inline-flex items-center gap-1 active:scale-95 transition-transform cursor-pointer shrink-0"
                              >
                                <Sparkles className="w-2.5 h-2.5 text-amber-200 shrink-0" />
                                <span>إعادة الاحتفال</span>
                              </button>

                              <span className="text-[9.5px] text-white/80 font-bold tabular-nums shrink-0">
                                {formatCompactArabicDateTime(msg.createdAt || msg.timestamp)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                const isSwipingThis = swipeState?.msgId === msg.id;
                const dragOffset = isSwipingThis ? swipeState.offsetX : 0;

                const showUnreadDivider = Boolean(unreadDividerBeforeMsgId && msg.id === unreadDividerBeforeMsgId);

                return (
                  <React.Fragment key={`${msg.id || 'pm'}_${idx}`}>
                    {showUnreadDivider && (
                      <div className="flex items-center gap-2 my-2 px-2">
                        <div className="flex-1 h-px bg-sky-300/80 dark:bg-sky-700/70" />
                        <span className="px-3 py-0.5 rounded-full bg-white/95 dark:bg-slate-800 border border-sky-200 dark:border-sky-700 text-[#1565C0] dark:text-sky-300 text-[10.5px] font-black shadow-2xs">
                          رسائل غير مقروءة
                        </span>
                        <div className="flex-1 h-px bg-sky-300/80 dark:bg-sky-700/70" />
                      </div>
                    )}
                    <div
                      ref={(el) => {
                        if (msg.id) messageRefs.current[msg.id] = el;
                      }}
                      className={`relative flex items-center ${rowSpacingClass} ${isMe ? 'justify-start' : 'justify-end'} ${
                        highlightedMsgId === msg.id ? 'bg-amber-200/45 rounded-2xl ring-2 ring-amber-400 p-1 transition-all' : ''
                      }`}
                    >
                    {dragOffset > 12 && (
                      <div
                        className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-md pointer-events-none z-10 transition-transform"
                        style={{
                          opacity: Math.min(1, dragOffset / 44),
                          transform: `translateY(-50%) scale(${Math.min(1.08, 0.7 + dragOffset / 90)})`,
                        }}
                      >
                        <Reply className="w-4 h-4" />
                      </div>
                    )}

                  <div 
                    style={
                      dragOffset > 0
                        ? { transform: `translateX(${dragOffset}px)`, transition: 'none' }
                        : { transform: 'translateX(0px)', transition: 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)' }
                    }
                    onMouseDown={(e) => {
                      if (e.button !== 0) return;
                      swipeStartRef.current = { msgId: msg.id, startX: e.clientX, startY: e.clientY };
                      swipeMovedRef.current = false;
                      longPressTimerRef.current = setTimeout(() => {
                        if (!swipeMovedRef.current) {
                          setActiveContextMenu({ msg, x: e.clientX, y: e.clientY });
                        }
                      }, 700);
                    }}
                    onMouseMove={(e) => {
                      const st = swipeStartRef.current;
                      if (!st || st.msgId !== msg.id) return;
                      const dx = e.clientX - st.startX;
                      const dy = Math.abs(e.clientY - st.startY);
                      if (Math.abs(dx) > 10 || dy > 10) {
                        swipeMovedRef.current = true;
                        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      }
                      if (dx > 8 && Math.abs(dx) > dy) {
                        setSwipeState({ msgId: msg.id, offsetX: Math.min(72, dx) });
                      }
                    }}
                    onMouseUp={() => {
                      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      if (swipeStartRef.current?.msgId === msg.id) {
                        if (swipeState?.msgId === msg.id && swipeState.offsetX >= 48) {
                          triggerReplyTo(msg);
                        }
                        swipeStartRef.current = null;
                        setSwipeState(null);
                      }
                    }}
                    onMouseLeave={() => {
                      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      if (swipeStartRef.current?.msgId === msg.id) {
                        swipeStartRef.current = null;
                        setSwipeState(null);
                      }
                    }}
                    onTouchStart={(e) => {
                      const touch = e.touches[0];
                      swipeStartRef.current = { msgId: msg.id, startX: touch.clientX, startY: touch.clientY };
                      swipeMovedRef.current = false;
                      longPressTimerRef.current = setTimeout(() => {
                        if (!swipeMovedRef.current) {
                          if (navigator.vibrate) navigator.vibrate(50);
                          setActiveContextMenu({ msg, x: touch.clientX, y: touch.clientY });
                        }
                      }, 700);
                    }}
                    onTouchMove={(e) => {
                      const st = swipeStartRef.current;
                      if (!st || st.msgId !== msg.id) return;
                      const touch = e.touches[0];
                      const dx = touch.clientX - st.startX;
                      const dy = Math.abs(touch.clientY - st.startY);
                      if (Math.abs(dx) > 8 || dy > 8) {
                        swipeMovedRef.current = true;
                        if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      }
                      if (dx > 6 && Math.abs(dx) > dy) {
                        setSwipeState({ msgId: msg.id, offsetX: Math.min(72, dx) });
                      } else if (swipeState?.msgId === msg.id && dx <= 0) {
                        setSwipeState(null);
                      }
                    }}
                    onTouchEnd={() => {
                      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      if (swipeState?.msgId === msg.id && swipeState.offsetX >= 48) {
                        triggerReplyTo(msg);
                      }
                      swipeStartRef.current = null;
                      setSwipeState(null);
                    }}
                    onTouchCancel={() => {
                      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                      swipeStartRef.current = null;
                      setSwipeState(null);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setActiveContextMenu({ msg, x: e.clientX, y: e.clientY });
                    }}
                    className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm space-y-1 cursor-pointer select-text transition-transform active:scale-[0.99] ${
                    msg.type === 'sticker'
                      ? 'bg-transparent border-0 shadow-none p-1 text-slate-900 dark:text-slate-100'
                      : isMe
                      ? 'bg-gradient-to-l from-[#1E96E8] to-[#2196F3] text-white border border-sky-400/30 rounded-tr-none shadow-sm'
                      : 'bg-[#E3F2FD] dark:bg-sky-950/90 text-slate-900 dark:text-sky-50 border border-[#90CAF9] dark:border-sky-700/80 rounded-tl-none shadow-xs'
                  }`}
                    title="اسحب يميناً للرد السريع أو اضغط مطولاً للخيارات"
                  >
                    {msg.replyTo && (
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          scrollToMessage(msg.replyTo?.id);
                        }}
                        className={`px-2.5 py-1.5 rounded-xl border-r-2 text-[11px] cursor-pointer mb-1 ${
                          isMe
                            ? 'bg-white/15 border-white/80 text-white/95 hover:bg-white/25'
                            : 'bg-[#EAF5FD]/90 border-[#1E96E8] text-slate-700 hover:bg-sky-100/70'
                        }`}
                        title="اضغط للانتقال إلى الرسالة الأصلية"
                      >
                        <div className={`font-black text-[10px] ${isMe ? 'text-sky-100' : 'text-[#1565C0]'}`}>
                          رد على {msg.replyTo.senderName}
                        </div>
                        <div className="truncate opacity-90">{msg.replyTo.content || msg.replyTo.text}</div>
                      </div>
                    )}
                    {msg.type === 'sticker' ? (
                      <span className="inline-block text-2xl leading-none select-none">
                        <InlineRichText text={msg.stickerEmoji || msg.content || '✨'} />
                      </span>
                    ) : msg.type === 'image' && (msg.mediaUrl || msg.imageUrl) ? (
                      <div className="space-y-1.5">
                        <BlurredChatImage
                          src={msg.mediaUrl || msg.imageUrl || ''}
                          alt="صورة مرسلة"
                          autoReveal={false}
                          uploadProgress={msg.uploadProgress}
                          downloadFilename={`dm_${msg.id || Date.now()}.jpg`}
                          onOpenFull={(url) => setLightboxImageUrl(url)}
                          className="max-h-60 w-full object-cover rounded-xl border border-white/25"
                        />
                      </div>
                    ) : msg.type === 'video' && msg.mediaUrl ? (
                      <div className="space-y-1">
                        <video
                          src={msg.mediaUrl}
                          controls
                          playsInline
                          className="max-h-64 w-full rounded-xl bg-black border border-white/20"
                        />
                      </div>
                    ) : msg.type === 'coins_transfer' ? (
                      <div className={`flex items-center gap-2.5 p-2 rounded-xl border font-bold text-xs ${
                        isMe
                          ? 'bg-white/15 border-white/25 text-white'
                          : 'bg-amber-500/15 border-amber-400/50 text-amber-900'
                      }`}>
                        <span className="text-2xl shrink-0">💰</span>
                        <div className="text-right">
                          <div className={`font-black text-xs ${isMe ? 'text-amber-200' : 'text-amber-800'}`}>تحويل كوينز ناجح 🪙</div>
                          <div className={`text-[11px] leading-snug ${isMe ? 'text-white/90' : 'text-amber-700'}`}>{msg.content || msg.text}</div>
                        </div>
                      </div>
                    ) : msg.type === 'voice' ? (
                      <div className="flex items-center gap-2 py-0.5">
                        <button
                          onClick={() => {
                            if (playingVoiceId === msg.id) {
                              if (activeAudioRef.current) {
                                activeAudioRef.current.pause();
                                activeAudioRef.current = null;
                              }
                              setPlayingVoiceId(null);
                            } else {
                              if (activeAudioRef.current) {
                                activeAudioRef.current.pause();
                              }
                              setPlayingVoiceId(msg.id);
                              if (msg.voiceUrl) {
                                try {
                                  const audio = new Audio(msg.voiceUrl);
                                  activeAudioRef.current = audio;
                                  audio.onended = () => setPlayingVoiceId(null);
                                  audio.play().catch(() => {
                                    setTimeout(() => setPlayingVoiceId(null), (msg.audioDuration || 4) * 1000);
                                  });
                                } catch {
                                  setTimeout(() => setPlayingVoiceId(null), (msg.audioDuration || 4) * 1000);
                                }
                              } else {
                                setTimeout(() => setPlayingVoiceId(null), (msg.audioDuration || 4) * 1000);
                              }
                            }
                          }}
                          className={`p-1.5 rounded-full ${isMe ? 'bg-white text-[#1E96E8]' : 'bg-[#1E96E8] text-white'}`}
                        >
                          {playingVoiceId === msg.id ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        </button>
                        <span className={`text-[11px] font-bold ${isMe ? 'text-white' : 'text-slate-800'}`}>
                          تسجيل صوتي ({msg.audioDuration ? `0:${msg.audioDuration.toString().padStart(2, '0')}` : '0:05'})
                        </span>
                      </div>
                    ) : (
                      <p className={`leading-relaxed whitespace-pre-wrap font-medium ${isMe ? 'text-white' : 'text-slate-900 dark:text-slate-100'}`}>
                        <InlineRichText text={msg.content || msg.text || ''} />
                      </p>
                    )}

                    <div className={`flex items-center justify-end gap-1 text-[10px] ${
                      isMe && msg.type !== 'sticker' ? 'text-white/85' : 'text-slate-500'
                    }`}>
                      <span>{formatCompactArabicDateTime(msg.createdAt || msg.timestamp)}</span>
                      {isMe && (
                        <MessageStatusIcon
                          status={msg.status}
                          variant={msg.type === 'sticker' ? 'dm-sticker' : 'dm-sent'}
                          onRetry={
                            (msg.status === 'failed' || msg.status === 'pending_offline')
                              ? () => handleRetryFailedMessage(msg)
                              : undefined
                          }
                        />
                      )}
                    </div>

                    {msg.reactions && Object.entries(msg.reactions).some(([, c]) => c > 0) && (
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        {Object.entries(msg.reactions)
                          .filter(([, count]) => count > 0)
                          .map(([emoji, count]) => {
                            const myReacted = msg.userReactions?.[currentUser.id] === emoji;
                            return (
                              <button
                                key={emoji}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleDirectMessageReaction(
                                    currentUser.id,
                                    activeContact.id,
                                    msg.id,
                                    emoji,
                                    currentUser.id,
                                    currentUser.name,
                                    msg
                                  );
                                }}
                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10.5px] font-bold border shadow-2xs transition cursor-pointer ${
                                  myReacted
                                    ? 'bg-amber-100 border-amber-400 text-slate-900'
                                    : 'bg-white/90 dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="tabular-nums">{count}</span>
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>
                </React.Fragment>
              );
            });
            })()}
            
            {/* Live Peer Typing Indicator Bubble (Left / Receiver side in RTL) */}
            <AnimatePresence>
              {isPeerTyping && (
                <motion.div
                  key="private-peer-typing-bubble"
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  className="flex items-center gap-2 justify-end my-1.5"
                >
                  <div className="bg-[#E3F2FD]/95 dark:bg-sky-950/90 backdrop-blur-md border border-[#90CAF9] dark:border-sky-700/80 rounded-2xl rounded-tl-none px-3.5 py-2 flex items-center gap-2 shadow-sm">
                    <div className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '0ms' }}></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '150ms' }}></span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1E96E8] animate-bounce" style={{ animationDelay: '300ms' }}></span>
                    </div>
                    <span className="text-xs font-bold text-slate-800 dark:text-sky-50">
                      {activeContact.name}: جاري الكتابة...
                    </span>
                  </div>
                  <div className="relative w-7 h-7 rounded-full overflow-hidden border border-[#1E96E8]/50 shrink-0 shadow-xs">
                    <img src={activeContact.avatar} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#1E96E8] animate-ping"></span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={messagesEndRef} />
          </div>

          {showScrollDownBtn && (
            <button
              type="button"
              onClick={() => {
                isNearBottomRef.current = true;
                scrollBaselineMsgIdRef.current = visibleMessages[visibleMessages.length - 1]?.id || null;
                setShowScrollDownBtn(false);
                setUnreadBelowCount(0);
                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="absolute bottom-3 left-3 z-20 px-2.5 py-1.5 rounded-full bg-[#1E96E8] hover:bg-[#1982CC] text-white text-[11px] font-black shadow-lg flex items-center gap-1.5 active:scale-95 transition cursor-pointer"
              title="الانتقال إلى أحدث الرسائل"
            >
              <ChevronDown className="w-3.5 h-3.5" />
              <span>الأحدث</span>
              {unreadBelowCount > 0 && (
                <span className="min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-black flex items-center justify-center border border-white/80 tabular-nums">
                  {unreadBelowCount > 99 ? '99+' : unreadBelowCount}
                </span>
              )}
            </button>
          )}
          </div>

          {/* Media Upload Progress Strip */}
          {isUploadingMedia && (
            <div className="w-full px-3 py-1.5 bg-[#EAF5FD] border-t border-sky-200 flex items-center gap-2 text-xs text-[#1565C0] font-bold shrink-0">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E96E8] shrink-0" />
              <span className="shrink-0">جاري رفع الوسائط... {uploadProgress}%</span>
              <div className="flex-1 h-1.5 bg-sky-100 rounded-full overflow-hidden">
                <div className="h-full bg-[#1E96E8] transition-all" style={{ width: `${Math.max(8, uploadProgress)}%` }} />
              </div>
            </div>
          )}

          {/* Reply Preview Bar above Composer */}
          {replyingTo && (
            <div className="w-full px-3 py-1.5 bg-[#EAF5FD]/95 border-t border-sky-200 flex items-center justify-between gap-2 shrink-0 animate-in slide-in-from-bottom-2">
              <div className="flex items-center gap-2 min-w-0 flex-1 border-r-2 border-[#1E96E8] pr-2">
                <Reply className="w-3.5 h-3.5 text-[#1E96E8] shrink-0" />
                <div className="min-w-0 flex-1 text-right">
                  <div className="text-[10.5px] font-black text-[#1565C0] truncate">
                    الرد على {replyingTo.senderName}
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    {replyingTo.content || replyingTo.text || (replyingTo.type === 'image' ? '🖼️ صورة مرفقة' : 'رسالة')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="p-1 rounded-full text-slate-500 hover:text-slate-900 hover:bg-sky-100 shrink-0 cursor-pointer"
                title="إلغاء الرد"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Bottom Chat Bar: Full-Width Mobile + Emoji/Sticker Drawer + Media Picker */}
          <div ref={emojiStickerPanelRef} className="relative w-full p-2 sm:p-3 bg-white/98 dark:bg-slate-900/98 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 flex items-center gap-1 sm:gap-2 shrink-0 pb-[calc(env(safe-area-inset-bottom,0px)+10px)] sm:pb-3 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
            {/* Compact WhatsApp-Style Emotes Picker */}
            {isEmojiStickerOpen && (
              <div className="absolute bottom-full left-2 right-2 sm:left-auto sm:right-3 mb-2 sm:w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-2.5 z-[100] space-y-2 animate-in slide-in-from-bottom-2">
                <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Smile className="w-3.5 h-3.5 text-indigo-500" />
                    <span>إيموجي الدردشة 😊</span>
                  </span>
                </div>
                <div className="max-h-52 overflow-y-auto space-y-2 pr-0.5">
                  {CURATED_EMOJIS.map((group) => (
                    <div key={group.label} className="space-y-1">
                      <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 block">{group.label}</span>
                      <div className="grid grid-cols-8 gap-1">
                        {group.emojis.map((em, i) => (
                          <button
                            key={`${group.label}_${i}`}
                            type="button"
                            onClick={() => handleInsertEmojiAtCursor(em)}
                            className="w-8 h-8 rounded-full hover:bg-indigo-50 dark:hover:bg-slate-800 flex items-center justify-center text-base hover:scale-115 active:scale-95 transition-transform cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isRecordingVoice ? (
              <div className="flex-1 flex items-center justify-between gap-2 bg-red-50 border border-red-200 rounded-2xl px-3 py-2 animate-in fade-in">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-red-500 animate-ping"></span>
                  <div className="flex items-center gap-0.5 h-4">
                    <span className="w-0.5 h-2 rounded-full bg-red-500 animate-soundwave-1" />
                    <span className="w-0.5 h-4 rounded-full bg-red-500 animate-soundwave-2" />
                    <span className="w-0.5 h-2.5 rounded-full bg-red-500 animate-soundwave-3" />
                    <span className="w-0.5 h-3.5 rounded-full bg-red-500 animate-soundwave-4" />
                  </div>
                  <span className="text-xs font-bold text-red-700">تسجيل صوتي:</span>
                  <span className="text-xs font-black text-red-800 font-mono">
                    00:{recordingSeconds.toString().padStart(2, '0')} / 01:00
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {/* Cancel Recording */}
                  <button
                    type="button"
                    onClick={cancelVoiceRecording}
                    className="p-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition"
                    title="إلغاء التسجيل"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  {/* Stop & Send Recording */}
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black flex items-center gap-1 shadow-md transition"
                    title="إيقاف وإرسال التسجيل"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>إرسال</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* WhatsApp-Style Unified Pill (Emoji + Textarea + Attachment inside pill) + Circular Send/Mic FAB */}
                <div className="flex-1 min-w-0 flex items-center gap-1 bg-slate-100/95 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 focus-within:bg-white dark:focus-within:bg-slate-800 focus-within:border-[#1E96E8] rounded-full px-1.5 py-0.5 shadow-inner transition-colors">
                  <button
                    type="button"
                    onClick={() => setIsEmojiStickerOpen(prev => !prev)}
                    className={`w-9 h-9 rounded-full flex items-center justify-center active:scale-95 transition shrink-0 cursor-pointer ${
                      isEmojiStickerOpen
                        ? 'bg-sky-100 text-[#1565C0]'
                        : 'text-slate-500 hover:text-[#1E96E8] hover:bg-slate-200/60'
                    }`}
                    title="الرموز التعبيرية"
                  >
                    <Smile className="w-5 h-5" />
                  </button>

                  <textarea
                    ref={chatInputRef}
                    rows={1}
                    name="dm_composer_text"
                    id="dm_composer_text"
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
                    onChange={(e) => handleInputChange(e.target.value)}
                    onFocus={() => {
                      if (isNearBottomRef.current) {
                        setTimeout(() => {
                          messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
                        }, 140);
                      }
                    }}
                    onBlur={stopPrivateTypingNow}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="رسالة..."
                    className="flex-1 min-w-0 bg-transparent text-slate-900 dark:text-white placeholder:text-slate-400 px-1.5 py-2 text-xs sm:text-sm focus:outline-none min-h-[38px] max-h-24 leading-[1.4] resize-none overflow-y-auto"
                  />

                  <button
                    type="button"
                    onClick={() => {
                      if (!activeContact) return;
                      setIsMediaSheetOpen(true);
                    }}
                    disabled={isUploadingMedia}
                    className="w-9 h-9 rounded-full text-slate-500 hover:text-[#1E96E8] hover:bg-slate-200/60 flex items-center justify-center active:scale-95 transition shrink-0 disabled:opacity-50 cursor-pointer"
                    title="إرفاق وسائط (كاميرا، صورة، فيديو، موقع)"
                  >
                    {isUploadingMedia ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#1E96E8]" />
                    ) : (
                      <ImageIcon className="w-5 h-5" />
                    )}
                  </button>
                </div>

                {/* Circular WhatsApp-style Send / Mic FAB */}
                {inputText.trim().length > 0 ? (
                  <button
                    type="button"
                    onClick={() => handleSendMessage()}
                    className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#1E96E8] to-[#2196F3] hover:brightness-105 text-white font-black shadow-md shadow-sky-500/25 active:scale-95 flex items-center justify-center transition-all cursor-pointer shrink-0"
                    title="إرسال الرسالة"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startVoiceRecording}
                    className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#1E96E8] to-[#0284C7] hover:brightness-105 text-white active:scale-95 flex items-center justify-center transition-all shadow-md shadow-sky-500/25 cursor-pointer shrink-0"
                    title="بدء تسجيل صوتي"
                  >
                    <Mic className="w-5 h-5" />
                  </button>
                )}
              </>
            )}
          </div>

          {/* WhatsApp/Messenger-Style Long-Press Action Sheet */}
          {activeContextMenu && (
            <div
              dir="rtl"
              className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-2 sm:p-4 animate-in fade-in"
              onClick={() => {
                setActiveContextMenu(null);
                setShowExtendedReactions(false);
              }}
            >
              <div
                className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-4 shadow-2xl space-y-3 text-right animate-in zoom-in-95"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Emoji Reaction Bar */}
                <div className="space-y-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-1 bg-slate-50 dark:bg-slate-800/80 rounded-2xl px-2 py-1.5">
                    {(['❤️', '😂', '😮', '😢', '😡', '👍'] as const).map((emoji) => {
                      const activeReact = activeContextMenu.msg.userReactions?.[currentUser.id] === emoji;
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={async () => {
                            const target = activeContextMenu.msg;
                            setActiveContextMenu(null);
                            setShowExtendedReactions(false);
                            await toggleDirectMessageReaction(
                              currentUser.id,
                              activeContact.id,
                              target.id,
                              emoji,
                              currentUser.id,
                              currentUser.name,
                              target
                            );
                          }}
                          className={`w-9 h-9 rounded-full flex items-center justify-center text-lg transition-transform hover:scale-125 active:scale-95 cursor-pointer ${
                            activeReact ? 'bg-amber-200/80 dark:bg-amber-500/30 ring-2 ring-amber-400' : ''
                          }`}
                        >
                          {emoji}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setShowExtendedReactions((v) => !v)}
                      className="w-8 h-8 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-black flex items-center justify-center cursor-pointer"
                      title="المزيد من الإيموجي"
                    >
                      +
                    </button>
                  </div>
                  {showExtendedReactions && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl p-2">
                      {['🔥', '👏', '🙏', '🎉', '💔', '😍', '🤝', '🌟'].map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={async () => {
                            const target = activeContextMenu.msg;
                            setActiveContextMenu(null);
                            setShowExtendedReactions(false);
                            await toggleDirectMessageReaction(
                              currentUser.id,
                              activeContact.id,
                              target.id,
                              em,
                              currentUser.id,
                              currentUser.name,
                              target
                            );
                          }}
                          className="w-8 h-8 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-base cursor-pointer"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Primary Actions */}
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const targetMsg = activeContextMenu.msg;
                      setActiveContextMenu(null);
                      setShowExtendedReactions(false);
                      triggerReplyTo(targetMsg);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 text-xs font-black flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Reply className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
                    <span>رد</span>
                  </button>

                  {Boolean(activeContextMenu.msg.content || activeContextMenu.msg.text) && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const textToCopy = activeContextMenu.msg.content || activeContextMenu.msg.text || '';
                          navigator.clipboard.writeText(textToCopy);
                          setActiveContextMenu(null);
                          setShowExtendedReactions(false);
                          toast.success('تم نسخ نص الرسالة 📋');
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black flex items-center gap-2.5 transition cursor-pointer"
                      >
                        <Copy className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        <span>نسخ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const target = activeContextMenu.msg;
                          setActiveContextMenu(null);
                          setShowExtendedReactions(false);
                          setSelectTextModalMsg(target);
                        }}
                        className="w-full px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-black flex items-center gap-2.5 transition cursor-pointer"
                      >
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>تحديد نص</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const target = activeContextMenu.msg;
                      setActiveContextMenu(null);
                      setShowExtendedReactions(false);
                      setForwardSearch('');
                      setForwardModalMsg(target);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-800 dark:text-sky-200 text-xs font-black flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>إعادة توجيه</span>
                  </button>

                  {activeContextMenu.msg.senderId !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeContextMenu.msg;
                        setActiveContextMenu(null);
                        setShowExtendedReactions(false);
                        setReportDmModalMsg(target);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-black flex items-center gap-2.5 transition cursor-pointer"
                    >
                      <Flag className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>إبلاغ عن إساءة</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleHideMessageForMe(activeContextMenu.msg.id)}
                    className="w-full px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs font-black flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 text-rose-500" />
                    <span>حذف لديّ فقط</span>
                  </button>

                  {activeContextMenu.msg.senderId === currentUser.id && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMessage(activeContextMenu.msg.id)}
                      className="w-full px-3 py-2.5 rounded-xl bg-red-100 hover:bg-red-200 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-red-800 dark:text-red-200 text-xs font-black flex items-center gap-2.5 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 text-red-600" />
                      <span>حذف للجميع (نهائياً)</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setActiveContextMenu(null);
                    setShowExtendedReactions(false);
                  }}
                  className="w-full py-2 text-center text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white font-black cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}

          {/* Select Text Modal */}
          {selectTextModalMsg && (
            <div
              dir="rtl"
              onClick={() => setSelectTextModalMsg(null)}
              className="fixed inset-0 z-[210] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-4 shadow-2xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">تحديد ونسخ جزء من النص</h3>
                  <button
                    type="button"
                    onClick={() => setSelectTextModalMsg(null)}
                    className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={5}
                  value={selectTextModalMsg.content || selectTextModalMsg.text || ''}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white leading-relaxed select-all"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(selectTextModalMsg.content || selectTextModalMsg.text || '');
                    setSelectTextModalMsg(null);
                    toast.success('تم نسخ النص بالكامل 📋');
                  }}
                  className="w-full py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black cursor-pointer"
                >
                  نسخ النص بالكامل
                </button>
              </div>
            </div>
          )}

          {/* Forward Message Modal */}
          {forwardModalMsg && (
            <div
              dir="rtl"
              onClick={() => !isForwarding && setForwardModalMsg(null)}
              className="fixed inset-0 z-[212] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-3xl p-4 shadow-2xl space-y-3 max-h-[82vh] flex flex-col"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white">إعادة توجيه إلى...</h3>
                  <button
                    type="button"
                    onClick={() => setForwardModalMsg(null)}
                    className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <input
                  type="text"
                  value={forwardSearch}
                  onChange={(e) => setForwardSearch(e.target.value)}
                  placeholder="ابحث عن شخص..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />

                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'room_egypt', label: 'غرفة مصر 1' },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      disabled={isForwarding}
                      onClick={async () => {
                        setIsForwarding(true);
                        try {
                          await sendFirestoreMessage(r.id, {
                            senderId: currentUser.id,
                            senderName: currentUser.name,
                            senderAvatar: currentUser.avatar,
                            senderRole: currentUser.role,
                            senderVipBadge: currentUser.vipBadge,
                            type: forwardModalMsg.mediaUrl ? 'image' : 'text',
                            content: forwardModalMsg.content || forwardModalMsg.text || 'رسالة محولة',
                            mediaUrl: forwardModalMsg.mediaUrl,
                            timestamp: Date.now(),
                            status: 'sent',
                          });
                          toast.success(`تمت إعادة التوجيه إلى ${r.label} ✅`);
                          setForwardModalMsg(null);
                        } catch {
                          toast.error('تعذر إعادة التوجيه');
                        } finally {
                          setIsForwarding(false);
                        }
                      }}
                      className="py-2 px-2 rounded-xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200 text-[11px] font-black cursor-pointer"
                    >
                      {r.label} 🏠
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto space-y-1">
                  {forwardTargetUsers.map((target) => (
                    <button
                      key={target.id}
                      type="button"
                      disabled={isForwarding}
                      onClick={async () => {
                        setIsForwarding(true);
                        try {
                          await sendDirectMessage(currentUser.id, target.id, {
                            senderId: currentUser.id,
                            senderName: currentUser.name,
                            senderAvatar: currentUser.avatar,
                            senderRole: currentUser.role,
                            senderVipBadge: currentUser.vipBadge,
                            recipientId: target.id,
                            recipientName: target.name,
                            recipientAvatar: target.avatar,
                            type: forwardModalMsg.type === 'image' ? 'image' : 'text',
                            content: forwardModalMsg.content || forwardModalMsg.text || 'رسالة محولة',
                            mediaUrl: forwardModalMsg.mediaUrl,
                            timestamp: Date.now(),
                            status: 'sent',
                          });
                          toast.success(`تمت إعادة التوجيه إلى ${target.name} ✉️`);
                          setForwardModalMsg(null);
                        } catch {
                          toast.error('تعذر إعادة التوجيه');
                        } finally {
                          setIsForwarding(false);
                        }
                      }}
                      className="w-full p-2 rounded-xl bg-slate-50 hover:bg-sky-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2 text-right cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarWithFrame user={target} size="xs" />
                        <span className="text-xs font-black text-slate-900 dark:text-white truncate">{target.name}</span>
                      </div>
                      <span className="text-[11px] font-black text-sky-600 shrink-0">إرسال</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Report DM Message Modal */}
          {reportDmModalMsg && (
            <div
              dir="rtl"
              onClick={() => !isReportingDm && setReportDmModalMsg(null)}
              className="fixed inset-0 z-[214] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-3xl p-4 shadow-2xl space-y-3 text-right"
              >
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <div className="flex items-center gap-2">
                    <Flag className="w-4 h-4 text-rose-600" />
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">إبلاغ عن رسالة من {reportDmModalMsg.senderName}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReportDmModalMsg(null)}
                    className="p-1 rounded-full bg-slate-100 dark:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  {(['شتيمة', 'مضايقة', 'محتوى غير لائق', 'احتيال أو سبام'] as const).map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      disabled={isReportingDm}
                      onClick={async () => {
                        setIsReportingDm(true);
                        try {
                          await submitUserReport({
                            reporterId: currentUser.id,
                            reporterName: currentUser.name,
                            reportedUserId: reportDmModalMsg.senderId,
                            reportedUserName: reportDmModalMsg.senderName,
                            reason,
                            details: (reportDmModalMsg.content || reportDmModalMsg.text || 'رسالة خاصة').slice(0, 140),
                            contextType: 'dm',
                            contextId: getConversationId(currentUser.id, activeContact.id),
                            timestamp: Date.now(),
                          });
                          setReportDmModalMsg(null);
                          toast.success('تم إرسال البلاغ للإدارة بنجاح 🚩');
                        } finally {
                          setIsReportingDm(false);
                        }
                      }}
                      className="w-full py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100 text-xs font-black flex items-center justify-between cursor-pointer"
                    >
                      <span>{reason}</span>
                      <span>🚩</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Luxury Gift Modal for Direct Chat Contact */}
          <LuxuryGiftModal
            isOpen={isGiftModalOpen}
            onClose={() => setIsGiftModalOpen(false)}
            currentUser={currentUser}
            speakers={[
              {
                seatId: 1,
                user: {
                  id: activeContact.id,
                  name: activeContact.name,
                  avatar: activeContact.avatar,
                  role: 'member',
                  coins: 0,
                  earningsEgp: 0,
                  earningsUsd: 0,
                  vipBadge: '',
                  frameStyle: '',
                  profileWallpaper: '',
                  fontPreference: 'cairo',
                  isOnline: activeContact.status === 'online',
                  status: activeContact.status,
                  joinedAt: '',
                  gender: 'male',
                  level: 1,
                  likesReceived: 0,
                  giftsReceivedCount: 0,
                  username: activeContact.id,
                  bio: '',
                  country: '',
                  countryFlag: activeContact.countryFlag
                },
                isMuted: false,
                isTalking: false,
                isVideo: false
              }
            ]}
            onSendGift={handleSendDirectGift}
            onOpenWallet={onOpenWallet}
          />

        </div>
      )}

      {/* Live Audio and Video Call Modal (Strictly registered users only) */}
      {(callModalState.peer || activeContact) && (
        <CallModal
          isOpen={callModalState.isOpen}
          onClose={() => setCallModalState({ isOpen: false, callType: 'audio', peer: null })}
          currentUser={currentUser}
          peerUser={{
            id: (callModalState.peer || activeContact)!.id,
            name: (callModalState.peer || activeContact)!.name,
            avatar: (callModalState.peer || activeContact)!.avatar,
            countryFlag: (callModalState.peer || activeContact)!.countryFlag,
            role: (callModalState.peer || activeContact)!.role
          }}
          callType={callModalState.callType}
          onPromptRegister={onPromptRegister}
        />
      )}

      {/* Coins Transfer Modal */}
      {activeContact && (
        <CoinsTransferModal
          isOpen={isCoinsTransferOpen}
          onClose={() => setIsCoinsTransferOpen(false)}
          currentUser={currentUser}
          recipientUser={{
            id: activeContact.id,
            name: activeContact.name,
            avatar: activeContact.avatar,
            countryFlag: activeContact.countryFlag
          }}
          onSuccess={(amount, newBalance) => {
            if (onUpdateUser) {
              onUpdateUser({ ...currentUser, coins: newBalance });
            }
            toast.coins(`تم تحويل ${amount.toLocaleString()} كوينز إلى ${activeContact.name} بنجاح! 🪙`);
            sendDirectMessage(currentUser.id, activeContact.id, {
              senderId: currentUser.id,
              senderName: currentUser.name,
              senderAvatar: currentUser.avatar,
              senderRole: currentUser.role,
              senderVipBadge: currentUser.vipBadge,
              recipientId: activeContact.id,
              recipientName: activeContact.name,
              recipientAvatar: activeContact.avatar,
              recipientSessionId: getActivePeerSessionId(),
              type: 'coins_transfer',
              content: `تم تحويل ${amount.toLocaleString()} كوينز من ${currentUser.name} إلى ${activeContact.name} بنجاح! 🪙`,
              timestamp: Date.now(),
              status: 'sent'
            }).catch((err) => {
              console.warn('Coins transfer DM notice error:', err);
              toast.error('تعذر إرسال إشعار التحويل في المحادثة الخاصة');
            });
          }}
        />
      )}

      {/* Image Lightbox Modal */}
      {lightboxImageUrl && (
        <div
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 z-[200] bg-slate-900/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="absolute top-4 left-4 flex items-center gap-2 z-10">
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await downloadImageToDevice(lightboxImageUrl, `chat_photo_${Date.now()}.jpg`);
                  toast.success('تم حفظ الصورة على جهازك 📥');
                } catch {
                  toast.error('تعذر تحميل الصورة');
                }
              }}
              aria-label="تحميل الصورة"
              title="حفظ الصورة على الجهاز"
              className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            >
              <Download className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setLightboxImageUrl(null)}
              aria-label="إغلاق"
              className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={lightboxImageUrl}
            alt="معاينة الصورة"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl shadow-2xl object-contain"
          />
        </div>
      )}

      {/* Direct Call & Media modals ready */}
      {isMediaSheetOpen && (
        <div
          dir="rtl"
          onClick={() => setIsMediaSheetOpen(false)}
          className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <span className="text-sm font-black text-slate-900 dark:text-white">إرسال وسائط</span>
              <button
                type="button"
                onClick={() => setIsMediaSheetOpen(false)}
                className="p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsMediaSheetOpen(false);
                  cameraFileInputRef.current?.click();
                }}
                className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 cursor-pointer transition"
              >
                <Camera className="w-6 h-6" />
                <span className="text-[11px] font-black">الكاميرا</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMediaSheetOpen(false);
                  mediaFileInputRef.current?.click();
                }}
                className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 cursor-pointer transition"
              >
                <ImageIcon className="w-6 h-6" />
                <span className="text-[11px] font-black">صورة</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsMediaSheetOpen(false);
                  videoFileInputRef.current?.click();
                }}
                className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-700 dark:text-purple-300 cursor-pointer transition"
              >
                <Video className="w-6 h-6" />
                <span className="text-[11px] font-black">فيديو</span>
              </button>
              <button
                type="button"
                onClick={handleSendCurrentLocation}
                disabled={isLocatingGeo}
                className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 cursor-pointer transition disabled:opacity-60"
              >
                {isLocatingGeo ? <Loader2 className="w-6 h-6 animate-spin" /> : <MapPin className="w-6 h-6" />}
                <span className="text-[11px] font-black">موقع</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Natural & Custom Chat Wallpapers Modal */}
      <ChatWallpapersModal
        isOpen={isWallpapersModalOpen}
        onClose={() => setIsWallpapersModalOpen(false)}
        currentUser={currentUser}
        onUpdateUser={onUpdateUser}
        onOpenWallet={onOpenWallet}
      />

    </div>
  );
};
